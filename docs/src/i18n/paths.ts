/** Alamat landing per bahasa, dipakai untuk link, canonical, dan hreflang. Dokumentasi ada di `/docs/` dan `/en/docs/`. */
export const paths = {
  home: { id: '/', en: '/en/' },
  docs: { id: '/docs/introduction/', en: '/en/docs/introduction/' },
} as const;
export type Page = keyof typeof paths;
export type Lang = 'id' | 'en';
export const pathOf = (page: Page, lang: string) => paths[page][lang as Lang];
