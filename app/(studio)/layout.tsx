import type { ReactNode } from 'react';
import { MaterialWebLoader } from '@/components/studio/material-web-loader';
import { AppProviders } from '@/components/providers/app-providers';
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-700.css';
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
  return <html lang="en" suppressHydrationWarning>
    <body><AppProviders><MaterialWebLoader />{children}</AppProviders></body>
  </html>;
}
