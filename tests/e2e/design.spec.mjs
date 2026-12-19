import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { signIn } from './session-fixture.mjs';

const workspace = '/workspace/workspace-1?area=my-tasks';
const screenshots = process.env.NEXOPS_CAPTURE_SCREENSHOTS
  ? 'docs/design-kit/screenshots' : 'test-results/screenshots';
const breakpoints = [360, 390, 768, 1024, 1440, 1920];

async function fits(page) {
  await page.evaluate(() => document.fonts.ready);
  const dimensions = await page.evaluate(() => {
    const available = document.documentElement.clientWidth;
    const used = document.documentElement.scrollWidth;
    const overflow = used > available ? Array.from(document.querySelectorAll('*'))
      .filter((node) => node.getBoundingClientRect().right > available + 1)
      .slice(0, 12).map((node) => node.tagName + ' ' + node.getAttribute('class')) : [];
    return { used, available, overflow };
  });
  expect(dimensions.used, page.url() + ' · ' + dimensions.overflow.join(', ')).toBeLessThanOrEqual(dimensions.available);
}

async function accessible(page, label) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(result.violations.map(({ id, nodes }) => ({
    id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
  })), label).toEqual([]);
}

async function dismissTour(page) {
  const skip = page.getByRole('button', { name: 'Skip tour' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(page.getByRole('dialog', { name: 'Guided tour' })).toBeHidden();
}

test('responsive dashboard and workspace, light and dark, with reflow and accessible navigation', async ({ browser }) => {
  test.setTimeout(180000);
  await mkdir(screenshots, { recursive: true });
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ colorScheme: theme, reducedMotion: 'reduce', storageState: {
      cookies: [], origins: [{ origin: 'http://127.0.0.1:13780', localStorage: [
        { name: 'nexopsflow-theme', value: theme },
        { name: 'nexopsflow-progress-v1', value: JSON.stringify({ visits: 1, tourDone: true, openedWorkspace: false, checklistDismissed: false }) },
      ] }],
    } });
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await signIn(page, 'member');
      await dismissTour(page);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await accessible(page, 'Dashboard · ' + theme);
      await page.goto(workspace);
      await accessible(page, 'Workspace · ' + theme);
      for (const width of breakpoints) {
        await page.setViewportSize({ width, height: width < 768 ? 820 : 960 });
        for (const [route, screen] of [['/', 'dashboard'], [workspace, 'workspace']]) {
          await page.goto(route);
          await dismissTour(page);
          await fits(page);
          await expect(page.locator('h1')).toHaveCount(1);
          if (width < 768 && screen === 'dashboard') {
            const trigger = page.getByRole('button', { name: 'More', exact: true });
            await trigger.click();
            const menu = page.getByRole('dialog', { name: 'Menu' });
            await expect(menu).toBeVisible();
            await expect(menu.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link')).toHaveCount(screen === 'dashboard' ? 7 : 6);
            if (width === 390 && screen === 'dashboard') await accessible(page, 'Mobile drawer · ' + theme);
            for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
            expect(await menu.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
            await page.keyboard.press('Escape');
            await expect(menu).toHaveCount(0);
            await expect(trigger).toBeFocused();
          } else if (screen === 'dashboard') {
            const primary = page.getByRole('navigation', { name: 'Primary navigation', exact: true });
            await expect(primary.getByRole('link')).toHaveCount(screen === 'dashboard' ? 7 : 6);
            await expect(primary.locator('[aria-current="page"]')).toHaveCount(1);
          } else {
            const primary = page.getByRole('navigation', { name: 'Workspace navigation', exact: true });
            await expect(primary.getByRole('link')).toHaveCount(6);
            if (width < 768) {
              const dimensions = await primary.evaluate((nav) => ({ used: nav.scrollWidth, available: nav.clientWidth }));
              expect(dimensions.used).toBeGreaterThanOrEqual(dimensions.available);
            }
          }
          if (screen === 'workspace') await expect(page.getByRole('navigation', { name: 'Workspace areas' }).getByRole('link')).toHaveCount(4);
          await page.screenshot({ path: `${screenshots}/${screen}-${theme}-${width}.jpg`, type: 'jpeg', quality: 62, fullPage: true, animations: 'disabled', caret: 'initial', style: 'nextjs-portal { display: none !important; }' });
        }
      }

      const reflow = await browser.newContext({ baseURL: 'http://127.0.0.1:13780', colorScheme: theme, reducedMotion: 'reduce', deviceScaleFactor: 2,
        viewport: { width: 720, height: 550 }, storageState: await context.storageState() });
      const zoom = await reflow.newPage();
      try {
        await zoom.goto(workspace);
        await fits(zoom);
        await expect(zoom.getByRole('navigation', { name: 'Workspace areas' }).getByRole('link', { name: 'Deliverables', exact: true })).toBeVisible();
        await zoom.screenshot({ path: `${screenshots}/workspace-${theme}-200-percent-reflow.jpg`, type: 'jpeg', quality: 62, fullPage: true, caret: 'initial', style: 'nextjs-portal { display: none !important; }' });
      } finally { await reflow.close(); }

      await page.goto('/');
      await dismissTour(page);
      const toggle = page.getByRole('button', { name: theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode' });
      await toggle.click();
      const other = theme === 'light' ? 'dark' : 'light';
      await expect(page.locator('html')).toHaveAttribute('data-theme', other);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', other);
      await dismissTour(page);
      await page.getByRole('link', { name: 'Skip to content' }).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();
    } finally { await context.close(); }
  }
});

test('workspace guide shows five steps, supports skipping, and can be replayed', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, 'member');
  await page.goto('/workspace/workspace-1');
  const start = page.getByRole('button', { name: 'Start workspace guide' });
  await start.focus();
  await page.keyboard.press('Enter');
  const guide = page.getByRole('dialog', { name: 'Confirm your assignment' });
  await expect(guide.getByText(/Research & Intelligence as member/)).toBeVisible();
  await expect(guide.getByRole('heading')).toBeFocused();
  await guide.getByRole('button', { name: 'Next' }).click();
  const openGuide = page.getByRole('dialog');
  await expect(openGuide.getByRole('heading')).toHaveText('Find your way around');
  await openGuide.getByRole('button', { name: 'Next' }).click();
  await expect(openGuide.getByText('Prepare inventory summary')).toBeVisible();
  await openGuide.getByRole('button', { name: 'Skip intro' }).click();
  await expect(openGuide).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Replay workspace guide' })).toBeFocused();

  await page.getByRole('button', { name: 'Replay workspace guide' }).click();
  for (let step = 1; step <= 4; step++) {
    await expect(openGuide.getByText(`Step ${step} of 5`)).toBeVisible();
    await openGuide.getByRole('button', { name: 'Next' }).click();
  }
  await expect(openGuide.getByText('Step 5 of 5')).toBeVisible();
  await openGuide.getByRole('button', { name: 'Done' }).click();
  await expect(openGuide).toHaveCount(0);
});
