// 潮汐ロックの案（A・B）
const DT = 0.01;
const SPEEDS = { s: 6, m: 14, f: 36 };
const BUDGET = 11;
const TAU = 2 * Math.PI;

/* ---------- 月の地図（経度・緯度の円で海を置く。値は 0〜1 の暗さ） ---------- */
const MARIA = [
  // 表側
  [-57, 18, 22, 0.8], [-16, 33, 10, 1], [17, 28, 7, 1], [31, 8, 9, 1], [59, 17, 5, 1], [51, -8, 7, 0.9], [-17, -21, 7, 0.9],
  [35, -15, 4, 0.9], [-39, -24, 4, 0.9], [1, 56, 6, 0.7], [-30, 50, 5, 0.6], [-42, -2, 9, 0.7],
  // 裏側（海は少ない）
  [147, 27, 3, 0.9], [-95, -20, 4, 0.6], [128, -20, 3, 0.7], [-170, -53, 26, 0.22],
];
const MOONMAP = (() => {
  const W = 360, H = 180, d = new Float32Array(W * H);
  const rad = Math.PI / 180;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const lon = (i - 180 + 0.5) * rad, lat = (90 - j - 0.5) * rad;
    let v = 0;
    for (const [lo, la, r, k] of MARIA) {
      const c = Math.sin(lat) * Math.sin(la * rad) + Math.cos(lat) * Math.cos(la * rad) * Math.cos(lon - lo * rad);
      const ang = Math.acos(Math.max(-1, Math.min(1, c))) / rad;
      if (ang < r) v = Math.max(v, k * Math.min(1, (r - ang) / 1.6));
    }
    const n = (Math.sin(lon * 3 + 1) * Math.cos(lat * 2 - 0.5) + Math.sin(lon * 5 - 2 + lat * 3)) * 0.04;
    d[j * W + i] = Math.max(0, Math.min(1, v + n));
  }
  // 小さなクレーター（縁が明るく中が少し暗い）
  let sd = 31; const R = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let c = 0; c < 520; c++) {
    const lo = R() * 360 - 180, la = Math.asin(R() * 2 - 1) / rad, r = 0.6 + R() ** 3 * 4.5;
    const cl = Math.cos(la * rad);
    for (let j = Math.max(0, Math.floor(90 - la - r - 1)); j <= Math.min(H - 1, Math.ceil(90 - la + r + 1)); j++) {
      const lat = (90 - j - 0.5);
      for (let di = -Math.ceil((r + 1) / Math.max(0.2, cl)); di <= Math.ceil((r + 1) / Math.max(0.2, cl)); di++) {
        const i = ((Math.round(lo + 180 + di) % W) + W) % W, lon = i - 180 + 0.5;
        let dl = lon - lo; dl = ((dl + 540) % 360) - 180;
        const q = Math.hypot(dl * Math.cos(lat * rad), lat - la) / r;
        if (q < 1) d[j * W + i] = Math.max(0, Math.min(1, d[j * W + i] + (q < 0.75 ? 0.1 : -0.12)));
      }
    }
  }
  return { W, H, d };
})();

/** 地球から見た月。lon0 は円盤の中心の経度（度）。満ち欠けは省く */
function drawMoonFace(view, lon0) {
  const { c } = view, s = Math.max(40, Math.round(Math.min(c.width, c.height)));
  if (!view._img || view._img.width !== s) view._img = view.ctx.createImageData(s, s);
  const img = view._img, px = img.data, R = s / 2 - 2, l0 = lon0 * Math.PI / 180;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const u = (x + 0.5 - s / 2) / R, v = (s / 2 - y - 0.5) / R, q = u * u + v * v, o = (y * s + x) * 4;
    if (q > 1) { px[o] = 5; px[o + 1] = 7; px[o + 2] = 11; px[o + 3] = 255; continue; }
    const zz = Math.sqrt(1 - q), lat = Math.asin(v), lon = l0 + Math.atan2(u, zz);
    let i = Math.floor(((lon / Math.PI * 180 + 180) % 360 + 360) % 360), j = Math.floor(90 - lat / Math.PI * 180);
    j = Math.max(0, Math.min(179, j));
    const dk = MOONMAP.d[j * 360 + i], sh = 0.78 + 0.22 * zz;
    const g = (205 - dk * 120) * sh;
    px[o] = g; px[o + 1] = g * 0.985; px[o + 2] = g * 0.95; px[o + 3] = 255;
    if (q > 0.985) { const e = (1 - q) / 0.015; px[o] = px[o] * e + 5 * (1 - e); px[o + 1] = px[o + 1] * e + 7 * (1 - e); px[o + 2] = px[o + 2] * e + 11 * (1 - e); }
  }
  view.ctx.setTransform(1, 0, 0, 1, 0, 0);
  view.ctx.fillStyle = '#05070b'; view.ctx.fillRect(0, 0, c.width, c.height);
  view.ctx.putImageData(img, Math.round((c.width - s) / 2), Math.round((c.height - s) / 2));
}

