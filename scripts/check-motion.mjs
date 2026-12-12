import { readdir, readFile } from 'node:fs/promises';
import postcss from 'postcss';

const allowed = new Set(['transform', 'opacity', 'none']);
const errors = [];
for (const folder of ['app', 'components']) {
  for (const file of (await readdir(folder, { recursive: true })).filter((item) => item.endsWith('.css'))) {
    const path = `${folder}/${file}`;
    const root = postcss.parse(await readFile(path, 'utf8'), { from: path });
    const report = (declaration, message) => errors.push(`${path}:${declaration.source.start.line} ${message}`);
    root.walkDecls((declaration) => {
      if (/\dvh\b/i.test(declaration.value)) report(declaration, 'Use svh or dvh instead of vh.');
      if (!['transition', 'transition-property'].includes(declaration.prop)) return;
      for (const value of postcss.list.comma(declaration.value)) {
        const property = postcss.list.space(value)[0];
        if (!allowed.has(property)) report(declaration, `Transition ${property} uses a property outside transform and opacity.`);
      }
    });
    root.walkAtRules(/keyframes$/, (rule) => rule.walkDecls((declaration) => {
      if (!allowed.has(declaration.prop)) report(declaration, `Animate transform or opacity instead of ${declaration.prop}.`);
    }));
  }
}
if (errors.length) throw new Error(errors.join('\n'));
console.log('Motion and viewport CSS checks passed.');
