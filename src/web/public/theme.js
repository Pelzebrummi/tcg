// Applies the chosen appearance before the first paint. Kept out of index.html so no inline script is needed.
(() => {
  const theme = localStorage.getItem('kartei-theme');
  if (theme !== 'light' && theme !== 'dark') return;
  document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll('meta[name=theme-color]')) {
    meta.content = theme === 'dark' ? '#1b2124' : '#dfe3e0';
  }
})();
