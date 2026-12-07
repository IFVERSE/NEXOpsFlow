import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/platform/model.ts') && specifier === './catalog') {
      return nextResolve(new URL('./catalog.ts', context.parentURL).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { initialState, createOrganization, createTask, transitionTask, readState } = await import('../platform/model.ts');
const date = '2026-12-07T16:00:00.000Z';

test('organization templates keep workspace and task data isolated', () => {
  const original = initialState.organizations[0];
  const agency = createOrganization('studio', 'Studio', 'agency');
  assert.equal(original.workspaces.length, 7);
  assert.equal(agency.tasks.length, 0);
  assert.deepEqual(agency.workspaces.map(({ id }) => id), ['client', 'production']);
  assert.deepEqual(readState(JSON.stringify({ active: agency.id, organizations: [original, agency] })).organizations[1], agency);
  assert.equal(readState('invalid serialized data').active, original.id);
});

test('reviews enforce valid transitions and retain both deliverable versions', () => {
  const task = createTask({ title: 'Review release', workspace: 'engineering', stage: 'Validate', due: '' }, 'release');
  assert.throws(() => transitionTask(task, 'approve', '', date));
  const started = transitionTask(task, 'start', '', date);
  assert.throws(() => transitionTask(started, 'submit', '', date));
  const submitted = transitionTask(started, 'submit', 'A verified first draft.', date);
  const revision = transitionTask(submitted, 'revise', 'Add the staging link.', date);
  const resubmitted = transitionTask(revision, 'submit', 'A verified second draft.', date);
  const approved = transitionTask(resubmitted, 'approve', '', date);
  assert.equal(approved.status, 'Approved');
  assert.deepEqual(approved.versions.map(({ body }) => body), ['A verified first draft.', 'A verified second draft.']);
});
