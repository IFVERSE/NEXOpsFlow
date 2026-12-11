import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:13780';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 90000,
  use: {
    baseURL,
    navigationTimeout: 15000,
    actionTimeout: 10000,
    trace: 'retain-on-failure',
    launchOptions: process.env.NEXOPS_TEST_CHROMIUM ? { executablePath: process.env.NEXOPS_TEST_CHROMIUM } : {},
  },
});
