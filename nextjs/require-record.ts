import { notFound } from 'next/navigation';

// Pass null only for a confirmed miss. Let upstream failures propagate.
export function requireRecord<T>(record: T | null): T {
  if (record === null) notFound();
  return record;
}
