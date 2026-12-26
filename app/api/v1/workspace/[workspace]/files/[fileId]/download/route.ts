import { workspaceFileAccess } from '@/lib/workspace-files-server';

export const runtime = 'nodejs';

const BUCKET = 'nexops-workspace-files';
const noStore = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(_request: Request, context: {
  params: Promise<{ workspace: string; fileId: string }>;
}) {
  const { workspace, fileId } = await context.params;
  const access = await workspaceFileAccess(workspace);
  if ('error' in access) return access.error;
  const { data: file, error } = await access.supabase.from('workspace_files')
    .select('object_path,file_name,mime_type,size_bytes')
    .eq('workspace_id', workspace).eq('id', fileId).maybeSingle();
  if (error || !file) return Response.json({ error: 'File not found.' }, { status: 404, headers: noStore });

  const result = await access.supabase.storage.from(BUCKET).download(file.object_path);
  if (result.error || !result.data) {
    return Response.json({ error: 'Private file is temporarily unavailable.' }, { status: 503, headers: noStore });
  }
  const filename = encodeURIComponent(file.file_name);
  return new Response(result.data.stream(), {
    headers: {
      ...noStore,
      'Content-Type': file.mime_type,
      'Content-Length': String(file.size_bytes),
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
    },
  });
}
