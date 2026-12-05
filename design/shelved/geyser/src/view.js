/* 間欠泉のデザイン案の描画（2 回目）。断面・沸点の図・記録。
 * 模型の塊は直接描かず、0.25 m ごとに均して時間でもならした分布（D.p）を描く。泡・水しぶき・湯気は表示だけの粒 */
const VW = (() => {
  const cssv = (n, d) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d;
  let C = {};
  const pal = () => {
    const k = (n, d) => cssv(n, d);
    C = {
      ink: k('--ink', '#15191c'), ink2: k('--ink-2', '#48505a'), ink3: k('--ink-3', '#687078'), line: k('--line', '#d5d9d3'), line2: k('--line-2', '#abb2aa'),
      grid: k('--grid', '#dde1d8'), grid2: k('--grid-2', '#b3baad'), scr: k('--screen', '#f6f7f2'), surf: k('--surface', '#fafbf8'),
      cold: k('--gy-cold', '#2f6fb0'), hot: k('--gy-hot', '#d4481a'), air: k('--gy-air', '#eef1ec'), vd: k('--gy-void', '#dfe6ea'),
      sky0: k('--gy-sky0', '#cfe3f1'), sky1: k('--gy-sky1', '#f4f8fb'), sinter: k('--gy-sinter', '#e6e1d2'), sinter2: k('--gy-sinter2', '#c9c1ab'),
      gravel: k('--gy-gravel', '#cdbf9f'), gravel2: k('--gy-gravel2', '#ad9d7b'), rock: k('--gy-rock', '#a99a8a'), rock2: k('--gy-rock2', '#8c7d6e'),
      tree: k('--gy-tree', '#58705a'), jet: k('--gy-jet', '#ffffff'), jet2: k('--gy-jet2', '#9fc6dd'), stm: k('--gy-stm', '255,255,255'), wall: k('--gy-wall', '#5d5248'),
      heat: k('--gy-heat', '#e8622a'), gw: k('--gy-gw', '#3d86c6'),
    };
  };
  const hex = (h) => { const s = h.replace('#', ''); const n = parseInt(s.length === 3 ? s.replace(/./g, '$&$&') : s, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mixA = (a, b, u) => { const x = typeof a === 'string' ? hex(a) : a, y = typeof b === 'string' ? hex(b) : b; return x.map((v, i) => v + (y[i] - v) * u); };
  const rgb = (a, al = 1) => `rgba(${a.map(Math.round).join(',')},${al})`;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const noise = (x, seed = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i + seed * 101) * (1 - u) + hash(i + 1 + seed * 101) * u; };
  const fit = (cv) => {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (cv.width !== w * d || cv.height !== h * d) { cv.width = w * d; cv.height = h * d; }
    const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    return { g, w, h };
  };
  const font = (g, px, w = 500, mono = false) => { g.font = `${w} ${px}px ${mono ? '"Fira Mono",ui-monospace,Consolas,monospace' : 'system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif'}`; };
  function tag(g, x, y, t, al = 'left', col = C.ink2, px = 13, w = 500) {
    font(g, px, w); g.textAlign = al; g.textBaseline = 'middle';
    g.lineWidth = 4; g.strokeStyle = C.surf; g.lineJoin = 'round'; g.strokeText(t, x, y);
    g.fillStyle = col; g.fillText(t, x, y);
  }
  /** 噴出の高さ [m]（推定）。閉塞の流量に対する割合から */
  const jetH = (out, gm) => 48 * Math.sqrt(cl(out / (gm.c.Gc * gm.Amin), 0, 1));
  /** 水の色: 沸点との差で青から赤へ */
  const wcolA = (sub) => mixA(C.cold, C.hot, cl((sub + 24) / 24, 0, 1) ** 1.5);
  /** 縦の位置: 地表 yG、深さ d [m] → y */
  const vmap = (h, sky) => { const yG = Math.round(h * sky), ky = (h - yG - 34) / gmDepth; return { yG, ky, y: (d) => yG + d * ky }; };
  let gmDepth = 22;

  /* ===== 表示用の状態（app から毎コマ渡す D） =====
   * D.p: 均した分布 { dz, nd, fw, tw, ts, al }、D.topD: 水面の深さ、D.H: 噴出の高さ、D.steam: 湯気の強さ、D.inRate
   * D.bub: 泡の粒 [{ d, u, r }]、D.drops: 水しぶき [{ x, y, vx, vy }]（m）、D.puffs: 湯気 [{ x, y, r, a }]（m） */

  /** 導管の半幅 [m]（丸い断面とみなし、壁に少し凹凸） */
  const halfW = (gm, d) => Math.sqrt(gm.c.area(d) / Math.PI) * (1 + 0.1 * (noise(d * 1.7, 3) - 0.5));
  function conduitPath(g, gm, X0, Y, kx, d0, d1, side) {
    for (let d = d0; d <= d1 + 1e-6; d += 0.05) g.lineTo(X0 + side * Math.max(2.2, halfW(gm, d) * kx), Y(d));
  }
  function conduit(g, gm, D, X0, Y, kx, d0, d1, zoom = 1) {
    const c = gm.c, p = D.p;
    g.save();
    g.beginPath(); conduitPath(g, gm, X0, Y, kx, d0, d1, -1);
    for (let d = d1; d >= d0 - 1e-6; d -= 0.05) g.lineTo(X0 + Math.max(2.2, halfW(gm, d) * kx), Y(d));
    g.closePath();
    g.fillStyle = C.air; g.fill();
    g.save(); g.clip();
    // 水: 均した分布をなめらかな縦のグラデーションで
    const ya = Y(Math.max(d0, D.topD)), yb = Y(d1);
    if (yb > ya) {
      const gr = g.createLinearGradient(0, Y(0), 0, Y(c.depth));
      for (let k = 0; k < p.nd; k++) {
        if (p.fw[k] < 0.05) continue;
        let col = wcolA(p.tw[k] - p.ts[k]);
        if (p.al[k] > 0.35) col = mixA(col, C.vd, cl((p.al[k] - 0.35) / 0.5, 0, 0.85));
        gr.addColorStop(cl(((k + 0.5) * p.dz) / c.depth, 0, 1), rgb(col));
      }
      g.fillStyle = gr; g.fillRect(X0 - 4 * kx, ya, 8 * kx, yb - ya);
      // 水面のさざ波
      const t = performance.now() / 1000;
      g.fillStyle = C.air; g.beginPath(); g.moveTo(X0 - 4 * kx, ya - 1);
      for (let x = -4 * kx; x <= 4 * kx; x += 3) g.lineTo(X0 + x, ya + Math.sin(x * 0.25 + t * 3) * 0.9 * zoom);
      g.lineTo(X0 + 4 * kx, ya - 3); g.closePath(); g.fill();
    }
    // 泡
    for (const b of D.bub) {
      if (b.d < d0 || b.d > d1) continue;
      const hw = Math.max(2.2, halfW(gm, b.d) * kx) - b.r * zoom - 0.5;
      if (hw <= 0) continue;
      const x = X0 + b.u * hw, y = Y(b.d);
      g.beginPath(); g.arc(x, y, b.r * zoom, 0, 2 * Math.PI);
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fill();
      g.lineWidth = 0.8; g.strokeStyle = 'rgba(30,50,70,.35)'; g.stroke();
    }
    g.restore();
    // 壁
    g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = C.wall;
    g.beginPath(); conduitPath(g, gm, X0, Y, kx, d0, d1, -1); g.stroke();
    g.beginPath(); conduitPath(g, gm, X0, Y, kx, d0, d1, 1); g.stroke();
    if (d1 >= c.depth - 1e-6) { g.beginPath(); g.moveTo(X0 - halfW(gm, d1) * kx, Y(d1)); g.lineTo(X0 + halfW(gm, d1) * kx, Y(d1)); g.stroke(); }
    g.restore();
  }

  /** 地層。上から湯の花（シンター）・砂礫・流紋岩 */
  function ground(g, w, h, yG, y, X0) {
    const lay = (dTop, seed, amp) => (x) => y(dTop) + (noise(x / 70, seed) - 0.5) * amp;
    const b1 = lay(1.6, 1, 10), b2 = lay(9, 2, 22);
    const band = (top, bot, col) => { g.beginPath(); g.moveTo(0, top(0)); for (let x = 0; x <= w; x += 8) g.lineTo(x, top(x)); for (let x = w; x >= 0; x -= 8) g.lineTo(x, bot(x)); g.closePath(); g.fillStyle = col; g.fill(); };
    band(() => yG, b1, C.sinter);
    band(b1, b2, C.gravel);
    band(b2, () => h, C.rock);
    // 模様: 砂礫は粒、岩は割れ目
    g.fillStyle = C.gravel2;
    for (let i = 0; i < 260; i++) { const x = hash(i) * w, yy = b1(x) + 4 + hash(i + 500) * (b2(x) - b1(x) - 8); g.beginPath(); g.ellipse(x, yy, 1.4 + hash(i + 9) * 2.2, 1 + hash(i + 3) * 1.4, hash(i + 7) * 3, 0, 2 * Math.PI); g.fill(); }
    g.strokeStyle = C.rock2; g.lineWidth = 1;
    for (let i = 0; i < 40; i++) { const x = hash(i + 900) * w, yy = b2(x) + 10 + hash(i + 950) * (h - b2(x) - 14); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + 6 + hash(i) * 10, yy + 3 + hash(i + 1) * 6); g.lineTo(x + 10 + hash(i + 2) * 14, yy + 1); g.stroke(); }
    g.strokeStyle = C.sinter2; g.lineWidth = 1;
    for (let k = 1; k < 4; k++) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, yG + (b1(x) - yG) * (k / 4) + Math.sin(x / 23 + k) * 1.2); g.stroke(); }
    return { b1, b2 };
  }

  /** 断面: 空・地表・地層・導管・噴出。o.sky は地表の高さの割合、o.kx、o.mag は拡大鏡 */
  function sec(cv, gm, D, o = {}) {
    gmDepth = gm.c.depth;
    const { g, w, h } = fit(cv), { yG, ky, y } = vmap(h, o.sky ?? 0.4), c = gm.c, now = performance.now() / 1000;
    const kx = o.kx ?? 40, X0 = Math.round(w * (o.cx ?? 0.5));
    const kS = (yG - 14) / 62, sy = (m) => yG - m * kS, sx = (m) => X0 + m * kS; // 地上は 1 m = kS px
    // 空
    const sk = g.createLinearGradient(0, 0, 0, yG); sk.addColorStop(0, C.sky0); sk.addColorStop(1, C.sky1);
    g.fillStyle = sk; g.fillRect(0, 0, w, yG);
    // 遠くの木（高さ 15〜25 m の目安）
    g.fillStyle = C.tree;
    for (let i = 0; i < 26; i++) {
      const x = hash(i + 40) * w; if (Math.abs(x - X0) < 70) continue;
      const th = (15 + hash(i + 70) * 10) * kS, tw = th * 0.22;
      g.beginPath(); g.moveTo(x, yG - th); g.lineTo(x - tw, yG); g.lineTo(x + tw, yG); g.closePath(); g.fill();
    }
    // 地層
    ground(g, w, h, yG, y, X0);
    // 地下の熱
    const yb = y(c.depth), hg = g.createLinearGradient(0, yb - 10, 0, h);
    hg.addColorStop(0, 'rgba(232,98,42,0)'); hg.addColorStop(1, 'rgba(232,98,42,.55)');
    g.fillStyle = hg; g.fillRect(X0 - 70, yb - 10, 140, h - yb + 10);
    // 湯の花の丘（地表から盛り上がる）
    const vent = Math.sqrt(c.area(0) / Math.PI) * kx;
    g.fillStyle = C.sinter; g.strokeStyle = C.sinter2; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(X0 - vent - 60, yG); g.bezierCurveTo(X0 - vent - 30, yG, X0 - vent - 16, yG - 9, X0 - vent, yG - 9); g.lineTo(X0 + vent, yG - 9); g.bezierCurveTo(X0 + vent + 16, yG - 9, X0 + vent + 30, yG, X0 + vent + 60, yG); g.closePath(); g.fill(); g.stroke();
    // 導管（丘の上端から）
    conduit(g, gm, D, X0, y, kx, 0, c.depth);
    g.fillStyle = C.air; g.fillRect(X0 - vent, yG - 9, 2 * vent, 9);
    // 地下水
    if (D.inRate > 0.5) {
      const dd = c.depth - 1.4, xx = X0 - halfW(gm, dd) * kx, yy = y(dd), a = cl(D.inRate / 30, 0.25, 1), off = (now * 18) % 12;
      g.strokeStyle = C.gw; g.lineWidth = 2; g.globalAlpha = a; g.setLineDash([6, 6]); g.lineDashOffset = -off;
      for (const dy of [-8, 0, 8]) { g.beginPath(); g.moveTo(xx - 70, yy + dy * 1.4); g.quadraticCurveTo(xx - 30, yy + dy, xx - 4, yy + dy * 0.4); g.stroke(); }
      g.setLineDash([]); g.globalAlpha = 1;
    }
    // 湯気（地上、やわらかい丸）
    for (const q of D.puffs) {
      const r = q.r * kS, x = sx(q.x), yy = sy(q.y), gr = g.createRadialGradient(x, yy, 0, x, yy, r);
      gr.addColorStop(0, `rgba(${C.stm},${0.55 * q.a})`); gr.addColorStop(1, `rgba(${C.stm},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, yy, r, 0, 2 * Math.PI); g.fill();
    }
    // 噴き上がる水: 芯の柱としぶき
    if (D.H > 0.4) {
      const top = sy(D.H), wb = vent * 1.1, wt = wb + D.H * kS * 0.16;
      const jg = g.createLinearGradient(X0 - wt, 0, X0 + wt, 0); jg.addColorStop(0, C.jet2); jg.addColorStop(0.5, C.jet); jg.addColorStop(1, C.jet2);
      g.fillStyle = jg; g.beginPath(); g.moveTo(X0 - wb, yG - 9);
      g.bezierCurveTo(X0 - wb, yG - (yG - top) * 0.6, X0 - wt, top + (yG - top) * 0.15, X0 - wt * 0.5, top + 2);
      g.quadraticCurveTo(X0, top - 4, X0 + wt * 0.5, top + 2);
      g.bezierCurveTo(X0 + wt, top + (yG - top) * 0.15, X0 + wb, yG - (yG - top) * 0.6, X0 + wb, yG - 9); g.closePath(); g.fill();
    }
    g.fillStyle = C.jet; g.strokeStyle = C.jet2; g.lineWidth = 0.6;
    for (const q of D.drops) { g.beginPath(); g.arc(sx(q.x), sy(q.y), 1.3, 0, 2 * Math.PI); g.fill(); g.stroke(); }
    // 地表の線
    g.strokeStyle = C.ink2; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, yG); g.lineTo(X0 - vent - 60, yG); g.moveTo(X0 + vent + 60, yG); g.lineTo(w, yG); g.stroke();
    // 目盛り: 右に高さ、左に深さ
    font(g, 13, 500, true); g.textBaseline = 'middle';
    g.strokeStyle = C.ink3; g.lineWidth = 1;
    for (const m of [0, 20, 40, 60]) { const yy = sy(m); g.beginPath(); g.moveTo(w - 10, yy); g.lineTo(w - 4, yy); g.stroke(); }
    for (const m of [20, 40, 60]) tag(g, w - 14, sy(m), `${m} m`, 'right', C.ink2);
    tag(g, w - 6, 10, '高さ', 'right', C.ink3, 12);
    for (const m of [5, 10, 15, 20]) { const yy = y(m); g.beginPath(); g.moveTo(4, yy); g.lineTo(10, yy); g.stroke(); tag(g, 14, yy, `${m} m`, 'left', C.ink2); }
    tag(g, 6, yG + 12, '深さ', 'left', C.ink3, 12);
    // 札
    if (!o.compact) {
      const lab = (d, t, dx = 12) => { if (o.mag) { const xx = X0 - halfW(gm, d) * kx; g.strokeStyle = C.ink2; g.lineWidth = 1; g.beginPath(); g.moveTo(xx - 3, y(d)); g.lineTo(xx - dx, y(d)); g.stroke(); tag(g, xx - dx - 3, y(d), t, 'right', C.ink); return; } const xx = X0 + halfW(gm, d) * kx; g.strokeStyle = C.ink2; g.lineWidth = 1; g.beginPath(); g.moveTo(xx + 3, y(d)); g.lineTo(xx + dx, y(d)); g.stroke(); tag(g, xx + dx + 3, y(d), t, 'left', C.ink); };
      lab(6.9, '狭窄部（径 約 10 cm）', 16);
      lab(9.2, '空洞', 16);
      tag(g, X0 + vent + 64, yG - 10, '湯の花の丘', 'left', C.ink2);
      tag(g, X0 + 74, yb + 14, '地下の熱', 'left', C.heat, 13, 700);
      if (D.inRate > 0.5) tag(g, X0 - halfW(gm, c.depth - 1.4) * kx - 76, y(c.depth - 1.4) - 18, '地下水', 'left', C.gw, 13, 700);
      font(g, 12); g.fillStyle = C.ink3; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillText('砂礫', 46, y(4.6)); g.fillText('流紋岩', 46, y(16));
    }
    // 拡大鏡（案 D）
    if (o.mag) {
      const R = Math.min(130, w * 0.22), mx = Math.min(w - R - 12, X0 + 90 + R), dm = 7.6, my = y(dm), zd = 3, kk = ky * zd;
      g.save(); g.beginPath(); g.arc(mx, my, R, 0, 2 * Math.PI); g.fillStyle = C.gravel; g.fill(); g.clip();
      conduit(g, gm, D, mx, (d) => my + (d - dm) * kk, kx * zd, Math.max(0, dm - R / kk), Math.min(c.depth, dm + R / kk), zd);
      g.restore();
      g.strokeStyle = C.ink2; g.lineWidth = 1.5; g.beginPath(); g.arc(mx, my, R, 0, 2 * Math.PI); g.stroke();
      const r0 = (R / kk) * ky;
      g.setLineDash([3, 3]); g.strokeStyle = C.ink3; g.lineWidth = 1;
      g.strokeRect(X0 - 50, my - r0, 100, 2 * r0);
      g.beginPath(); g.moveTo(X0 + 50, my - r0); g.lineTo(mx - R * 0.7, my - R * 0.7); g.moveTo(X0 + 50, my + r0); g.lineTo(mx - R * 0.7, my + R * 0.7); g.stroke(); g.setLineDash([]);
      const sub = D.subNeck ?? -10;
      tag(g, mx, my + R - 16, sub > -0.6 ? '膨らむ泡' : sub > -6 ? '上がる泡' : '冷えて消える泡', 'center', C.ink, 13, 700);
      tag(g, mx, my - R + 16, `狭窄部の沸点まで ${Math.max(0, -sub).toFixed(1)} °C`, 'center', C.ink);
    }
  }

  /** 沸点の図: 縦が深さ（断面と同じ位置）、横が温度 */
  function bc(cv, gm, D, o = {}) {
    const { g, w, h } = fit(cv), { yG, y } = vmap(h, o.sky ?? 0.4), c = gm.c, p = D.p;
    const L = 48, R = w - 16, T0 = 80, T1 = 140, x = (T) => L + ((T - T0) / (T1 - T0)) * (R - L), nar = R - L < 330;
    g.fillStyle = C.scr; g.fillRect(L, yG, R - L, y(c.depth) - yG);
    g.strokeStyle = C.grid; g.lineWidth = 1;
    font(g, 13, 500, true); g.fillStyle = C.ink3; g.textBaseline = 'top'; g.textAlign = 'center';
    const stp = nar ? 20 : 10;
    for (let T = T0; T <= T1; T += stp) { g.beginPath(); g.moveTo(x(T), yG); g.lineTo(x(T), y(c.depth)); g.stroke(); if (T + stp > T1) { g.textAlign = 'right'; g.fillText(`${T} °C`, R, y(c.depth) + 6); } else g.fillText(`${T}`, x(T), y(c.depth) + 6); }
    g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const m of [0, 5, 10, 15, 20]) { g.beginPath(); g.moveTo(L, y(m)); g.lineTo(R, y(m)); g.stroke(); g.fillText(`${m} m`, L - 6, y(m)); }
    g.strokeStyle = C.line2; g.strokeRect(L, yG, R - L, y(c.depth) - yG);
    // 満水のときの沸点（点線）
    g.setLineDash([5, 4]); g.strokeStyle = C.grid2; g.lineWidth = 1.5; g.beginPath();
    for (let d = 0; d <= c.depth; d += 0.25) g.lineTo(x(gm.tsat(c.patm + 950 * 9.81 * d)), y(d)); g.stroke(); g.setLineDash([]);
    // 水のある所だけ
    const ks = []; for (let k = 0; k < p.nd; k++) if (p.fw[k] > 0.5) ks.push(k);
    if (ks.length > 1) {
      const dy = (k) => y((k + 0.5) * p.dz);
      // 水温と沸点のあいだを塗る（沸点に近いほど赤）
      for (let i = 0; i < ks.length - 1; i++) {
        const k = ks[i], k2 = ks[i + 1]; if (k2 !== k + 1) continue;
        const sub = p.tw[k] - p.ts[k];
        g.fillStyle = rgb(wcolA(sub), 0.22);
        g.beginPath(); g.moveTo(x(p.tw[k]), dy(k)); g.lineTo(x(p.ts[k]), dy(k)); g.lineTo(x(p.ts[k2]), dy(k2)); g.lineTo(x(p.tw[k2]), dy(k2)); g.closePath(); g.fill();
      }
      // 沸騰している帯
      g.fillStyle = rgb(hex(C.hot), 0.16);
      for (const k of ks.slice(2)) if (p.tw[k] > p.ts[k] - 0.4) g.fillRect(L, dy(k) - (p.dz / 2) * (y(1) - y(0)), R - L, p.dz * (y(1) - y(0)));
      const line = (arr, col) => { g.strokeStyle = col; g.lineWidth = 2.4; g.lineJoin = 'round'; g.beginPath(); for (const k of ks) g.lineTo(x(arr[k]), dy(k)); g.stroke(); };
      line(p.ts, C.hot); line(p.tw, C.cold);
      const kb = ks[ks.length - 1];
      tag(g, x(p.ts[kb]) + 8, dy(kb) - 12, '沸点', 'left', C.hot, 15, 700);
      tag(g, x(p.tw[kb]) - 8, dy(kb) - 12, '水温', 'right', C.cold, 15, 700);
      const boil = ks.slice(2).filter((k) => p.tw[k] > p.ts[k] - 0.4);
      if (boil.length) tag(g, R - 8, dy(boil[0]) + 2, '沸騰', 'right', C.hot, 13, 700);
    }
    // 水面
    g.strokeStyle = C.ink3; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(L, y(D.topD)); g.lineTo(R, y(D.topD)); g.stroke(); g.setLineDash([]);
    tag(g, L + 6, y(D.topD) - 9, '水面', 'left', C.ink3, 12);
    // 凡例（地表より上）
    font(g, 13); g.textBaseline = 'middle'; g.textAlign = 'left';
    const ly = Math.max(16, yG - 64), leg = [[C.hot, nar ? '沸点' : '沸点（今の圧力）', 0], [C.cold, '水温', 0], [C.grid2, nar ? '満水の沸点' : '満水のときの沸点', 1]];
    leg.forEach(([col, t, dash], i) => { const yy = ly + i * 19; g.strokeStyle = col; g.lineWidth = 2.4; g.setLineDash(dash ? [5, 4] : []); g.beginPath(); g.moveTo(L, yy); g.lineTo(L + 24, yy); g.stroke(); g.setLineDash([]); g.fillStyle = C.ink2; g.fillText(t, L + 30, yy); });
  }

  /** 記録: 直近 3 時間の噴出の高さと水面の深さ（10 秒ごとの平均） */
  function tl(cv, hist, evs, now, gm) {
    const { g, w, h } = fit(cv), L = 54, R = w - 12, span = 3 * 3600, x = (t) => R - ((now - t) / span) * (R - L);
    const a0 = 30, a1 = Math.round(h * 0.48), b0 = a1 + 20, b1 = h - 24;
    g.fillStyle = C.scr; g.fillRect(L, a0, R - L, a1 - a0); g.fillRect(L, b0, R - L, b1 - b0);
    g.strokeStyle = C.grid; g.lineWidth = 1; font(g, 13, 500, true); g.fillStyle = C.ink3; g.textBaseline = 'top';
    for (let k = 0; k <= 3; k++) { const xx = R - (k / 3) * (R - L); g.beginPath(); g.moveTo(xx, a0); g.lineTo(xx, a1); g.moveTo(xx, b0); g.lineTo(xx, b1); g.stroke(); g.textAlign = k === 3 ? 'left' : k ? 'center' : 'right'; g.fillText(k ? `−${k} 時間` : '今', xx, b1 + 5); }
    g.textAlign = 'right'; g.textBaseline = 'middle';
    g.fillText('60 m', L - 6, a0); g.fillText('0', L - 6, a1); g.fillText('0 m', L - 6, b0); g.fillText('22', L - 6, b1 - 4);
    g.strokeStyle = C.line2; g.strokeRect(L, a0, R - L, a1 - a0); g.strokeRect(L, b0, R - L, b1 - b0);
    // 噴出の高さ（塗り）
    g.fillStyle = C.jet2; g.strokeStyle = C.cold; g.lineWidth = 1.2; g.beginPath(); g.moveTo(Math.max(L, x(now - span)), a1);
    for (const r of hist) if (r[0] > now - span) g.lineTo(x(r[0]), a1 - (jetH(r[2], gm) / 60) * (a1 - a0));
    g.lineTo(R, a1); g.closePath(); g.fill(); g.stroke();
    // 水面の深さ
    g.strokeStyle = C.ch1 || '#9a6c00'; g.strokeStyle = cssv('--ch1', '#9a6c00'); g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
    for (const r of hist) if (r[0] > now - span) g.lineTo(x(r[0]), b0 + (cl(gm.c.depth - r[1], 0, 22) / 22) * (b1 - b0));
    g.stroke();
    tag(g, L + 6, a0 + 12, '噴出の高さ', 'left', C.ink3, 12); tag(g, L + 6, b1 - 12, '水面の深さ', 'left', C.ink3, 12);
    // 間隔
    font(g, 13);
    for (let i = 1; i < evs.length; i++) {
      const xa = x(evs[i - 1][0]), xb = x(evs[i][0]);
      if (xb < L) continue;
      g.strokeStyle = C.ink3; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.max(L, xa), 14); g.lineTo(xb, 14); g.moveTo(xb, 8); g.lineTo(xb, 20); if (xa >= L) { g.moveTo(xa, 8); g.lineTo(xa, 20); } g.stroke();
      tag(g, (Math.max(L, xa) + xb) / 2, 14, `${Math.round((evs[i][0] - evs[i - 1][0]) / 60)} 分`, 'center', C.ink, 13, 700);
    }
  }
  return { pal, sec, bc, tl, jetH, halfW, C: () => C };
})();
