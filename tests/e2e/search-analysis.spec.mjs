import { test, expect } from '@playwright/test';

test('Super Admin analyses a Search Console export through the Python service', async ({ page }) => {
  test.skip(!process.env.NEXOPS_ANALYSIS_URL, 'Requires the local search analysis service');
  await page.goto('/admin');
  await page.getByLabel('Email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('workspace-fixture');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Search analysis' }).click();
  const upload = page.getByLabel('Search Console CSV');
  const submit = page.getByRole('button', { name: 'Analyse export' });
  const file = text => ({ name: 'queries.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
  await upload.setInputFiles(file('invalid'));
  await submit.click();
  await expect(page.getByText(/Check the CSV headers/)).toBeVisible({ timeout: 15000 });
  await upload.setInputFiles(file('Query,Clicks,Impressions,Position\nexam prep,5,1000,6'));
  await submit.click();
  await expect(page.getByText(/1000 impressions.*5 clicks/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'exam prep' })).toBeVisible();
});
