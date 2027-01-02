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

// Keep Inter scoped to the public Copilot so chat content is consistent and readable
// without changing the typography used by the signed-in Studio workspace.
const copilotInter = localFont({
  src: [
    { path: '../../public/assets/fonts/inter-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../../public/assets/fonts/inter-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../../public/assets/fonts/inter-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../../public/assets/fonts/inter-latin-700-normal.woff2', weight: '700', style: 'normal' },
    { path: '../../public/assets/fonts/inter-latin-800-normal.woff2', weight: '800', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  variable: '--font-copilot-inter',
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
  return <html lang="en" className={`${roboto.variable} ${copilotInter.variable}`} suppressHydrationWarning>
    <body><AppProviders>{children}</AppProviders></body>
  </html>;
}
