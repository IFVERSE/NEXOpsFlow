import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import localFont from 'next/font/local';
import { WebVitals } from '@/components/ui/web-vitals';
import { AppProviders } from '@/components/providers/app-providers';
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

export const metadata: Metadata = {
  title: 'Overview | NEXOpsFlow',
  description: 'NEXOpsFlow operations dashboard',
  icons: { icon: '/assets/logo.svg' },
};

export const viewport: Viewport = { viewportFit: 'cover' };

export default function LegacyRoot({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <body className={inter.variable}>
      <AppProviders>
        {children}
        {process.env.NEXT_PUBLIC_NEXOPS_WEB_VITALS === '1' && <WebVitals />}
      </AppProviders>
    </body>
  </html>;
}
