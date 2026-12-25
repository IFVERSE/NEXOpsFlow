'use client';

import { useState, useTransition } from 'react';
import { startExamticeLcpAudit } from './actions';

export function LcpAuditAction() {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState('');
  const [href, setHref] = useState('');
  return <form className="seo-report-audit-action" action={(form) => start(async () => {
    setMessage(''); setHref('');
    const result = await startExamticeLcpAudit(form);
    if ('error' in result) {
      setMessage(result.error ?? 'The audit request was not accepted.');
      if ('verificationHref' in result && result.verificationHref) setHref(result.verificationHref);
    }
    else { setMessage(`Audit queued: ${result.runId}`); setHref(result.href); }
  })}>
    <label><input type="checkbox" name="authorized" value="yes" required /> I confirm I own or am authorized to crawl Examtice. This audit will read public pages; it will not publish changes.</label>
    <button className="btn" disabled={pending}>{pending ? 'Queueing audit…' : 'Queue Examtice LCP and SEO audit'}</button>
    {message && <p role={href ? 'status' : 'alert'}>{message}{href && <> · <a href={href}>{href.includes('/workspace/websites') ? 'Open Examtice site verification' : 'Open recorded workflow'}</a></>}</p>}
  </form>;
}
