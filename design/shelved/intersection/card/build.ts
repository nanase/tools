/* カードの図柄の案の HTML を組み立てる: bun build.ts <worktree> <出力> */
import { readFileSync, writeFileSync } from 'node:fs';
const [wt, out] = process.argv.slice(2);
const { ART, LOOP } = await import(`${wt}/src/lib/cards/card-art.ts`);
const { TOOLS } = await import(`${wt}/src/data/tools.ts`);
const css = readFileSync(`${wt}/src/styles/site.css`, 'utf8');
const a = css.indexOf('/* ===== tokens (light)');
const b0 = css.indexOf(':root[data-theme="dark"]{');
const b = css.indexOf('}\n', b0) + 2;
const ic = css
  .split('\n')
  .filter((l) => /^\.ic[ {.]/.test(l) || /^\.unit/.test(l) || /^ {2}background-color:var\(--screen\)/.test(l))
  .join('\n');
const NB = ['engine', 'transmission', 'pid', 'doppler'];
const nb = NB.map((id) => {
  const t = TOOLS.find((x: { id: string }) => x.id === id);
  const p = LOOP[t.ic],
    n = Math.round(p * 24);
  return { id, name: t.t, d: t.d, frames: Array.from({ length: n }, (_, i) => ART[t.ic]((i / 24) % p)), loop: p };
});
const arts = readFileSync(new URL('./arts.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('./page.html', import.meta.url), 'utf8')
  .replace('/*TOKENS*/', css.slice(a, b) + ic)
  .replace('/*NB*/', `const NB=${JSON.stringify(nb)};`)
  .replace('/*ARTS*/', arts);
writeFileSync(out, page);
console.log(out, page.length);
