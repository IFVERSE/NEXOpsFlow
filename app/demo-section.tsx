'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';

const KeyPages = dynamic(() => import('./key-pages').then((module) => module.KeyPages), {
  loading: () => <p className="card key-loading" role="status">Loading demo workspace…</p>,
});

export function DemoSection({ section }: { section: string }) {
  return <>
    <p className="preview-label">Examtice demo · Changes stay in this browser</p>
    {(section === 'tasks' || section === 'deliverables') && <p className="preview-label">
      <Link href="/#requests">Open Request Centre</Link>
    </p>}
    <p className="preview-label"><Link href="/workspace">Open assigned workspaces</Link></p>
    <KeyPages section={section} />
  </>;
}
