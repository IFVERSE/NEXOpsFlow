'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

export function RefreshReport() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button className="btn btn-outline" type="button" onClick={() => startTransition(() => router.refresh())} disabled={pending}>
    {pending ? 'Refreshing…' : 'Refresh live workspace status'}
  </button>;
}
