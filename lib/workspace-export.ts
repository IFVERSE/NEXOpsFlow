import { strToU8, zipSync } from 'fflate';

export const WORKSPACE_EXPORT_FORMATS = [
  'csv', 'json', 'jsonl', 'md', 'html', 'txt', 'xml', 'yaml', 'zip',
] as const;

export type WorkspaceExportFormat = (typeof WORKSPACE_EXPORT_FORMATS)[number];

export const WORKSPACE_EXPORT_MIME_TYPES: Record<WorkspaceExportFormat, string> = {
  csv: 'text/csv',
  json: 'application/json',
  jsonl: 'text/plain',
  md: 'text/markdown',
  html: 'text/html',
  txt: 'text/plain',
  xml: 'text/plain',
  yaml: 'text/plain',
  zip: 'application/zip',
};

export type WorkspaceExportInput = {
  dataset: string;
  records: Array<Record<string, unknown>>;
  fields: string[];
  generatedAt: string;
  totalRecords: number;
  truncated: boolean;
  format: WorkspaceExportFormat;
};

const valueText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const csvCell = (value: unknown): string => {
  const text = valueText(value);
  const formulaLike = typeof value === 'string' && /^[\uFEFF\t\r\n ]*[=+\-@]/.test(value);
  const safe = formulaLike ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
};
const htmlEscape = (value: unknown): string => valueText(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const xmlEscape = (value: unknown): string => valueText(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const xmlName = (value: string): string => {
  const name = value.replace(/[^A-Za-z0-9_.-]/g, '_');
  return /^[A-Za-z_]/.test(name) ? name : 'field_' + name;
};

function toCsv(records: Array<Record<string, unknown>>, fields: string[]): string {
  const rows = [fields.map(csvCell).join(',')];
  for (const record of records) rows.push(fields.map((field) => csvCell(record[field])).join(','));
  return rows.join('\r\n') + '\r\n';
}

function toMarkdown(input: WorkspaceExportInput): string {
  const { dataset, records, fields, generatedAt, totalRecords, truncated } = input;
  const lines = [
    '# NEXOpsFlow workspace export', '',
    `- Dataset: ${dataset}`,
    `- Generated: ${generatedAt}`,
    `- Records included: ${records.length} of ${totalRecords}`,
    `- Truncated: ${truncated ? 'yes' : 'no'}`, '',
  ];
  if (!records.length) return lines.concat(['No records were found.']).join('\n') + '\n';
  lines.push('| ' + fields.map((field) => field.replace(/\|/g, '\\|')).join(' | ') + ' |');
  lines.push('| ' + fields.map(() => '---').join(' | ') + ' |');
  for (const record of records) {
    lines.push('| ' + fields.map((field) => valueText(record[field]).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')).join(' | ') + ' |');
  }
  return lines.join('\n') + '\n';
}

function toHtml(input: WorkspaceExportInput): string {
  const { dataset, records, fields, generatedAt, totalRecords, truncated } = input;
  const header = fields.map((field) => '<th scope="col">' + htmlEscape(field) + '</th>').join('');
  const body = records.map((record) => '<tr>' + fields.map((field) =>
    '<td>' + htmlEscape(record[field]) + '</td>').join('') + '</tr>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>NEXOpsFlow workspace export</title><style>' +
    'body{font:15px system-ui,sans-serif;margin:2rem;color:#172033}' +
    'table{border-collapse:collapse;width:100%;margin-top:1rem}' +
    'th,td{border:1px solid #ccd3dd;padding:.5rem;text-align:left;vertical-align:top}' +
    'th{background:#edf1f6}tr:nth-child(even){background:#f8fafc}' +
    '</style></head><body><h1>NEXOpsFlow workspace export</h1>' +
    '<p>Dataset: ' + htmlEscape(dataset) + '</p><p>Generated: ' + htmlEscape(generatedAt) +
    '</p><p>Records included: ' + records.length + ' of ' + totalRecords +
    ' · Truncated: ' + (truncated ? 'yes' : 'no') + '</p>' +
    (records.length ? '<table><thead><tr>' + header + '</tr></thead><tbody>' + body + '</tbody></table>' : '<p>No records were found.</p>') +
    '</body></html>';
}

function toText(input: WorkspaceExportInput): string {
  const lines = [
    'NEXOpsFlow workspace export',
    'Dataset: ' + input.dataset,
    'Generated: ' + input.generatedAt,
    'Records included: ' + input.records.length + ' of ' + input.totalRecords,
    'Truncated: ' + (input.truncated ? 'yes' : 'no'),
    '',
  ];
  if (!input.records.length) lines.push('No records were found.');
  for (const [index, record] of input.records.entries()) {
    lines.push('Record ' + (index + 1));
    for (const field of input.fields) lines.push(field + ': ' + valueText(record[field]));
    lines.push('');
  }
  return lines.join('\n') + '\n';
}

function toXml(input: WorkspaceExportInput): string {
  const records = input.records.map((record) => '<record>' + input.fields.map((field) =>
    '<' + xmlName(field) + '>' + xmlEscape(record[field]) + '</' + xmlName(field) + '>').join('') +
    '</record>').join('');
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<workspace_export dataset="' + xmlEscape(input.dataset) + '" generated_at="' + xmlEscape(input.generatedAt) +
    '" record_count="' + input.records.length + '" total_records="' + input.totalRecords +
    '" truncated="' + input.truncated + '">' + records + '</workspace_export>';
}

function yamlScalar(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return JSON.stringify(value);
}

function toYaml(input: WorkspaceExportInput): string {
  const lines = [
    'meta:',
    '  dataset: ' + yamlScalar(input.dataset),
    '  generated_at: ' + yamlScalar(input.generatedAt),
    '  record_count: ' + input.records.length,
    '  total_records: ' + input.totalRecords,
    '  truncated: ' + input.truncated,
    'records:',
  ];
  for (const record of input.records) {
    input.fields.forEach((field, index) => {
      lines.push((index === 0 ? '  - ' : '    ') + yamlScalar(field) + ': ' + yamlScalar(record[field]));
    });
  }
  if (!input.records.length) lines.push('  []');
  return lines.join('\n') + '\n';
}

function toJson(input: WorkspaceExportInput): string {
  return JSON.stringify({
    meta: {
      dataset: input.dataset,
      generated_at: input.generatedAt,
      record_count: input.records.length,
      total_records: input.totalRecords,
      truncated: input.truncated,
    },
    records: input.records,
  }, null, 2) + '\n';
}

export function createWorkspaceExport(input: WorkspaceExportInput): {
  bytes: Uint8Array;
  mimeType: string;
  extension: WorkspaceExportFormat;
} {
  if (!WORKSPACE_EXPORT_FORMATS.includes(input.format)) {
    throw new Error('Unsupported export format.');
  }
  const json = toJson(input);
  const csv = toCsv(input.records, input.fields);
  const markdown = toMarkdown(input);
  let content: string | Uint8Array = '';
  switch (input.format) {
    case 'csv': content = csv; break;
    case 'json': content = json; break;
    case 'jsonl':
      content = [
        JSON.stringify({ _meta: { dataset: input.dataset, generated_at: input.generatedAt,
          record_count: input.records.length, total_records: input.totalRecords, truncated: input.truncated } }),
        ...input.records.map((record) => JSON.stringify(record)),
      ].join('\n') + '\n';
      break;
    case 'md': content = markdown; break;
    case 'html': content = toHtml(input); break;
    case 'txt': content = toText(input); break;
    case 'xml': content = toXml(input); break;
    case 'yaml': content = toYaml(input); break;
    case 'zip':
      content = zipSync({
        'README.txt': strToU8('NEXOpsFlow workspace export\nContains the selected workspace data in CSV and JSON format.\n'),
        [input.dataset + '.csv']: strToU8(csv),
        [input.dataset + '.json']: strToU8(json),
        'manifest.json': strToU8(JSON.stringify({
          dataset: input.dataset, generated_at: input.generatedAt,
          record_count: input.records.length, total_records: input.totalRecords, truncated: input.truncated,
        }, null, 2) + '\n'),
      });
      break;
    default: throw new Error('Unsupported export format.');
  }
  const bytes = content instanceof Uint8Array ? content : strToU8(content);
  return { bytes, mimeType: WORKSPACE_EXPORT_MIME_TYPES[input.format], extension: input.format };
}
