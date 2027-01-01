'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';

const LoadingFeature = ({ label }: { label: string }) => <section className="public-feature-loading" role="status">Loading {label}…</section>;
const PublicCopilot = dynamic(() => import('./public-copilot').then((module) => module.PublicCopilot), {
  loading: () => <LoadingFeature label="Public Copilot" />,
});
const PublicScan = dynamic(() => import('./public-scan').then((module) => module.PublicScan), {
  loading: () => <LoadingFeature label="site scan" />,
});

export function PublicLandingFeatures({ defaultUrl }: { defaultUrl: string }) {
  const [feature, setFeature] = useState<'copilot' | 'scan' | null>(null);
  return <>
    {feature === null ? <section className="public-feature-launcher" aria-labelledby="public-feature-title">
      <div><p className="public-copilot-eyebrow">START HERE</p><h1 id="public-feature-title">What would you like to do?</h1>
        <p>Ask the public Copilot about NEXOpsFlow, or run a read-only site check. Protected workspace actions require sign-in.</p></div>
      <div className="public-feature-actions">
        <button type="button" className="public-primary" onClick={() => setFeature('copilot')}>Open Public Copilot</button>
        <button type="button" className="public-secondary" onClick={() => setFeature('scan')}>Run a public site scan</button>
      </div>
    </section> : feature === 'copilot' ? <>
      <button type="button" className="public-feature-back" onClick={() => setFeature(null)}>Back to options</button>
      <PublicCopilot />
    </> : <>
      <button type="button" className="public-feature-back" onClick={() => setFeature(null)}>Back to options</button>
      <PublicScan defaultUrl={defaultUrl} />
    </>}
  </>;
}
