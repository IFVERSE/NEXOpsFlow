import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const file = path.join(process.cwd(), 'reports', 'Examtice SEO Ranking & Growth Report.pdf');
    const pdf = await readFile(file);
    return new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="Examtice SEO Ranking and Growth Report.pdf"',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('The report PDF is not available. Regenerate it from the current export.', { status: 404 });
  }
}
