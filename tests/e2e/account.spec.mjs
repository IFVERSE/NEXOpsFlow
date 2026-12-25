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
  await expect(page.getByLabel('Your name')).toBeVisible();
  await page.getByLabel('Your name').fill('New Member');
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
  else await page.getByRole('button', { name: /Next|Finish/ }).last().click({ force: true }).catch(() => undefined);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
});

test('email confirmation code activates the account and provisions its workspace', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByText('Create account', { exact: true }).click();
  await page.getByLabel('Your name').fill('Confirmed Member');
  await page.getByLabel('Email').fill('confirmed@example.test');
  await page.getByLabel('Password', { exact: true }).fill('workspace-fixture');
  await page.getByLabel('Confirm password').fill('workspace-fixture');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(/Check your inbox/)).toBeVisible();
  const verifierCookies = await page.context().cookies();
  expect(verifierCookies.some(({ name }) => name.includes('code-verifier'))).toBeTruthy();
  const verifierCookie = verifierCookies.find(({ name }) => /-flow-[a-z0-9_-]+-code-verifier$/.test(name));
  expect(verifierCookie).toBeTruthy();
  const flowId = verifierCookie.name.match(/-flow-([a-z0-9_-]+)-code-verifier$/)[1];
  await page.request.post('http://127.0.0.1:18781/__fixture/pkce-exchange');
  await page.goto('/auth/callback?activation=1&code=fixture-confirmation-code&sb_flow_id=' + flowId, {
    waitUntil: 'commit',
  });
  await expect(page).toHaveURL(/\/onboarding\/activate\?state=ready/);
  await expect(page.getByRole('heading', { name: 'Your account is ready' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start practicing' })).toHaveAttribute('href', '/workspace');
  await page.getByRole('link', { name: 'Start practicing' }).click();
  await expect(page.getByRole('heading', { name: 'My Workspace' })).toBeVisible({ timeout: 15000 });
});
