'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';

type WorkspaceFile = {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  owner_id: string;
};

const formatBytes = (size: number) => size < 1024 ? `${size} B`
  : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB`
  : `${(size / (1024 * 1024)).toFixed(1)} MB`;

export function WorkspaceFiles({ workspace, userId, role }: { workspace: string; userId: string; role: string }) {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const endpoint = `/api/v1/workspace/${encodeURIComponent(workspace)}/files`;
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Files could not be loaded.');
      setFiles(Array.isArray(body.files) ? body.files : []);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Files could not be loaded.');
    } finally { setLoading(false); }
  }, [endpoint]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const input = form.elements.namedItem('file');
    if (!(input instanceof HTMLInputElement) || !input.files?.[0]) {
      setError('Choose a file first.'); return;
    }
    const data = new FormData();
    data.set('file', input.files[0]);
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(endpoint, { method: 'POST', body: data });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Upload failed.');
      form.reset();
      setNotice('File saved to private workspace storage.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Upload failed.');
    } finally { setBusy(false); }
  }

  async function remove(file: WorkspaceFile) {
    if (busy || !window.confirm(`Delete "${file.file_name}" from this workspace?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(file.id)}`, { method: 'DELETE' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Delete failed.');
      setNotice('File deleted.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Delete failed.');
    } finally { setBusy(false); }
  }

  return <section className="card workspace-state mt-5" aria-labelledby="workspace-files-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs uppercase tracking-widest opacity-70">Private storage</p>
        <h3 id="workspace-files-title">Workspace files</h3>
        <p>Files are private to this workspace. Upload limit: 20 MiB per file. The free storage quota is shared by the Supabase project.</p>
      </div>
      <button type="button" className="btn btn-outline" onClick={() => void refresh()} disabled={loading || busy}>Refresh</button>
    </div>
    <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={upload}>
      <label className="min-w-0 flex-1">Upload a file
        <input name="file" type="file" required
          accept=".txt,.md,.csv,.json,.html,.htm,.css,.js,.mjs,.cjs,.ts,.tsx,.jsx,.py,.yml,.yaml,.xml,.svg,.png,.jpg,.jpeg,.webp,.pdf,.mp3,.wav,.mp4,.webm,.zip"
          className="mt-1 block w-full" />
      </label>
      <button className="btn" disabled={busy}>{busy ? 'Working…' : 'Upload privately'}</button>
    </form>
    {error && <p className="mt-3" role="alert">{error}</p>}
    {notice && <p className="mt-3" role="status">{notice}</p>}
    {loading ? <p className="mt-4">Loading files…</p> : files.length ? <ul className="workspace-records mt-4">
      {files.map(file => <li key={file.id} className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <strong className="break-all">{file.file_name}</strong>
          <p className="text-sm opacity-70">{formatBytes(file.size_bytes)} · {file.mime_type} · {new Date(file.created_at).toLocaleString()}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-outline" href={`${endpoint}/${encodeURIComponent(file.id)}/download`}>Download</a>
          {(file.owner_id === userId || role === 'admin') && <button className="btn btn-outline" type="button" disabled={busy} onClick={() => void remove(file)}>Delete</button>}
        </div>
      </li>)}
    </ul> : <p className="mt-4">No files have been uploaded to this workspace yet.</p>}
  </section>;
}
