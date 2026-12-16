'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTheme } from 'next-themes';

const options = [
  { id: 'light', label: 'Light', icon: 'light_mode' },
  { id: 'dark', label: 'Dark', icon: 'dark_mode' },
  { id: 'system', label: 'System', icon: 'brightness_auto' },
] as const;

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const active = mounted ? theme ?? 'dark' : 'dark';

  return <div className="theme-switcher" role="group" aria-label="Color theme">
    {options.map(option => <button key={option.id} type="button" className="theme-switcher-option" aria-label={`${option.label} theme`} aria-pressed={active === option.id} onClick={() => setTheme(option.id)}>
      {active === option.id && <motion.span className="theme-switcher-pill" layoutId="theme-pill" transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.8 }} aria-hidden="true" />}
      <span className="material-symbols-outlined" aria-hidden="true">{option.icon}</span><span className="theme-switcher-label">{option.label}</span>
    </button>)}
  </div>;
}
