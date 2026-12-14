import { test, expect } from '@playwright/test';

test('reset form sends its origin without leaking the recovery code', async ({ page }) => {
  await page.goto('/reset-password?code=invalid');
  const origin = new URL(page.url()).origin;
  await page.getByLabel('New password').fill('invalid-test-only');
  await page.getByLabel('Confirm password').fill('invalid-test-only');
  const submitted = page.waitForResponse('**/api/v1/session');
  await page.getByRole('button', { name: 'Save password' }).click();
  const response = await submitted;
  expect(response.request().headers().origin).toBe(origin);
  expect(response.request().headers().referer).toBe(origin + '/');
  expect(response.status()).toBe(303);
  await expect(page.getByRole('status')).toContainText('invalid or expired');
});
