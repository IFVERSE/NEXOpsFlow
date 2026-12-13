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
const env = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:18781',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fixture-public-key',
  NEXOPS_ORGANIZATION_ID: '',
  NEXOPS_WORKER_URL: 'http://127.0.0.1:18781',
  NEXOPS_LOCAL_EXECUTION: '0',
};
if (production) {
  const tokens = await start(['scripts/generate-design-tokens.mjs', '--check']).done;
  if (tokens) process.exit(tokens);
  const build = await start(['node_modules/next/dist/bin/next', 'build'], env).done;
  if (build) process.exit(build);
}
const next = start(['node_modules/next/dist/bin/next', production ? 'start' : 'dev', '--hostname', '127.0.0.1', '--port', '13780'], env, ['ignore','ignore','inherit']);
const fixture = start(['tests/fixture-supabase.mjs']);
try {
  await Promise.all([
    ready('http://127.0.0.1:18781/__fixture/health', fixture),
    ready('http://127.0.0.1:13780', next),
  ]);
  const args = process.argv.slice(2).filter((arg) => arg !== '--lab' && arg !== '--production');
  process.exitCode = await start(lab ? ['scripts/perf-lab.mjs', ...args] : ['node_modules/@playwright/test/cli.js', 'test', ...args]).done;
} finally {
  for (const child of [next, fixture]) {
    if (child.exitCode === null) child.kill();
    await child.done;
  }
}
