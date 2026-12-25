import { test, expect } from '@playwright/test';

test('protected Vercel deployment serves the NEXOpsFlow landing page', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.ok()).toBeTruthy();
  await expect(page).toHaveTitle(/NEXOpsFlow/i);
});
