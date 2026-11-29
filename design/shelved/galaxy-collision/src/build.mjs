import { readFileSync, writeFileSync } from 'node:fs';
const d = new URL('.', import.meta.url);
const r = (f) => readFileSync(new URL(f, d), 'utf8');
const js = ['engine.js', 'app.js'].map(r).join('\n');
const out = r('shell.html').replace('/*CSS*/', () => r('base.css') + '\n' + r('page.css')).replace('/*JS*/', () => js);
writeFileSync(new URL('../' + (process.argv[2] || 'galaxy-design-1-k7q2.html'), d), out);
console.log(out.length);
