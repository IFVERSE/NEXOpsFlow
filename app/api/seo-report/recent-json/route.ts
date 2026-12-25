import { loadExamticeSeoBrief } from '@/lib/examtice-seo-access';

export const dynamic = 'force-dynamic';

export async function GET() {
  const result = await loadExamticeSeoBrief();
  if (result.state !== 'ready') return Response.json({ error: 'Examtice Engineering reviewer access is required or the brief is unavailable.' }, { status: result.state === 'signed-out' ? 401 : result.state === 'denied' ? 403 : 404, headers: { 'Cache-Control': 'no-store' } });
  return Response.json(result.brief.report, { headers: { 'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment; filename="examtice-seo-update-2026-12-25.json"' } });
}
