// 使い方: node shot.mjs <url> <出力 png> [幅] [暗い=dark|light] [待ち ms] [JS]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
const [,, url, out, W = '1280', scheme = 'dark', waitMs = '2500', js = ''] = process.argv;
const port = 9300 + Math.floor(Math.random() * 500), prof = `${process.env.TEMP}/spi-prof-${port}`;
mkdirSync(prof, { recursive: true });
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--window-size=1280,1400', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 60; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (targets.length) break; } catch {} await sleep(250); }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const wait = new Map(), errors = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600)); return r.result.result.value; };
try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  const w = +W;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 1100, deviceScaleFactor: w < 500 ? 2 : 1, mobile: w < 500 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.navigate', { url });
  await sleep(+waitMs);
  if (js) console.log('js:', JSON.stringify(await ev(js)));
  await sleep(300);
  console.log('scrollWidth', await ev('document.documentElement.scrollWidth'));
  let clip;
  if (process.env.CLIP) { const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(process.env.CLIP)});e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return {x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height}})()`); clip = { ...r, scale: 1.5 }; await sleep(200); }
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, ...(clip ? { clip } : {}) });
  writeFileSync(out, Buffer.from(s.result.data, 'base64'));
  console.log('errors', JSON.stringify(errors));
} finally { await send('Browser.close'); ws.close(); edge.kill(); await sleep(1200); try { rmSync(prof, { recursive: true, force: true }); } catch {} }
process.exit(0);
