import { readFileSync, writeFileSync } from 'node:fs';
const d = new URL('.', import.meta.url);
const r = (f) => readFileSync(new URL(f, d), 'utf8');
const js = ['engine.js', 'common.js', 'planA.js', 'planB.js', 'planC.js', 'planD.js', 'planE.js', 'app.js'].map(r).join('\n');
const css = r('base.css') + '\n' + r('page.css');
const out = r('shell.html').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
writeFileSync(new URL('../lens-design-1-q7v3.html', d), out);
console.log(out.length);
