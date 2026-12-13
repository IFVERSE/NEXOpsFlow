import { expect, test } from '@playwright/test';
import { signIn } from './session-fixture.mjs';

test('mobile navigation drawer opens, traps focus and returns focus to its trigger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 });
  await signIn(page, 'member');
  const skipTour = page.getByRole('button', { name: 'Skip tour' });
  if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
  await expect(page.getByRole('dialog', { name: 'Guided tour' })).toBeHidden();
  await page.goto('/');
  if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
  await expect(page.getByRole('dialog', { name: 'Guided tour' })).toBeHidden();
  const trigger = page.getByRole('button', { name: 'More', exact: true });
  await expect(trigger).toBeVisible();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link')).toHaveCount(7);
  for (let index = 0; index < 12; index++) {
    await page.keyboard.press('Tab');
    expect(await menu.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
