import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from '@playwright/test';

const folder = await mkdtemp(join(tmpdir(), 'nexopsflow-smoke-'));
const database = join(folder, 'execution.sqlite3');
const pythonPort = 18782;
const nextPort = 13782;
const start = (file, args, env) => spawn(file, args, { env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: true });
async function ready(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (response?.ok) return;
    await sleep(300);
  }
  throw new Error('Service did not start at ' + url);
}

const python = start(process.env.NEXOPS_TEST_PYTHON || 'python', ['-m','backend.server'],
  { NEXOPS_DEV_PORT: String(pythonPort), NEXOPS_DEV_DB: database });
const app = start(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port',String(nextPort)],
  { NEXOPS_LOCAL_EXECUTION:'1', NEXOPS_DEV_PORT:String(pythonPort) });
for (const child of [python, app]) child.on('error', (error) => console.error(error.message));
try {
  await ready(`http://127.0.0.1:${pythonPort}/v1/operations`);
  const endpoint = `http://127.0.0.1:${nextPort}/api/v1/operations`;
  await ready(endpoint);
  const payload = { submissionId: crypto.randomUUID(), title:'Inventory check', description:'Count equipment.', priority:'normal' };
  const submit = () => fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const response = await submit();
  assert.equal(response.status,201);
  const request = await response.json();
  assert.deepEqual(request.run.steps.map(({status})=>status),['succeeded','succeeded']);
  assert.match(request.deliverable.content,/Count equipment\./);
  const replay = await submit();
  assert.equal(replay.status,200);
  assert.equal((await replay.json()).id, request.id);
  const { source, requests } = await fetch(endpoint).then((result)=>result.json());
  assert.equal(source,'local_execution');
  assert.ok(requests.some(({id})=>id===request.id));
  const browser = await chromium.launch({ executablePath: process.env.NEXOPS_TEST_CHROMIUM });
  try {
    const context = await browser.newContext({ storageState: {
      cookies: [],
      origins: [{ origin: `http://127.0.0.1:${nextPort}`, localStorage: [{
        name: 'nexopsflow-progress-v1',
        value: JSON.stringify({ visits: 1, tourDone: true, openedWorkspace: false, checklistDismissed: false }),
      }] }],
    } });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${nextPort}/#requests`);
    await page.getByRole('textbox', { name: 'Request title', exact: true }).fill('Browser execution check');
    await page.getByRole('textbox', { name: 'What do you need?', exact: true }).fill('Confirm the inventory count.');
    await page.getByRole('button', { name: 'Submit and generate brief' }).click();
    await page.locator('.request-brief').waitFor({ state: 'visible' });
    assert.match(await page.locator('.request-brief').textContent(), /Confirm the inventory count\./);
    const gallery = await page.goto(`http://127.0.0.1:${nextPort}/dev/responsive`);
    assert.equal(gallery.status(), 200);
    assert.deepEqual(await page.locator('.responsive-sample > h2').allTextContents(),
      ['280 px', '360 px', '768 px', '1024 px', '1440 px']);
  } finally {
    await browser.close();
  }
  console.log('Local Request Centre passed through the browser, Next.js and the Python executor. The development gallery loaded at all configured widths.');
} finally {
  for (const child of [app,python]) {
    if (child.exitCode === null && child.pid) {
      const exit = new Promise((resolve)=>child.once('exit',resolve));
      child.kill();
      await exit;
    }
  }
  await unlink(database).catch(()=>undefined);
  await rmdir(folder).catch(()=>undefined);
}
