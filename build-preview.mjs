import { copyFile, mkdir } from 'node:fs/promises';

const output = new URL('./preview-dist/', import.meta.url);
await mkdir(output, { recursive: true });

for (const file of ['index.html', 'sitemap.xml', 'robots.txt', 'llms.txt']) {
  await copyFile(new URL(file, import.meta.url), new URL(file, output));
}
