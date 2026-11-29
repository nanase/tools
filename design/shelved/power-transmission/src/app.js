/* 送電のデザイン案。engine.js の内容がこの前に入る */
const $ = (q, r = document) => r.querySelector(q);
const $$ = (q, r = document) => [...r.querySelectorAll(q)];
const OPTS = { A: '4 つの方式を並べる', B: '町の地図', C: '電圧を上げると', D: '交流と直流の得失' };
const LISTS = {
  P: [1e3, 1e4, 1e5, 3e5, 1e6, 3e6, 1e7, 3e7, 1e8, 3e8, 5e8, 1e9, 2e9, 3e9],
  L: [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 300, 500, 700, 1000, 1500, 2000],
  A: [8, 14, 22, 38, 60, 100, 160, 240, 410, 610, 810, 1000, 1500, 2000, 2500],
  Vlo: [100, 200, 400, 1000, 6600, 22000],
  Vhi: [6600, 22000, 66000, 154000, 275000, 500000],
  V: [100, 200, 400, 1000, 6600, 22000, 66000, 154000, 275000, 500000, 1000000],
  Vd: [6600, 22000, 66000, 154000, 275000, 500000, 800000],
  nb: [1, 2, 4, 6, 8],
  Ab: [8, 14, 22, 38, 60, 100, 160, 240, 410],
  Ph: [100, 200, 500, 1000, 2000],
};
const DEF = {
  A: { P: 1e6, L: 50, A: 160, Vlo: 6600, Vhi: 66000 },
  B: { mode: 'dc', Ab: 100, Ph: 500 },
  C: { P: 1e6, L: 20, A: 160, V: 6600, ac: 'ac' },
  D: { scen: 'trunk' },
};
const SCEN = {
  town: { n: '町への配電', P: 5e6, L: 5, Vd: 6600, A: 100, nb: 1, kind: 'oh' },
  trunk: { n: '幹線', P: 1e9, L: 300, Vd: 500000, A: 410, nb: 4, kind: 'oh' },
  far: { n: '長距離', P: 1e9, L: 1000, Vd: 500000, A: 410, nb: 4, kind: 'oh' },
  sea: { n: '海底ケーブル', P: 5e8, L: 100, Vd: 275000, A: 2000, nb: 1, kind: 'cable' },
};
const S = {
  opt: 'A', P: 1e6, L: 50, A: 160, Vlo: 6600, Vhi: 66000, V: 6600, ac: 'ac', Vd: 500000, nb: 4, kind: 'oh', scen: 'trunk', mode: 'dc', Ab: 100, Ph: 500,
  trAc: 'ac', prevV: null, plants: null, t: 0, last: 0,
};
window.__tx = S;

/* ===== 数の書き方 ===== */
const sig = (v, n = 3) => String(+v.toPrecision(n));
const fmtV = (v) => (v >= 1e6 ? `${sig(v / 1e6)} MV` : v >= 1e3 ? `${sig(v / 1e3)} kV` : `${sig(v)} V`);
const fmtA = (a) => (a >= 1e3 ? `${sig(a / 1e3)} kA` : a < 1 ? `${sig(a * 1e3)} mA` : `${sig(a)} A`);
const fmtP = (p) => (p >= 1e9 ? `${sig(p / 1e9)} GW` : p >= 1e6 ? `${sig(p / 1e6)} MW` : p >= 1e3 ? `${sig(p / 1e3)} kW` : `${sig(p)} W`);
const fmtL = (km) => (km < 1 ? `${sig(km * 1e3)} m` : `${sig(km)} km`);
const pct = (x) => (x < 1e-3 ? `${sig(x * 100, 2)} %` : x < 0.1 ? `${(x * 100).toFixed(2)} %` : `${(x * 100).toFixed(1)} %`);
const ratio = (r) => (r >= 1 ? `×${sig(r)}` : `×1/${sig(1 / r)}`);

/* ===== 色 ===== */
let C = {};
function readColors() {
  const g = getComputedStyle(document.documentElement), v = (n, f) => g.getPropertyValue(n).trim() || f;
  C = { ac: v('--ch1', '#f2c230'), dc: v('--ch2', '#52c4dd'), ink: v('--ink', '#e6e8e4'), ink2: v('--ink-2', '#a7afb5'), ink3: v('--ink-3', '#838c93'), screen: v('--screen', '#08090a'), grid: v('--grid', '#1c2428'), grid2: v('--grid-2', '#3b474e'), sink: v('--screen-ink', '#aab3b8'), warn: v('--warn', '#ff6f8c'), hot: v('--tx-hot', '#ff7a3d'), lit: v('--tx-lit', '#ffd84a'), dark: v('--tx-dark', '#2a3034'), wire: v('--tx-wire', '#8a949b') };
}
const hex3 = (h) => { const x = h.replace('#', ''); return x.length === 3 ? [...x].map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
const mix = (a, b, u) => { const A = hex3(a), B = hex3(b); u = Math.max(0, Math.min(1, u)); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * u)).join(',')})`; };

/* ===== 部品の HTML（サイトの Panel・ChoiceRow・ParamRow と同じ形） ===== */
const ARW = ['<svg viewBox="0 0 6 10" aria-hidden="true"><path d="M5 1L1 5L5 9"></path></svg>', '<svg viewBox="0 0 6 10" aria-hidden="true"><path d="M1 1L5 5L1 9"></path></svg>'];
const pnl = (title, inner, aux = '', cls = '') => `<section class="pnl ${cls}"><div class="ph"><h2>${title}</h2><div class="pha">${aux}</div></div>${inner}</section>`;
const segRow = (k, name, opts) => `<div class="prow chr segr"><div class="c-sym" aria-hidden="true"></div><div class="c-name"><span class="pn">${name}</span></div><div class="c-val"><div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button type="button" data-set="${k}" data-v="${v}">${t}</button>`).join('')}</div></div><div class="c-rst"></div></div>`;
const scRow = (k, name, unit, sym = '') => `<div class="prow num"><div class="c-sym" aria-hidden="true">${sym}</div><div class="c-name"><span class="pn">${name}</span><small class="tx-sub" data-sub="${k}"></small></div><div class="c-val"><div class="sc" data-sc="${k}" tabindex="0" role="slider" aria-label="${name}"><span class="sc-f" aria-hidden="true"></span><span class="sc-p" aria-hidden="true"></span><button type="button" class="sc-a" data-d="-1" tabindex="-1">${ARW[0]}</button><span class="sc-v"></span><button type="button" class="sc-a" data-d="1" tabindex="-1">${ARW[1]}</button></div></div><div class="c-unit">${unit}</div><div class="c-rst"></div></div>`;
const cv = (kind, cls, label) => `<div class="scope"><canvas class="tx-cv ${cls}" data-cv="${kind}" role="img" aria-label="${label}"></canvas></div>`;
const say = '<p class="tx-say" data-say aria-live="off"></p>';
const legend = (rows) => `<div class="sbar" style="margin-top:8px">${rows.map(([c, t, dash]) => `<span class="stag"><i class="sw" style="${dash ? `background:none;border-top:2px dashed ${c};height:0` : `background:${c}`}"></i>${t}</span>`).join('')}</div>`;
const chips = (k, opts, cls = '') => `<div class="chips ${cls}" role="group">${opts.map(([v, t]) => `<button type="button" class="chip" data-set="${k}" data-v="${v}">${t}</button>`).join('')}</div>`;

