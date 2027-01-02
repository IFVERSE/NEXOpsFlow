import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { createWorkspaceExport, WORKSPACE_EXPORT_FORMATS } from '../lib/workspace-export.ts';

const sample = {
  dataset: 'deliverables',
  records: [{
    id: 'd-1',
    title: 'R&D, "next"',
    body: '<script>alert(1)</script>\nApproved result',
    status: 'approved',
  }],
  fields: ['id', 'title', 'body', 'status'],
  generatedAt: '2027-01-02T10:00:00.000Z',
  totalRecords: 1,
  truncated: false,
};

const text = (format) => new TextDecoder().decode(createWorkspaceExport({ ...sample, format }).bytes);

test('workspace export exposes only the formats supported by private storage', () => {
  assert.deepEqual(WORKSPACE_EXPORT_FORMATS, [
    'csv', 'json', 'jsonl', 'md', 'html', 'txt', 'xml', 'yaml', 'zip',
  ]);
});

test('CSV export quotes delimiters, quotes and embedded newlines', () => {
  const output = text('csv');
  assert.match(output, /^"id","title","body","status"\r\n/);
  assert.ok(output.includes('"R&D, ""next"""'));
  assert.ok(output.includes('<script>alert(1)</script>\nApproved result'));
});

test('CSV export neutralizes spreadsheet formula cells', () => {
  const unsafe = { ...sample, records: [{ value: '=HYPERLINK("https://example.test","open")' }], fields: ['value'] };
  const output = new TextDecoder().decode(createWorkspaceExport({ ...unsafe, format: 'csv' }).bytes);
  assert.ok(output.includes("'=HYPERLINK"));
});

test('CSV export protects leading whitespace formulas without rewriting negative numbers', () => {
  const unsafe = {
    ...sample,
    records: [{ formula: '\t=1+1', negative: -42 }],
    fields: ['formula', 'negative'],
  };
  const output = new TextDecoder().decode(createWorkspaceExport({ ...unsafe, format: 'csv' }).bytes);
  assert.ok(output.includes("\"'\t=1+1\""));
  assert.ok(output.includes('"-42"'));
});

test('JSON export retains metadata and records', () => {
  const output = JSON.parse(text('json'));
  assert.equal(output.meta.dataset, 'deliverables');
  assert.equal(output.meta.record_count, 1);
  assert.equal(output.records[0].title, 'R&D, "next"');
});

test('JSONL exports one metadata line followed by one record per line', () => {
  const lines = text('jsonl').trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(lines[0]._meta.record_count, 1);
  assert.equal(lines[1].id, 'd-1');
});

test('HTML and XML outputs escape untrusted record content', () => {
  assert.ok(text('html').includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!text('html').includes('<script>alert(1)</script>'));
  assert.ok(text('xml').includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!text('xml').includes('<script>alert(1)</script>'));
});

test('Markdown, text and YAML exports contain the selected data', () => {
  assert.ok(text('md').includes('R&D, "next"'));
  assert.ok(text('txt').includes('status: approved'));
  assert.ok(text('yaml').includes('record_count: 1'));
  assert.ok(text('yaml').includes('"R&D, \\"next\\""'));
});

test('ZIP export is a valid archive containing CSV, JSON and a manifest', () => {
  const bytes = createWorkspaceExport({ ...sample, format: 'zip' }).bytes;
  const archive = unzipSync(bytes);
  assert.ok(archive['deliverables.csv']);
  assert.ok(archive['deliverables.json']);
  assert.ok(archive['README.txt']);
  const manifest = JSON.parse(strFromU8(archive['manifest.json']));
  assert.equal(manifest.dataset, 'deliverables');
  assert.equal(manifest.record_count, 1);
});

test('empty exports preserve metadata and CSV headers', () => {
  const empty = { ...sample, records: [], totalRecords: 0 };
  const csv = new TextDecoder().decode(createWorkspaceExport({ ...empty, format: 'csv' }).bytes);
  assert.equal(csv, '"id","title","body","status"\r\n');
  const json = JSON.parse(new TextDecoder().decode(createWorkspaceExport({ ...empty, format: 'json' }).bytes));
  assert.equal(json.meta.record_count, 0);
  assert.deepEqual(json.records, []);
});

test('unsupported runtime format is rejected', () => {
  assert.throws(
    () => createWorkspaceExport({ ...sample, format: 'exe' }),
    /Unsupported export format/,
  );
});
