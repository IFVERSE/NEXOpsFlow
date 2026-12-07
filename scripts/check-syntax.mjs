import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const files = ['build-preview.mjs', 'next.config.mjs', 'lighthouserc.cjs'];
for (const directory of ['app', 'scripts', 'tests']) {
  for (const name of readdirSync(directory)) {
    if (/\.(?:js|mjs|cjs)$/.test(name)) files.push(`${directory}/${name}`);
  }
}
for (const file of files) execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