/* つまみの値の書き方 */
const SC = {};
for (const k of Object.keys(LISTS)) SC[k] = { list: LISTS[k], get: () => S[k], set: (v) => (S[k] = v) };
const scFmt = {
  P: (v) => (v >= 1e9 ? `${v / 1e9} G` : v >= 1e6 ? `${v / 1e6} M` : `${v / 1e3} k`),
  Vlo: (v) => (v >= 1e3 ? `${v / 1e3} k` : String(v)), Vhi: (v) => `${v / 1e3} k`, V: (v) => (v >= 1e6 ? `${v / 1e6} M` : v >= 1e3 ? `${v / 1e3} k` : String(v)), Vd: (v) => `${v / 1e3} k`,
};
const unitOf = { P: 'W', Vlo: 'V', Vhi: 'V', V: 'V', Vd: 'V' };
function scStep(k, dir) {
  const s = SC[k], i = s.list.reduce((b, x, j) => (Math.abs(Math.log(x) - Math.log(s.get())) < Math.abs(Math.log(s.list[b]) - Math.log(s.get())) ? j : b), 0);
  s.set(s.list[Math.max(0, Math.min(s.list.length - 1, i + dir))]);
}

/* ===== 計算 ===== */
let R = {};
function rowsA(L = S.L) {
  const b = { P: S.P, L, A: S.A };
  return [
    { key: 'd0', tag: '直流', sub: `そのまま ${fmtV(S.Vlo)}`, kind: 'dc', step: 'none', dash: true, V: S.Vlo, r: twoWire({ ...b, V: S.Vlo, ac: false }) },
    { key: 'a0', tag: '交流', sub: `そのまま ${fmtV(S.Vlo)}`, kind: 'ac', step: 'none', dash: true, V: S.Vlo, r: twoWire({ ...b, V: S.Vlo, ac: true }) },
    { key: 'a1', tag: '交流', sub: `変圧器で ${fmtV(S.Vhi)}`, kind: 'ac', step: 'tr', dash: false, V: S.Vhi, r: twoWire({ ...b, V: S.Vhi, ac: true, step: 'tr' }) },
    { key: 'd1', tag: '直流', sub: `変換所で ${fmtV(S.Vhi)}`, kind: 'dc', step: 'cv', dash: false, V: S.Vhi, r: twoWire({ ...b, V: S.Vhi, ac: false, step: 'cv' }) },
  ];
}
const LGRID = (() => { const a = []; for (let k = 0; k <= 60; k++) a.push(10 ** (-1 + (k / 60) * Math.log10(20000))); return a; })();
function recompute() {
  R = {};
  if (S.opt === 'A') {
    R.rows = rowsA();
    R.curves = LGRID.map((L) => rowsA(L).map((o) => o.r.lossFrac));
  } else if (S.opt === 'B') {
    if (!R.town) R.town = TOWN;
    R.sol = solveTown(TOWN, S.plants, { mode: S.mode, A: S.Ab, Ph: S.Ph });
  } else if (S.opt === 'C') {
    const o = { P: S.P, L: S.L, A: S.A, ac: S.ac === 'ac', step: 'none' };
    R.one = simpleLine({ ...o, V: S.V });
    R.vgrid = []; for (let k = 0; k <= 80; k++) R.vgrid.push(10 ** (2 + (k / 80) * 4));
    R.vcurve = [S.L / 10, S.L, S.L * 10].map((L) => R.vgrid.map((V) => simpleLine({ ...o, L, V }).lossFrac));
  } else {
    const o = { P: S.P, L: S.L, A: S.A, nb: S.nb, V: S.Vd, kind: S.kind };
    R.ac = threePhase(o); R.dc = bipole(o);
    const Lmax = Math.max(500, Math.min(2000, S.L * 2.2));
    R.lmax = Lmax; R.dgrid = [];
    for (let k = 1; k <= 56; k++) { const L = (k / 56) * Lmax; R.dgrid.push({ L, ac: threePhase({ ...o, L }), dc: bipole({ ...o, L }) }); }
  }
}

/* ===== 描画の道具 ===== */
const SANS = 'system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif', MONO = '"Fira Mono",ui-monospace,Consolas,monospace';
const font = (g, px, w = 500, mono = false) => { g.font = `${w} ${px}px ${mono ? MONO : SANS}`; };
function fit(cv) {
  const r = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
  const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
  return { g, w, h };
}
const text = (g, s, x, y, { px = 13, w = 500, mono = false, col = C.sink, al = 'left', bl = 'alphabetic' } = {}) => { font(g, px, w, mono); g.fillStyle = col; g.textAlign = al; g.textBaseline = bl; g.fillText(s, x, y); };
/** 両対数・片対数のグラフの枠。lx・ly が true の軸は対数 */
function axes(g, box, [xa, xb, lx], [ya, yb, ly], fx, fy, xu, yu) {
  const tx = (v) => (lx ? Math.log10(v) : v), ty = (v) => (ly ? Math.log10(v) : v);
  const X = (v) => box.x + ((tx(v) - tx(xa)) / (tx(xb) - tx(xa))) * box.w, Y = (v) => box.y + box.h - ((ty(v) - ty(ya)) / (ty(yb) - ty(ya))) * box.h;
  const ticks = (a, b, lg, n) => {
    if (lg) { const r = []; for (let e = Math.ceil(Math.log10(a) - 1e-9); e <= Math.log10(b) + 1e-9; e++) r.push(10 ** e); return r; }
    const st = 10 ** Math.floor(Math.log10((b - a) / n)), m = [1, 2, 5, 10].find((q) => (b - a) / (q * st) <= n) * st, r = []; for (let v = Math.ceil(a / m) * m; v <= b + 1e-9; v += m) r.push(+v.toPrecision(6)); return r;
  };
  g.strokeStyle = C.grid; g.lineWidth = 1;
  for (const v of ticks(ya, yb, ly, 4)) { g.beginPath(); g.moveTo(box.x, Y(v)); g.lineTo(box.x + box.w, Y(v)); g.stroke(); text(g, fy(v), box.x - 5, Y(v), { mono: true, al: 'right', bl: 'middle' }); }
  let xt = ticks(xa, xb, lx, Math.max(2, Math.floor(box.w / 80)));
  if (xt.length > box.w / 46) xt = xt.filter((_, i) => i % 2 === 0);
  for (const v of xt) { g.beginPath(); g.moveTo(X(v), box.y); g.lineTo(X(v), box.y + box.h); g.stroke(); text(g, fx(v), X(v), box.y + box.h + 4, { mono: true, al: 'center', bl: 'top' }); }
  g.strokeStyle = C.grid2; g.strokeRect(box.x + 0.5, box.y + 0.5, box.w, box.h);
  text(g, xu, box.x + box.w, box.y + box.h + 34, { px: 12, col: C.ink3, al: 'right', bl: 'bottom' });
  text(g, yu, box.x + 6, box.y + 4, { px: 12, col: C.ink3, bl: 'top' });
  return { X, Y };
}
function curve(g, pts, col, dash, wd = 2, dOff = 0) { g.strokeStyle = col; g.lineWidth = wd; g.setLineDash(dash ? [6, 6] : []); g.lineDashOffset = dOff; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]); }
const fmtPct = (v) => (v >= 1 ? `${v * 100}` : `${+(v * 100).toPrecision(1)}`);
const fmtKm = (v) => (v >= 1 ? String(v) : String(v));

