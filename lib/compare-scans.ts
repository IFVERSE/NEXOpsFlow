export type ScanResult = {
  origin: string; pages_scanned: number; robots_txt_available: boolean; sitemap_found: boolean;
  response_time_ms: number | null;
  pages: { status: number; title: string; description: string; canonical: string; headings: string[]; structured_data_types: string[] }[];
  findings: { severity: string }[];
};
export type Row = { label: string; yours: string; theirs: string; behind: boolean; fix: string };

const share = (r: ScanResult, has: (p: ScanResult['pages'][number]) => boolean) => {
  const ok = r.pages.filter((p) => p.status === 200);
  return ok.length ? Math.round((100 * ok.filter(has).length) / ok.length) : null;
};

export function compareScans(a: ScanResult, b: ScanResult): Row[] {
  const rows: Row[] = [];
  const flag = (label: string, x: boolean, y: boolean, fix: string) =>
    rows.push({ label, yours: x ? 'Yes' : 'No', theirs: y ? 'Yes' : 'No', behind: !x && y, fix });
  const coverage = (label: string, has: Parameters<typeof share>[1], fix: string) => {
    const x = share(a, has), y = share(b, has);
    const text = (v: number | null) => (v === null ? 'Unavailable' : `${v}%`);
    rows.push({ label, yours: text(x), theirs: text(y), behind: x !== null && y !== null && x < y, fix });
  };
  flag('Sitemap found', a.sitemap_found, b.sitemap_found, 'Publish an XML sitemap and list it in robots.txt.');
  coverage('Pages with a title', (p) => !!p.title, 'Give every page a unique, descriptive title.');
  coverage('Pages with a meta description', (p) => !!p.description, 'Write a short description for each page.');
  coverage('Pages with an H1', (p) => p.headings.length > 0, 'Add one clear H1 to each page.');
  coverage('Pages with a canonical tag', (p) => !!p.canonical, 'Set the preferred URL on each page.');
  coverage('Pages with structured data', (p) => p.structured_data_types.length > 0, 'Add JSON-LD that matches the page content.');
  flag('robots.txt available', a.robots_txt_available, b.robots_txt_available, 'Publish a robots.txt file.');
  const x = a.response_time_ms, y = b.response_time_ms;
  rows.push({ label: 'Entry page response (single measurement)', yours: x === null ? 'Unavailable' : `${x} ms`,
    theirs: y === null ? 'Unavailable' : `${y} ms`, behind: x !== null && y !== null && x - y > 200 && x > y * 1.2,
    fix: 'Check server time and caching on the entry page.' });
  return rows;
}

export function toCsv(rows: Row[], a: string, b: string, aAt: string, bAt: string): string {
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  return [['Check', a, b, 'Suggested fix'], ['Scan time (UTC)', aAt, bAt, ''],
    ...rows.map((r) => [r.label, r.yours, r.theirs, r.behind ? r.fix : ''])]
    .map((line) => line.map(cell).join(',')).join('\r\n');
}
