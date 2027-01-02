'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

export function PublicBrandLink({ children }: { children: ReactNode }) {
  return <Link href="/" className="public-brand" aria-label="NEXOpsFlow home">{children}</Link>;
}
