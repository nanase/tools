// ヘッドレスの Edge を CDP で動かす小さな道具
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function open(url, shots, port = 9441) {
  mkdirSync(shots, { recursive: true });
  const br = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--mute-audio', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rb-'))}`, 'about:blank'], { stdio: 'ignore' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let tab;
  for (let i = 0; i < 40 && !tab; i++) { await sleep(250); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const wait = new Map(), errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) errors.push(r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
  const shot = async (n, full = true) => { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full }); writeFileSync(join(shots, `${n}.png`), Buffer.from(r.result.data, 'base64')); };
  const shotEl = async (n, sel) => { const r = await ev(`(()=>{const b=document.querySelector('${sel}').getBoundingClientRect();return {x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height}})()`); const q = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...r, scale: 1 } }); writeFileSync(join(shots, `${n}.png`), Buffer.from(q.result.data, 'base64')); };
  const size = (width, height = 900) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable'); await send('Runtime.enable');
  await size(1100);
  await send('Page.navigate', { url });
  await sleep(1200);
  const close = async () => { await send('Browser.close').catch(() => {}); br.kill(); };
  return { ev, shot, shotEl, size, sleep, errors, close, send };
}
