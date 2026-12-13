'use client';

import { useEffect, useState } from 'react';

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'));
  }, []);

  function toggle() {
    const next = !document.documentElement.classList.contains('dark');
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
    try {
      localStorage.setItem('nexopsflow-theme', next ? 'dark' : 'light');
    } catch {}
  }

  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} title={isDark ? 'Switch to light theme' : 'Switch to dark theme'} aria-pressed={isDark}>
      <md-icon aria-hidden="true">{isDark ? 'light_mode' : 'dark_mode'}</md-icon>
    </button>
  );
}
