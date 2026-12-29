import type { Settings } from '#shared/api.ts';

const PAGE = { light: '#dfe3e0', dark: '#1b2124' };

/** Same rules as public/theme.js, which applies the stored choice before the first paint. */
export const applyTheme = (theme: Settings['theme']): void => {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')) {
    const own = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = PAGE[theme === 'system' ? own : theme];
  }
  try {
    localStorage.setItem('kartei-theme', theme);
  } catch {
    // Without storage the choice is applied a moment after the start.
  }
};
