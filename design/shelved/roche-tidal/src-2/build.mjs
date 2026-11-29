import { readFileSync, writeFileSync } from 'node:fs';
const d = new URL('.', import.meta.url);
const r = (f) => readFileSync(new URL(f, d), 'utf8');
const js = ['engine.js', 'draw.js', 'ui.js', 'lock.js', 'sandbox.js', 'main.js'].map(r).join('\n');
const css = r('base.css') + '\n' + r('roche.css') + '\n' + r('tide2.css');
const out = r('shell.html').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
writeFileSync(new URL('../roche-design-2-m4t8.html', d), out);
console.log(out.length);
