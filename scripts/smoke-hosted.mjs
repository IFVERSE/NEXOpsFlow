import { randomUUID } from 'node:crypto';

const [vercelInput, renderInput] = process.argv.slice(2);
if (!vercelInput || !renderInput) {
  console.error('Usage: node scripts/smoke-hosted.mjs <vercel-url> <render-url>');
  process.exit(2);
}

const vercel = new URL(vercelInput);
const render = new URL(renderInput);
if (vercel.protocol !== 'https:' || render.protocol !== 'https:') {
  throw new Error('Use HTTPS URLs for both hosted services.');
}
const cookie = process.env.NEXOPS_SMOKE_COOKIE?.trim();
if (!cookie) throw new Error('Set NEXOPS_SMOKE_COOKIE to a verified member session cookie.');
const requestTimeoutMs = Number(process.env.NEXOPS_SMOKE_TIMEOUT_MS ?? '90000');
if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1000 || requestTimeoutMs > 180000) {
  throw new Error('NEXOPS_SMOKE_TIMEOUT_MS must be an integer from 1000 to 180000.');
}

async function checked(url, options, expected = 200) {
  let response;
  try {
    response = await fetch(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(requestTimeoutMs) });
  } catch (error) {
    const reason = error?.name === 'TimeoutError' || error?.name === 'AbortError'
      ? `timed out after ${requestTimeoutMs} ms`
      : `failed (${error?.name ?? 'network error'})`;
    throw new Error(`${url.origin}${url.pathname} ${reason}. Check the service wake-up/network path and retry.`,
      { cause: error });
  }
  if (response.status !== expected) {
    const body = (await response.text()).slice(0, 500);
    throw new Error(`${url.pathname} returned HTTP ${response.status}; expected ${expected}. Response: ${body}`);
  }
  return response;
}

console.log(`Checking Vercel frontend (request timeout ${requestTimeoutMs} ms)...`);
const page = await checked(new URL('/', vercel), { headers: { accept: 'text/html' } });
const html = await page.text();
if (!html.includes('<html')) throw new Error('Vercel response did not look like an HTML page.');
console.log('Vercel frontend: healthy');

console.log('Checking Render API health (free-tier wake-up may take a while)...');
await checked(new URL('/health', render), { headers: { accept: 'application/json' } });
console.log('Render API health: healthy');

const submissionId = process.env.NEXOPS_SMOKE_SUBMISSION_ID?.trim() || randomUUID();
if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(submissionId)) {
  throw new Error('NEXOPS_SMOKE_SUBMISSION_ID must be a UUID.');
}
console.log('Submitting the clearly labeled low-priority workflow request...');
const created = await checked(new URL('/api/v1/operations', vercel), {
  method: 'POST',
  headers: {
    accept: 'application/json',
    'content-type': 'application/json',
    cookie,
    origin: vercel.origin,
    referer: new URL('/', vercel).href,
    'sec-fetch-site': 'same-origin',
  },
  body: JSON.stringify({
    submissionId,
    title: `Hosted deployment smoke ${submissionId.slice(0, 8)}`,
    description: 'Verify the hosted request queue and worker deployment. Do not call external tools.',
    priority: 'low',
  }),
}, 202);
const operation = await created.json();
if (!operation?.id || !operation?.run?.id) throw new Error('Request was accepted but the expected queued run was not returned.');
console.log(`Supabase request created: ${operation.id}`);

const deadline = Date.now() + 5 * 60_000;
while (Date.now() < deadline) {
  await new Promise(resolve => setTimeout(resolve, 5000));
  const listResponse = await checked(new URL('/api/v1/operations', vercel), {
    headers: { accept: 'application/json', cookie },
  });
  const data = await listResponse.json();
  const current = data.requests?.find(item => item.id === operation.id);
  if (!current) throw new Error(`Request ${operation.id} disappeared from the authenticated organization list.`);
  if (['succeeded', 'failed'].includes(current.run?.status)) {
    console.log(`Render worker finished request: ${current.run.status}`);
    if (current.run.status !== 'succeeded') process.exitCode = 1;
    process.exit();
  }
}

throw new Error(`Request ${operation.id} remained queued/running after five minutes. Check Render worker logs and nexops.worker_health.`);
