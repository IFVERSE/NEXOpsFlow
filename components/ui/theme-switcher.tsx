'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';

export function ThemeSwitcher() {
  const { resolvedTheme, theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const active = mounted ? resolvedTheme ?? theme ?? 'dark' : 'dark';
  const isDark = active === 'dark';
  const nextTheme = isDark ? 'light' : 'dark';

  return <button
    type="button"
    className="theme-toggle"
    aria-label={`Switch to ${nextTheme} mode`}
    title={`Switch to ${nextTheme} mode`}
    onClick={() => setTheme(nextTheme)}
  >
    <svg className="theme-toggle-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {isDark ? <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
      </> : <path d="M20.9 13.1A9 9 0 0 1 10.9 3.1 9 9 0 1 0 20.9 13.1Z" />}
    </svg>
  </button>;
}
