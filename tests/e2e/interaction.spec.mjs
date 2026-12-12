import { expect, test } from '@playwright/test';
import { signIn } from './session-fixture.mjs';

test('core interaction trace under 4× CPU slowdown', async ({ browser }, info) => {
  test.skip(process.env.NEXOPS_TRACE_INTERACTIONS !== '1', 'Run the production interaction profile explicitly.');
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:13780', viewport: { width: 390, height: 820 }, isMobile: true, hasTouch: true,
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
    await page.goto('/workspace/workspace-1', { waitUntil: 'networkidle' });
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
    await measure('workspace area', async () => {
      await page.getByRole('link', { name: 'My Tasks', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'My Tasks', exact: true })).toBeVisible();
      await expect(page.getByText('Prepare inventory summary')).toBeVisible();
    });
    const task = page.getByRole('listitem').filter({ hasText: 'Prepare inventory summary' });
    await measure('task status', async () => {
      await task.getByRole('button', { name: 'Mark complete' }).click();
      await expect(task.getByRole('status')).toHaveText('Task completed.');
    });
    await task.getByRole('button', { name: 'Reopen task' }).click();
    await expect(task.getByRole('status')).toHaveText('Task reopened.');
    await page.keyboard.press('Control+k');
    await measure('command search', async () => {
      await page.getByRole('searchbox', { name: 'Search commands' }).pressSequentially('know');
      await expect(page.getByRole('dialog').getByText('Knowledge Centre')).toBeVisible();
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
