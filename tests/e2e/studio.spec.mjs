import { test, expect } from '@playwright/test';
import { signIn } from './session-fixture.mjs';

test('guided tour can be opened and dismissed from the account menu', async ({ page }) => {
    await signIn(page, 'member');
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

test('authenticated studio creates a task and preserves it after reload', async ({ page }) => {
  await signIn(page, 'member');
  await page.goto('/');
  await page.locator('main md-outlined-button').filter({ hasText: 'Create a task' }).first().click();
  await page.getByLabel('Task name').fill('Review example brief');
  await page.getByRole('button', { name: 'Create task' }).click();
  const title = page.getByRole('heading', { name: 'Review example brief' });
  await expect(title).toBeVisible();
  await page.reload();
  await expect(title).toBeVisible();
  await page.setViewportSize({ width: 375, height: 850 });

  const expectedHeadings = {
    overview: /^Good (morning|afternoon|evening)$/,
    workspace: 'Research & Intelligence',
    tasks: 'Tasks & Workflow',
    deliverables: 'Deliverables',
    performance: 'Performance',
    knowledge: 'Knowledge Centre',
    requests: 'Tasks & Workflow',
  };

  for (const hash of Object.keys(expectedHeadings)) {
    await page.goto('/#' + hash);
    const heading = page.locator('#main-content h1');
    await expect(heading).toHaveCount(1);
    await expect(heading).toHaveText(expectedHeadings[hash]);
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375);
  }
});
