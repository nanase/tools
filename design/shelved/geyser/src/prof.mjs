import { makeGeyser, tsat } from './model.js';
const opt = JSON.parse(process.argv[2] || '{}');
const g = makeGeyser(opt), dt = opt.dt || 0.05;
const at = (z) => { const n = g.m.length; for (let j = 0; j < n; j++) if (g.z1[j] >= z) return j; return -1; };
const show = () => { const r = []; for (let z = 1; z < 22; z += 1.5) { const j = at(z); r.push(j < 0 ? '  .' : ((g.T[j] - tsat(g.P[j])).toFixed(0) + (g.s[j] > 0.05 * g.m[j] ? '*' : '')).padStart(3)); }
  console.log((g.st.t / 60).toFixed(2).padStart(6), r.join(' '), '| top', g.st.top.toFixed(1), 'W', (g.water() / 1e3).toFixed(1), 'out', g.st.outRate.toFixed(0), 'in', g.st.inRate.toFixed(1), 'stm', g.s.reduce((a, b) => a + b, 0).toFixed(1), 'n', g.m.length); };
let prev = -1e9;
while (g.st.t < (opt.until || 60) * 60) { g.step(dt); const t = g.st.t; if (t > (opt.from || 0) * 60 && t - prev >= (opt.every || 60)) { prev = t; show(); } }
