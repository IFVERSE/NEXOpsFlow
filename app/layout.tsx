import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../02_design-tokens/tokens.css';
import './globals.css';
import './mobile.css';
import './key-pages.css';
import './theme.css';
import './workspace.css';

const initializeTheme = `(() => {
  const preference = matchMedia('(prefers-color-scheme: dark)');
  const sync = () => {
    let saved;
    try { saved = localStorage.getItem('nexopsflow-theme'); } catch {}
    document.documentElement.dataset.theme = saved === 'light' || saved === 'dark'
      ? saved : preference.matches ? 'dark' : 'light';
  };
  sync();
  preference.addEventListener('change', sync);
})();`;

export const metadata: Metadata = {
  title: 'Overview | NEXOpsFlow',
  description: 'NEXOpsFlow operations dashboard',
  icons: { icon: '/assets/logo.svg' },
};

export const viewport: Viewport = { viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: initializeTheme }} /></head>
    <body>{children}</body>
  </html>;
}
