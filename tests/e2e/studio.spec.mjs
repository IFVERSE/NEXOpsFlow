import { test, expect } from '@playwright/test';

test('guided tour can be opened and dismissed from the account menu', async ({ page }) => {
    await page.goto('/');
    const search = page.getByRole('button', { name: /Search or jump to/ });
    await search.click();
    await page.getByRole('option', { name: /Take the guided tour/ }).click();
    const tour = page.getByRole('dialog', { name: 'Welcome to NEXOpsFlow' });
    await expect(tour).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Welcome to NEXOpsFlow' })).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Start with a request' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip tour', exact: true }).click();
    await expect(tour).toBeHidden();
});

test('studio creates a browser-only task and preserves it after reload', async ({ page }) => {
  await page.goto('/');
  await page.locator('main md-outlined-button').filter({ hasText: 'Create a task' }).first().click();
  await page.getByLabel('Task name').fill('Review example brief');
  await page.getByRole('button', { name: 'Create task' }).click();
  const title = page.getByRole('heading', { name: 'Review example brief' });
  await expect(title).toBeVisible();
  await page.reload();
  await expect(title).toBeVisible();
  await expect(page.getByText(/Sample workspace/)).toBeVisible();
  await page.setViewportSize({ width: 375, height: 850 });
  for (const hash of ['overview', 'workspace', 'tasks', 'deliverables', 'performance', 'knowledge', 'requests']) {
    await page.goto('/#' + hash);
    await expect(page.locator('main h1')).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375);
  }
});
