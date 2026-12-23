import { ArrowRight, Check, Clock, Database, ExternalLink, Layers, Library, Plug, Repeat, ScrollText, ShieldCheck, Terminal, X, type LucideIcon } from 'lucide-react';
import { site } from '../config';
import type { Copy } from '../i18n/id';
import { pathOf, type Lang } from '../i18n/paths';
import { Logo } from './Logo';
import { eloquentPhp, fluentTs } from './samples';

const cardIcons: LucideIcon[] = [Plug, Database, Layers, Repeat, Library];
export const button = 'inline-flex min-h-12 items-center justify-center px-6 text-lg font-extrabold';

export function Header({ t }: { t: Copy }) {
  const other: Lang = t.lang === 'id' ? 'en' : 'id';
  const link = 'inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline';
  return (
    <header className="band flex flex-wrap items-center justify-between gap-x-8 bg-secondary py-4 text-white">
      <a href={t.path} className="inline-flex min-h-11 items-center gap-2.5 text-2xl font-extrabold tracking-tight">
        <Logo className="h-7" /> fluent-ts
      </a>
      <nav aria-label={t.nav.label} className="flex flex-wrap gap-x-6">
        <a href={pathOf('docs', t.lang)} className={link}>{t.nav.docs}</a>
        <a href={`${t.path}#fitur`} className={`${link} max-sm:hidden`}>{t.nav.features}</a>
        <a href={`${t.path}#dukungan`} className={`${link} max-sm:hidden`}>{t.nav.support}</a>
        <a href={`${t.path}#faq`} className={`${link} max-sm:hidden`}>{t.nav.faq}</a>
        <a href={site.repo} className={`${link} max-md:hidden`}>{t.nav.github}</a>
        <a href={pathOf('home', other)} hrefLang={other} lang={other} className={link}>{t.nav.switchTo}</a>
        {/* Diisi dan dijalankan ThemeScript.astro; komponen ini tidak di-hydrate. */}
        <label className="inline-flex min-h-11 items-center">
          <span className="sr-only">{t.theme.label}</span>
          <select data-theme-select autoComplete="off" defaultValue="auto" className="min-h-11 cursor-pointer border-2 border-white bg-secondary px-2 font-semibold text-white">
            <option value="auto">{t.theme.auto}</option>
            <option value="light">{t.theme.light}</option>
            <option value="dark">{t.theme.dark}</option>
          </select>
        </label>
      </nav>
    </header>
  );
}

