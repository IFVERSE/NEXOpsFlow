import { test, expect } from '@playwright/test';
import { signIn } from './session-fixture.mjs';

test('public scan security has a no-key fallback when Turnstile is not configured', async ({ page }) => {
  await page.goto('/');
  const challenge = await page.evaluate(async () => {
    const response = await fetch('/api/public/v1/scans/challenge');
    return { status: response.status, body: await response.json() };
  });
  expect(challenge.status).toBe(200);
  expect(challenge.body.mode).toBe('proof-of-work');
  expect(challenge.body.difficulty_bits).toEqual(expect.any(Number));
});

test('public scan retries a sleeping free worker without duplicating the request', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run a public site scan' }).click();
  await expect(page.getByRole('button', { name: /Run scan/ })).toBeEnabled();
  await page.getByRole('button', { name: /Run scan/ }).click();
  await expect(page.getByRole('heading', { name: 'Scan results' })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('1 pages checked')).toBeVisible();
});

test('recent Examtice report and downloads require an Engineering reviewer', async ({ page }) => {
  await page.goto('/seo-report/recent');
  await expect(page).toHaveURL(/sign-in\?returnTo=seo-report/);

  await signIn(page, 'member');
  const memberStatus = await page.evaluate(async () => (await fetch('/api/seo-report/recent-json')).status);
  expect(memberStatus).toBe(403);
});

test('reviewer sees the dated report, can compare snapshots, and can download its PDF', async ({ page }) => {
  await signIn(page, 'reviewer');
  await page.goto('/seo-report');
  await expect(page).toHaveURL(/\/seo-report\/recent$/);
  await expect(page.getByRole('heading', { name: 'SEO issues and approval plan' })).toBeVisible();
  await expect(page.getByText(/supplied files are from 2026-12-25/)).toBeVisible();
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({ available: document.documentElement.clientWidth, used: document.documentElement.scrollWidth }));
    expect(dimensions.used, `report overflow at ${width}px`).toBeLessThanOrEqual(dimensions.available);
  }

  const current = await page.evaluate(async () => (await (await fetch('/api/seo-report/recent-json')).json()));
  const earlier = { ...current, report_id: 'earlier-fixture', as_of: '2026-12-18',
    performance: { ...current.performance, query_export: { ...current.performance.query_export, clicks: 20, impressions: 2400, ctr_percent: 0.83 } } };
  await page.locator('#previous-seo-snapshot').setInputFiles({ name: 'earlier.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(earlier)) });
  await expect(page.getByText(/Comparing 2026-12-18 with 2026-12-25/)).toBeVisible();
  await expect(page.getByText('20 → 24 (+4)')).toBeVisible();

  const pdf = await page.evaluate(async () => {
    const response = await fetch('/api/seo-report/recent-pdf');
    return { status: response.status, contentType: response.headers.get('content-type'), bytes: (await response.arrayBuffer()).byteLength };
  });
  expect(pdf.status).toBe(200);
  expect(pdf.contentType).toContain('application/pdf');
  expect(pdf.bytes).toBeGreaterThan(1000);
});
