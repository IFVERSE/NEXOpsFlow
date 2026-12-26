import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareScans, toCsv } from '../lib/compare-scans.ts';

const page = { status: 200, title: 't', description: 'd', canonical: 'c', headings: ['h'], structured_data_types: ['x'] };
const site = (extra) => ({ origin: 'https://a.com', pages_scanned: 1, robots_txt_available: true, sitemap_found: true,
  response_time_ms: 300, pages: [page], findings: [], ...extra });

test('flags only checks where the first site trails', () => {
  const rows = compareScans(site({ sitemap_found: false, response_time_ms: 900 }), site());
  assert.deepEqual(rows.filter((r) => r.behind).map((r) => r.label), ['Sitemap found', 'Entry page response (single measurement)']);
});

test('missing data is unavailable, not a loss', () => {
  const rows = compareScans(site({ pages: [], response_time_ms: null }), site());
  assert.equal(rows.some((r) => r.behind), false);
});

test('CSV neutralises spreadsheet formulas', () => {
  assert.match(toCsv([], '=cmd', 'b', '2026-12-26T01:00:00Z', '2026-12-26T01:01:00Z'), /"'=cmd"/);
  assert.match(toCsv([], 'a', 'b', '2026-12-26T01:00:00Z', '2026-12-26T01:01:00Z'), /Scan time \(UTC\)/);
});
