'use client';

import { brand, guides } from '@/components/studio/lib/workspace-data';
import { ExecutionFlow, PageHeader } from '../ui';

export function KnowledgeView({ onTour }: { onTour: () => void }) {
  return (
    <div className="stack">
      <PageHeader
        title="Knowledge Centre"
        subtitle="Short guides for getting work done. No technical knowledge needed."
        actions={
          <md-filled-tonal-button onclick={onTour}>
            <md-icon slot="icon">tour</md-icon>
            Take the guided tour
          </md-filled-tonal-button>
        }
      />

      <section className="card" aria-labelledby="philosophy">
        <h2 id="philosophy" className="md-typescale-title-large">{brand.name}: {brand.tagline}</h2>
        <p className="md-typescale-body-large disclosure-lead">
          {brand.description} You provide the information, start requests, make decisions and give approvals. NEXOpsFlow coordinates the process, runs permitted actions, tracks progress and reports the outcome.
        </p>
        <ExecutionFlow />
      </section>

      <section className="stack-sm" aria-label="Guides">
        {guides.map((guide) => (
          <details key={guide.id} className="card disclosure">
            <summary className="md-typescale-title-medium">
              {guide.title}
              <md-icon aria-hidden="true">expand_more</md-icon>
            </summary>
            <ul className="guide-points md-typescale-body-large">
              {guide.body.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        ))}
      </section>

      <section className="card" aria-labelledby="support-h">
        <h2 id="support-h" className="md-typescale-title-large">Need more help?</h2>
        <p className="md-typescale-body-medium">Ask your workspace supervisor, or contact the IRIS Tech and Media LTD project team.</p>
      </section>
    </div>
  );
}
