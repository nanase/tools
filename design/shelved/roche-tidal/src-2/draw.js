// 描画の共通部品。図は空を描くのでテーマに依らず暗い色で描く
const PL = {
  saturn: { n: '土星', rho: 0.687, GM: 3.7931e16, R: 6.0268e7 },
  jupiter: { n: '木星', rho: 1.326, GM: 1.26687e17, R: 7.1492e7 },
  earth: { n: '地球', rho: 5.514, GM: 3.986e14, R: 6.371e6 },
  mars: { n: '火星', rho: 3.933, GM: 4.2828e13, R: 3.3895e6 },
};
for (const k in PL) PL[k].unit = Math.sqrt(PL[k].R ** 3 / PL[k].GM); // 時間の単位 [s]
const MAT = {
  comet: { n: '彗星', rho: 0.5, col: '#c8d2d8' },
  ice: { n: '氷', rho: 0.92, col: '#e4eef8' },
  rock: { n: '岩', rho: 3.0, col: '#d6a676' },
  phobos: { n: 'フォボス', rho: 1.876, col: '#c4ae94' },
};
const YEL = '#f2c230';

function fmtDur(sec) {
  const h = sec / 3600;
  if (h < 1) return `${Math.round(sec / 60)} 分`;
  if (h < 48) return `${h < 10 ? h.toFixed(1) : Math.round(h)} 時間`;
  const d = h / 24;
  return `${d < 10 ? d.toFixed(1) : Math.round(d)} 日`;
}
const f2 = (x) => x.toFixed(2);

function canvasOf(c) {
  const ctx = c.getContext('2d');
  return {
    c, ctx,
    fit() {
      const r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(r.width * d)), hh = Math.max(1, Math.round(r.height * d));
      if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      return { w: r.width, h: r.height };
    },
  };
}

const STARS = (() => { let s = 99; const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); return Array.from({ length: 160 }, () => [R(), R(), R()]); })();
function drawSky(ctx, w, h) {
  ctx.fillStyle = '#05070b'; ctx.fillRect(0, 0, w, h);
  for (const [x, y, b] of STARS) { ctx.fillStyle = `rgba(220,226,240,${0.15 + b * 0.45})`; ctx.fillRect(x * w, y * h, b > 0.85 ? 1.6 : 1, b > 0.85 ? 1.6 : 1); }
}

