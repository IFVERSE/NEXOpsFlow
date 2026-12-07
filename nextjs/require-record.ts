import { notFound } from 'next/navigation';

// Call before loading.tsx or Suspense can start streaming the response.
// Pass null only for a confirmed miss. Let upstream failures propagate.
export function requireRecord<T>(record: T | null): T {
  if (record === null) notFound();
  return record;
}
