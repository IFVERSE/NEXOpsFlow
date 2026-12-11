'use client';

import Link from 'next/link';
import { KeyPages } from './key-pages';

export function DemoSection({ section }: { section: string }) {
  return <>
    <p className="preview-label">Examtice demo · Changes stay in this browser</p>
    {(section === 'tasks' || section === 'deliverables') && <p className="preview-label">
      <Link href="/#requests">Open Request Centre</Link>
    </p>}
    <KeyPages section={section} />
  </>;
}
