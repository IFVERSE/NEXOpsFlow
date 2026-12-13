'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import sitemap from '@/staging/examtice/app/sitemap';

type Draft = { live_content: string | null; draft: string; explanation: { review?: string } };
type Job = {
  id: string; task_type: string; target_url: string; status: string; logs: string;
  created_at: string; technical_files: Draft | Draft[] | null;
};

export default function Review({ jobs, tenant }: { jobs: Job[]; tenant?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const client = createClient();
    const refresh = () => router.refresh();
    const channel = client.channel('seo-review')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, refresh)
      .subscribe();
    const timer = setInterval(refresh, 30000);
    return () => {
      clearInterval(timer);
      void client.removeChannel(channel);
    };
  }, [router]);

  async function enqueue(form: FormData) {
    if (!tenant || pending) return;
    setPending(true);
    try {
      await createClient().from('jobs').insert({
        organization_id: tenant, task_type: form.get('task'),
      }).throwOnError();
      void fetch('https://nexopsflow-worker.fly.dev/health',{ mode: 'no-cors', credentials: 'omit' }).catch(() => undefined);
      setMessage('Queued for the Examtice worker.');
      router.refresh();
    } catch {
      setMessage('Submission not confirmed. Refresh before retrying.');
    } finally {
      setPending(false);
    }
  }

  async function approve(job: Job) {
    if (!window.confirm('Authorize GitHub publication of this exact ' + job.task_type + ' draft?')) return;
    setPending(true);
    try {
      await createClient().rpc('approve_seo', { job: job.id }).throwOnError();
      setMessage('Approval recorded. Publication requires a configured worker.');
    } catch {
      setMessage('Approval not confirmed. Check the latest status before retrying.');
    } finally {
      setPending(false);
      router.refresh();
    }
  }

  return <section className="key-page">
    <header className="key-heading"><h1>SEO review</h1>
      <button className="btn btn-outline" onClick={() => router.refresh()}>Refresh</button>
    </header>
    <p>{jobs.filter(job => job.status === 'awaiting_approval').length} awaiting review · {jobs.length} recent jobs</p>
    {tenant && <form action={enqueue} className="card key-form">
      <label>Examtice task <select name="task">
        <option value="audit">Audit configured routes</option>
        <option>robots.txt</option><option>sitemap.xml</option><option>llms.txt</option>
      </select></label>
      <button className="btn btn-outline" disabled={pending}>Queue task</button>
    </form>}
    <details className="card p-5">
      <summary>Examtice · {sitemap().length} staged URLs (not published)</summary>
      <p>Check that each URL returns 200, is indexable and has the intended canonical before publishing. This list is not a crawl result.</p>
      {sitemap().map(entry => <div key={entry.url}><a href={entry.url}>{entry.url}</a></div>)}
    </details>
    <p role="status">{message}</p>
    {!jobs.length && <p>No SEO jobs yet.</p>}
    {jobs.map(job => {
      const file = Array.isArray(job.technical_files) ? job.technical_files[0] : job.technical_files;
      return <article key={job.id} className="card p-5 min-w-0 space-y-3">
        <h2>{job.task_type} · {job.status.replaceAll('_', ' ')}</h2>
        <p>{job.target_url} · {new Date(job.created_at).toUTCString()}</p>
        <pre className="whitespace-pre-wrap break-all">{job.logs}</pre>
        {file && <>
          <p>{file.explanation.review}</p>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0"><h3>Live at capture</h3><pre className="max-h-96 overflow-auto">{file.live_content ?? 'Not found'}</pre></div>
            <div className="min-w-0"><h3>Proposed replacement</h3><pre className="max-h-96 overflow-auto">{file.draft}</pre></div>
          </div>
          {job.status === 'awaiting_approval' && <button className="btn btn-outline" disabled={pending}
            onClick={() => approve(job)}>Approve for GitHub</button>}
        </>}
      </article>;
    })}
  </section>;
}
