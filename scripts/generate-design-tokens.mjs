import { readFile, writeFile } from 'node:fs/promises';

const source = new URL('../02_design-tokens/design-tokens.json', import.meta.url);
const destination = new URL('../02_design-tokens/generated.css', import.meta.url);
const tokens = JSON.parse(await readFile(source, 'utf8'));
const kebab = (key) => key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());

function declarations(values, prefix) {
  return Object.entries(values).flatMap(([key, value]) => {
    const name = prefix + kebab(key);
    if (typeof value === 'object') return declarations(value, name + '-');
    return typeof value === 'string' ? [`  --${name}: ${value};`] : [];
  });
}

const light = { color: tokens.color, typography: tokens.typography, spacing: tokens.spacing, fluid: tokens.fluid,
  radius: tokens.radius, breakpoint: tokens.breakpoints, motion: tokens.motion, accessibility: tokens.accessibility };
const output = [
  '/* Generated from design-tokens.json. Run npm run tokens to update. */',
  ':root {',
  ...declarations(light, 'nexopsflow-'),
  ...declarations(tokens.legacy.dark, ''),
  '}',
  ':root[data-theme="light"] {',
  '  color-scheme: light;',
  ...declarations(tokens.legacy.light, ''),
  '}',
  ':root[data-theme="dark"] {',
  '  color-scheme: dark;',
  ...declarations({ color: tokens.darkColor }, 'nexopsflow-'),
  '}',
  '@theme {',
  ...declarations(tokens.breakpoints, 'breakpoint-'),
  '}',
  '@theme inline {',
  '  --color-canvas: var(--nexopsflow-color-surface-canvas);',
  '  --color-panel: var(--nexopsflow-color-surface-panel);',
  '  --color-content: var(--nexopsflow-color-text-primary);',
  '  --color-secondary: var(--nexopsflow-color-text-secondary);',
  '  --color-divider: var(--nexopsflow-color-surface-border);',
  '  --color-action: var(--nexopsflow-color-brand-primary);',
  '  --text-fluid-heading: var(--nexopsflow-fluid-heading);',
  '  --spacing-gutter: var(--nexopsflow-fluid-gutter);',
  '}',
  '',
].join('\n');

if (process.argv.includes('--check')) {
  const generated = await readFile(destination, 'utf8').catch(() => '');
  if (generated.replaceAll('\r\n', '\n') !== output) {
    throw new Error('Generated CSS is out of date. Run npm run tokens.');
  }
} else {
  await writeFile(destination, output);
}
