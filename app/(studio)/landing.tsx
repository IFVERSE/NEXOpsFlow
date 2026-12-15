import Link from 'next/link';
import { ThemeSwitcher } from '@/components/ui/theme-switcher';
import { WorkflowPreview } from '@/components/landing/workflow-preview';

const capabilities = [
  { icon: 'account_tree', title: 'Plan the work', text: 'Turn an operational request into a workflow your team can inspect and manage.' },
  { icon: 'fact_check', title: 'Review evidence', text: 'See what the agents completed, what needs your decision and which steps remain.' },
  { icon: 'verified', title: 'Verify the outcome', text: 'Keep approvals, implementation evidence and verification results together.' },
];

export function PublicLanding() {
  return <main className="public-landing">
    <header className="public-nav">
      <Link href="/" className="public-brand" aria-label="NEXOpsFlow home">
        <img src="/assets/logo.svg" alt="" width="34" height="34" />
        <span>NEXOps<span>Flow</span></span>
      </Link>
      <nav aria-label="Account"><ThemeSwitcher /><Link href="/sign-in">Sign in</Link><Link href="/sign-up" className="public-primary">Create account</Link></nav>
    </header>
    <section className="public-hero">
      <div className="public-copy">
        <p className="public-eyebrow"><span />Operational work, delivered</p>
        <h1>From request<br />to <span>verified outcome.</span></h1>
        <p className="public-intro">Connect your team, tools and AI agents in one clear workflow. Review each decision. Keep your approval in control.</p>
        <div className="public-actions">
          <Link className="public-primary" href="/sign-up">Create your workspace <span aria-hidden="true">&rarr;</span></Link>
          <Link className="public-secondary" href="/sign-in">Sign in to NEXOpsFlow</Link>
        </div>
        <p className="public-trust"><span>01</span> Verified ownership <span>02</span> Reviewed changes <span>03</span> Evidence of results</p>
      </div>
      <WorkflowPreview />
    </section>
    <section className="public-capabilities" aria-label="How NEXOpsFlow works">
      {capabilities.map((item, i) => <details className="public-capability" key={item.title} open={i === 0}>
        <summary><span className="material-symbols-outlined">{item.icon}</span><span className="public-capability-label"><small>0{i + 1} / PROCESS</small><strong>{item.title}</strong></span><span className="public-expand" aria-hidden="true">+</span></summary>
        <p>{item.text}</p>
        <Link href="/sign-up">Explore with a workspace <span aria-hidden="true">&rarr;</span></Link>
      </details>)}
    </section>
    <footer className="public-footer"><span>NEXOpsFlow &middot; Operational execution for growing teams</span><Link href="/sign-up">Start with a workspace &rarr;</Link></footer>
  </main>;
}
