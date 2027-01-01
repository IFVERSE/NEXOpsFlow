'use client';

import type { ReactNode } from 'react';
import { ThemeProvider } from 'next-themes';

export function AppProviders({ children }: { children: ReactNode }) {
  return <ThemeProvider attribute={['class', 'data-theme']} defaultTheme="system" enableSystem storageKey="nexopsflow-theme" disableTransitionOnChange>
    {children}
  </ThemeProvider>;
}
