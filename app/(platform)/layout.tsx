import type { ReactNode } from 'react';
import LegacyRoot from '../legacy-root';
export { metadata, viewport } from '../legacy-root';
import { canReviewSeo, canUseSettings, platformSession } from '@/lib/platform-access';
import { PRIMARY_NAVIGATION } from '@/lib/workspaces';
import Link from 'next/link';
import { ThemeToggle } from '../theme-toggle';

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const [showSettings, showAdmin, session] = await Promise.all([canUseSettings(), canReviewSeo(), platformSession()]);
  return <LegacyRoot>
    <div className="platform-shell">
      <header className="platform-topbar">
        <Link className="platform-brand" href="/" aria-label="NEXOpsFlow home"><img src="/assets/logo.svg" alt="" width="36" height="36"/><strong>NEXOpsFlow</strong></Link>
        <nav aria-label="Workspace navigation">{PRIMARY_NAVIGATION.map(item=><Link key={item.key} href={item.href} aria-current={item.href==='/'?'page':undefined}>{item.label}</Link>)}{showAdmin&&<Link href="/seo-report">Examtice SEO report</Link>}</nav>
        <div className="platform-account"><ThemeToggle />{showAdmin&&<Link href="/admin">Administration</Link>}{showSettings&&<Link href="/settings">Settings</Link>}
          {session.state==='ready'?<form action="/api/v1/session" method="post"><button className="btn btn-outline" name="action" value="sign-out">Sign out</button></form>:<Link href="/sign-in">Sign in</Link>}
        </div>
      </header>
      <main id="main-content" className="platform-content">{children}</main>
    </div>
  </LegacyRoot>;
}
