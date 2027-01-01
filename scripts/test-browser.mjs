import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const start = (args, env = {}, stdio = 'inherit') => {
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio, windowsHide: true });
  child.done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  return child;
};

async function ready(url, child) {
  for (let i = 0; i < 140; i++) {
    if (child.exitCode !== null) throw new Error('Test server exited before serving ' + url);
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) }).catch(() => null);
    if (response?.ok) return;
    await sleep(250);
  }
  throw new Error('Test server unavailable at ' + url);
}

const lab = process.argv.includes('--lab');
const production = lab || process.argv.includes('--production');
const remote = process.argv.includes('--remote');
if (remote) {
  if (!process.env.PLAYWRIGHT_BASE_URL) throw new Error('Set PLAYWRIGHT_BASE_URL to the remote deployment URL.');
  if (!process.env.VERCEL_AUTOMATION_BYPASS_SECRET) throw new Error('Set VERCEL_AUTOMATION_BYPASS_SECRET for protected Vercel deployments.');
  const args = process.argv.slice(2).filter((arg) => !['--remote', '--lab', '--production'].includes(arg));
  const tests = args.length ? args : ['tests/e2e/vercel-protected.spec.mjs'];
  process.exitCode = await start(['node_modules/@playwright/test/cli.js', 'test', ...tests]).done;
} else {
const env = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:18781',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fixture-public-key',
  NEXOPS_ORGANIZATION_ID: '10000000-0000-4000-8000-000000000001',
  NEXOPS_WORKER_URL: 'http://127.0.0.1:18781',
  NEXOPS_LOCAL_EXECUTION: '0',
  NEXOPS_TEST_REVIEW: '1',
};
const appURL = 'http://localhost:13780';
if (production) {
  const tokens = await start(['scripts/generate-design-tokens.mjs', '--check']).done;
  if (tokens) process.exit(tokens);
  const build = await start(['node_modules/next/dist/bin/next', 'build'], env).done;
  if (build) process.exit(build);
}
const next = start(['node_modules/next/dist/bin/next', production ? 'start' : 'dev', '--hostname', 'localhost', '--port', '13780'], env, ['ignore','ignore','inherit']);
const fixture = start(['tests/fixture-supabase.mjs'], env);
try {
  await Promise.all([
    ready('http://127.0.0.1:18781/__fixture/health', fixture),
    ready(appURL, next),
  ]);
  const args = process.argv.slice(2).filter((arg) => !['--lab', '--production', '--remote'].includes(arg));
  process.exitCode = await start(lab ? ['scripts/perf-lab.mjs', ...args] : ['node_modules/@playwright/test/cli.js', 'test', ...args]).done;
} finally {
  for (const child of [next, fixture]) {
    if (child.exitCode === null) child.kill();
    await child.done;
  }
}
}
