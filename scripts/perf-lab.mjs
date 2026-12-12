import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const baseURL = 'http://127.0.0.1:13780';
const browser = await chromium.launch({ executablePath: process.env.NEXOPS_TEST_CHROMIUM });
const workspace = '/workspace/workspace-1';
const routes = ['/', '/workspace', ...['overview', 'my-tasks', 'tools', 'deliverables'].map((area) => `${workspace}?area=${area}`), '/#requests'];
const profiles = {
  mobile: { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 } },
};
const report = {};
const round = (value) => Math.round(value * 1000) / 1000;

try {
  const auth = await browser.newContext({ baseURL });
  const response = await auth.request.post('/api/v1/session', {
    form: { email: 'member@example.test', password: 'workspace-fixture' },
    headers: { origin: baseURL },
    maxRedirects: 0,
  });
  if (response.status() !== 303 || !response.headers().location?.endsWith('/#requests')) {
    throw new Error('Lab fixture sign-in failed: ' + response.status());
  }
  const storageState = await auth.storageState();
  await auth.close();
  for (const [profile, options] of Object.entries(profiles)) {
    report[profile] = {};
    for (const route of routes) {
      const context = await browser.newContext({ ...options, baseURL, storageState });
      try {
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        if (profile === 'mobile') {
          await cdp.send('Network.emulateNetworkConditions', {
            offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750,
          });
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        }
        await page.addInitScript(() => {
          const metrics = { lcp: null, cls: 0, longTasks: [] };
          window.labMetrics = metrics;
          let shifts = [];
          const observe = (type, callback) => {
            new PerformanceObserver((list) => list.getEntries().forEach(callback)).observe({ type, buffered: true });
          };
          observe('largest-contentful-paint', (entry) => { metrics.lcp = entry.startTime; });
          observe('layout-shift', (entry) => {
            if (entry.hadRecentInput) return;
            if (shifts.length && (entry.startTime - shifts.at(-1).startTime >= 1000 || entry.startTime - shifts[0].startTime >= 5000)) shifts = [];
            shifts.push(entry);
            metrics.cls = Math.max(metrics.cls, shifts.reduce((sum, shift) => sum + shift.value, 0));
          });
          observe('longtask', (entry) => metrics.longTasks.push(entry.duration));
        });
        const navigation = await page.goto(route, { waitUntil: 'networkidle' });
        if (!navigation?.ok()) throw new Error(`Navigation failed for ${route}: ${navigation?.status()}`);
        const expected = route === '/#requests' ? 'Request Centre' : route === '/workspace' ? 'My Workspace' : route === '/' ? /Good morning/ : 'Workspace 1';
        await page.getByRole('heading', { name: expected, level: 1 }).waitFor();
        await page.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
        report[profile][route] = await page.evaluate(() => {
          const scripts = performance.getEntriesByType('resource').filter((entry) =>
            entry.initiatorType === 'script' && new URL(entry.name).pathname.endsWith('.js'));
          return {
            lcpMs: window.labMetrics.lcp,
            cls: window.labMetrics.cls,
            longestInitialTaskMs: Math.max(0, ...window.labMetrics.longTasks),
            clientJsBytes: scripts.reduce((total, script) => total + script.decodedBodySize, 0),
            transferredJsBytes: scripts.reduce((total, script) => total + script.encodedBodySize, 0),
          };
        });
        report[profile][route].cls = round(report[profile][route].cls);
        console.log(profile, route, report[profile][route]);
      } finally {
        await context.close();
      }
    }
  }
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/perf-lab.json', JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser.close();
}
