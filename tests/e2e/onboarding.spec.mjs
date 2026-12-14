import { test, expect } from '@playwright/test';

test('legacy confirmed account gets a workspace on sign-in and can verify a website hostname', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('starter@example.test');
  await page.getByLabel('Password', { exact: true }).fill('workspace-fixture');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20000 });

  await page.goto('/workspace/workspace-7', { waitUntil: 'commit' }).catch((error) => {
    if (!String(error).includes('ERR_ABORTED')) throw error;
  });
  await expect(page.getByRole('heading', { name: 'My Workspace', exact: true })).toBeVisible({ timeout: 15000 });
  await page.getByRole('link', { name: 'Manage websites' }).click();
  await page.getByLabel('Website domain').fill('https://WWW.example.com/');
  await page.getByRole('button', { name: 'Add website' }).click();
  await expect(page.getByText('_nexopsflow.www.example.com', { exact: true })).toBeVisible();
  await expect(page.getByText(/^nexopsflow-verification=/)).toBeVisible();
  await page.getByRole('button', { name: 'Verify DNS' }).click();
  await expect(page.getByText(/Proof not found/)).toBeVisible();
  await expect(page.getByText('Pending verification', { exact: true })).toBeVisible();
});
