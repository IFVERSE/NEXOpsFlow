import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../02_design-tokens/tokens.css';
import './globals.css';
import './mobile.css';
import './key-pages.css';

export const metadata: Metadata = {
  title: 'Overview | NEXOpsFlow',
  description: 'NEXOpsFlow operations dashboard',
  icons: { icon: '/assets/logo.svg' },
};

export const viewport: Viewport = { viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
