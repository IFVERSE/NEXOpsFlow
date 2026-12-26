'use client';

import { useEffect, useRef, useState } from 'react';

const FRAME_SOURCE = `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
</head><body><script>
let activeWorker = null;
let activeTimer = null;
let activeUrl = null;
window.addEventListener('message', (event) => {
  if (event.source !== parent || event.data?.type !== 'run') return;
  if (activeTimer) clearTimeout(activeTimer);
  activeTimer = null;
  if (activeWorker) activeWorker.terminate();
  activeWorker = null;
  if (activeUrl) URL.revokeObjectURL(activeUrl);
  activeUrl = null;
  const workerSource = \`
    for (const key of ['fetch','XMLHttpRequest','WebSocket','EventSource','Worker','SharedWorker',
      'importScripts','indexedDB','caches','BroadcastChannel','WebTransport','RTCPeerConnection','webkitRTCPeerConnection']) {
      try { Object.defineProperty(self, key, { value: undefined, configurable: false }); } catch {}
    }
    self.onmessage = async (event) => {
      let failed = false;
      const stringify = (value) => {
        if (typeof value === 'string') return value;
        try { return JSON.stringify(value); } catch { return String(value); }
      };
      const output = (...values) => self.postMessage({ type: 'output', text: values.map(stringify).join(' ').slice(0, 20000) });
      const safeConsole = Object.freeze({ log: output, info: output, warn: (...v) => output('WARN:', ...v),
        error: (...v) => output('ERROR:', ...v), table: output });
      try {
        Object.defineProperty(self, 'console', { value: safeConsole, configurable: false });
        const result = await (new Function('console', 'print', '"use strict";' + String.fromCharCode(10) + event.data.code))(safeConsole, output);
        if (result !== undefined) output('Return value:', result);
      } catch (error) {
        failed = true;
        self.postMessage({ type: 'error', text: String(error && (error.stack || error.message) || error).slice(0, 20000) });
      } finally {
        self.postMessage({ type: 'complete', ok: !failed });
        self.close();
      }
    };
  \`;
  const blob = new Blob([workerSource], { type: 'text/javascript' });
  activeUrl = URL.createObjectURL(blob);
  const worker = new Worker(activeUrl);
  activeWorker = worker;
  activeTimer = setTimeout(() => {
    worker.terminate();
    activeWorker = null;
    activeTimer = null;
    if (activeUrl) URL.revokeObjectURL(activeUrl);
    activeUrl = null;
    parent.postMessage({ type: 'timeout' }, '*');
  }, 3000);
  worker.onmessage = (message) => {
    const type = message.data?.type;
    if (type === 'output' || type === 'error') parent.postMessage(message.data, '*');
    if (type === 'complete') {
      if (activeTimer) clearTimeout(activeTimer);
      activeTimer = null;
      activeWorker = null;
      if (activeUrl) URL.revokeObjectURL(activeUrl);
      activeUrl = null;
      parent.postMessage({ type: 'complete', ok: message.data.ok }, '*');
    }
  };
  worker.onerror = (error) => {
    if (activeTimer) clearTimeout(activeTimer);
    activeTimer = null;
    if (activeWorker) activeWorker.terminate();
    activeWorker = null;
    if (activeUrl) URL.revokeObjectURL(activeUrl);
    activeUrl = null;
    parent.postMessage({ type: 'error', text: error.message || 'Sandbox worker failed.' }, '*');
  };
  worker.onmessageerror = () => {
    if (activeTimer) clearTimeout(activeTimer);
    activeTimer = null;
    if (activeWorker) activeWorker.terminate();
    activeWorker = null;
    if (activeUrl) URL.revokeObjectURL(activeUrl);
    activeUrl = null;
    parent.postMessage({ type: 'error', text: 'Sandbox output could not be decoded.' }, '*');
  };
  worker.postMessage({ code: String(event.data.code || '').slice(0, 20000) });
});
</script></body></html>`;

export function WorkspaceSandbox() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [code, setCode] = useState('console.log("Hello from the NEXOps browser sandbox");');
  const [output, setOutput] = useState<string[]>([]);
  const [status, setStatus] = useState<'ready' | 'running' | 'done' | 'error'>('ready');
  const [frameReady, setFrameReady] = useState(false);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== 'null') return;
      const message = event.data as { type?: string; text?: string; ok?: boolean };
      if (message.type === 'output') {
        setOutput(current => [...current, (message.text || '').slice(0, 20000)].slice(-40));
      } else if (message.type === 'error') {
        setOutput(current => [...current, message.text || 'Execution failed.'].slice(-40));
        setStatus('error');
      } else if (message.type === 'complete') {
        setStatus(message.ok ? 'done' : 'error');
      } else if (message.type === 'timeout') {
        setOutput(current => [...current, 'Execution stopped after the 3-second time limit.'].slice(-40));
        setStatus('error');
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  function run() {
    if (!frameReady || status === 'running' || !code.trim()) return;
    setOutput([]);
    setStatus('running');
    frame.current?.contentWindow?.postMessage({ type: 'run', code }, '*');
  }

  return <section className="card workspace-state mt-5" aria-labelledby="workspace-sandbox-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs uppercase tracking-widest opacity-70">Safe execution preview</p>
        <h3 id="workspace-sandbox-title">JavaScript sandbox</h3>
        <p>Runs in an isolated browser Worker inside a sandboxed iframe. Network APIs are blocked and code is not executed on the Render production server.</p>
      </div>
      <button type="button" className="btn" onClick={run} disabled={!frameReady || status === 'running' || !code.trim()}>
        {status === 'running' ? 'Running…' : 'Run code'}
      </button>
    </div>
    <label className="mt-4 block">JavaScript
      <textarea value={code} onChange={event => setCode(event.target.value)} rows={8} maxLength={20000}
        spellCheck={false} className="mt-1 w-full font-mono text-sm" />
    </label>
    <p className="mt-2 text-sm opacity-70">Limits: 20,000 characters and 3 seconds. No Node.js, npm packages, Python, filesystem access or server-side builds.</p>
    <div className="mt-4 rounded-xl border p-3" aria-live="polite">
      <div className="flex items-center justify-between gap-3"><strong>Output</strong><span className="text-xs">{status}</span></div>
      {output.length ? <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-sm">{output.join('\n')}</pre>
        : <p className="mt-2 text-sm opacity-70">Run a snippet to see its output.</p>}
    </div>
    <iframe ref={frame} title="Isolated JavaScript execution sandbox" sandbox="allow-scripts"
      srcDoc={FRAME_SOURCE} onLoad={() => setFrameReady(true)}
      className="hidden" aria-hidden="true" />
  </section>;
}