/** 丸い天体（色の組で塗る） */
function drawBall(ctx, x, y, rad, C) {
  const g = ctx.createRadialGradient(x - rad * 0.2, y - rad * 0.2, rad * 0.05, x, y, rad);
  g.addColorStop(0, C[0]); g.addColorStop(0.65, C[1]); g.addColorStop(1, C[2]);
  ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fillStyle = g; ctx.fill();
}
const BODY = {
  moon: ['#e4e2dc', '#b9b6ae', '#77746e'],
  mercury: ['#d6cfc6', '#a49b90', '#6a625a'],
  sun: ['#fff6d0', '#ffd25a', '#f08a1c'],
  pluto: ['#f1dcc4', '#c9a27e', '#8a6648'],
  charon: ['#d8d6d2', '#a8a5a0', '#6d6a66'],
};

/** 目印（中心から表面の 1 点へ）。ang は画面の角度 */
function marker(ctx, x, y, rad, ang, col = '#ff8a4c') {
  const ex = x + Math.cos(ang) * rad, ey = y + Math.sin(ang) * rad;
  ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(2, rad * 0.14); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.beginPath(); ctx.arc(ex, ey, Math.max(2.6, rad * 0.2), 0, TAU); ctx.fill(); ctx.restore();
}

/** ケプラー方程式。戻り値は [真近点角, 半径（長半径 1）] */
function kepler(M, e) {
  let E = M;
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const f = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  return [f, 1 - e * Math.cos(E)];
}