/* ===== 送電線の図（案 A の 1 行・案 C） ===== */
/** 発電機（丸の中に ～ か ⎓） */
function gen(g, x, y, r, kind) {
  g.strokeStyle = C.sink; g.lineWidth = 2; g.fillStyle = C.screen;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = kind === 'ac' ? C.ac : C.dc; g.lineWidth = 2; g.beginPath();
  if (kind === 'ac') { for (let k = 0; k <= 20; k++) { const u = k / 20, px = x - r * 0.6 + u * r * 1.2, py = y - Math.sin(u * Math.PI * 2) * r * 0.32; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); }
  else { g.moveTo(x - r * 0.55, y - r * 0.18); g.lineTo(x + r * 0.55, y - r * 0.18); g.stroke(); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x - r * 0.55, y + r * 0.22); g.lineTo(x + r * 0.55, y + r * 0.22); g.stroke(); g.setLineDash([]); }
}
/** 変圧器（重なる 2 つの丸）・変換所（斜線の箱） */
function stepDev(g, x, y, kind, s = 1) {
  g.lineWidth = 2; g.strokeStyle = C.sink; g.fillStyle = C.screen;
  if (kind === 'tr') { for (const dx of [-6 * s, 6 * s]) { g.beginPath(); g.arc(x + dx, y, 10 * s, 0, Math.PI * 2); g.stroke(); } }
  else { const a = 13 * s; g.fillRect(x - a, y - a, a * 2, a * 2); g.strokeRect(x - a, y - a, a * 2, a * 2); g.beginPath(); g.moveTo(x - a, y + a); g.lineTo(x + a, y - a); g.stroke(); text(g, '～', x - a * 0.45, y - a * 0.35, { px: 10 * s, col: C.ac, al: 'center', bl: 'middle' }); text(g, '⎓', x + a * 0.45, y + a * 0.4, { px: 11 * s, col: C.dc, al: 'center', bl: 'middle' }); }
}
/** 家（窓の明るさ 0〜1） */
function house(g, x, y, s, lit) {
  g.fillStyle = C.dark; g.strokeStyle = C.sink; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s, y - s * 1.1); g.lineTo(x, y - s * 1.9); g.lineTo(x + s, y - s * 1.1); g.lineTo(x + s, y); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = mix(C.dark, C.lit, lit); g.fillRect(x - s * 0.5, y - s * 1.05, s, s * 0.7);
  if (lit > 0.55) { g.save(); g.globalAlpha = (lit - 0.55) * 0.9; g.shadowColor = C.lit; g.shadowBlur = 10; g.fillRect(x - s * 0.5, y - s * 1.05, s, s * 0.7); g.restore(); }
}
/** 電球の明るさ（白熱電球の光は電力の 1.7 乗ほど） */
const litOf = (b) => Math.max(0, Math.min(1, b)) ** 1.7;
/** 電線（損失の割合で赤く光る）と電流の粒 */
function wires(g, x1, x2, yA, yB, o, sp, t) {
  const u = Math.max(0, Math.min(1, (Math.log10(Math.max(o.r.pLine / o.r.pIn, 1e-6)) + 2) / 2));
  const col = mix(C.wire, C.hot, u);
  g.save(); g.strokeStyle = col; g.lineWidth = 3; if (u > 0.2) { g.shadowColor = C.hot; g.shadowBlur = 12 * u; }
  for (const y of [yA, yB]) { g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); }
  g.restore();
  /* 熱のゆらぎ */
  const n = Math.round(u * 14);
  g.strokeStyle = mix(C.screen, C.hot, 0.75); g.lineWidth = 1.3;
  for (let k = 0; k < n; k++) {
    const px = x1 + ((k + 0.5) / n) * (x2 - x1), ph = (t * 0.6 + k * 0.37) % 1, py = yA - 6 - ph * 16;
    g.globalAlpha = 1 - ph; g.beginPath(); for (let j = 0; j <= 6; j++) { const yy = py - j * 1.6, xx = px + Math.sin(j * 1.4 + t * 5 + k) * 2; j ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke();
  }
  g.globalAlpha = 1;
  /* 電流の粒。直流は一方向、交流は行き来する。速さは電流の 0.5 乗 */
  const gap = 16, off = o.kind === 'ac' ? (sp / (2 * Math.PI * 0.7)) * Math.sin(2 * Math.PI * 0.7 * t) : (sp * t) % gap;
  g.fillStyle = o.kind === 'ac' ? C.ac : C.dc;
  for (let x = x1 + (((off % gap) + gap) % gap); x < x2; x += gap) { g.beginPath(); g.arc(x, yA, 2.4, 0, 7); g.fill(); }
  for (let x = x2 - (((off % gap) + gap) % gap); x > x1; x -= gap) { g.beginPath(); g.arc(x, yB, 2.4, 0, 7); g.fill(); }
}
/** 1 本の送電の絵。box の中に発電機・装置・電線・町 */
function lineFig(g, box, o, sp, t, big = false) {
  const cy = box.y + box.h * (big ? 0.34 : 0.6), gap = big ? 11 : 7, rG = big ? 18 : 13;
  const gx = box.x + rG + 4; gen(g, gx, cy, rG, o.kind === 'dc' && o.step === 'cv' ? 'ac' : o.kind);
  let x1 = gx + rG, x2 = box.x + box.w - (big ? 86 : 70);
  g.strokeStyle = C.sink; g.lineWidth = 2;
  if (o.step !== 'none') {
    const s = big ? 1.25 : 1; stepDev(g, x1 + 22 * s, cy, o.step, s); stepDev(g, x2 - 22 * s, cy, o.step, s);
    g.beginPath(); g.moveTo(x1, cy); g.lineTo(x1 + 8 * s, cy); g.moveTo(x2 - 8 * s, cy); g.lineTo(x2, cy); g.stroke();
    x1 += 36 * s; x2 -= 36 * s;
  }
  wires(g, x1, x2, cy - gap, cy + gap, o, sp, t);
  /* 町 */
  const hx = box.x + box.w - (big ? 64 : 50), s = big ? 10 : 8, lit = litOf(o.r.bright);
  g.strokeStyle = C.sink; g.lineWidth = 2; g.beginPath(); g.moveTo(x2, cy); g.lineTo(hx - s * 2, cy); g.stroke();
  for (const [dx, dy] of [[-s * 1.2, 0], [s * 1.3, -s * 0.2], [s * 3.6, 0]]) house(g, hx + dx, cy + s + dy + 4, s, lit);
  /* 値 */
  const px = big ? 15 : 13;
  text(g, fmtV(o.V), x1 + 2, cy - gap - 8, { px, mono: true, col: C.ink, bl: 'bottom' });
  const vEnd = o.step === 'none' ? o.r.Vend : o.r.Vend;
  text(g, fmtV(vEnd), x2 - 2, cy - gap - 8, { px, mono: true, col: o.r.Vend < o.V * 0.9 ? C.warn : C.ink, al: 'right', bl: 'bottom' });
  text(g, fmtA(o.r.I), (x1 + x2) / 2, cy + gap + 7, { px, mono: true, col: o.kind === 'ac' ? C.ac : C.dc, al: 'center', bl: 'top' });
  if (big) powerBand(g, x1, x2, box.y + box.h - 6, 30, o);
}
/** 電力の帯。左の太さが送る電力、電線の損失の分だけ細り、削れた分は熱 */
function powerBand(g, x1, x2, yb, H, o) {
  const keep = 1 - o.r.pLine / (o.r.pLoad + o.r.pLine), col = o.kind === 'ac' ? C.ac : C.dc;
  g.fillStyle = mix(C.screen, C.hot, 0.55); g.beginPath(); g.moveTo(x1, yb - H); g.lineTo(x2, yb - H * keep); g.lineTo(x2, yb - H); g.closePath(); g.fill();
  g.fillStyle = mix(C.screen, col, 0.7); g.beginPath(); g.moveTo(x1, yb); g.lineTo(x1, yb - H); g.lineTo(x2, yb - H * keep); g.lineTo(x2, yb); g.closePath(); g.fill();
  text(g, `送る ${fmtP(o.r.pLoad + o.r.pLine)}`, x1 + 6, yb - H / 2, { px: 13, w: 700, mono: true, col: C.screen, bl: 'middle' });
  text(g, `届く ${fmtP(o.r.pLoad)}`, x2 + 6, yb - (H * keep) / 2, { px: 13, w: 700, mono: true, col: C.ink, bl: 'middle' });
  if (keep < 0.97) text(g, `熱 ${fmtP(o.r.pLine)}`, x2 - 6, yb - H - 4, { px: 13, w: 700, mono: true, col: C.hot, al: 'right', bl: 'bottom' });
}