export function Features({ t }: { t: Copy }) {
  const f = t.features;
  return (
    <section id="fitur" className="on-page band bg-page py-16 lg:py-24">
      <h2 className="max-w-3xl text-3xl text-link sm:text-5xl">{f.title}</h2>
      <p className="mt-4 max-w-2xl text-lg">{f.body}</p>
      <ul className="mt-12 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {f.cards.map((c, i) => {
          const Icon = cardIcons[i]!;
          return (
            <li key={c.phase} className="flex flex-col border-2 border-ink p-6">
              <div className="flex items-center justify-between gap-3">
                <Icon className="size-8 text-link" aria-hidden="true" />
                <span className="bg-ink px-2.5 py-0.5 text-sm font-semibold text-page">{f.phase} {c.phase}</span>
              </div>
              <h3 className="mt-4 text-2xl">{c.title}</h3>
              <p className="mt-2">{c.body}</p>
              <ul className="mt-4 grid gap-2 text-sm">
                {c.items.map((item) => (
                  <li key={item} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-link" aria-hidden="true" />{item}</li>
                ))}
              </ul>
              <a href={c.link} aria-label={`${f.read}: ${c.title}`} className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-4 font-extrabold text-link underline-offset-4 hover:underline">
                {f.read}<ArrowRight className="size-5" aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
      <Soon t={t} />
    </section>
  );
}

function Soon({ t }: { t: Copy }) {
  const s = t.soon;
  return (
    <div className="mt-16 border-t-2 border-ink pt-10">
      <h3 className="flex items-center gap-3 text-2xl"><Clock className="size-7 text-link" aria-hidden="true" />{s.title}</h3>
      <p className="mt-2 max-w-2xl">{s.body}</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {s.items.map((i) => (
          <li key={i.phase} className="border-2 border-dashed border-ink p-4">
            <p className="flex flex-wrap items-center gap-2">
              <span className="bg-accent px-2 py-0.5 text-sm font-semibold text-secondary">{s.badge}</span>
              <span className="text-sm font-semibold">{t.features.phase} {i.phase}</span>
            </p>
            <p className="mt-2 text-lg font-extrabold">{i.title}</p>
            <p className="text-sm">{i.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FromLaravel({ t }: { t: Copy }) {
  const l = t.laravel;
  return (
    <section id="laravel" className="band bg-secondary py-16 text-white lg:py-24">
      <h2 className="max-w-3xl text-3xl sm:text-5xl">{l.title}</h2>
      <p className="mt-4 max-w-2xl text-lg">{l.body}</p>
      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <figure className="min-w-0 border-2 border-white bg-page text-ink">
          <figcaption className="px-4 pt-3 text-sm font-extrabold">{l.php}</figcaption>
          <pre className="overflow-x-auto p-4 font-mono text-sm leading-relaxed"><code>{eloquentPhp}</code></pre>
        </figure>
        <figure className="min-w-0 bg-primary text-white">
          <figcaption className="px-4 pt-3 text-sm font-extrabold">{l.ts}</figcaption>
          <pre className="overflow-x-auto p-4 font-mono text-sm leading-relaxed"><code>{fluentTs}</code></pre>
        </figure>
      </div>
      <ul className="mt-10 grid gap-3 md:grid-cols-3">
        {l.points.map((p) => (
          <li key={p} className="flex gap-3 border-t-2 border-white pt-4"><ScrollText className="mt-0.5 size-6 shrink-0 text-accent" aria-hidden="true" />{p}</li>
        ))}
      </ul>
      <a href={`${t.lang === 'id' ? '' : '/en'}/docs/differences/`} className="mt-6 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-accent underline-offset-4 hover:underline">
        {l.link}<ArrowRight className="size-5" aria-hidden="true" />
      </a>
    </section>
  );
}

export function Support({ t }: { t: Copy }) {
  const s = t.support;
  const group = (title: string, Icon: LucideIcon, items: { name: string; state: string; body: string }[]) => (
    <div>
      <h3 className="flex items-center gap-3 text-2xl"><Icon className="size-7 text-link" aria-hidden="true" />{title}</h3>
      <ul className="mt-5 grid gap-4">
        {items.map((i) => {
          const ok = i.state === 'Didukung' || i.state === 'Supported' || i.state === 'First-class';
          return (
            <li key={i.name} className="border-2 border-ink p-4">
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-extrabold">{i.name}</span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-sm font-semibold ${ok ? 'bg-primary text-white' : 'bg-accent text-secondary'}`}>
                  {ok ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}{i.state}
                </span>
              </p>
              <p className="mt-1 text-sm">{i.body}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
  return (
    <section id="dukungan" className="on-page band bg-page py-16 lg:py-24">
      <h2 className="max-w-3xl text-3xl text-link sm:text-5xl">{s.title}</h2>
      <p className="mt-4 max-w-2xl text-lg">{s.body}</p>
      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        {group(s.dialects, Database, s.dialectItems)}
        {group(s.runtimes, Terminal, s.runtimeItems)}
      </div>
      <a href={`${t.lang === 'id' ? '' : '/en'}/docs/status/`} className="mt-8 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-link underline-offset-4 hover:underline">
        <ShieldCheck className="size-5" aria-hidden="true" />{s.link}<ArrowRight className="size-5" aria-hidden="true" />
      </a>
    </section>
  );
}

export function Faq({ t }: { t: Copy }) {
  return (
    <section id="faq" className="on-page band bg-page pb-16 lg:pb-24">
      <h2 className="text-3xl text-link sm:text-5xl">{t.faq.title}</h2>
      <div className="mt-8 border-b-2 border-ink">
        {t.faq.items.map((f) => (
          <details key={f.q} className="group border-t-2 border-ink">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-extrabold hover:text-link [&::-webkit-details-marker]:hidden">
              {f.q}
              <span className="text-3xl leading-none text-link group-open:rotate-45" aria-hidden="true">+</span>
            </summary>
            <p className="max-w-2xl pb-6">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function Cta({ t }: { t: Copy }) {
  const c = t.cta;
  return (
    <section className="band bg-primary py-16 text-white lg:py-24">
      <h2 className="max-w-3xl text-3xl sm:text-5xl">{c.title}</h2>
      <p className="mt-4 max-w-2xl text-lg">{c.body}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <a href={pathOf('docs', t.lang)} className={`${button} bg-accent text-secondary hover:bg-white`}>{c.docs}</a>
        <a href={site.repo} className={`${button} gap-2 border-2 border-white hover:bg-white hover:text-primary`}>{c.github}<ExternalLink className="size-5" aria-hidden="true" /></a>
      </div>
    </section>
  );
}

export function Footer({ t }: { t: Copy }) {
  return (
    <footer className="band flex flex-wrap items-end justify-between gap-6 bg-secondary py-10 text-white">
      <div>
        <p className="flex items-center gap-2.5 text-xl font-extrabold"><Logo className="h-6" /> fluent-ts</p>
        <p className="mt-2">{t.footer.by}. {t.footer.license}.</p>
      </div>
      <p className="max-w-md text-sm">{t.footer.note}</p>
    </footer>
  );
}