/** 時間の帯。marks は [位置 0〜1, 文字, 'l' | 'r' | ''] */
function timeBar(host, marks, onScrub) {
  host.className = 'tl';
  host.innerHTML = `<div class="tr"></div><div class="fi"></div><div class="kn"></div>${marks.map(([u, t, c]) => `<span class="mk ${c || ''}" style="left:${u * 100}%">${t}</span>`).join('')}`;
  const fi = $('.fi', host), kn = $('.kn', host);
  let drag = false;
  const at = (e) => { const r = host.getBoundingClientRect(); onScrub(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
  host.addEventListener('pointerdown', (e) => { drag = true; try { host.setPointerCapture(e.pointerId); } catch {} at(e); });
  host.addEventListener('pointermove', (e) => drag && at(e));
  host.addEventListener('pointerup', () => (drag = false));
  return { set(u) { fi.style.width = `${u * 100}%`; kn.style.left = `${u * 100}%`; }, get drag() { return drag; } };
}

const fmtYears = (y) => {
  if (y < 1) return `${Math.max(1, Math.round(y * 365))} 日`;
  if (y < 1e4) return `${Math.round(y).toLocaleString('ja-JP')} 年`;
  if (y < 1e8) return `${+(y / 1e4).toPrecision(3)} 万年`.replace(/(\.\d*?)0+ /, '$1 ').replace('. ', ' ');
  return `${+(y / 1e8).toPrecision(3)} 億年`;
};
const fmtHours = (h) => (h < 48 ? `${h < 10 ? h.toFixed(1) : Math.round(h)} <small>時間</small>` : `${(h / 24).toFixed(1)} <small>日</small>`);

/* ---------------- 案 A: 月の自転が止まるまで ---------------- */
// 自転の減り方は一定のトルクで近似する（k2 = 0.024・Q = 27・I = 0.394 mR²）
const MOON = { GM: 3.986e14, RE: 6.371e6, R: 1.7374e6, m: 7.342e22, k2: 0.024, Q: 27, I: 0.394 };
const YR = 3.15576e7;
function lockModel(dRE, p0h) {
  const a = dRE * MOON.RE, n = Math.sqrt(MOON.GM / a ** 3), w0 = TAU / (p0h * 3600);
  const G = 6.674e-11, Me = MOON.GM / G;
  const N = 1.5 * (MOON.k2 / MOON.Q) * G * Me * Me * MOON.R ** 5 / a ** 6;
  const wd = N / (MOON.I * MOON.m * MOON.R ** 2);
  const tl = (w0 - n) / wd / YR; // 年
  return { n, w0, wd, tl, Porb: TAU / n / 86400 };
}

function planA(root) {
  root.innerHTML = `<div class="lay"><section class="pnl"><h2>月の自転</h2><div class="aux"><div data-sp></div><button data-play></button></div>
      <div class="pairs"><div class="sky sq"><canvas data-top></canvas><div class="tag">上から見た図</div><div class="tag b" data-tg1></div></div>
      <div class="sky sq"><canvas data-face></canvas><div class="tag">地球から見た月</div><div class="tag b" data-tg2></div></div></div>
      <div data-tl></div></section>
    <div class="side"><section class="pnl"><h2>条件</h2><div data-d></div><div data-p></div><div class="btns"><button type="button" class="tg" data-re>最初から</button></div></section>
    <section class="pnl"><h2>計算結果</h2><div data-res></div></section></div></div>`;
  const st = { d: 30, p: 10, play: true, sp: 'm', u: 0, orb: 0, rel: 0 };
  let mdl = lockModel(st.d, st.p);
  const reset = () => { mdl = lockModel(st.d, st.p); st.u = 0; st.rel = 0; st.play = true; };
  chipRow($('[data-d]', root), { label: '地球からの距離', items: [['15', '15 R'], ['30', '30 R'], ['60', '60 R', '今']], value: String(st.d), onChange: (k) => { st.d = +k; reset(); } });
  chipRow($('[data-p]', root), { label: '最初の自転', items: [['5', '5 時間'], ['10', '10 時間'], ['24', '1 日']], value: String(st.p), onChange: (k) => { st.p = +k; reset(); } });
  $('[data-re]', root).onclick = reset;
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => { st.play = v; if (v && st.u >= 1) reset(); });
  segRow($('[data-sp]', root), [['s', 'ゆっくり'], ['m', 'ふつう'], ['f', '速く']], st.sp, (k) => (st.sp = k));
  const res = resBox($('[data-res]', root), [['k', '1 公転のあいだの自転', 1], ['p', '自転の周期'], ['o', '公転の周期'], ['t', '経過'], ['tl', 'ロックまで']]);
  // 帯の 0〜0.85 がロックまで、残りはロックの後
  const UL = 0.85;
  const bar = timeBar($('[data-tl]', root), [[0, '誕生', 'l'], [UL, 'ロック']], (u) => { st.u = u; st.play = false; });
  const top = canvasOf($('[data-top]', root)), face = canvasOf($('[data-face]', root));
  const tg1 = $('[data-tg1]', root), tg2 = $('[data-tg2]', root);
  let last = performance.now();
  return {
    tick() {
      const now = performance.now(), dw = Math.min(0.05, (now - last) / 1000); last = now;
      const k = { s: 0.5, m: 1, f: 2 }[st.sp];
      if (st.play && !bar.drag) { st.u = Math.min(1, st.u + dw * k / 14); if (st.u >= 1) st.play = false; }
      const tYr = Math.min(st.u / UL, 1 + (st.u - UL) / UL) * mdl.tl;
      const w = Math.max(mdl.n, mdl.w0 - mdl.wd * tYr * YR);
      const spinsPerOrb = w / mdl.n, relPer = spinsPerOrb - 1; // 地球の向きに対する回転（1 公転あたり）
      // 見せる速さ: 公転は毎秒 0.25 周まで、地球に対する回転は毎秒 1 周まで
      const orbRate = Math.min(0.25, relPer > 0 ? 1 / relPer : 0.25) * k;
      st.orb += dw * orbRate * TAU;
      st.rel += dw * orbRate * relPer * TAU;
      const locked = relPer < 1e-6;
      if (locked) st.rel = Math.round(st.rel / TAU) * TAU;
      // 上から見た図
      const { ctx } = top, { w: W, h: H } = top.fit();
      drawSky(ctx, W, H);
      const cx = W / 2, cy = H / 2, ro = Math.min(W, H) * 0.36;
      ctx.save(); ctx.strokeStyle = 'rgba(220,226,240,.3)'; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.arc(cx, cy, ro, 0, TAU); ctx.stroke(); ctx.restore();
      drawPlanet(ctx, cx, cy, Math.min(W, H) * 0.075, 'earth');
      const mx = cx + Math.cos(-st.orb) * ro, my = cy + Math.sin(-st.orb) * ro, mr = Math.min(W, H) * 0.06;
      drawBall(ctx, mx, my, mr, BODY.moon);
      // 表側の中心: 地球の向き（-orb + π）から rel だけ回る
      const toEarth = Math.atan2(cy - my, cx - mx);
      marker(ctx, mx, my, mr, toEarth - st.rel);
      arcArrow(ctx, cx, cy, ro + mr + 12, -st.orb - 0.25, -st.orb - 0.75, 'rgba(236,233,224,.55)', 1.6);
      pill(ctx, '表側の中心', 10, H - 54, { size: 13, w: 500, col: '#ff8a4c' });
      // 地球から見た月（円盤の中心の経度）
      const lon = ((((st.rel / TAU) * 360) % 360) + 540) % 360 - 180;
      face.fit(); drawMoonFace(face, lon);
      const side = Math.abs(lon) < 45 ? '表側' : Math.abs(lon) > 135 ? '裏側' : lon > 0 ? '東の横顔' : '西の横顔';
      tg1.innerHTML = locked ? 'いつも同じ面<small>ロック</small>' : `1 公転で自転 ${spinsPerOrb >= 10 ? Math.round(spinsPerOrb) : spinsPerOrb.toFixed(1)} 回`;
      tg2.innerHTML = `${side}${locked ? '<small>動かない</small>' : ''}`;
      res('k', `${spinsPerOrb >= 10 ? Math.round(spinsPerOrb) : spinsPerOrb.toFixed(2)} <small>回</small>`);
      res('p', fmtHours(TAU / w / 3600));
      res('o', `${mdl.Porb.toFixed(1)} <small>日</small>`);
      res('t', fmtYears(tYr));
      res('tl', `${fmtYears(mdl.tl)} <small>目安</small>`);
      bar.set(st.u);
      showPlay();
    },
  };
}

/* ---------------- 案 B: 3 つのロック ---------------- */
const TRIO = [
  { k: 'moon', n: '月と地球', sub: '自転 1 回で公転 1 回', e: 0.0549, spin: 1, Torb: '27.3 日', Tspin: '27.3 日', scale: '大きさは拡大' },
  { k: 'mercury', n: '水星と太陽', sub: '自転 3 回で公転 2 回', e: 0.2056, spin: 1.5, Torb: '88.0 日', Tspin: '58.6 日', scale: '大きさは拡大' },
  { k: 'pluto', n: '冥王星とカロン', sub: '互いに同じ面', e: 0, spin: 1, Torb: '6.39 日', Tspin: '6.39 日', scale: '大きさは 2 倍' },
];
function planB(root) {
  root.innerHTML = `<section class="pnl"><h2>3 つの天体</h2><div class="aux"><div data-sp></div><button data-play></button></div>
    <div class="trio">${TRIO.map((b, i) => `<div><div class="sky sq"><canvas data-i="${i}"></canvas><div class="tag">${b.n}</div><div class="tag b" data-c="${i}"></div><div class="tag r b sm">${b.scale}</div></div><p class="sub"><b>${b.sub}</b><span>公転 ${b.Torb} · 自転 ${b.Tspin}</span></p></div>`).join('')}</div></section>`;
  const st = { play: true, sp: 'm', t: 0 };
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => (st.play = v));
  segRow($('[data-sp]', root), [['s', 'ゆっくり'], ['m', 'ふつう'], ['f', '速く']], st.sp, (k) => (st.sp = k));
  const views = $$('canvas', root).map(canvasOf), cnt = $$('[data-c]', root);
  let last = performance.now();
  return {
    tick() {
      const now = performance.now(), dw = Math.min(0.05, (now - last) / 1000); last = now;
      if (st.play) st.t += dw * { s: 0.5, m: 1, f: 2.2 }[st.sp] / 6; // 公転 1 周 = 6 秒
      TRIO.forEach((b, i) => {
        const { ctx } = views[i], { w, h } = views[i].fit();
        drawSky(ctx, w, h);
        const M = st.t * TAU, cx = w / 2, cy = h / 2;
        const orbits = Math.floor(st.t), spinAng = M * b.spin; // 自転の角（慣性系）
        if (b.k === 'pluto') {
          // 共通重心のまわりを回る。距離 19,596 km・半径 1,188 km と 606 km・質量比 0.122
          const sep = Math.min(w, h) * 0.44, q = 0.122 / 1.122, rp = sep * 2 * 1188 / 19596, rc = sep * 2 * 606 / 19596;
          const px = cx - Math.cos(-M) * sep * q, py = cy - Math.sin(-M) * sep * q, qx = cx + Math.cos(-M) * sep * (1 - q), qy = cy + Math.sin(-M) * sep * (1 - q);
          ctx.save(); ctx.strokeStyle = 'rgba(220,226,240,.25)'; ctx.setLineDash([2, 5]);
          ctx.beginPath(); ctx.arc(cx, cy, sep * (1 - q), 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, sep * q, 0, TAU); ctx.stroke(); ctx.restore();
          drawBall(ctx, px, py, rp, BODY.pluto); drawBall(ctx, qx, qy, rc, BODY.charon);
          marker(ctx, px, py, rp, -spinAng); marker(ctx, qx, qy, rc, -spinAng + Math.PI);
          ctx.strokeStyle = '#ece9e0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx - 5, cy); ctx.lineTo(cx + 5, cy); ctx.moveTo(cx, cy - 5); ctx.lineTo(cx, cy + 5); ctx.stroke();
          pill(ctx, '共通重心', cx + 8, cy + 18, { size: 13, w: 500 });
          arcArrow(ctx, cx, cy, sep * (1 - q) + rc + 10, -M - 0.2, -M - 0.7, 'rgba(236,233,224,.55)', 1.6);
        } else {
          const A = Math.min(w, h) * (b.k === 'mercury' ? 0.34 : 0.38);
          const [f, rr] = kepler(M % TAU, b.e);
          // 楕円の焦点を中心に置く。近日点は右
          const fx = b.k === 'mercury' ? cx - A * b.e * 0.5 : cx;
          ctx.save(); ctx.strokeStyle = 'rgba(220,226,240,.28)'; ctx.setLineDash([2, 5]); ctx.beginPath();
          for (let j = 0; j <= 96; j++) { const [ff, r2] = kepler((j / 96) * TAU, b.e); const x = fx + Math.cos(ff) * r2 * A, y = cy - Math.sin(ff) * r2 * A; j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
          ctx.stroke(); ctx.restore();
          if (b.k === 'mercury') drawBall(ctx, fx, cy, Math.min(w, h) * 0.07, BODY.sun); else drawPlanet(ctx, fx, cy, Math.min(w, h) * 0.065, 'earth');
          const bx = fx + Math.cos(f) * rr * A, by = cy - Math.sin(f) * rr * A, br = Math.min(w, h) * (b.k === 'mercury' ? 0.045 : 0.05);
          drawBall(ctx, bx, by, br, BODY[b.k]);
          // 近点で目印が中心天体を向く向きから始める
          marker(ctx, bx, by, br, Math.PI - spinAng);
          arcArrow(ctx, fx, cy, A * (1 + b.e) * 0.98 + br + 10, -f - 0.2, -f - 0.7, 'rgba(236,233,224,.55)', 1.6);
          if (b.k === 'mercury') {
            const px = fx + A * (1 - b.e);
            ctx.fillStyle = '#ece9e0'; ctx.beginPath(); ctx.arc(px, cy, 2.5, 0, TAU); ctx.fill();
            pill(ctx, '近日点', px - 4, cy + 22, { size: 13, w: 500, align: 'center' });
          }
        }
        const spins = st.t * b.spin;
        cnt[i].innerHTML = `公転 ${orbits} 回 · 自転 ${Math.floor(spins + 1e-9)} 回`;
      });
      showPlay();
    },
  };
}
