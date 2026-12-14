import { defineConfig } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:13780';
const target = new URL(baseURL);
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();
const isVercelDeployment = target.hostname.endsWith('.vercel.app');
const isRemoteTarget = target.hostname !== '127.0.0.1' && target.hostname !== 'localhost';

if (isVercelDeployment && !bypassSecret) {
  throw new Error('Set VERCEL_AUTOMATION_BYPASS_SECRET to run Playwright against a protected Vercel deployment.');
}

if (target.protocol !== 'https:' && target.hostname !== '127.0.0.1' && target.hostname !== 'localhost') {
  throw new Error('Remote Playwright targets must use HTTPS.');
}

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 90000,
  use: {
    baseURL,
    storageState: {
      cookies: [],
      origins: [{ origin: target.origin, localStorage: [{
        name: 'nexopsflow-progress-v1',
        value: JSON.stringify({ visits: 1, tourDone: true, openedWorkspace: false, checklistDismissed: false }),
      }] }],
    },
    ...(bypassSecret && isRemoteTarget ? { extraHTTPHeaders: {
      'x-vercel-protection-bypass': bypassSecret,
      'x-vercel-set-bypass-cookie': 'true',
    } } : {}),
    navigationTimeout: 15000,
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    launchOptions: process.env.NEXOPS_TEST_CHROMIUM ? { executablePath: process.env.NEXOPS_TEST_CHROMIUM } : {},
  },
});
