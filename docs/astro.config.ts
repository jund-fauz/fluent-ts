import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, fontProviders } from 'astro/config';
import { site } from './src/config';

/** Satu halaman di sidebar. Slug sama di kedua bahasa, judul dan lencana diambil dari halamannya. */
const page = (slug: string) => ({ slug: `docs/${slug}` });

export default defineConfig({
  site: site.url,
  trailingSlash: 'always',
  integrations: [
    react(),
    starlight({
      title: 'fluent-ts',
      description: 'Query builder dan ORM ala Laravel Eloquent untuk TypeScript, bun dulu.',
      defaultLocale: 'root',
      locales: {
        root: { label: 'Bahasa Indonesia', lang: 'id' },
        en: { label: 'English', lang: 'en' },
      },
      social: [{ icon: 'github', label: 'GitHub', href: site.repo }],
      editLink: { baseUrl: `${site.repo}/edit/main/docs/` },
      customCss: ['./src/styles/docs.css'],
      // Situs ini hanya punya tema terang, jadi pilihan tema dimatikan.
      components: {
        Head: './src/components/Head.astro',
        ThemeProvider: './src/components/ThemeProvider.astro',
        ThemeSelect: './src/components/Empty.astro',
      },
      head: [{ tag: 'meta', attrs: { name: 'theme-color', content: '#3178C6' } }],
      expressiveCode: {
        themes: ['github-dark'],
        useStarlightUiThemeColors: false,
        styleOverrides: {
          codeBackground: '#1E2A3A',
          borderColor: '#1E2A3A',
          borderRadius: '0.5rem',
          frames: { frameBoxShadowCssValue: 'none' },
        },
      },
      sidebar: [
        {
          label: 'Pengantar',
          translations: { en: 'Introduction' },
          items: [page('introduction'), page('installation'), page('status'), page('differences')],
        },
        {
          label: 'Database',
          translations: { en: 'Database' },
          items: [
            page('connections'),
            page('query-builder'),
            page('pagination'),
            page('transactions'),
            page('google-sheets-driver'),
            page('read-write-connections'),
            page('migrations'),
            page('seeding'),
          ],
        },
        {
          label: 'Eloquent',
          translations: { en: 'Eloquent' },
          items: [
            page('eloquent-getting-started'),
            page('casts-accessors'),
            page('serialization'),
            page('collections'),
            page('models-collection'),
            page('relationships'),
            page('scopes'),
            page('soft-deletes'),
            page('events-observers'),
            page('factories'),
            page('api-resources'),
          ],
        },
        {
          label: 'Lainnya',
          translations: { en: 'More' },
          items: [page('cli'), page('eloquent-equivalents'), page('changelog')],
        },
      ],
    }),
  ],
  // Diunduh saat build lalu disajikan dari domain sendiri.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Hanken Grotesk',
      cssVariable: '--font-hanken',
      weights: [400, 600, 800],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['Segoe UI', 'Roboto', 'sans-serif'],
    },
  ],
  vite: { plugins: [tailwindcss()] },
});
