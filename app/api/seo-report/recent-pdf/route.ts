import { loadExamticeSeoBrief } from '@/lib/examtice-seo-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const result = await loadExamticeSeoBrief();
  if (result.state !== 'ready') return new Response('Examtice Engineering reviewer access is required or the brief is unavailable.', { status: result.state === 'signed-out' ? 401 : result.state === 'denied' ? 403 : 404, headers: { 'Cache-Control': 'no-store' } });
  const encoded = result.brief.report_pdf;
  const bytes = encoded.startsWith('\\x') ? Buffer.from(encoded.slice(2), 'hex') : Buffer.from(encoded, 'base64');
  return new Response(new Uint8Array(bytes), { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="Examtice SEO Review and Implementation Summary - 2026-12-25.pdf"',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
