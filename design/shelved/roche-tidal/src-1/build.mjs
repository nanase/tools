import { readFileSync, writeFileSync } from 'node:fs';
const d = new URL('.', import.meta.url);
const r = (f) => readFileSync(new URL(f, d), 'utf8');
const js = ['engine.js', 'draw.js', 'ui.js', 'plans.js', 'main.js'].map(r).join('\n');
const css = r('base.css') + '\n' + r('roche.css');
const out = r('shell.html').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
writeFileSync(new URL('../roche-design-1-k7r2.html', d), out);
console.log(out.length);
