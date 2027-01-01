import { test, expect } from '@playwright/test';

for (const viewport of [{ width: 360, height: 800 }, { width: 1440, height: 900 }]) {
  test(`public landing and deferred Copilot/scan fit ${viewport.width}px viewport`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
    const noHorizontalOverflow = () => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.window.innerWidth + 1);
    expect(await noHorizontalOverflow()).toBe(true);

    await page.getByRole('button', { name: 'Open Public Copilot' }).click();
    await expect(page.getByLabel('Your message')).toBeVisible();
    expect(await noHorizontalOverflow()).toBe(true);

    await page.getByRole('button', { name: 'Back to options' }).click();
    await page.getByRole('button', { name: 'Run a public site scan' }).click();
    await expect(page.getByLabel('Website to check')).toBeVisible();
    expect(await noHorizontalOverflow()).toBe(true);
  });
}