function drawPlanet(ctx, x, y, rad, kind) {
  const g = ctx.createRadialGradient(x - rad * 0.15, y - rad * 0.15, rad * 0.05, x, y, rad);
  const C = {
    saturn: ['#f3e4bb', '#d8b97c', '#9c7a45'],
    jupiter: ['#f1e6cf', '#d9b48a', '#9a6e47'],
    earth: ['#4f86c8', '#285aa0', '#173766'],
    mars: ['#e08a5a', '#bf5a34', '#7e3219'],
  }[kind];
  g.addColorStop(0, C[0]); g.addColorStop(0.6, C[1]); g.addColorStop(1, C[2]);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fillStyle = g; ctx.fill(); ctx.clip();
  if (kind === 'saturn' || kind === 'jupiter') {
    // 極の上から見ると帯は同心円になる
    const bands = kind === 'jupiter' ? [[0.28, 0.36], [0.5, 0.6], [0.72, 0.8], [0.88, 0.93]] : [[0.4, 0.46], [0.62, 0.7], [0.84, 0.9]];
    ctx.fillStyle = kind === 'jupiter' ? 'rgba(140,80,40,.28)' : 'rgba(150,110,60,.22)';
    for (const [a, b] of bands) { ctx.beginPath(); ctx.arc(x, y, rad * b, 0, 7); ctx.moveTo(x + rad * a, y); ctx.arc(x, y, rad * a, 0, 7, true); ctx.fill('evenodd'); }
    if (kind === 'saturn') {
      ctx.strokeStyle = 'rgba(120,90,50,.16)'; ctx.lineWidth = Math.max(1, rad * 0.02); ctx.beginPath();
      for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3 + 0.3; const px = x + Math.cos(a) * rad * 0.3, py = y + Math.sin(a) * rad * 0.3; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke();
    }
  } else if (kind === 'earth') {
    ctx.fillStyle = 'rgba(90,140,70,.85)';
    for (const [a, d, s] of [[0.4, 0.55, 0.22], [2.2, 0.6, 0.26], [4.1, 0.5, 0.2], [5.4, 0.7, 0.14]]) { ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * rad * d, y + Math.sin(a) * rad * d, rad * s, rad * s * 0.6, a, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(245,248,252,.92)'; ctx.beginPath(); ctx.arc(x, y, rad * 0.22, 0, 7); ctx.fill();
  } else if (kind === 'mars') {
    ctx.fillStyle = 'rgba(80,30,15,.35)';
    for (const [a, d, s] of [[0.3, 0.62, 0.1], [1.2, 0.45, 0.16], [2.1, 0.78, 0.09], [2.9, 0.58, 0.13], [3.8, 0.7, 0.07], [4.6, 0.4, 0.11], [5.5, 0.8, 0.1]]) { ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * rad * d, y + Math.sin(a) * rad * d, rad * s, rad * s * 0.55, a, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(250,246,240,.9)'; ctx.beginPath(); ctx.arc(x, y, rad * 0.16, 0, 7); ctx.fill();
  }
  const l = ctx.createRadialGradient(x, y, rad * 0.55, x, y, rad);
  l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(0,0,0,.4)');
  ctx.fillStyle = l; ctx.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
  ctx.restore();
}

function pill(ctx, text, x, y, opt = {}) {
  ctx.font = `${opt.w || 600} ${opt.size || 13}px system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif`;
  const tw = ctx.measureText(text).width, ph = (opt.size || 13) + 7;
  let bx = opt.align === 'right' ? x - tw - 10 : opt.align === 'center' ? x - tw / 2 - 5 : x;
  const cw = ctx.canvas.width / (window.devicePixelRatio || 1);
  bx = Math.max(4, Math.min(cw - tw - 14, bx));
  const by = y - ph / 2;
  ctx.fillStyle = opt.bg || 'rgba(8,10,14,.72)';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, tw + 10, ph, 3) : ctx.rect(bx, by, tw + 10, ph); ctx.fill();
  ctx.fillStyle = opt.col || '#ece9e0'; ctx.textBaseline = 'middle'; ctx.fillText(text, bx + 5, y + 0.5);
}

/** ロッシュ限界の破線と札。札は角度 ang（ラジアン、画面の向き）に置く */
function drawRoche(ctx, x, y, rad, label, ang = -2.25, w = 9999) {
  ctx.save();
  ctx.strokeStyle = YEL; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.stroke(); ctx.restore();
  if (label) {
    const lx = x + Math.cos(ang) * (rad + 10), ly = y + Math.sin(ang) * (rad + 10);
    pill(ctx, label, Math.min(Math.max(lx, 6), w - 6), ly, { col: YEL, align: Math.cos(ang) < 0 ? 'right' : 'left' });
  }
}

/** 弧の矢印（画面で反時計回り＝公転の向き）。a0 から a1 へ（a1 < a0） */
function arcArrow(ctx, x, y, rad, a0, a1, col, lw = 2) {
  ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.arc(x, y, rad, a0, a1, true); ctx.stroke();
  const px = x + Math.cos(a1) * rad, py = y + Math.sin(a1) * rad;
  const tx = Math.sin(a1), ty = -Math.cos(a1), nx = -ty, ny = tx, L = 6 + lw * 2, W = 3 + lw;
  ctx.beginPath(); ctx.moveTo(px + tx * L * 0.6, py + ty * L * 0.6); ctx.lineTo(px - tx * L * 0.4 + nx * W, py - ty * L * 0.4 + ny * W); ctx.lineTo(px - tx * L * 0.4 - nx * W, py - ty * L * 0.4 - ny * W); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** 粒子を描く。map は (x, y) → [sx, sy] */
function drawParticles(ctx, s, map, col, pr, streak = 0) {
  if (streak) {
    // 少し前の位置からの短い線。公転の向きと速さが見える
    ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = Math.max(1, pr * 0.9); ctx.beginPath();
    for (let i = 0; i < s.N; i++) {
      if (!s.alive[i]) continue;
      const [ax, ay] = map(s.x[i], s.y[i]), [bx, by] = map(s.x[i] - s.vx[i] * streak, s.y[i] - s.vy[i] * streak);
      ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
    }
    ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let i = 0; i < s.N; i++) {
    if (!s.alive[i]) continue;
    const [sx, sy] = map(s.x[i], s.y[i]);
    ctx.moveTo(sx + pr, sy); ctx.arc(sx, sy, pr, 0, 6.2832);
  }
  ctx.fill();
}

/** 塊の様子を数える。粒子の経度の埋まり具合（48 区分）と、一番大きな塊の伸び */
function analyze(s, minClump = 5) {
  const c = RO.clumps(s);
  let alive = 0; for (let i = 0; i < s.N; i++) alive += s.alive[i];
  const big = c.sizes.length ? c.sizes[0][1] : 0, bigId = c.sizes.length ? c.sizes[0][0] : -1;
  const bins = new Uint8Array(48);
  let mx = 0, my = 0, n = 0;
  for (let i = 0; i < s.N; i++) {
    if (!s.alive[i]) continue;
    const a = Math.atan2(s.y[i], s.x[i]);
    bins[Math.floor(((a + Math.PI) / (2 * Math.PI)) * 48) % 48] = 1;
    if (c.id[i] === bigId) { mx += s.x[i]; my += s.y[i]; n++; }
  }
  mx /= n || 1; my /= n || 1;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < s.N; i++) if (s.alive[i] && c.id[i] === bigId) { const dx = s.x[i] - mx, dy = s.y[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const l1 = tr / 2 + disc, l2 = Math.max(1e-12, tr / 2 - disc);
  let cover = 0; for (const b of bins) cover += b;
  return {
    alive, frac: alive ? big / alive : 0, big,
    clumps: c.sizes.filter((e) => e[1] >= minClump).length,
    pieces: c.sizes.length, cover: cover / 48, elong: Math.sqrt(l1 / l2), cx: mx, cy: my,
  };
}

/** 段階の名前。しくみの番号と合わせる */
function phaseOf(a) {
  if (a.frac > 0.9) return a.elong > 1.3 ? '② 伸びる' : '塊のまま';
  if (a.cover < 0.35) return '③ 砕ける';
  if (a.cover < 0.96) return '④ 広がる';
  return '⑤ 環';
}

/** 予算の中で刻みを進める。1 刻みの時間を覚えて次の回の数を決める */
function runSteps(sim, want, dt, budget) {
  const t0 = performance.now();
  let n = 0;
  const est = sim._ms || 0.3;
  const cap = Math.max(1, Math.floor(budget / est));
  const k = Math.min(want, cap);
  for (; n < k; n++) RO.step(sim, dt);
  const el = performance.now() - t0;
  sim._ms = 0.7 * est + 0.3 * (el / Math.max(1, n));
  return n;
}
