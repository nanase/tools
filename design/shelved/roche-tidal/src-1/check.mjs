import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const file = process.argv[2], out = process.argv[3], theme = process.argv[4] || 'light', W = +(process.argv[5] || 1000);
const port = 9333 + Math.floor(Math.random() * 300);
const prof = out + '/prof' + port; mkdirSync(prof, { recursive: true });
const ed = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--mute-audio', `--user-data-dir=${prof}`, `--window-size=${W},1400`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tab;
for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }); tab = await r.json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id && pend.has(j.id)) { pend.get(j.id)(j); pend.delete(j.id); } if (j.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(j.params.exceptionDetails).slice(0, 700)); if (j.method === 'Runtime.consoleAPICalled') logs.push(j.params.type + ' ' + j.params.args.map((a) => a.value ?? a.description).join(' ')); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) logs.push('EVAL ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result.result?.value; };
const shot = async (name) => { const m = await send('Page.getLayoutMetrics'); const h = Math.ceil(m.result.cssContentSize.height); await send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(250); const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: 1200, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'file:///' + file });
await sleep(1200);
await ev(`document.getElementById('ro').dataset.theme='${theme}'`);
const steps = JSON.parse(process.argv[6] || '[]');
for (const [name, js, wait] of steps) { await ev(js); await sleep(wait ?? 300); if (name) await shot(name); }
console.log(logs.join('\n'));
await send('Browser.close');
process.exit(0);
