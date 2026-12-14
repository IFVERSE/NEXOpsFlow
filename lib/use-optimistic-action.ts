'use client';

import { useActionState, useOptimistic, useRef } from 'react';

export type MutationResult<Value> = { kind: 'success'; value: Value; message: string } | { kind: 'error'; message: string };

export function useOptimisticAction<Value extends { revision: number }>(
  value: Value, preview: (current: Value) => Value,
  save: (revision: number, key: string) => Promise<MutationResult<Value>>,
) {
  const retry = useRef<{ revision: number; key: string } | null>(null);
  const [result, submit, pending] = useActionState<MutationResult<Value> | null, FormData>(async (previous) => {
    const current = previous?.kind === 'success' && previous.value.revision > value.revision ? previous.value : value;
    const request = retry.current?.revision === current.revision ? retry.current : { revision: current.revision, key: crypto.randomUUID() };
    retry.current = request;
    update(preview(current));
    try {
      const result = await save(request.revision, request.key);
      if (result.kind === 'success') retry.current = null;
      return result;
    } catch {
      return { kind: 'error', message: 'Could not save the task. Try again.' };
    }
  }, null);
  const confirmed = result?.kind === 'success' && result.value.revision > value.revision ? result.value : value;
  const [display, update] = useOptimistic(confirmed, (_previous, next: Value) => next);
  return { display, submit, pending, result };
}
