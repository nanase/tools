// 記録: 5 秒ごとの水面・噴出の量、噴出の一覧、始めの状態（2 回目の大きな噴出の 3 分前）、段階ごとの状態
import { writeFileSync } from 'node:fs';
import { makeGeyser } from './model.js';
const dt = 0.05;
function run(until, onStep) { const g = makeGeyser({}); while (g.st.t < until) { g.step(dt); onStep?.(g); } return g; }
// 1 回目: 噴出の時刻
const ev = []; let cur = null;
const det = (g) => { const t = g.st.t; if (g.st.phase === 'erupt') { if (!cur) cur = { t, m: 0 }; cur.m += g.st.outRate * dt; cur.end = t; } else if (cur && t - cur.end > 30) { if (cur.m > 2000) ev.push(cur); cur = null; } };
run(5 * 3600, det);
console.log(ev.map((e) => [(e.t / 60).toFixed(1), (e.end - e.t).toFixed(0), (e.m / 1000).toFixed(1)].join('/')).join('  '));
const t0 = ev[2].t - 50; // 3 回目の大きな噴出の 3 分前から始める
const hist = [], snaps = {}; let ph = '', A = { n: 0, top: 0, out: 0 };
const g = run(ev[2].t + 1200, (g) => {
  const t = g.st.t;
  if (t <= t0) { A.n++; A.top += g.st.top; A.out += g.st.outRate; if (A.n >= 10 / dt) { hist.push([Math.round(t), +(A.top / A.n).toFixed(2), Math.round(A.out / A.n)]); A = { n: 0, top: 0, out: 0 }; } }
  if (Math.abs(t - t0) < dt / 2) snaps.start = g.getState();
  // 段階ごと: 2 回目と 3 回目のあいだの各段階の途中
  if (t > ev[1].end && g.st.phase !== ph) { ph = g.st.phase; (snaps.list ??= []).push([Math.round(t), ph]); }
});
const pick = { fill: ev[1].end + 900, heat: ev[2].t - 900, over: null, erupt: ev[2].t + 30, steam: ev[2].end + 120 };
const ov = snaps.list.filter(([t, p]) => p === 'over' && t < ev[2].t).pop(); pick.over = ov ? ov[0] + 5 : ev[2].t - 60;
const states = {};
run(ev[2].end + 200, (g) => { for (const k in pick) if (!states[k] && g.st.t >= pick[k]) states[k] = g.getState(); });
writeFileSync('rec.json', JSON.stringify({ t0, ev: ev.filter((e) => e.t < t0).map((e) => [Math.round(e.t), Math.round(e.end - e.t), Math.round(e.m)]), hist, start: snaps.start, states }));
console.log('phases', snaps.list.length, snaps.list.slice(0, 30).map(([t, p]) => (t / 60).toFixed(1) + p).join(' '));
console.log('size', JSON.stringify({ hist, start: snaps.start, states }).length);
