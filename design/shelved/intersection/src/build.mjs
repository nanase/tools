/* 案の HTML を組み立てる: node build.mjs <worktree> <ページの原本> <出力> <js...> */
import { readFileSync, writeFileSync } from 'node:fs';
const [wt, src, out, ...jsf] = process.argv.slice(2);
const css = readFileSync(`${wt}/src/styles/site.css`, 'utf8');
const a = css.indexOf('/* ===== tokens (light)');
const b0 = css.indexOf(':root[data-theme="dark"]{');
const b = css.indexOf('}\n', b0) + 2;
const ic = css
  .split('\n')
  .filter((l) => /^\.ic[ {.]/.test(l) || /^\.unit/.test(l) || /^ {2}background-color:var\(--screen\)/.test(l))
  .join('\n');
const here = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/^if \(typeof module.*$/m, '');
const js = jsf.map(here).join('\n');
const page = here(src)
  .replace('/*TOKENS*/', () => css.slice(a, b) + ic)
  .replace('/*JS*/', () => js);
writeFileSync(out, page);
console.log(out, page.length);
