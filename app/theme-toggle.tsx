'use client';

import { useEffect, useState } from 'react';

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(root.dataset.theme === 'dark');
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    sync();
    return () => observer.disconnect();
  }, []);

  function toggle() {
    const theme = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('nexopsflow-theme', theme); } catch {}
  }

  return <button type="button" className="theme-toggle" aria-label="Dark theme" aria-pressed={dark} onClick={toggle}>
    <span aria-hidden="true">{dark ? '☾' : '☀'}</span>
  </button>;
}
