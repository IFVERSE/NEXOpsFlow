'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

export function RetryWorkspace() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button className="btn btn-outline" type="button" disabled={pending}
    onClick={() => startTransition(() => router.refresh())}>
    {pending ? 'Retrying…' : 'Try again'}
  </button>;
}
