import { createHash, randomUUID } from 'node:crypto';
import { sameOrigin } from '@/app/supabase-server';
import { workspaceFileAccess } from '@/lib/workspace-files-server';
import {
  createWorkspaceExport,
  WORKSPACE_EXPORT_FORMATS,
  type WorkspaceExportFormat,
} from '@/lib/workspace-export';

export const runtime = 'nodejs';

const BUCKET = 'nexops-workspace-files';
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_RECORDS = 1500;
const DATASETS = ['workspace', 'tasks', 'deliverables', 'files'] as const;
type Dataset = (typeof DATASETS)[number];

const TASK_FIELDS = ['id', 'title', 'description', 'status', 'status_revision', 'status_before_completion', 'due_at'];
const DELIVERABLE_FIELDS = ['id', 'title', 'body', 'status', 'created_at'];
const FILE_FIELDS = ['id', 'file_name', 'mime_type', 'size_bytes', 'sha256', 'created_at'];
const noStore = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (message: string, status: number) => Response.json({ error: message }, { status, headers: noStore });

export async function POST(request: Request, context: { params: Promise<{ workspace: string }> }) {
  if (!sameOrigin(request)) return fail('Cross-site export requests are unavailable.', 403);
  const { workspace } = await context.params;
  const access = await workspaceFileAccess(workspace);
  if ('error' in access) return access.error;

  let rawBody: string;
  try { rawBody = await request.text(); } catch { return fail('Choose a dataset and file format.', 400); }
  if (rawBody.length > 4096) return fail('Export request is too large.', 413);
  let payload: unknown;
  try { payload = JSON.parse(rawBody); } catch { payload = null; }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return fail('Choose a dataset and file format.', 400);
  }
  const selection = payload as { dataset?: unknown; format?: unknown };
  if (typeof selection.dataset !== 'string' || !DATASETS.includes(selection.dataset as Dataset)) {
    return fail('Choose a supported workspace dataset.', 422);
  }
  if (typeof selection.format !== 'string' ||
      !WORKSPACE_EXPORT_FORMATS.includes(selection.format as WorkspaceExportFormat)) {
    return fail('Choose a supported export format.', 422);
  }

  const dataset = selection.dataset as Dataset;
  const format = selection.format as WorkspaceExportFormat;
  const records: Array<Record<string, unknown>> = [];
  let fields: string[] = [];
  let totalRecords = 0;
  let truncated = false;

  if (dataset === 'tasks' || dataset === 'workspace') {
    const result = await access.supabase.from('tasks')
      .select('id,title,description,status,status_revision,status_before_completion,due_at', { count: 'exact' })
      .eq('workspace_id', workspace)
      .eq('assigned_to', access.userId)
      .order('due_at', { ascending: true }).order('id', { ascending: true })
      .limit(MAX_RECORDS);
    if (result.error) return fail('Workspace tasks could not be exported.', 503);
    const rows = result.data ?? [];
    records.push(...rows.map((row) => dataset === 'workspace' ? { record_type: 'task', ...row } : { ...row }));
    totalRecords += result.count ?? rows.length;
    truncated ||= (result.count ?? rows.length) > rows.length;
    fields = dataset === 'workspace' ? ['record_type', ...TASK_FIELDS] : [...TASK_FIELDS];
  }

  if (dataset === 'deliverables' || dataset === 'workspace') {
    const result = await access.supabase.from('deliverables')
      .select('id,title,body,status,created_at', { count: 'exact' })
      .eq('workspace_id', workspace)
      .order('created_at', { ascending: false }).order('id', { ascending: true })
      .limit(MAX_RECORDS);
    if (result.error) return fail('Workspace deliverables could not be exported.', 503);
    const rows = result.data ?? [];
    records.push(...rows.map((row) => dataset === 'workspace' ? { record_type: 'deliverable', ...row } : { ...row }));
    totalRecords += result.count ?? rows.length;
    truncated ||= (result.count ?? rows.length) > rows.length;
    fields = dataset === 'workspace' ? [...fields, ...DELIVERABLE_FIELDS] : [...DELIVERABLE_FIELDS];
  }

  if (dataset === 'files' || dataset === 'workspace') {
    const result = await access.supabase.from('workspace_files')
      .select('id,file_name,mime_type,size_bytes,sha256,created_at', { count: 'exact' })
      .eq('workspace_id', workspace)
      .order('created_at', { ascending: false })
      .limit(MAX_RECORDS);
    if (result.error) return fail('Workspace file index could not be exported.', 503);
    const rows = result.data ?? [];
    records.push(...rows.map((row) => dataset === 'workspace' ? { record_type: 'file', ...row } : { ...row }));
    totalRecords += result.count ?? rows.length;
    truncated ||= (result.count ?? rows.length) > rows.length;
    fields = dataset === 'workspace' ? [...fields, ...FILE_FIELDS] : [...FILE_FIELDS];
  }

  fields = [...new Set(fields)];\n\n  const generatedAt = new Date().toISOString();
  const exported = createWorkspaceExport({
    dataset, records, fields, generatedAt, totalRecords, truncated, format,
  });
  if (exported.bytes.byteLength < 1) return fail('The selected export is empty.', 422);
  if (exported.bytes.byteLength > MAX_BYTES) {
    return fail('This export exceeds the 20 MiB workspace file limit. Choose a smaller dataset or a different format.', 413);
  }

  const stamp = generatedAt.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const fileName = `nexops-${dataset}-export-${stamp}.${exported.extension}`;
  const objectPath = `${workspace}/${access.userId}/${randomUUID()}.${exported.extension}`;
  const sha256 = createHash('sha256').update(Buffer.from(exported.bytes)).digest('hex');
  const uploaded = await access.supabase.storage.from(BUCKET).upload(objectPath, exported.bytes, {
    contentType: exported.mimeType,
    cacheControl: '3600',
    upsert: false,
  });
  if (uploaded.error) return fail('The export could not be saved to private workspace storage.', 503);

  const saved = await access.supabase.from('workspace_files').insert({
    workspace_id: workspace,
    owner_id: access.userId,
    object_path: objectPath,
    file_name: fileName,
    mime_type: exported.mimeType,
    size_bytes: exported.bytes.byteLength,
    sha256,
  }).select('id,file_name,mime_type,size_bytes,sha256,created_at,owner_id').single();

  if (saved.error || !saved.data) {
    await access.supabase.storage.from(BUCKET).remove([objectPath]);
    return fail('The export metadata could not be saved. The uploaded object was rolled back.', 503);
  }

  return Response.json({
    file: saved.data,
    export: {
      dataset,
      format,
      record_count: records.length,
      total_records: totalRecords,
      truncated,
      generated_at: generatedAt,
    },
  }, { status: 201, headers: noStore });
}
