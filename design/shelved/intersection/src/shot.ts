/* bun shot.ts <html> <out.png> [width] [waitSec] [theme] [evalJS] — ヘッドレス Edge で撮る。自分のプロファイルだけ止める */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [html, out, wS = '1280', waitS = '6', theme = 'light', ev = ''] = process.argv.slice(2);
const prof = mkdtempSync(join(tmpdir(), 'ix-shot-'));
const port = 9300 + Math.floor(Math.random() * 600);
const bin = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
spawn(bin, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore', cwd: prof });
const kill = () => {
  const q = prof.replaceAll("'", "''");
  spawnSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${q}') -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { taskkill.exe /PID $_.ProcessId /T /F | Out-Null }`], { stdio: 'ignore' });
  for (let i = 0; i < 10; i++) { try { rmSync(prof, { recursive: true, force: true }); break; } catch { Bun.sleepSync(200); } }
};
try {
  let tgt;
  for (let i = 0; i < 50; i++) { try { tgt = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); break; } catch { await Bun.sleep(200); } }
  const ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map(); const logs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails).slice(0, 600)); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') logs.push('ERR ' + JSON.stringify(d.params.args).slice(0, 400)); };
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await cmd('Runtime.enable'); await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width: +wS, height: 900, deviceScaleFactor: 1, mobile: +wS < 500 });
  await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
  await cmd('Page.navigate', { url: 'file:///' + html.replaceAll(String.fromCharCode(92), '/') });
  await Bun.sleep(1500);
  if (ev) { const r = await cmd('Runtime.evaluate', { expression: ev, awaitPromise: true, returnByValue: true }); console.log('eval', JSON.stringify(r.result?.result?.value ?? r.result).slice(0, 2000)); }
  await Bun.sleep(+waitS * 1000);
  const m = await cmd('Page.getLayoutMetrics');
  const H = Math.ceil(m.result.cssContentSize.height);
  await cmd('Emulation.setDeviceMetricsOverride', { width: +wS, height: Math.min(H, 9000), deviceScaleFactor: 1, mobile: +wS < 500 });
  await Bun.sleep(400);
  const s = await cmd('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(s.result.data, 'base64'));
  console.log('saved', out, 'h', H, logs.join('\n'));
  ws.close();
} finally { kill(); }
