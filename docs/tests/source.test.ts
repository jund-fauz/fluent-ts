import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { id } from '../src/i18n/id';
import { phaseVersion } from '../src/versions';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]);
const source = [...files('src'), 'public/favicon.svg', 'astro.config.ts'].map((f) => [f, readFileSync(f, 'utf8')] as const);

/** Kerangka teks: kunci dan panjang daftar, tanpa isinya. */
const shape = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(shape)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]))
  : typeof v === 'string' ? 'teks' : v;

/** Halaman dokumentasi per bahasa: nama file tanpa ekstensi -> isi. */
const pages = (dir: string) =>
  Object.fromEntries(files(dir).filter((f) => f.endsWith('.mdx')).map((f) => [relative(dir, f).replaceAll('\\', '/').replace(/\.mdx$/, ''), readFileSync(f, 'utf8')]));
const docsId = pages('src/content/docs/docs');
const docsEn = pages('src/content/docs/en/docs');

/** Halaman yang baru penanda: fase 4b (driver Sheets) dan fase 5 sampai 9. */
const stubs = [
  'google-sheets-driver', 'read-write-connections', 'migrations', 'seeding', 'relationships',
  'scopes', 'soft-deletes', 'events-observers', 'factories', 'api-resources',
];

describe('warna (palet A)', () => {
  it('hanya biru TypeScript, biru tua, kuning JavaScript, dan putih', () => {
    const used = new Set(source.flatMap(([, s]) => (s.match(/(?<![&\w])#[0-9a-f]{6}\b|(?<![&\w])#[0-9a-f]{3}\b/gi) ?? []).map((c) => c.toLowerCase())));
    expect([...used].sort()).toEqual(['#1e2a3a', '#3178c6', '#f7df1e', '#ffffff']);
  });
  it('tanpa turunan warna: gradasi, opacity, bayangan', () => {
    for (const [f, s] of source) {
      expect(s, f).not.toMatch(/\b(rgba?|hsla?|oklch|color-mix)\(|gradient|(?<![\w-])(opacity|shadow)-|\bopacity\s*:|box-shadow\s*:(?!\s*none)|(primary|secondary|accent|white)\/\d/);
    }
  });
  it('tanpa kelas warna bawaan Tailwind', () => {
    for (const [f, s] of source) {
      expect(s, f).not.toMatch(/\b(bg|text|border|fill|stroke|outline|ring)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black)\b/);
    }
  });
  it('teks di atas kuning memakai biru tua', () => {
    for (const [f, s] of source) {
      expect(s, f).not.toMatch(/bg-accent[^"'`]*\btext-(white|primary)\b|text-(white|primary)[^"'`]*\bbg-accent\b/);
    }
  });
});

describe('teks landing', () => {
  it('Indonesia dan Inggris punya isi yang sama', () => {
    expect(shape(en)).toEqual(shape(id));
  });
  it('kartu fitur hanya fase 0 sampai 4, yang lain "segera hadir"', () => {
    expect(id.features.cards.map((c) => c.phase)).toEqual(['0', '1', '2', '3', '4']);
    expect(id.soon.items.map((c) => c.phase)).toEqual(['4b', '5', '6', '7', '8', '9']);
    expect(en.soon.items.map((c) => c.phase)).toEqual(id.soon.items.map((c) => c.phase));
  });
  it('tautan kartu fitur menuju halaman yang ada', () => {
    for (const c of id.features.cards) expect(docsId).toHaveProperty(c.link.replace('/docs/', '').replace(/\/$/, ''));
    for (const c of en.features.cards) expect(docsEn).toHaveProperty(c.link.replace('/en/docs/', '').replace(/\/$/, ''));
  });
});

describe('dokumentasi', () => {
  it('tiap halaman ada di Indonesia dan Inggris', () => {
    expect(Object.keys(docsEn).sort()).toEqual(Object.keys(docsId).sort());
  });
  it('sidebar hanya menunjuk halaman yang ada', () => {
    const config = readFileSync('astro.config.ts', 'utf8');
    const slugs = [...config.matchAll(/page\('([a-z0-9-]+)'\)/g)].map((m) => m[1]!);
    expect(slugs.length).toBeGreaterThan(20);
    expect([...slugs].sort()).toEqual(Object.keys(docsId).sort());
  });
  it('tiap halaman punya judul dan deskripsi', () => {
    for (const [lang, set] of [['id', docsId], ['en', docsEn]] as const) {
      for (const [name, text] of Object.entries(set)) {
        expect(text, `${lang}/${name}`).toMatch(/^---\ntitle: .+\ndescription: .+\n/);
      }
    }
  });
  it('halaman fitur punya label "Sejak" dan halaman penanda punya lencana', () => {
    for (const [lang, set] of [['id', docsId], ['en', docsEn]] as const) {
      for (const [name, text] of Object.entries(set)) {
        if (stubs.includes(name)) {
          expect(text, `${lang}/${name}`).toMatch(/badge:/);
          expect(text, `${lang}/${name}`).not.toMatch(/<Since/);
        } else {
          expect(text, `${lang}/${name}`).not.toMatch(/badge:/);
        }
      }
    }
  });
  it('halaman penanda tidak memuat contoh kode fitur yang belum ada', () => {
    for (const set of [docsId, docsEn]) {
      for (const name of stubs) expect(set[name], name).not.toMatch(/```/);
    }
  });
  it('label versi hanya memakai fase yang sudah selesai', () => {
    expect(Object.keys(phaseVersion).map(Number)).toEqual([0, 1, 2, 3, 4]);
    for (const set of [docsId, docsEn]) {
      for (const text of Object.values(set)) {
        for (const m of text.matchAll(/<Since phase=\{(\d+)\}/g)) expect(phaseVersion).toHaveProperty(m[1]!);
      }
    }
  });
});
