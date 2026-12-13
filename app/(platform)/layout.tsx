import type { ReactNode } from 'react';
import Dashboard from '../dashboard';
import LegacyRoot from '../legacy-root';
export { metadata, viewport } from '../legacy-root';
import { canReviewSeo, canUseSettings } from '@/lib/platform-access';
import { PRIMARY_NAVIGATION } from '@/lib/workspaces';

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const [showSettings, showAdmin] = await Promise.all([canUseSettings(), canReviewSeo()]);
  return <LegacyRoot><Dashboard showSettings={showSettings} showAdmin={showAdmin} primaryNavigation={PRIMARY_NAVIGATION}>{children}</Dashboard></LegacyRoot>;
}
