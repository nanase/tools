import { makeGeyser, tsat } from './model.js';
const opt = JSON.parse(process.argv[2] || '{}');
if (opt.chamber) { const a = opt.chamber, cz = opt.cz ?? 7.5; opt.area = (d) => (d < 1 ? 1.2 : d < 6 ? 0.35 : d < cz ? (opt.neck ?? 0.03) : a); }
const g = makeGeyser(opt);
const dt = opt.dt || 0.05, HOURS = opt.hours || 6;
let ev = [], cur = null, maxv = 0, lastLog = 0;
const t0 = performance.now();
for (let k = 0; g.st.t < HOURS * 3600; k++) {
  g.step(dt);
  const r = g.st.outRate;
  if (r > 20) { if (!cur) cur = { t: g.st.t, m: 0, vmax: 0 }; cur.m += r * dt; cur.Tx = Math.max(cur.Tx||0, g.st.Tx||0); cur.vmax = Math.max(cur.vmax, g.st.v); cur.end = g.st.t; cur.w = g.water(); }
  else if (cur && g.st.t - cur.end > 10) { ev.push(cur); cur = null; }
  if (opt.log && g.st.t - lastLog >= opt.log) { lastLog = g.st.t;
    const T = Array.from(g.T); const P = Array.from(g.P);
    console.log((g.st.t/60).toFixed(1).padStart(6), 'lvl', g.level().toFixed(2), 'in', g.st.inRate.toFixed(2), 'out', g.st.outRate.toFixed(1), 'T', [0,8,16,24,30,36,43].map(i=>T[i].toFixed(0)+'/'+tsat(P[i]).toFixed(0)).join(' '), 'steam', Array.from(g.s).reduce((a,b)=>a+b,0).toFixed(2));
  }
}
console.log('events', ev.length, 'cpu ms', (performance.now()-t0).toFixed(0));
for (let i = 0; i < Math.min(ev.length, 25); i++) { const e = ev[i]; console.log('erupt', (e.t/60).toFixed(1), 'dur', (e.end-e.t).toFixed(0)+'s', 'mass', (e.m/1000).toFixed(1)+'t', 'water', (e.w/1000).toFixed(1), 'vmax', e.vmax.toFixed(1), 'Tx', (e.Tx||0).toFixed(0), 'interval', i? ((e.t-ev[i-1].t)/60).toFixed(1):'-'); }
