import { createHash, randomUUID } from 'node:crypto';
import { workspaceFileAccess } from '@/lib/workspace-files-server';
import { sameOrigin } from '@/app/supabase-server';

export const runtime = 'nodejs';

const BUCKET = 'nexops-workspace-files';
const MAX_BYTES = 20 * 1024 * 1024;
const TYPES: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json',
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript',
  mjs: 'text/javascript', cjs: 'text/javascript', ts: 'text/plain', tsx: 'text/plain',
  jsx: 'text/javascript', py: 'text/x-python', yml: 'text/plain', yaml: 'text/plain',
  xml: 'text/plain', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
  jpeg: 'image/jpeg', webp: 'image/webp', pdf: 'application/pdf', mp3: 'audio/mpeg',
  wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', zip: 'application/zip',
};

const noStore = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (message: string, status: number) => Response.json({ error: message }, { status, headers: noStore });
const safeName = (name: string) => Array.from(name.normalize('NFKC'))
  .filter((character) => {
    const code = character.charCodeAt(0);
    return character !== '/' && character !== '\\' && code >= 32 && !(code >= 127 && code <= 159);
  })
  .map((character) => /[^\p{L}\p{N}._ -]/u.test(character) ? '_' : character)
  .join('').trim().slice(0, 180) || 'upload';

export async function GET(_request: Request, context: { params: Promise<{ workspace: string }> }) {
  const { workspace } = await context.params;
  const access = await workspaceFileAccess(workspace);
  if ('error' in access) return access.error;
  const { data, error } = await access.supabase.from('workspace_files')
    .select('id,file_name,mime_type,size_bytes,sha256,created_at,owner_id')
    .eq('workspace_id', workspace).order('created_at', { ascending: false }).limit(100);
  if (error) return fail('Could not load workspace files.', 503);
  return Response.json({ files: data ?? [] }, { headers: noStore });
}

export async function POST(request: Request, context: { params: Promise<{ workspace: string }> }) {
  if (!sameOrigin(request)) return fail('Cross-site upload is unavailable.', 403);
  const { workspace } = await context.params;
  const access = await workspaceFileAccess(workspace);
  if ('error' in access) return access.error;
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_BYTES + 256 * 1024) return fail('File exceeds the 20 MiB workspace limit.', 413);

  let form: FormData;
  try { form = await request.formData(); }
  catch { return fail('Choose a valid file to upload.', 400); }
  const file = form.get('file');
  if (!(file instanceof File) || file.size < 1) return fail('Choose a non-empty file.', 400);
  if (file.size > MAX_BYTES) return fail('File exceeds the 20 MiB workspace limit.', 413);

  const originalName = safeName(file.name);
  const extension = originalName.includes('.') ? originalName.split('.').pop()!.toLowerCase() : '';
  const mimeType = TYPES[extension];
  if (!mimeType) return fail('This file type is not supported yet.', 415);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const objectPath = `${workspace}/${access.userId}/${randomUUID()}.${extension}`;
  const uploaded = await access.supabase.storage.from(BUCKET).upload(objectPath, bytes, {
    contentType: mimeType, cacheControl: '3600', upsert: false,
  });
  if (uploaded.error) return fail('Private file upload failed. Check the storage migration and try again.', 503);

  const saved = await access.supabase.from('workspace_files').insert({
    workspace_id: workspace, owner_id: access.userId, object_path: objectPath,
    file_name: originalName, mime_type: mimeType, size_bytes: file.size, sha256,
  }).select('id,file_name,mime_type,size_bytes,sha256,created_at,owner_id').single();

  if (saved.error || !saved.data) {
    await access.supabase.storage.from(BUCKET).remove([objectPath]);
    return fail('File metadata could not be saved. The uploaded object was rolled back.', 503);
  }
  return Response.json({ file: saved.data }, { status: 201, headers: noStore });
}
