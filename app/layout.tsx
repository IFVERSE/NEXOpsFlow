import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import localFont from 'next/font/local';
import { WebVitals } from '@/components/ui/web-vitals';
import '../02_design-tokens/tokens.css';
import './globals.css';
import './mobile.css';
import './key-pages.css';
import './theme.css';
import './workspace.css';
import './interaction.css';
import './motion.css';

const inter = localFont({
  src: [
    { path: '../public/assets/fonts/inter-latin-400-normal.woff2', weight: '400' },
    { path: '../public/assets/fonts/inter-latin-500-normal.woff2', weight: '500' },
    { path: '../public/assets/fonts/inter-latin-600-normal.woff2', weight: '600' },
    { path: '../public/assets/fonts/inter-latin-700-normal.woff2', weight: '700' },
    { path: '../public/assets/fonts/inter-latin-800-normal.woff2', weight: '800' },
  ],
  display: 'optional',
  preload: false,
  variable: '--font-nexopsflow',
});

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
    <body className={inter.variable}>
      {children}
      {process.env.NEXT_PUBLIC_NEXOPS_WEB_VITALS === '1' && <WebVitals />}
    </body>
  </html>;
}
