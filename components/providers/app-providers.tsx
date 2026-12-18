'use client';

import type { ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';
import { ThemeProvider } from 'next-themes';

export function AppProviders({ children }: { children: ReactNode }) {
  return <ThemeProvider attribute={['class', 'data-theme']} defaultTheme="system" enableSystem storageKey="nexopsflow-theme" disableTransitionOnChange>
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.8 }}>
      {children}
    </MotionConfig>
  </ThemeProvider>;
}
