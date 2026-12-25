import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationShortcuts, shortcut } from '../lib/shortcuts.ts';

test('navigation shortcuts require a prefix and ignore text entry', () => {
  const context = { modifier: false, editing: false, prefix: false };
  for (const [key, destination] of navigationShortcuts) {
    assert.equal(shortcut(key, context), null);
    assert.equal(shortcut(key, { ...context, prefix: true }), destination);
    assert.equal(shortcut(key, { ...context, editing: true, prefix: true }), null);
  }
  assert.equal(shortcut('g', context), 'prefix');
  assert.equal(shortcut('?', context), 'help');
  assert.equal(shortcut('/', context), 'search');
  assert.equal(shortcut('k', { ...context, modifier: true }), 'search');
  assert.equal(shortcut('?', { ...context, editing: true }), null);
});
