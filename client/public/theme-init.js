// Dimuat sebelum render agar tema tidak berkedip; berkas terpisah agar lolos CSP script-src 'self'.
(() => {
  try {
    const stored = localStorage.getItem('tristan-theme');
    const dark = stored
      ? stored === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0a111d' : '#059669');
  } catch {}
})();
