import { NextResponse } from 'next/server';
import { getAnalysisExport } from '@/lib/search-analysis-store';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: {
  params: Promise<unknown>;
}) {
  const routeParams: unknown = await params;
  if (!routeParams || typeof routeParams !== 'object' || !('runId' in routeParams) || !('exportId' in routeParams)
    || typeof routeParams.runId !== 'string' || typeof routeParams.exportId !== 'string') {
    return new NextResponse('Export not found.', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  }
  const { runId, exportId } = routeParams;
  if (!/^[0-9a-f-]{36}$/i.test(runId) || !/^[0-9a-f-]{36}$/i.test(exportId)) {
    return new NextResponse('Export not found.', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  }
  const result = await getAnalysisExport(runId, exportId);
  if (!result.data) return new NextResponse('Export not found.', {
    status: result.error === 'Super Admin access is required.' ? 403 : 404,
    headers: { 'Cache-Control': 'private, no-store' },
  });

  const bytes = result.data.encoding === 'base64'
    ? Buffer.from(result.data.content, 'base64')
    : Buffer.from(result.data.content, 'utf8');
  if (bytes.length !== result.data.byte_size) {
    return new NextResponse('The saved export failed its integrity check.', {
      status: 500, headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  const filename = result.data.filename.replace(/[\r\n"\\]/g, '_');
  return new NextResponse(bytes, {
    headers: {
      'Content-Type': result.data.format,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
