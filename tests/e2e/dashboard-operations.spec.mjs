import { test, expect } from '@playwright/test';

test('connected command center shows live empty state from the operations API', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('member@example.test');
  await page.getByLabel('Password', { exact: true }).fill('workspace-fixture');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/#requests/);
  await page.getByRole('link', { name: 'Overview' }).first().click();
  await expect(page.getByRole('heading', { name: 'Live execution pipeline' })).toBeVisible();
  await expect(page.getByText('No recorded runs yet')).toBeVisible();
  await expect(page.getByText(/latest 0 records/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start a request' }).first()).toBeVisible();
});
