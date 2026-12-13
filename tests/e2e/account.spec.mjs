import { test, expect } from '@playwright/test';

async function login(page, name) {
  await page.getByLabel('Email').fill(name + '@example.test');
  await page.getByLabel('Password', { exact: true }).fill('workspace-fixture');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('admin sign-in opens the directory and signing out protects it again', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Super Admin sign-in' })).toBeVisible({ timeout: 30000 });
  await login(page, 'admin');
  await expect(page.getByText('Organization members', { exact: true })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
  await page.goto('/admin');
  await expect(page).toHaveURL(/sign-in.*mode=admin/);
});

test('signup requires confirmation and member sessions stay outside administration', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto('/sign-in');
  await page.getByText('Create account', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  await page.getByLabel('Email').fill('new@example.test');
  await page.getByLabel('Password', { exact: true }).fill('workspace-fixture');
  await page.getByLabel('Confirm password').fill('workspace-fixture');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(/Check your inbox/)).toBeVisible();
  await login(page, 'member');
  await expect(page).toHaveURL(/#requests/);
  await page.goto('/admin');
  await expect(page.getByText(/does not have Super Admin access/)).toBeVisible();
  await page.goto('/');
  const skip = page.getByText('Skip tour', { exact: true });
  if (await skip.isVisible()) await skip.click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
});
