'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';

type Turn = { role: 'assistant' | 'visitor'; text: string; provider?: string; requires_auth?: boolean; quick_check?: unknown; request_draft?: string };
type Check = 'chat' | 'json' | 'url';

const welcome: Turn = {
  role: 'assistant',
  text: 'Hi, I’m the NEXOpsFlow Copilot. Ask what the platform can do, or get help shaping a workflow request. I can also validate JSON or URL syntax without running code or contacting a site.',
};

export function PublicCopilot() {
  const [turns, setTurns] = useState<Turn[]>([welcome]);
  const [message, setMessage] = useState('');
  const [check, setCheck] = useState<Check>('chat');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text || busy) return;
    setTurns((current) => [...current, { role: 'visitor', text }]);
    setMessage('');
    setBusy(true);
    setError('');
    try {
      const payload = check === 'chat'
        ? { message: text }
        : { message: `Run the ${check.toUpperCase()} syntax check.`, quick_check: check, check_input: text };
      const response = await fetch('/api/public/copilot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), cache: 'no-store', signal: AbortSignal.timeout(38_000),
      });
      const result = await response.json() as { reply?: string; provider?: string; requires_auth?: boolean; quick_check?: unknown; request_draft?: string; error?: string };
      if (!response.ok) throw new Error(result.error || 'Copilot is temporarily unavailable.');
      setTurns((current) => [...current, {
        role: 'assistant', text: result.reply || 'No response was returned.', provider: result.provider,
        requires_auth: result.requires_auth, quick_check: result.quick_check,
        request_draft: typeof result.request_draft === 'string' ? result.request_draft : undefined,
      }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Copilot is temporarily unavailable.');
    } finally {
      setBusy(false);
      setCheck('chat');
    }
  }

  return <section className="public-copilot" aria-labelledby="public-copilot-title">
    <div className="public-copilot-intro">
      <p className="public-copilot-eyebrow"><span aria-hidden="true" className="material-symbols-outlined">auto_awesome</span> PUBLIC COPILOT</p>
      <h1 id="public-copilot-title">Start with a clear next step.</h1>
      <p>Ask about NEXOpsFlow or shape a workflow request. Sign-in and workspace permissions are required before protected work can be submitted or run.</p>
      <Link href="/sign-in" className="public-copilot-signin">Open your workspace <span aria-hidden="true">→</span></Link>
    </div>
    <div className="public-copilot-chat" aria-label="NEXOpsFlow public Copilot chat">
      <div className="public-copilot-heading"><span className="material-symbols-outlined" aria-hidden="true">forum</span><div><strong>Ask NEXOpsFlow</strong><small>Public product help · no workspace data</small></div></div>
      <div className="public-copilot-thread" aria-live="polite" aria-relevant="additions text">
        {turns.map((turn, index) => <article className={`public-copilot-turn public-copilot-${turn.role}`} key={`${index}-${turn.role}`}>
          <p>{turn.text}</p>
          {turn.quick_check !== undefined && <pre className="public-copilot-result">{JSON.stringify(turn.quick_check, null, 2)}</pre>}
          {turn.requires_auth && <Link href="/sign-in" className="public-copilot-inline-link">Sign in to continue with a workspace request</Link>}
          {turn.request_draft && <button type="button" className="public-copilot-copy" onClick={async () => {
            try { await navigator.clipboard.writeText(turn.request_draft!); setCopied(true); }
            catch { setError('Could not copy the draft. Select and copy your message from the conversation.'); }
          }}>{copied ? 'Request draft copied' : 'Copy request draft'}</button>}
          {turn.provider === 'deterministic' && <small className="public-copilot-provider">Instant logic mode · available without AI credits</small>}
          {turn.provider === 'groq' && <small className="public-copilot-provider">Groq free-tier AI</small>}
        </article>)}
        {busy && <p className="public-copilot-wait" role="status">Copilot is preparing a response…</p>}
      </div>
      <form className="public-copilot-form" onSubmit={submit}>
        <label htmlFor="public-copilot-check">Mode</label>
        <select id="public-copilot-check" value={check} onChange={(event) => {
          const next = event.target.value as Check;
          setCheck(next);
          setMessage((current) => current.slice(0, next === 'chat' ? 1200 : 12000));
        }} disabled={busy}>
          <option value="chat">Ask Copilot</option>
          <option value="json">Validate and format JSON</option>
          <option value="url">Check URL syntax</option>
        </select>
        <label htmlFor="public-copilot-message">Your message</label>
        <textarea id="public-copilot-message" value={message} onChange={(event) => setMessage(event.target.value)}
          maxLength={check === 'chat' ? 1200 : 12000} rows={3} required disabled={busy}
          placeholder={check === 'json' ? '{ "example": true }' : check === 'url' ? 'https://example.com/page' : 'What can NEXOpsFlow help my team do?'} />
        <div className="public-copilot-submit-row"><small>Do not include passwords, API keys, or private customer data.</small>
          <button type="submit" disabled={busy || !message.trim()}>{busy ? 'Working…' : check === 'chat' ? 'Send' : 'Check'} <span aria-hidden="true">→</span></button>
        </div>
        {error && <p className="public-copilot-error" role="alert">{error}</p>}
      </form>
    </div>
  </section>;
}
