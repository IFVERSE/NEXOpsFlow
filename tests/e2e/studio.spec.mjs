import { test, expect } from '@playwright/test';

test('guided studio creates a browser-only task and preserves it after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Skip tour', { exact: true }).click();
  await page.locator('main md-outlined-button').filter({ hasText: 'Create a task' }).first().click();
  await page.locator('#new-task-form input').first().fill('Review example brief');
  await page.locator('md-dialog md-filled-button').filter({ hasText: 'Create task' }).click();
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
