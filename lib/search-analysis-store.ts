import 'server-only';

import { canReviewSeo, platformSession } from '@/lib/platform-access';

export type AnalysisExportSummary = {
  id: string;
  format: 'text/csv' | 'application/zip';
  filename: string;
  byte_size: number;
};

export type AnalysisHistoryItem = {
  id: string;
  target_url: string;
  status: 'running' | 'succeeded' | 'failed';
  analyzer_version: string;
  error: string | null;
  created_at: string;
  finished_at: string | null;
  exports: AnalysisExportSummary[];
};

export type NewAnalysisExport = {
  run_id: string;
  format: 'text/csv' | 'application/zip';
  encoding: 'utf-8' | 'base64';
  filename: string;
  content: string;
  sha256: string;
  byte_size: number;
};

async function authorizedClient() {
  if (!await canReviewSeo()) return null;
  const session = await platformSession();
  return session.state === 'ready' ? session : null;
}

export function safeExportFilename(value: string): string {
  const basename = value.split(/[\\/]/).pop() ?? '';
  const normalized = basename.normalize('NFKC').replace(/["<>:|?*]/g, '_').split('').map((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127 ? '_' : character;
  }).join('').trim();
  return (normalized || 'search-console-export').slice(0, 180);
}

export async function createAnalysisRun(targetUrl: string, analyzerVersion: string) {
  const session = await authorizedClient();
  if (!session) return { id: null, error: 'Super Admin access is required.' };
  const { data, error } = await session.supabase.from('analysis_runs').insert({
    owner_id: session.userId,
    target_url: targetUrl,
    status: 'running',
    analyzer_version: analyzerVersion,
  }).select('id').single();
  return error || !data?.id
    ? { id: null, error: 'Analysis history is unavailable. The export was not processed.' }
    : { id: data.id as string, error: null };
}

export async function saveAnalysisExport(exportData: NewAnalysisExport) {
  const session = await authorizedClient();
  if (!session) return { id: null, error: 'Super Admin access is required.' };
  const { data, error } = await session.supabase.from('analysis_exports').upsert(exportData, {
    onConflict: 'run_id,format,sha256', ignoreDuplicates: true,
  }).select('id').maybeSingle();
  if (error) return { id: null, error: 'The uploaded export could not be saved.' };
  if (data?.id) return { id: data.id as string, error: null };
  const existing = await session.supabase.from('analysis_exports').select('id')
    .eq('run_id', exportData.run_id).eq('format', exportData.format).eq('sha256', exportData.sha256).maybeSingle();
  return existing.error || !existing.data?.id
    ? { id: null, error: 'The uploaded export could not be confirmed in history.' }
    : { id: existing.data.id as string, error: null };
}

export async function completeAnalysisRun(runId: string, summary: unknown) {
  const session = await authorizedClient();
  if (!session) return { error: 'Super Admin access is required.' };
  const { data, error } = await session.supabase.from('analysis_runs').update({
    status: 'succeeded', summary, error: null, finished_at: new Date().toISOString(),
  }).eq('id', runId).eq('owner_id', session.userId).eq('status', 'running').select('id').maybeSingle();
  return error || !data?.id ? { error: 'The completed analysis could not be saved to history.' } : { error: null };
}

export async function failAnalysisRun(runId: string, message: string) {
  const session = await authorizedClient();
  if (!session) return { error: 'Super Admin access is required.' };
  const { data, error } = await session.supabase.from('analysis_runs').update({
    status: 'failed', error: message.slice(0, 1000), finished_at: new Date().toISOString(),
  }).eq('id', runId).eq('owner_id', session.userId).eq('status', 'running').select('id').maybeSingle();
  return error || !data?.id ? { error: 'The failed analysis status could not be saved.' } : { error: null };
}

export async function listAnalysisHistory(): Promise<{ data: AnalysisHistoryItem[]; error: string | null }> {
  const session = await authorizedClient();
  if (!session) return { data: [], error: 'Super Admin access is required.' };
  const { data: runs, error } = await session.supabase.from('analysis_runs')
    .select('id,target_url,status,analyzer_version,error,created_at,finished_at')
    .eq('owner_id', session.userId).order('created_at', { ascending: false }).limit(30);
  if (error) return { data: [], error: 'Analysis history could not be loaded.' };
  if (!runs?.length) return { data: [], error: null };
  const ids = runs.map((run: { id: string }) => run.id);
  const { data: exports, error: exportsError } = await session.supabase.from('analysis_exports')
    .select('id,run_id,format,filename,byte_size').in('run_id', ids).order('created_at', { ascending: true });
  if (exportsError) return { data: [], error: 'Analysis history could not be loaded.' };
  const byRun = new Map<string, AnalysisExportSummary[]>();
  for (const item of exports ?? []) {
    const list = byRun.get(item.run_id) ?? [];
    list.push({ id: item.id, format: item.format, filename: item.filename, byte_size: item.byte_size });
    byRun.set(item.run_id, list);
  }
  return {
    data: runs.map((run: Omit<AnalysisHistoryItem, 'exports'>) => ({ ...run, exports: byRun.get(run.id) ?? [] })),
    error: null,
  };
}

export async function getAnalysisExport(runId: string, exportId: string) {
  const session = await authorizedClient();
  if (!session) return { data: null, error: 'Super Admin access is required.' };
  const { data, error } = await session.supabase.from('analysis_exports')
    .select('format,encoding,filename,content,byte_size')
    .eq('id', exportId).eq('run_id', runId).maybeSingle();
  if (error || !data) return { data: null, error: 'The requested export was not found.' };
  return { data, error: null };
}
