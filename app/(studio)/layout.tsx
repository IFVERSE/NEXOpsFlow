import type { ReactNode } from 'react';
import { MaterialWebLoader } from '@/components/studio/material-web-loader';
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

const theme = `try {
  const choice = localStorage.getItem('nexopsflow-theme') ?? localStorage.getItem('theme');
  const selected = choice === 'light' || choice === 'dark' ? choice : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.classList.toggle('dark', selected === 'dark');
  document.documentElement.dataset.theme = selected;
} catch { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; }`;

export default function StudioLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
    <body><MaterialWebLoader />{children}</body>
  </html>;
}
