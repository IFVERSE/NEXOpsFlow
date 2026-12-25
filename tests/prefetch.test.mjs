import test from 'node:test';
import assert from 'node:assert/strict';
import { canPrefetch } from '../lib/prefetch.ts';

test('only exact public navigation destinations may be prefetched', () => {
  assert.equal(canPrefetch('/knowledge'), true);
  for (const path of ['/workspace', '/workspace/workspace-1', '/settings', '/#requests', '/tasks?status=open', 'https://example.test/']) {
    assert.equal(canPrefetch(path), false, path);
  }
  for (const connection of [{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }]) {
    assert.equal(canPrefetch('/knowledge', connection), false);
  }
  assert.equal(canPrefetch('/knowledge', { saveData: false, effectiveType: '4g' }), true);
});
