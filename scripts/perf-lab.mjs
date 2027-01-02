import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const baseURL = 'http://localhost:13780';
const browser = await chromium.launch({ executablePath: process.env.NEXOPS_TEST_CHROMIUM });
const workspace = '/workspace/workspace-1';
const routes = new Map([
  ['/', /Good (morning|afternoon|evening)/], ['/workspace/workspace-1?area=overview', 'Research & Intelligence'],
  ...['overview', 'my-tasks', 'tools', 'deliverables'].map((area) => [`${workspace}?area=${area}`, 'Research & Intelligence']),
  ['/#requests', 'Tasks & Workflow'],
  ['/tasks', /Tasks/], ['/deliverables', 'Deliverables'], ['/performance', /Performance|Insights/], ['/knowledge', 'Knowledge Centre'],
]);
const profiles = {
  mobile: { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 } },
};
const report = {};
const round = (value) => Math.round(value * 1000) / 1000;
const jsBaseline = {
  mobile: [604032, 604949, 610608, 610608, 610608, 610608, 608775],
  desktop: [604529, 604949, 610608, 610608, 610608, 610608, 609272],
};

async function measurePrefetchedShell() {
  const context = await browser.newContext({ ...profiles.desktop, baseURL });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => window.localStorage.setItem('nexopsflow-progress-v1', JSON.stringify({
      visits: 1, tourDone: true, openedWorkspace: false, checklistDismissed: false,
    })));
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill('member@example.test');
    await page.getByLabel('Password').fill('workspace-fixture');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('heading', { name: 'Tasks & Workflow', exact: true }).waitFor({ timeout: 20000 });
    await page.goto('/', { waitUntil: 'load' });
    // Wait for the shell's client effects and Material core registration before
    // measuring the client-side hash route transition.
    await page.evaluate(() => window.customElements.whenDefined('md-icon'));
    // Measure inside the page so Playwright transport and polling latency do
    // not inflate the navigation metric. Wait for real Knowledge content and
    // include the next two paint frames.
    const shellPaintMs = await page.evaluate(async () => {
      const link = document.querySelector('a[href="#knowledge"]');
      if (!link) throw new Error('Knowledge Centre navigation link was not found.');
      const start = performance.now();
      const timings = { clickDispatchMs: 0, contentReadyMs: 0, paintMs: 0 };
      await new Promise((resolve, reject) => {
        let timeout;
        const observer = new MutationObserver(() => {
          if (window.location.hash === '#knowledge' && document.querySelector('#philosophy')) {
            timings.contentReadyMs = performance.now() - start;
            observer.disconnect();
            window.clearTimeout(timeout);
            resolve();
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        timeout = window.setTimeout(() => { observer.disconnect(); reject(new Error('Knowledge Centre content did not render.')); }, 10000);
        const clickStart = performance.now();
        link.click();
        timings.clickDispatchMs = performance.now() - clickStart;
      });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      timings.paintMs = performance.now() - start;
      return Object.fromEntries(Object.entries(timings).map(([key, value]) => [key, Math.round(value)]));
    });
    return { clientNavigation: true, ...shellPaintMs, shellPaintMs: shellPaintMs.paintMs };
  } finally {
    await context.close();
  }
}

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
  if (process.argv.includes('--shell-only')) {
    const knowledgeNavigation = await measurePrefetchedShell(storageState);
    console.log('Knowledge Centre client navigation', knowledgeNavigation);
    await mkdir('test-results', { recursive: true });
    await writeFile('test-results/perf-shell.json', JSON.stringify(knowledgeNavigation, null, 2) + '\n');
  } else {
    for (const [profile, options] of Object.entries(profiles)) {
      report[profile] = {};
      for (const [route, heading] of routes) {
        const context = await browser.newContext({ ...options, baseURL, storageState });
        try {
          const page = await context.newPage();
          await page.addInitScript(() => window.localStorage.setItem('nexopsflow-progress-v1', JSON.stringify({
            visits: 1, tourDone: true, openedWorkspace: false, checklistDismissed: false,
          })));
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
            const metrics = { lcp: null, lcpElement: null, cls: 0, longTasks: [], layoutShifts: [] };
            window.labMetrics = metrics;
            let shifts = [];
            const observe = (type, callback) => {
              new PerformanceObserver((list) => list.getEntries().forEach(callback)).observe({ type, buffered: true });
            };
            observe('largest-contentful-paint', (entry) => {
              metrics.lcp = entry.startTime;
              const node = entry.element;
              metrics.lcpElement = node && node.nodeType === 1 ? { tag: node.tagName.toLowerCase(), id: node.id || null, className: typeof node.className === 'string' ? node.className : node.getAttribute('class'), text: node.textContent?.trim().slice(0, 100) || null } : null;
            });
            observe('layout-shift', (entry) => {
              if (entry.hadRecentInput) return;
              metrics.layoutShifts.push({
                startTime: Math.round(entry.startTime * 100) / 100,
                value: Math.round(entry.value * 10000) / 10000,
                sources: (entry.sources ?? []).slice(0, 5).map(({ node }) => node && node.nodeType === 1 ? {
                  tag: node.tagName.toLowerCase(),
                  id: node.id || null,
                  className: typeof node.className === 'string' ? node.className : node.getAttribute('class'),
                  text: node.textContent?.trim().slice(0, 80) || null,
                  previousY: Math.round(entry.sources.find((source) => source.node === node)?.previousRect?.y ?? 0),
                  currentY: Math.round(entry.sources.find((source) => source.node === node)?.currentRect?.y ?? 0),
                } : null),
              });
              if (shifts.length && (entry.startTime - shifts.at(-1).startTime >= 1000 || entry.startTime - shifts[0].startTime >= 5000)) shifts = [];
              shifts.push(entry);
              metrics.cls = Math.max(metrics.cls, shifts.reduce((sum, shift) => sum + shift.value, 0));
            });
            observe('longtask', (entry) => metrics.longTasks.push(entry.duration));
          });
          const navigation = await page.goto(route, { waitUntil: 'networkidle' });
          if (!navigation?.ok()) throw new Error(`Navigation failed for ${route}: ${navigation?.status()}`);
          await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
          await page.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
          report[profile][route] = await page.evaluate(() => {
            const scripts = performance.getEntriesByType('resource').filter((entry) =>
              entry.initiatorType === 'script' && new URL(entry.name).pathname.endsWith('.js'));
            return {
              lcpMs: window.labMetrics.lcp,
              lcpElement: window.labMetrics.lcpElement,
              cls: window.labMetrics.cls,
              layoutShifts: window.labMetrics.layoutShifts,
              longestInitialTaskMs: Math.max(0, ...window.labMetrics.longTasks),
              clientJsBytes: scripts.reduce((total, script) => total + script.decodedBodySize, 0),
              transferredJsBytes: scripts.reduce((total, script) => total + script.encodedBodySize, 0),
              largestJsChunks: scripts.map((script) => ({
                name: new URL(script.name).pathname.split('/').at(-1), decodedBytes: script.decodedBodySize,
              })).sort((a, b) => b.decodedBytes - a.decodedBytes).slice(0, 20),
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
    const knowledgeNavigation = await measurePrefetchedShell(storageState);
    console.log('Knowledge Centre client navigation', knowledgeNavigation);
    await writeFile('test-results/perf-lab.json', JSON.stringify({ ...report, knowledgeNavigation }, null, 2) + '\n');
    const failures = [];
    if (knowledgeNavigation.shellPaintMs === null || knowledgeNavigation.shellPaintMs >= 100) {
      failures.push(`Knowledge Centre client navigation: ${knowledgeNavigation.shellPaintMs ?? 'navigation unobserved'}`);
    }
    for (const [profile, samples] of Object.entries(report)) {
      for (const [index, [route, sample]] of Object.entries(samples).entries()) {
        const { lcpMs, cls, clientJsBytes } = sample;
        if (lcpMs === null || lcpMs > 2500) failures.push(`${profile} ${route}: LCP ${lcpMs} ms`);
        if (cls > .02) failures.push(`${profile} ${route}: CLS ${cls}`);
        const limit = jsBaseline[profile][index] ?? Math.max(...jsBaseline[profile]);
        if (clientJsBytes > limit) failures.push(`${profile} ${route}: decoded JS ${clientJsBytes} > ${limit} bytes`);
      }
    }
    if (failures.length) {
      console.warn('Lab budgets exceeded:\n' + failures.join('\n'));
      if (process.argv.includes('--check')) process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
