import { test, expect } from '@playwright/test';
import { ids } from '../database-fixture.mjs';
import { signIn } from './session-fixture.mjs';

const workspace = '/workspace/workspace-1';
const fixture = 'http://127.0.0.1:18781';

test('content gap tool requests source consent and the brand inputs before starting', async ({ page }) => {
  await signIn(page, 'member');
  await page.goto(workspace + '?area=tools');
  const panel=page.getByRole('region', { name: 'Agent workflows' });
  await panel.locator('select').first().selectOption('content_gap');
  await expect(panel.getByLabel(/Competitor article URLs/)).toBeVisible();
  await expect(panel.getByLabel('Brand voice')).toBeVisible();
  await expect(panel.getByLabel('First-party evidence and unique value')).toBeVisible();
  await expect(panel.getByLabel(/Search Console/)).toHaveCount(0);
  await panel.getByText('Include an optional Search Console query export').click();
  await expect(panel.getByLabel('CSV with Query, Clicks, Impressions and Position columns')).toBeVisible();
  await expect(panel.getByRole('checkbox', { name: /configured AI provider/ })).toHaveAttribute('required', '');
  await expect(panel.getByRole('button', { name: 'Start workflow' })).toBeVisible();
});

test('sign in, complete assigned work, submit a deliverable, and approve as a reviewer', async ({ page, browser, request }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('member@example.test');
  await page.getByLabel('Password').fill('incorrect');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('status')).toContainText('Check your email and password');
  await signIn(page, 'member');
  await page.getByRole('navigation', { name: 'Primary navigation', exact: true }).getByRole('link', { name: 'My Workspace' }).click();
  await expect(page.getByRole('link', { name: 'Open Workspace 1' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Workspace 2' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Open Workspace 1' }).click();
  const area = page.getByRole('navigation', { name: 'Workspace areas' });
  await expect(area.getByRole('link')).toHaveCount(4);
  await area.getByRole('link', { name: 'My Tasks' }).click();
  const task = page.getByRole('listitem').filter({ hasText: 'Prepare inventory summary' });
  await task.getByRole('button', { name: 'Mark complete' }).click();
  await expect(task.getByText('Completed', { exact: true })).toBeVisible();
  await expect(task.getByRole('status')).toHaveText('Task completed.');
  await area.getByRole('link', { name: 'Deliverables' }).click();
  await expect(page.getByText(/No deliverables match this view/)).toBeVisible();
  await page.getByText('New deliverable', { exact: true }).click();
  await page.getByLabel('Title (120 characters maximum)').fill('Inventory handover');
  await page.getByLabel('Deliverable text (8,000 characters maximum)').fill('Counted and reviewed 24 items.');
  const recordId = await page.locator('input[name="recordId"]').inputValue();
  await page.getByRole('button', { name: 'Submit deliverable' }).click();
  const record = page.getByRole('listitem').filter({ hasText: 'Inventory handover' });
  await expect(record.getByText('Submitted', { exact: true })).toBeVisible();
  await expect(record.getByRole('button', { name: 'Start review' })).toHaveCount(0);

  const login = await request.post(fixture + '/auth/v1/token?grant_type=password', {
    data: { email: 'member@example.test', password: 'workspace-fixture' },
  });
  const token = (await login.json()).access_token;
  const denied = await request.post(fixture + '/rest/v1/rpc/apply_workspace_action', {
    headers: { authorization: 'Bearer ' + token },
    data: { p_workspace_id: ids.workspace, p_record_id: recordId, p_action: 'decide', p_decision: 'approved' },
  });
  expect(denied.status()).toBe(403);
  await page.goto('/workspace/workspace-2?area=deliverables');
  await expect(page.getByRole('heading', { name: 'Workspace access denied' })).toBeVisible();

  const review = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await signIn(review, 'reviewer');
  await review.goto(workspace + '?area=deliverables');
  const item = review.getByRole('listitem').filter({ hasText: 'Inventory handover' });
  await item.getByRole('button', { name: 'Start review' }).click();
  await expect(item.getByText('In Review', { exact: true })).toBeVisible();
  await item.getByRole('button', { name: 'Review deliverable', exact: true }).click();
  await item.getByLabel('Review decision').selectOption('approved');
  await item.getByLabel('Review feedback').fill('Inventory checked.');
  await request.post(fixture + '/__fixture/workspace-write', { data: { mode: 'delay' } });
  await item.getByRole('button', { name: 'Save review decision' }).click();
  await expect(item.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await expect(item.getByText('In Review', { exact: true })).toBeVisible();
  await expect(item.getByText('Approved', { exact: true })).toBeVisible();
  await expect(item.getByText(/Inventory checked/)).toBeVisible();
  await review.close();
});

test('optimistic task completion rolls back on error, then supports retry and reopen', async ({ page, request }) => {
  await signIn(page, 'member');
  await page.goto(workspace + '?area=my-tasks');
  const task = page.getByRole('listitem').filter({ hasText: 'Prepare inventory summary' });
  const reopen = task.getByRole('button', { name: 'Reopen task' });
  const complete = task.getByRole('button', { name: 'Mark complete' });
  await expect(task.getByRole('heading', { name: 'Prepare inventory summary', exact: true })).toBeVisible();
  if (await reopen.isVisible()) {
    await reopen.click();
    await expect(task.getByRole('status')).toHaveText('Task reopened.');
  }
  await request.post(fixture + '/__fixture/workspace-write', { data: { mode: 'error' } });
  await complete.click();
  await expect(task.getByText('Completed', { exact: true })).toBeVisible();
  await expect(task.getByRole('alert')).toHaveText('Could not save the task. Try again.');
  await expect(task.getByText('Open', { exact: true })).toBeVisible();
  await complete.click();
  await expect(task.getByRole('status')).toHaveText('Task completed.');
  await reopen.click();
  await expect(task.getByRole('status')).toHaveText('Task reopened.');
  await page.reload();
  await expect(complete).toBeVisible();
});

test('workspace loading and recoverable error states', async ({ page, request }) => {
  await signIn(page, 'member');
  await request.post(fixture + '/__fixture/workspace-read', { data: { mode: 'delay' } });
  await page.goto('/workspace', { waitUntil: 'commit' });
  await expect(page.getByRole('status').filter({ hasText: 'Loading workspace…' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Workspace 1' })).toBeVisible();

  await request.post(fixture + '/__fixture/workspace-read', { data: { mode: 'error' } });
  await page.goto(workspace);
  await expect(page.getByRole('alert').filter({ hasText: 'Workspaces could not be loaded' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Workspace 1', exact: true })).toBeVisible();
});
