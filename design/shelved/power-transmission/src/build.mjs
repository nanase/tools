// デザイン案を 1 枚の HTML にまとめる。node build.mjs <repo> <出力>
import { readFileSync, writeFileSync } from 'node:fs';
const [,, repo, out] = process.argv;
const rd = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const siteCss = readFileSync(`${repo}/src/styles/site.css`, 'utf8');
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>送電 デザイン案</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fira+Mono:wght@500;700&display=swap">
<style>${siteCss}
${rd('./page.css')}
body{min-height:0!important}</style></head>
<body>
<div class="tx-rv" id="rv"></div>
<main class="wrap">
  <div class="ttl"><div class="ttl-h"><h1>送電</h1><button type="button" class="qbtn" aria-label="このツールについて" title="直流と交流で電気を遠くへ送るときの電圧・電流・損失を比べます。">?</button></div></div>
  <div style="padding-top:18px" id="main"></div>
  <div style="height:30px"></div>
</main>
<script>${rd('./engine.js')}
${rd('./app.js')}</script>
</body></html>`;
writeFileSync(out, html);
console.log('bytes', Buffer.byteLength(html));