/* ===== 案 A ===== */
function drawRows(g, w, h, t) {
  const rows = R.rows, n = rows.length, top = 4, rh = (h - top) / n, Imax = Math.max(...rows.map((o) => o.r.I));
  rows.forEach((o, k) => {
    const y = top + k * rh;
    if (k) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); }
    text(g, o.tag, 12, y + 10, { px: 14, w: 700, col: o.kind === 'ac' ? C.ac : C.dc, bl: 'top' });
    font(g, 14, 700); const tw = g.measureText(o.tag).width;
    text(g, o.sub, 20 + tw, y + 10, { px: 13, col: C.ink2, bl: 'top' });
    text(g, `損失 ${pct(o.r.lossFrac)}`, w - 12, y + 9, { px: 15, w: 700, mono: true, col: o.r.lossFrac > 0.1 ? C.warn : C.ink, al: 'right', bl: 'top' });
    lineFig(g, { x: 8, y: y + 18, w: w - 16, h: rh - 18 }, o, 14 + 66 * Math.sqrt(o.r.I / Imax), t);
  });
}
function drawLossDist(g, w, h) {
  const box = { x: 54, y: 12, w: w - 70, h: h - 50 };
  const { X, Y } = axes(g, box, [0.1, 2000, true], [1e-3, 1, true], (v) => (v < 1 ? String(v) : String(v)), fmtPct, '距離 km', '損失 %');
  const ya = (v) => Y(Math.max(1e-3, Math.min(1, v)));
  /* そのままの 2 本は重なるので、破線を互い違いに */
  R.rows.forEach((o, i) => curve(g, LGRID.map((L, k) => [X(Math.min(L, 2000)), ya(R.curves[k][i])]).filter(([x]) => x <= box.x + box.w + 1), o.kind === 'ac' ? C.ac : C.dc, o.dash, 2, o.key === 'a0' ? 6 : 0));
  g.strokeStyle = C.ink2; g.setLineDash([2, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(X(S.L), box.y); g.lineTo(X(S.L), box.y + box.h); g.stroke(); g.setLineDash([]);
  for (const o of R.rows) { g.fillStyle = o.kind === 'ac' ? C.ac : C.dc; g.beginPath(); g.arc(X(S.L), ya(o.r.lossFrac), 4, 0, 7); g.fill(); }
  text(g, fmtL(S.L), X(S.L) + 5, box.y + 4, { mono: true, col: C.ink2, bl: 'top' });
}
function tableA() {
  return `<table class="tx-tbl"><thead><tr><th>方式</th><th>電流</th><th>損失</th><th>届く電力</th></tr></thead><tbody>${R.rows.map((o) => `<tr><td><i class="sw${o.dash ? ' d' : ''}" style="color:${o.kind === 'ac' ? C.ac : C.dc}"></i>${o.tag}・${o.sub.split(' ')[0]}</td><td>${fmtA(o.r.I)}</td><td class="${o.r.lossFrac > 0.1 ? 'ng' : ''}">${pct(o.r.lossFrac)}</td><td>${fmtP(o.r.pOut)}</td></tr>`).join('')}</tbody></table>`;
}

/* ===== 案 B ===== */
const TOWN = makeTown();
function mapGeom(w, h) {
  const T = TOWN, kw = (T.nx - 1) * T.step, kh = (T.ny - 1) * T.step, s = Math.min((w - 40) / kw, (h - 46) / kh);
  return { s, x0: (w - kw * s) / 2, y0: 14 + (h - 46 - kh * s) / 2 };
}
function drawMap(g, w, h, t) {
  const T = TOWN, sol = R.sol, G = mapGeom(w, h), P = (x, y) => [G.x0 + x * G.s, G.y0 + y * G.s];
  drawMap.geom = G;
  /* 道 */
  g.strokeStyle = mix(C.screen, C.grid2, 0.45); g.lineWidth = Math.max(3, G.s * 0.045); g.lineCap = 'round';
  for (const e of T.edges) { const [ax, ay] = P(T.nodes[e.a].x, T.nodes[e.a].y), [bx, by] = P(T.nodes[e.b].x, T.nodes[e.b].y); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); }
  /* 電線。太さは電流、色は 1 km あたりの損失 */
  const Imax = Math.max(...sol.I), lossKm = sol.I.map((I) => (I * I * sol.rE) / T.step), lmax = Math.max(...lossKm);
  for (let n = 0; n < T.nodes.length; n++) {
    const p = sol.par[n]; if (p < 0) continue; const e = sol.pe[n], I = sol.I[e]; if (I <= 0) continue;
    const [ax, ay] = P(T.nodes[p].x, T.nodes[p].y), [bx, by] = P(T.nodes[n].x, T.nodes[n].y), u = Math.sqrt(lossKm[e] / lmax) * Math.min(1, sol.lossFrac * 6);
    g.strokeStyle = mix(mix(C.screen, C.wire, 0.75), C.hot, u); g.lineWidth = 1 + 3 * Math.sqrt(I / Imax);
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  }
  g.lineCap = 'butt';
  /* 柱上変圧器 */
  if (S.mode === 'ac') { const has = new Set(T.houses.map((hh) => hh.node)); g.strokeStyle = C.ac; g.lineWidth = 1.2; for (const n of has) { if (S.plants.includes(n)) continue; const [x, y] = P(T.nodes[n].x, T.nodes[n].y); g.beginPath(); g.arc(x - 2, y, 3, 0, 7); g.arc(x + 2, y, 3, 0, 7); g.stroke(); } }
  /* 家 */
  const hs = Math.max(1.5, Math.min(3, G.s * 0.015));
  T.houses.forEach((hh, k) => { const [x, y] = P(hh.x, hh.y), lit = litOf((sol.hv[k] / sol.nom) ** 2); g.fillStyle = mix(C.dark, C.lit, lit); g.fillRect(x - hs, y - hs, hs * 2, hs * 2); g.strokeStyle = C.grid2; g.lineWidth = 1; g.strokeRect(x - hs - 0.5, y - hs - 0.5, hs * 2 + 1, hs * 2 + 1); if (lit > 0.7) { g.save(); g.globalAlpha = 0.35 * (lit - 0.7) / 0.3; g.fillStyle = C.lit; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.restore(); } });
  /* 発電所 */
  for (const n of S.plants) { const [x, y] = P(T.nodes[n].x, T.nodes[n].y); gen(g, x, y, 11, S.mode === 'dc' ? 'dc' : 'ac'); }
  /* 縮尺 */
  const bx = G.x0, by = h - 16; g.strokeStyle = C.sink; g.lineWidth = 2; g.beginPath(); g.moveTo(bx, by - 4); g.lineTo(bx, by); g.lineTo(bx + 0.5 * G.s, by); g.lineTo(bx + 0.5 * G.s, by - 4); g.stroke();
  text(g, '500 m', bx + 0.5 * G.s + 6, by, { mono: true, bl: 'middle' });
  if (w > 600) text(g, '交点を押して発電所を追加・削除', w - G.x0, by, { px: 12, col: C.ink3, al: 'right', bl: 'middle' });
}
/** 発電所からの道のりと家の電圧 */
function drawScatter(g, w, h) {
  const T = TOWN, sol = R.sol, box = { x: 54, y: 12, w: w - 70, h: h - 50 };
  const dist = new Array(T.nodes.length).fill(0);
  for (let n = 0; n < T.nodes.length; n++) { let m = n, d = 0; while (sol.par[m] >= 0) { d += T.step; m = sol.par[m]; } dist[n] = d; }
  const dmax = Math.max(1, ...dist);
  const { X, Y } = axes(g, box, [0, dmax, false], [0, 110, false], (v) => String(v), (v) => String(v), '発電所からの道のり km', '家の電圧 %');
  g.strokeStyle = C.ink3; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(box.x, Y(90)); g.lineTo(box.x + box.w, Y(90)); g.stroke(); g.setLineDash([]);
  text(g, '90 %', box.x + box.w - 4, Y(90) - 3, { mono: true, col: C.ink3, al: 'right', bl: 'bottom' });
  T.houses.forEach((hh, k) => { const v = (sol.hv[k] / sol.nom) * 100; g.fillStyle = mix(C.dark, C.lit, litOf((v / 100) ** 2) * 0.85 + 0.15); g.beginPath(); g.arc(X(dist[hh.node] + hh.u * 0), Y(Math.min(110, v)), 3, 0, 7); g.fill(); });
}
function resultsB() {
  const sol = R.sol, ok = sol.hv.filter((v) => v >= sol.nom * 0.9).length, mn = Math.min(...sol.hv);
  const m = (dt, dd) => `<div class="m"><dt>${dt}</dt><dd>${dd}</dd></div>`;
  return m('明るい家', `${ok} / ${sol.hv.length} 軒<small>電圧 90 % 以上</small>`) + m('最も暗い家', `<span class="${mn < sol.nom * 0.9 ? 'ng' : ''}">${sig(mn)} V</span><small>定格 ${sol.nom} V</small>`)
    + m('損失', `<span class="${sol.lossFrac > 0.1 ? 'ng' : ''}">${pct(sol.lossFrac)}</span><small>${fmtP(sol.loss)}</small>`) + m('発電所', `${S.plants.length} か所<small>送り出し ${fmtV(sol.Vs)}</small>`);
}

/* ===== 案 C ===== */
function drawOne(g, w, h, t) {
  const o = { kind: S.ac === 'ac' ? 'ac' : 'dc', step: 'none', V: S.V, r: R.one };
  lineFig(g, { x: 10, y: 8, w: w - 20, h: h - 16 }, o, 10 + 70 * Math.min(1, Math.sqrt(R.one.I / Math.max(R.one.I, S.P / 6600))), t, true);
}
function drawLossV(g, w, h) {
  const box = { x: 54, y: 12, w: w - 70, h: h - 50 };
  const { X, Y } = axes(g, box, [100, 1e6, true], [1e-5, 1, true], (v) => fmtV(v).replace(' ', ''), fmtPct, '送電の電圧', '損失 %');
  const col = S.ac === 'ac' ? C.ac : C.dc, ya = (v) => Y(Math.max(1e-5, Math.min(1, v)));
  [0, 1, 2].forEach((i) => { curve(g, R.vgrid.map((V, k) => [X(V), ya(R.vcurve[i][k])]), i === 1 ? col : mix(C.screen, col, 0.45), false, i === 1 ? 2.4 : 1.4); });
  const lab = [`${fmtL(S.L / 10)}`, null, `${fmtL(S.L * 10)}`];
  [0, 2].forEach((i) => { const k = R.vcurve[i].findIndex((v) => v < 1e-3); if (k > 0) text(g, lab[i], X(R.vgrid[k]) + 6, ya(R.vcurve[i][k]), { px: 12, mono: true, col: C.ink3, bl: 'middle' }); });
  g.fillStyle = col; g.beginPath(); g.arc(X(S.V), ya(R.one.lossFrac), 5, 0, 7); g.fill();
  text(g, `${fmtL(S.L)}・${pct(R.one.lossFrac)}`, X(S.V) + 8, ya(R.one.lossFrac) - 6, { mono: true, col: C.ink, bl: 'bottom' });
}
/** 今の損失のまま電圧だけ変えたら要る電線の太さ（損失は電圧の 2 乗に反比例）。3 つとも同じ縮尺 */
function drawCircles(g, w, h) {
  const col = S.ac === 'ac' ? C.ac : C.dc, list = [[S.V / 10, '電圧 1/10'], [S.V, '今'], [S.V * 10, '電圧 ×10']], area = h - 84, cw = (w - 20) / 3, cy = 10 + area / 2;
  list.forEach(([V, tag], k) => {
    const A = S.A * (S.V / V) ** 2, d = area * Math.sqrt(A / (S.A * 100)), x = 10 + cw * (k + 0.5), cur = k === 1;
    g.fillStyle = cur ? col : C.wire; g.beginPath(); g.arc(x, cy, Math.max(1.2, d / 2), 0, 7); g.fill();
    const dm = 2 * Math.sqrt(A / Math.PI), ds = dm < 10 ? `${sig(dm, 2)} mm` : dm < 1000 ? `${sig(dm / 10, 2)} cm` : `${sig(dm / 1000, 2)} m`, t = A * 2.7e-3;
    text(g, tag, x, h - 70, { px: 12, col: cur ? col : C.ink3, al: 'center', bl: 'top' });
    text(g, fmtV(V), x, h - 54, { px: 15, w: 700, mono: true, col: cur ? C.ink : C.ink2, al: 'center', bl: 'top' });
    text(g, `直径 ${ds}`, x, h - 34, { mono: true, col: C.ink2, al: 'center', bl: 'top' });
    text(g, `${t >= 1000 ? `${sig(t / 1000)} 千 t` : t >= 1 ? `${sig(t)} t` : `${sig(t * 1000)} kg`}/km`, x, h - 17, { px: 12, mono: true, col: C.ink3, al: 'center', bl: 'top' });
  });
}
function resultsC() {
  const o = R.one, m = (dt, dd) => `<div class="m"><dt>${dt}</dt><dd>${dd}</dd></div>`;
  return m('電流', `<span class="${o.I > o.amp ? 'ng' : ''}">${fmtA(o.I)}</span><small>電力 ÷ 電圧・上限 ${fmtA(o.amp)}</small>`) + m('損失', o.short ? '<span class="ng">送れない</span><small>損失が送る電力以上</small>' : `<span class="${o.lossFrac > 0.1 ? 'ng' : ''}">${pct(o.lossFrac)}</span><small>${fmtP(o.loss)}</small>`)
    + m('町の電圧', `<span class="${o.Vend < S.V * 0.9 ? 'ng' : ''}">${fmtV(o.Vend)}</span><small>送り出し ${fmtV(S.V)}</small>`) + m('電線の抵抗', `${sig(o.R)} Ω<small>往復 ${fmtL(S.L * 2)}</small>`);
}

/* ===== 案 D ===== */
function drawWave(g, w, h, t) {
  const half = (w - 30) / 2, rowsH = (h - 30) / 3, f = 0.5, sp = 1.6; // 見せる周波数（1 秒に 0.5 回）と窓の長さ（秒）
  [['dc', '直流'], ['ac', '交流']].forEach(([kind, name], c) => {
    const x0 = 10 + c * (half + 10), col = kind === 'ac' ? C.ac : C.dc;
    text(g, name, x0 + 4, 6, { px: 14, w: 700, col, bl: 'top' });
    const rows = [['電圧', (u) => (kind === 'ac' ? Math.SQRT2 * Math.sin(u) : 1), 1.6, '100 V', kind === 'ac' ? '山 141 V' : ''], ['電流', (u) => (kind === 'ac' ? Math.SQRT2 * Math.sin(u) : 1), 1.6, '10 A', ''], ['発熱', (u) => (kind === 'ac' ? 2 * Math.sin(u) ** 2 : 1), 2.2, '平均 1 kW', '']];
    rows.forEach(([lab, fn, top, note, peak], r) => {
      const y0 = 26 + r * rowsH, mid = r === 2 ? y0 + rowsH - 8 : y0 + rowsH / 2, amp = r === 2 ? (rowsH - 14) / top : (rowsH / 2 - 6) / top;
      g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 40, mid); g.lineTo(x0 + half, mid); g.stroke();
      text(g, lab, x0 + 4, mid, { px: 12, col: C.ink3, bl: 'middle' });
      /* 実効値・平均の破線 */
      g.strokeStyle = C.ink3; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x0 + 40, mid - amp); g.lineTo(x0 + half, mid - amp); g.stroke(); g.setLineDash([]);
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
      for (let k = 0; k <= 120; k++) { const u = k / 120, px = x0 + 40 + u * (half - 40), ph = 2 * Math.PI * f * (t - (1 - u) * sp / f); const py = mid - fn(ph) * amp; k ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.stroke();
      if (kind === 'dc') text(g, note, x0 + half - 2, mid - amp + 3, { px: 12, mono: true, col: C.ink2, al: 'right', bl: 'top' });
      if (peak) { g.strokeStyle = C.warn; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x0 + 40, mid - Math.SQRT2 * amp); g.lineTo(x0 + half, mid - Math.SQRT2 * amp); g.stroke(); g.setLineDash([]); text(g, peak, x0 + 44, mid - Math.SQRT2 * amp - 2, { px: 12, mono: true, col: C.warn, bl: 'bottom' }); }
    });
  });
}
function drawTrans(g, w, h, t) {
  const ac = S.trAc === 'ac', cx0 = w / 2, cy = h / 2 - 8, cw = Math.min(200, w * 0.34), ch = h - 66, f = 0.5;
  const lx = cx0 - cw / 2, rx = cx0 + cw / 2, ty = cy - ch / 2, by = cy + ch / 2;
  /* 鉄心 */
  g.strokeStyle = C.wire; g.lineWidth = 14; g.strokeRect(lx, ty, cw, ch);
  /* 磁束の矢印（交流は向きが変わり、直流は流し始めの後は一定で何も起きない） */
  const ph = Math.sin(2 * Math.PI * f * t), flux = ac ? ph : 1;
  g.fillStyle = C.screen; const n = 10;
  for (let k = 0; k < n; k++) {
    const u = (((k / n) + (ac ? 0 : 0)) % 1), per = 2 * (cw + ch); let d = u * per, x, y, dx, dy;
    if (d < cw) { x = lx + d; y = ty; dx = 1; dy = 0; } else if ((d -= cw) < ch) { x = rx; y = ty + d; dx = 0; dy = 1; } else if ((d -= ch) < cw) { x = rx - d; y = by; dx = -1; dy = 0; } else { d -= cw; x = lx; y = by - d; dx = 0; dy = -1; }
    const s = 5 * Math.abs(flux), sg = Math.sign(flux) || 1;
    g.save(); g.globalAlpha = ac ? 0.35 + 0.65 * Math.abs(flux) : 0.35; g.fillStyle = C.screen; g.beginPath(); g.moveTo(x + dx * s * sg, y + dy * s * sg); g.lineTo(x - dx * s * sg - dy * 4, y - dy * s * sg + dx * 4); g.lineTo(x - dx * s * sg + dy * 4, y - dy * s * sg - dx * 4); g.closePath(); g.fill(); g.restore();
  }
  /* 巻線 */
  const coil = (x, turns, col, i) => { g.strokeStyle = col; g.lineWidth = 2.2; const top = cy - ch * 0.32, bot = cy + ch * 0.32; for (let k = 0; k < turns; k++) { const y = top + ((k + 0.5) / turns) * (bot - top); g.beginPath(); g.ellipse(x, y, 13, 3.2, 0, 0, Math.PI * 2); g.stroke(); } };
  coil(lx, 5, ac ? C.ac : C.dc); coil(rx, 12, ac ? C.ac : C.dc);
  /* 両側の波形 */
  const mini = (x0, y0, ww, hh, fn, col, lab) => { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + ww, y0); g.stroke(); g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let k = 0; k <= 60; k++) { const u = k / 60, p = 2 * Math.PI * f * (t - (1 - u) * 3), py = y0 - fn(p) * hh; k ? g.lineTo(x0 + u * ww, py) : g.moveTo(x0 + u * ww, py); } g.stroke(); text(g, lab, x0 + ww / 2, y0 + hh + 8, { mono: true, col: C.ink, al: 'center', bl: 'top' }); };
  const ww = Math.min(140, lx - 40);
  mini(lx - 26 - ww, cy, ww, 22, (p) => (ac ? Math.sin(p) : 0.7), ac ? C.ac : C.dc, ac ? '6.6 kV' : '6.6 kV');
  mini(rx + 26, cy, ww, 22, (p) => (ac ? Math.sin(p) : 0), ac ? C.ac : C.dc, ac ? '66 kV' : '0 V');
  text(g, '巻数 1 : 10', cx0, cy, { px: 13, col: C.ink2, al: 'center', bl: 'middle' });
  text(g, '1 次', lx, by + 12, { px: 12, col: C.ink3, al: 'center', bl: 'top' }); text(g, '2 次', rx, by + 12, { px: 12, col: C.ink3, al: 'center', bl: 'top' });
}
function drawDist(g, w, h) {
  const box = { x: 54, y: 12, w: w - 70, h: h - 50 }, pts = R.dgrid, top = Math.min(0.3, Math.max(0.05, ...pts.filter((p) => !p.dc.short).map((p) => p.dc.lossFrac)) * 1.8);
  const { X, Y } = axes(g, box, [0, R.lmax, false], [0, top, false], (v) => String(v), (v) => `${+(v * 100).toPrecision(2)}`, '距離 km', '損失 %');
  const yc = (v) => Y(Math.min(top, v));
  /* 交流が送れない範囲 */
  const bad = pts.filter((p) => p.ac.short);
  if (bad.length) { const i0 = pts.indexOf(bad[0]), x = X(i0 > 0 ? pts[i0 - 1].L : 0); g.fillStyle = mix(C.screen, C.warn, 0.1); g.fillRect(x, box.y, box.x + box.w - x, box.h); text(g, '交流は送れない', x + 6, box.y + box.h - 6, { px: 13, w: 700, col: C.warn, bl: 'bottom' }); }
  curve(g, pts.filter((p) => !p.ac.short).map((p) => [X(p.L), yc(p.ac.lossFrac)]), C.ac, false, 2.4);
  curve(g, pts.map((p) => [X(p.L), yc(p.dc.lossFrac)]), C.dc, false, 2.4);
  /* 逆転する距離 */
  const cross = pts.find((p) => p.dc.lossFrac < p.ac.lossFrac && !p.ac.short);
  if (cross && cross !== pts[0]) { g.strokeStyle = C.ink3; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(cross.L), box.y); g.lineTo(X(cross.L), box.y + box.h); g.stroke(); g.setLineDash([]); text(g, `逆転 ${Math.round(cross.L)} km`, X(cross.L) + 5, box.y + 20, { mono: true, col: C.ink2, bl: 'top' }); }
  g.strokeStyle = C.ink2; g.setLineDash([2, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(X(S.L), box.y); g.lineTo(X(S.L), box.y + box.h); g.stroke(); g.setLineDash([]);
  for (const [r, col] of [[R.ac, C.ac], [R.dc, C.dc]]) if (!r.short) { g.fillStyle = col; g.beginPath(); g.arc(X(S.L), yc(r.lossFrac), 4.5, 0, 7); g.fill(); }
}
function tableD() {
  const a = R.ac, d = R.dc, ng = (b) => (b ? ' class="ng"' : '');
  const why = a.hot ? '電流が上限超え' : a.volt ? '電圧を保てない' : '';
  return `<table class="tx-tbl"><thead><tr><th></th><th>交流・三相</th><th>直流・±</th></tr></thead><tbody>
  <tr><td>電線</td><td>${3 * S.nb} 本</td><td>${2 * S.nb} 本</td></tr>
  <tr><td>損失</td><td${ng(a.short)}>${a.short ? '送れない' : pct(a.lossFrac)}</td><td${ng(d.short)}>${d.short ? '送れない' : pct(d.lossFrac)}</td></tr>
  <tr><td>うち電線</td><td>${a.short ? '—' : pct(a.pLine / a.pIn)}</td><td>${pct(d.pLine / d.pIn)}</td></tr>
  <tr><td>うち変圧器・変換所</td><td>${a.short ? '—' : pct(1 - ETA_TR ** 2)}</td><td>${pct(1 - ETA_CV ** 2)}</td></tr>
  <tr><td>電流（1 本）</td><td${ng(a.hot)}>${fmtA(a.Imax / S.nb)}</td><td${ng(d.hot)}>${fmtA(d.I / S.nb)}</td></tr>
  <tr><td>うち充電電流</td><td>${fmtA(a.Ic / S.nb)}</td><td>0 A</td></tr>
  <tr><td>町の電圧</td><td${ng(a.volt)}>${fmtV(a.Vr)}</td><td>±${fmtV(d.Vr)}</td></tr>
  </tbody></table>${why ? `<p class="tx-say" data-w="x">交流: ${why}</p>` : ''}`;
}

/* ===== しくみ（共通） ===== */
function howto() {
  const s = (inner) => `<svg class="tx-mini" viewBox="0 0 150 66" aria-hidden="true">${inner}</svg>`;
  const L = [
    ['電力 ＝ 電圧 × 電流', s('<rect class="a" x="18" y="8" width="18" height="48"/><rect class="a" x="62" y="38" width="72" height="18"/><text x="27" y="64">高い電圧</text><text x="98" y="32">低い電圧</text>'), '同じ電力なら電圧が高いほど小さな電流'],
    ['損失 ＝ 電流² × 抵抗', s('<rect class="fh" x="14" y="27" width="122" height="12" rx="2"/><path class="k t" d="M60 20l8-6 8 6M76 20l8-6 8 6"/><text x="75" y="58">I² R</text>'), '電流が半分なら損失は 1/4'],
    ['抵抗は長さに比例', s('<path class="k" d="M14 20H74"/><path class="k" d="M14 44H136"/><text x="96" y="24">R</text><text x="140" y="36" style="text-anchor:end">2R</text>'), '直流も交流も同じ'],
    ['電圧 10 倍で損失 1/100', s('<path class="k t" d="M16 8V58H140"/><path class="h" d="M20 12L136 54"/><text x="110" y="24">傾き −2</text>'), '損失は電圧の 2 乗に反比例'],
    ['変圧器', s('<circle class="a" cx="66" cy="33" r="18"/><circle class="a" cx="84" cy="33" r="18"/><path class="k" d="M8 33h40M102 33h40"/>'), '交流だけ。巻数の比で電圧を変更'],
    ['変換所', s('<rect class="k" x="56" y="12" width="40" height="40"/><path class="k" d="M56 52L96 12"/><path class="a t" d="M60 24c3-4 6 4 9 0"/><path class="d t" d="M80 42h10"/><path class="k" d="M8 32h48M96 32h46"/>'), '直流の電圧を変える設備。1 か所で 0.7 % ほどの損失'],
    ['実効値', s('<path class="k t" d="M10 33H140"/><path class="a" d="M10 33C25 0 40 0 47 33S70 66 84 33 107 0 121 33"/><path class="k dd t" d="M10 17H140"/><path class="h dd t" d="M10 11H140"/><text x="135" y="64" style="text-anchor:end">100 V と山 141 V</text>'), '発熱は同じ値の直流と等しく、絶縁は山に合わせる'],
    ['充電電流', s('<circle class="k" cx="40" cy="33" r="22"/><circle class="fa" cx="40" cy="33" r="8"/><path class="k t" d="M78 33h62M96 22v22M104 22v22"/><text x="118" y="60">C</text>'), 'ケーブルは静電容量が大きく、交流では充電のための電流が流れ続ける'],
  ];
  return pnl('送電のしくみ', `<ol class="tx-how">${L.map(([hh, fig, d], k) => `<li><h3><b>${k + 1}</b>${hh}</h3>${fig}<p>${d}</p></li>`).join('')}</ol>`, '', 'tx-howp');
}

/* ===== 画面の案 ===== */
const resP = (inner) => pnl('結果', inner);
const LAYOUT = {
  A: () => `<div class="tx-grid"><div class="tx-main">${pnl('送電線', `${cv('rows', 'tx-hRows', '4 つの方式の送電線。電流の粒・電線の熱・町の明かり')}${legend([[C.dc, '直流'], [C.ac, '交流'], [C.hot, '電線の熱']])}`)}${pnl('距離と損失', `${cv('ldist', 'tx-hG', '距離と損失の割合のグラフ')}${legend([[C.dc, '直流・そのまま', true], [C.ac, '交流・そのまま', true], [C.ac, '交流・変圧器'], [C.dc, '直流・変換所']])}`)}</div>
    <div class="tx-side">${resP('<div data-res></div>')}${pnl('送電', `<div class="ptab">${scRow('P', '送る電力', 'W', '<i>P</i>')}${scRow('L', '距離', 'km', '<i>L</i>')}${scRow('A', '電線の太さ', 'mm²', '<i>A</i>')}</div>`)}${pnl('電圧', `<div class="ptab">${scRow('Vlo', '発電の電圧', 'V')}${scRow('Vhi', '送電の電圧', 'V')}</div>`)}</div>${howto()}</div>`,
  B: () => `<div class="tx-grid"><div class="tx-main">${pnl('町', `<div class="tx-tools"><div class="seg" role="group" aria-label="方式"><button type="button" data-set="mode" data-v="dc">直流 110 V</button><button type="button" data-set="mode" data-v="ac0">交流 110 V</button><button type="button" data-set="mode" data-v="ac">交流 6.6 kV と変圧器</button></div><button type="button" class="chip" data-act="plants">発電所を 1 か所に</button></div>${cv('map', 'tx-hMap tx-click', '町の地図。家の明かりと電線の熱')}${legend([[C.lit, '明るい家'], [C.dark, '暗い家'], [C.hot, '電線の熱'], [C.ac, '柱上変圧器']])}`)}${pnl('道のりと電圧', cv('scat', 'tx-hScat', '発電所からの道のりと家の電圧'))}</div>
    <div class="tx-side">${resP('<dl class="metrics tx-res" data-res></dl>')}${pnl('配電', `<div class="ptab">${scRow('Ab', '電線の太さ', 'mm²', '<i>A</i>')}${scRow('Ph', '1 軒の電力', 'W')}</div>`)}</div>${howto()}</div>`,
  C: () => `<div class="tx-grid"><div class="tx-main">${pnl('送電線', `<div class="tx-tools">${chips('V', LISTS.V.map((v) => [v, fmtV(v)]), 'tx-vchips')}</div>${cv('one', 'tx-hOne', '送電線の電流の粒と電線の熱')}${say}`)}${pnl('電圧と損失', `${cv('lossv', 'tx-hG', '送電の電圧と損失の割合のグラフ')}`)}${pnl('同じ損失にする電線の太さ', cv('circ', 'tx-hCirc', '電圧ごとの同じ損失になる電線の断面'))}</div>
    <div class="tx-side">${resP('<dl class="metrics tx-res" data-res></dl>')}${pnl('送電', `<div class="ptab">${segRow('ac', '方式', [['dc', '直流'], ['ac', '交流']])}${scRow('P', '送る電力', 'W', '<i>P</i>')}${scRow('L', '距離', 'km', '<i>L</i>')}${scRow('A', '電線の太さ', 'mm²', '<i>A</i>')}</div>`)}</div>${howto()}</div>`,
  D: () => `<div class="tx-grid"><div class="tx-main"><div class="tx-tools">${chips('scen', Object.entries(SCEN).map(([k, s]) => [k, s.n]))}</div>${pnl('距離と損失', `${cv('dist', 'tx-hG', '三相の交流と直流の距離と損失')}${legend([[C.ac, '交流・三相'], [C.dc, '直流・±']])}`)}<div class="tx-c2">${pnl('同じ実効値の波形', cv('wave', 'tx-hWave', '直流と交流の電圧・電流・発熱の波形'))}${pnl('変圧器', cv('trans', 'tx-hTr', '変圧器の鉄心の磁束と両側の電圧'), '<div class="seg" role="group" aria-label="流す電気"><button type="button" data-set="trAc" data-v="ac">交流</button><button type="button" data-set="trAc" data-v="dc">直流</button></div>')}</div></div>
    <div class="tx-side">${resP('<div data-res></div>')}${pnl('送電', `<div class="ptab">${segRow('kind', '線', [['oh', '架空線'], ['cable', 'ケーブル']])}${scRow('P', '送る電力', 'W', '<i>P</i>')}${scRow('L', '距離', 'km', '<i>L</i>')}${scRow('Vd', '電圧', 'V', '<i>V</i>')}${scRow('A', '電線の太さ', 'mm²', '<i>A</i>')}${scRow('nb', '1 相の電線', '本')}</div>`)}</div>${howto()}</div>`,
};

/* ===== 同期 ===== */
function sync() {
  for (const b of $$('[data-set]')) b.setAttribute('aria-pressed', String(S[b.dataset.set]) === b.dataset.v);
  for (const e of $$('[data-sc]')) {
    const k = e.dataset.sc, s = SC[k], v = s.get();
    e.querySelector('.sc-v').textContent = (scFmt[k] ?? String)(v);
    e.querySelector('.sc-f').style.cssText = `left:0;width:${(Math.max(0, s.list.indexOf(v)) / (s.list.length - 1)) * 100}%`;
  }
  const subs = {};
  subs.A = `${sig(rKm(S.A))} Ω/km`;
  subs.Ab = `銅・${sig(rKm(S.Ab, 'cu'))} Ω/km`;
  subs.Vd = '直流は ±';
  subs.P = S.opt === 'A' || S.opt === 'C' ? `${sig(S.P / 3e3)} 軒ほど` : '';
  for (const e of $$('[data-sub]')) e.textContent = subs[e.dataset.sub] ?? '';
  const el = $('[data-res]');
  if (el) el.innerHTML = S.opt === 'A' ? tableA() : S.opt === 'B' ? resultsB() : S.opt === 'C' ? resultsC() : tableD();
  const sy = $('[data-say]');
  if (sy && S.opt === 'C') {
    if (R.prev && R.prev.V !== S.V) { const r = S.V / R.prev.V; sy.textContent = `電圧 ${ratio(r)} → 電流 ${ratio(R.one.I / R.prev.I)} → 損失 ${ratio(R.one.loss / R.prev.loss)}`; }
    else sy.textContent = '電圧を選んで比較';
  }
}
/* ===== 描画 ===== */
function draw() {
  const t = S.t;
  for (const c of $$('canvas[data-cv]')) {
    if (!c.clientWidth) continue;
    const { g, w, h } = fit(c), k = c.dataset.cv;
    if (k === 'rows') drawRows(g, w, h, t); else if (k === 'ldist') drawLossDist(g, w, h);
    else if (k === 'map') drawMap(g, w, h, t); else if (k === 'scat') drawScatter(g, w, h);
    else if (k === 'one') drawOne(g, w, h, t); else if (k === 'lossv') drawLossV(g, w, h); else if (k === 'circ') drawCircles(g, w, h);
    else if (k === 'wave') drawWave(g, w, h, t); else if (k === 'trans') drawTrans(g, w, h, t); else if (k === 'dist') drawDist(g, w, h);
  }
}
const ANIM = new Set(['rows', 'one', 'wave', 'trans']);
function tick(now) {
  const dt = Math.min(0.1, (now - (S.last || now)) / 1000); S.last = now; S.t += dt;
  for (const c of $$('canvas[data-cv]')) { if (!ANIM.has(c.dataset.cv) || !c.clientWidth) continue; const { g, w, h } = fit(c), k = c.dataset.cv; if (k === 'rows') drawRows(g, w, h, S.t); else if (k === 'one') drawOne(g, w, h, S.t); else if (k === 'wave') drawWave(g, w, h, S.t); else drawTrans(g, w, h, S.t); }
  requestAnimationFrame(tick);
}

/* ===== 組み立てと操作 ===== */
function applyScen(k) { const s = SCEN[k]; Object.assign(S, { scen: k, P: s.P, L: s.L, Vd: s.Vd, A: s.A, nb: s.nb, kind: s.kind }); }
function build() {
  Object.assign(S, DEF[S.opt]);
  if (S.opt === 'D') applyScen(S.scen);
  if (S.opt === 'B') S.plants = [TOWN.id(8, 5)];
  R.prev = null; recompute();
  $('#main').innerHTML = LAYOUT[S.opt]();
  for (const b of $$('[data-opt]')) b.setAttribute('aria-pressed', b.dataset.opt === S.opt);
  sync(); draw();
}
function change(fn) {
  const prev = S.opt === 'C' && R.one ? { V: S.V, I: R.one.I, loss: R.one.loss } : null;
  fn(); recompute(); if (prev) R.prev = prev; sync(); draw();
}
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-opt]'); if (o) { S.opt = o.dataset.opt; build(); return; }
  const b = e.target.closest('[data-set]');
  if (b) {
    const k = b.dataset.set, v = b.dataset.v;
    if (k === 'trAc') { S.trAc = v; sync(); return; }
    if (k === 'scen') { change(() => applyScen(v)); return; }
    change(() => { S[k] = Object.hasOwn(LISTS, k) ? +v : v; if (S.opt === 'D' && ['kind'].includes(k)) S.scen = ''; }); return;
  }
  const a = e.target.closest('.sc-a'); if (a) { const k = a.closest('[data-sc]').dataset.sc; change(() => { scStep(k, +a.dataset.d); if (S.opt === 'D') S.scen = ''; }); return; }
  const act = e.target.closest('[data-act]'); if (act && act.dataset.act === 'plants') { change(() => { S.plants = [TOWN.id(8, 5)]; }); return; }
  const mp = e.target.closest('[data-cv=map]');
  if (mp && drawMap.geom) {
    const r = mp.getBoundingClientRect(), G = drawMap.geom, x = (e.clientX - r.left - G.x0) / G.s, y = (e.clientY - r.top - G.y0) / G.s;
    const i = Math.round(x / TOWN.step), j = Math.round(y / TOWN.step);
    if (i < 0 || j < 0 || i >= TOWN.nx || j >= TOWN.ny) return;
    const n = TOWN.id(i, j);
    change(() => { if (S.plants.includes(n)) { if (S.plants.length > 1) S.plants = S.plants.filter((p) => p !== n); } else if (S.plants.length < 8) S.plants = [...S.plants, n]; });
  }
});
document.addEventListener('keydown', (e) => {
  const sc = e.target.closest?.('[data-sc]'); if (!sc || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault(); change(() => scStep(sc.dataset.sc, e.key === 'ArrowRight' ? 1 : -1));
});
document.addEventListener('pointerdown', (e) => {
  const sc = e.target.closest('.sc'); if (!sc || e.target.closest('.sc-a')) return;
  const k = sc.dataset.sc, s = SC[k], r = sc.getBoundingClientRect();
  const mv = (ev) => { const i = Math.round(Math.max(0, Math.min(1, (ev.clientX - r.left - 20) / (r.width - 40))) * (s.list.length - 1)); if (s.list[i] !== s.get()) change(() => { s.set(s.list[i]); if (S.opt === 'D') S.scen = ''; }); };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColors(); sync(); draw(); });
addEventListener('resize', () => draw());

/* ===== 起動 ===== */
$('#rv').innerHTML = Object.entries(OPTS).map(([k, t]) => `<button type="button" data-opt="${k}"><b>案 ${k}</b>${t}</button>`).join('');
readColors(); build(); requestAnimationFrame(tick);
