import type { ReactNode } from 'react';
import Dashboard from '../dashboard';
import { canUseSettings } from '@/lib/platform-access';

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  return <Dashboard showSettings={await canUseSettings()}>{children}</Dashboard>;
}
