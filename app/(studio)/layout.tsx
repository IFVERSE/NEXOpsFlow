import type { ReactNode } from 'react';
import { AppProviders } from '@/components/providers/app-providers';
import localFont from 'next/font/local';

const roboto = localFont({
  src: [
    { path: '../../node_modules/@fontsource/roboto/files/roboto-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../../node_modules/@fontsource/roboto/files/roboto-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../../node_modules/@fontsource/roboto/files/roboto-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  display: 'optional',
  variable: '--font-roboto',
});
import 'material-symbols/outlined.css';
import '@/components/studio/app/globals.css';
import '@/components/studio/app/app.css';
import '@/components/studio/app/operations.css';
import '@/components/studio/app/landing.css';

export const metadata = {
  title: 'Overview | NEXOpsFlow',
  description: 'From request to execution. Track workflows, review deliverables and approve results.',
  icons: { icon: '/assets/logo.svg' },
};

export const viewport = { viewportFit: 'cover' };

export default function StudioLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={roboto.variable} suppressHydrationWarning>
    <body><AppProviders>{children}</AppProviders></body>
  </html>;
}
