import { copyFile, mkdir } from 'node:fs/promises';

const output = new URL('./preview-dist/', import.meta.url);
await mkdir(output, { recursive: true });

for (const file of [
  'index.html', 'preview.css', 'preview.js',
  'sitemap.xml', 'robots.txt', 'llms.txt', 'examtice_audit.csv'
]) {
  await copyFile(new URL(file, import.meta.url), new URL(file, output));
}
