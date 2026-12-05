// カードの案を 1 枚の HTML にまとめる。リポジトリを cwd にして bun で動かす
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
/* リポジトリの作業ツリー。既定はこのフォルダから 4 つ上 */
const REPO = process.env.TOOLS_REPO || join(here, '../../../..');
const r = await Bun.build({ entrypoints: [join(here, 'cards.ts')], target: 'browser', format: 'iife', minify: true });
if (!r.success) { console.error(r.logs); process.exit(1); }
const js = (await r.outputs[0].text()).replace(/<\/script/g, '<\/script');
const site = readFileSync(`${REPO}/src/styles/site.css`, 'utf8');
const css = `body{min-height:0}
.rv{background:var(--surface);border-bottom:1px solid var(--line-2)}
.rv .wrap{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding-top:8px;padding-bottom:8px}
.rv .seg button{height:32px;padding:0 12px;font:500 12.5px/1 var(--sans);white-space:nowrap}
.rv-t{flex:1 1 200px;font-size:12.5px;color:var(--ink-2)}
.rv-th{flex:none;display:inline-grid;place-items:center;width:32px;height:32px;padding:0;border:1px solid var(--line);border-radius:4px;background:none;color:var(--ink-2);cursor:pointer}
.rv-th svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7}
.ca-grid{display:grid;gap:18px 14px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));padding-top:12px}
.ca{display:grid;gap:6px;align-content:start;min-width:0}
.ca-n{margin:0;font-size:13.5px;font-weight:700;color:var(--ink)}
.ca-d{margin:0;font-size:12.5px;line-height:1.55;color:var(--ink-2)}
.row-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:26px 0 10px}
.row-h b{font-size:14px}
.row-h .seg button{height:30px;padding:0 9px;font:500 12px/1 var(--sans);white-space:nowrap}
.row{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
.unit{text-decoration:none}
main{padding-bottom:30px}`;
const out = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>間欠泉のカードの案</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fira+Mono:wght@500;700&display=swap">
<style>${site}\n${css}</style></head>
<body><div class="rv"><div class="wrap">
  <div class="seg" id="mv" role="group" aria-label="動き"><button type="button" data-v="1" aria-pressed="true">動かす</button><button type="button" data-v="0" aria-pressed="false">止める</button></div>
  <div class="rv-t">実際のカードは止まった絵で、マウスを乗せている間だけ動きます</div>
  <button type="button" class="rv-th" id="rv-th" title="明暗の切り替え" aria-label="明暗の切り替え"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg></button>
</div></div>
<main class="wrap">
  <div class="ca-grid" id="cands"></div>
  <div class="row-h"><b>隣のカードと並べる</b><div class="seg" id="sel" role="group" aria-label="案"></div></div>
  <div class="row" id="row"></div>
</main>
<script>${js}</script></body></html>`;
const file = join(here, '..', 'geyser-card-1.html');
writeFileSync(file, out);
console.log(file, out.length);
