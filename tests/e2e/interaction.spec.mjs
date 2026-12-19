import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { signIn } from './session-fixture.mjs';

test('keyboard shortcuts and native overlays support both mobile and desktop', async ({ browser }) => {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      baseURL: 'http://127.0.0.1:13780', viewport: { width, height: 820 },
      isMobile: width < 640, hasTouch: width < 640, colorScheme: width < 640 ? 'dark' : 'light', reducedMotion: 'reduce',
    });
    try {
      const page = await context.newPage();
      await signIn(page, 'member');
      await page.goto('/workspace/workspace-1?area=my-tasks');
      const filter = page.getByRole('button', { name: 'Filter by status' });
      await filter.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Filter by status' });
      await expect(dialog.getByRole('heading')).toBeFocused();
      for (let index = 0; index < 8; index++) await page.keyboard.press('Tab');
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(result.violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual([]);
      const transform = await dialog.getByRole('button', { name: 'Close' }).evaluate((button) => getComputedStyle(button).transitionDuration);
      expect(transform).toBe('0s');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(filter).toBeFocused();
      if (width < 640) {
        await filter.tap();
        const grip = await dialog.locator('.overlay-grip').boundingBox();
        expect(grip).not.toBeNull();
        const cdp = await context.newCDPSession(page);
        const x = Math.floor(grip.x + grip.width / 2);
        const y = Math.floor(grip.y + 10);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (const distance of [36, 72, 116]) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + distance }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect(dialog).toHaveCount(0);
        await expect(filter).toBeFocused();
      }

      await page.goto('/');
      const searchTrigger = width < 640
        ? page.getByRole('button', { name: 'Search pages and actions' })
        : page.getByRole('button', { name: /Search or jump to/ });
      await searchTrigger.click();
      const palette = page.getByRole('dialog', { name: 'Search' });
      await expect(palette).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(palette).toHaveCount(0);
      if (width < 640) {
        await page.getByRole('button', { name: 'Open navigation menu' }).click();
        const menu = page.getByRole('dialog', { name: 'Menu' });
        await expect(menu).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
      }
    } finally {
      await context.close();
    }
  }
});

test('primary routes have no serious or critical axe violations', async ({ page }) => {
  await signIn(page, 'member');
  for (const route of ['/', '/workspace', '/tasks', '/deliverables', '/performance', '/knowledge', '/#requests']) {
    await page.goto(route, { waitUntil: 'networkidle' });
    await page.getByRole('main').waitFor({ state: 'visible' });
    await page.waitForTimeout(100);
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')
      .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })), route).toEqual([]);
  }
});

test('core interaction trace under 4× CPU slowdown', async ({ browser }, info) => {
  test.skip(process.env.NEXOPS_TRACE_INTERACTIONS !== '1', 'Run the production interaction profile explicitly.');
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:13780', viewport: { width: 390, height: 820 }, isMobile: true, hasTouch: true,
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:13780', localStorage: [
      { name: 'nexopsflow-progress-v1', value: JSON.stringify({ visits: 1, tourDone: true, openedWorkspace: false, checklistDismissed: false }) },
    ] }] },
  });
  const metrics = {};
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const tasks = [];
      const events = [];
      const observe = (type, entries, options = {}) => new PerformanceObserver((list) =>
        entries.push(...list.getEntries().map(({ name, startTime, duration, interactionId }) =>
          ({ name, startTime, duration, interactionId })))).observe({ type, buffered: true, ...options });
      observe('longtask', tasks);
      observe('event', events, { durationThreshold: 16 });
      window.captureInteraction = (start) => ({
        tasks: tasks.filter((task) => task.startTime >= start),
        interactions: events.filter((event) => event.startTime >= start && event.interactionId),
      });
    });
    await signIn(page, 'member');
    await page.goto('/', { waitUntil: 'networkidle' });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    async function measure(name, action) {
      const start = await page.evaluate(() => performance.now());
      await action();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      metrics[name] = await page.evaluate((from) => window.captureInteraction(from), start);
    }
    const more = page.getByRole('button', { name: 'More' });
    await measure('drawer', async () => {
      await more.click();
      await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
    });
    await page.keyboard.press('Escape');
    await page.goto('/workspace/workspace-1?area=overview', { waitUntil: 'networkidle' });
    await measure('workspace area', async () => {
      await page.getByRole('link', { name: 'My Tasks', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'My Tasks', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Prepare inventory summary', exact: true })).toBeVisible();
    });
    const task = page.getByRole('listitem').filter({ hasText: 'Prepare inventory summary' });
    await measure('task status', async () => {
      await task.getByRole('button', { name: 'Mark complete' }).click();
      await expect(task.getByRole('status')).toHaveText('Task completed.');
    });
    await task.getByRole('button', { name: 'Reopen task' }).click();
    await expect(task.getByRole('status')).toHaveText('Task reopened.');
    await page.goto('/');
    await page.getByRole('button', { name: 'Search pages and actions' }).click();
    await measure('command search', async () => {
      const palette = page.getByRole('dialog', { name: 'Search' });
      await expect(palette).toBeVisible();
      await palette.locator('md-outlined-text-field').evaluate((field) => field.focus());
      await page.keyboard.type('know');
      await expect(palette.getByText('Knowledge Centre')).toBeVisible();
    });
    await info.attach('interaction-entry-timings', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
    const summary = Object.fromEntries(Object.entries(metrics).map(([name, { tasks, interactions }]) => [
      name, { longestTaskMs: Math.max(0, ...tasks.map((task) => task.duration)), longestEventMs: Math.max(0, ...interactions.map((event) => event.duration)) },
    ]));
    console.log('4× CPU interaction timings', JSON.stringify(summary));
    if (process.env.NEXOPS_ENFORCE_PERF === '1') {
      for (const [name, metric] of Object.entries(summary)) {
        expect(metric.longestTaskMs, name + ' main-thread task').toBeLessThanOrEqual(50);
        expect(metric.longestEventMs, name + ' input event').toBeLessThanOrEqual(200);
      }
    }
  } finally {
    await context.close();
  }
});
