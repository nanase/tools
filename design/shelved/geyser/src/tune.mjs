// 模型を動かし、大きな噴出（phase erupt）の一覧と段階の長さを出す
import { makeGeyser } from './model.js';
const opt = JSON.parse(process.argv[2] || '{}');
const g = makeGeyser(opt), dt = 0.05, H = opt.hours || 4;
const ev = []; let cur = null, ph = '', pt = 0; const dur = {}; let outMax = 0, jit = 0, prevOut = 0;
const t0 = performance.now();
while (g.st.t < H * 3600) {
  g.step(dt);
  const t = g.st.t;
  if (g.st.phase === 'erupt') { if (!cur) cur = { t, m: 0, pk: 0 }; cur.m += g.st.outRate * dt; cur.end = t; cur.pk = Math.max(cur.pk, g.st.outRate); jit += Math.abs(g.st.outRate - prevOut); }
  else if (cur && t - cur.end > 30) { ev.push(cur); cur = null; }
  prevOut = g.st.outRate;
  if (g.st.phase !== ph) { if (ph && ev.length >= 1) dur[ph] = (dur[ph] || 0) + (t - pt); ph = g.st.phase; pt = t; }
}
const cyc = Math.max(1, ev.length - 1);
console.log('cpu', (performance.now() - t0).toFixed(0), 'ms  parcels', g.m.length, ' phases(min/cycle)', Object.entries(dur).map(([k, v]) => `${k} ${(v / 60 / cyc).toFixed(1)}`).join(' '));
for (let i = 0; i < ev.length; i++) { const e = ev[i]; console.log(`erupt ${(e.t / 60).toFixed(1)} dur ${(e.end - e.t).toFixed(0)}s  ${(e.m / 950).toFixed(1)} m3  peak ${e.pk.toFixed(0)} kg/s  interval ${i ? ((e.t - ev[i - 1].t) / 60).toFixed(1) : '-'}`); }
