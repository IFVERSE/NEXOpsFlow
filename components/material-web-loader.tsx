'use client';

import { useEffect } from 'react';

/**
 * Registers every non-labs Material Web element after hydration. Importing the
 * definitions at module level would upgrade elements before React hydrates and
 * cause hydration mismatches because Lit elements rewrite their own attributes.
 */
export function MaterialWebLoader() {
  useEffect(() => {
    import('@material/web/all.js');
  }, []);

  return null;
}
