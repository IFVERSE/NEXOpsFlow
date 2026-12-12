import type { ReactNode } from 'react';
import Dashboard from '../dashboard';
import { canUseSettings } from '@/lib/platform-access';
import { PRIMARY_NAVIGATION } from '@/lib/workspaces';

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  return <Dashboard showSettings={await canUseSettings()} primaryNavigation={PRIMARY_NAVIGATION}>{children}</Dashboard>;
}
