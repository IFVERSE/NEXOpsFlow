import { workspaceFileAccess } from '@/lib/workspace-files-server';
import { sameOrigin } from '@/app/supabase-server';

export const runtime = 'nodejs';

const BUCKET = 'nexops-workspace-files';
const noStore = { 'Cache-Control': 'private, no-store' };

export async function DELETE(request: Request, context: {
  params: Promise<{ workspace: string; fileId: string }>;
}) {
  if (!sameOrigin(request)) return Response.json({ error: 'Cross-site deletion is unavailable.' }, { status: 403, headers: noStore });
  const { workspace, fileId } = await context.params;
  const access = await workspaceFileAccess(workspace);
  if ('error' in access) return access.error;
  const { data: file, error } = await access.supabase.from('workspace_files')
    .select('id,object_path,owner_id').eq('workspace_id', workspace).eq('id', fileId).maybeSingle();
  if (error || !file) return Response.json({ error: 'File not found.' }, { status: 404, headers: noStore });
  if (file.owner_id !== access.userId && access.role !== 'admin') {
    return Response.json({ error: 'Only the uploader or a workspace administrator can delete this file.' },
      { status: 403, headers: noStore });
  }

  const removed = await access.supabase.storage.from(BUCKET).remove([file.object_path]);
  if (removed.error) return Response.json({ error: 'File could not be removed from private storage.' },
    { status: 503, headers: noStore });
  const deleted = await access.supabase.from('workspace_files').delete()
    .eq('workspace_id', workspace).eq('id', fileId);
  if (deleted.error) return Response.json({ error: 'Object removed, but its metadata needs administrator cleanup.' },
    { status: 503, headers: noStore });
  return Response.json({ ok: true }, { headers: noStore });
}
