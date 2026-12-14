import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../02_design-tokens/workspaces.json' with { type: 'json' };
import tokens from '../02_design-tokens/design-tokens.json' with { type: 'json' };
import { isWorkspaceArea, validateWorkspaceConfig, PRIMARY_NAVIGATION } from '../lib/workspaces.ts';
import { canReview, canTransition, DELIVERABLE_STATUSES } from '../lib/workspace-policy.ts';

test('kit spec validates project paths and exact navigation/workspace/area rules', () => {
  assert.deepEqual(PRIMARY_NAVIGATION.map(({ href }) => href), ['/', '/workspace', '/tasks', '/deliverables', '/performance', '/knowledge']);
  assert.equal(validateWorkspaceConfig(config).workspaces.length, 7);
  const invalid = structuredClone(config);
  invalid.workspaces[0].areas[1] = 'overview';
  assert.throws(() => validateWorkspaceConfig(invalid), /four areas/);
  assert.equal(isWorkspaceArea('my-tasks'), true);
  assert.equal(isWorkspaceArea(['my-tasks']), false);
  for (const group of ['color', 'typography', 'spacing', 'radius', 'breakpoints', 'motion', 'accessibility']) {
    assert.ok(Object.keys(tokens[group]).length, group);
  }
  assert.equal(tokens.accessibility.respectReducedMotion, true);
  assert.equal(tokens.accessibility.minimumTarget, '44px');
  assert.equal(tokens.accessibility.focusRing, '0 0 0 3px rgba(118,82,214,.28)');
});

test('review requires a different author and a reviewer role with the proper transition', () => {
  assert.equal(canReview('member', 'actor', 'author'), false);
  assert.equal(canReview('reviewer', 'author', 'author'), false);
  assert.equal(canReview('reviewer', 'actor', 'author'), true);
  assert.equal(canReview('admin', 'actor', 'author'), true);
  for (const status of DELIVERABLE_STATUSES) {
    assert.equal(canTransition(status, 'approved'), status === 'in_review');
    assert.equal(canTransition(status, 'submitted'), ['draft', 'changes_requested'].includes(status));
  }
});
