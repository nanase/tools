// 銀河の衝突のデザイン案の画面
(() => {
  'use strict';
  const root = document.getElementById('gx');
  const $ = (s, r = root) => r.querySelector(s);
  const $$ = (s, r = root) => [...r.querySelectorAll(s)];
  const D = Math.PI / 180;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 単位: 長さ 10 kpc・質量 1e11 太陽質量（案 A・B・C・E）、25 kpc・1e12 太陽質量（案 D）
  const U = { t: 0.47, l: 3.26, v: 207 };
  const UD = { t: 0.59, l: 8.15, v: 415 };
  const COL = { g1: [255, 207, 138], g2: [140, 184, 255], f0: [154, 163, 173], f1: [82, 196, 221], f2: [242, 194, 48] };

  // テーマ
  {
    root.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const sync = () => $$('#theme button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.th === root.dataset.theme)));
    $('#theme').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { root.dataset.theme = b.dataset.th; } });
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    sync();
  }
  const css = (n) => getComputedStyle(root).getPropertyValue(n).trim();

  // ---- 条件 ----
  const RP_LIST = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8];
  const TILT_LIST = Array.from({ length: 19 }, (_, i) => i * 5);
  const Q_LIST = [[1, '1:1'], [0.5, '1:2'], [0.25, '1:4'], [0.1, '1:10']];
  const DEF = { dir: 'pro', tilt: 0, rp: 4, q: 1, comp: 1 };
  const PRESETS = [
    { nm: 'アンテナ銀河', title: 'NGC 4038・4039', p: { dir: 'pro', tilt: 60, rp: 3.5, rp0: 1.0, q: 1, comp: 1, w1: -30, w2: -30, i2: 60, eps: 0.13 }, view: { yaw: 90, pitch: 60 }, now: 3.5 },
    { nm: 'ネズミ銀河', title: 'NGC 4676', p: { dir: 'pro', tilt: 15, rp: 4, q: 1, comp: 1, w1: -90, w2: 0, i2: 60, eps: 0.13 }, view: { yaw: 90, pitch: 70 }, now: 2.8 },
    { nm: '車輪銀河', title: 'ESO 350-40', p: { dir: 'pro', tilt: 90, rp: 0.5, q: 0.5, comp: 0, e: 1.5, w1: 90, eps: 0.13, center: 1 }, view: { yaw: 0, pitch: 75 }, now: 1.8 },
  ];
  function cfgOf(p, k = 1, dims = 2) {
    const m2 = p.q, R1 = 0.75, R2 = 0.75 * Math.sqrt(m2);
    const i1 = p.dir === 'pro' ? p.tilt : 180 - p.tilt;
    const i2 = p.i2 ?? i1;
    return {
      m2, rp: p.rp0 ?? p.rp / U.l, e: p.e ?? 1, t0: -2.5, t1: 14, dims,
      d1: { i: i1, w: p.w1 ?? -30, R: R1, n: Math.round(4000 * k) },
      d2: p.comp ? { i: i2, w: p.w2 ?? -30, R: R2, n: Math.round(2000 * k * Math.sqrt(m2)) } : null,
      drag: 0.6, rd: 0.9, seed: 11, snap: 0.05, eps: p.eps ?? 0.25,
    };
  }
  // 中心だけの計算（工程の時刻をすぐ出すため）
  function coresOf(cfg) {
    const c = Object.assign({}, cfg, { d1: Object.assign({}, cfg.d1, { n: 0 }), d2: cfg.d2 ? Object.assign({}, cfg.d2, { n: 0 }) : null, extra: null, snap: 0.05, snapFar: 0.05 });
    const r = GX.create(c);
    while (!r.done) r.step(50);
    return r;
  }
  const fmtAgo = (t) => {
    const y = t * U.t;
    if (Math.abs(y) < 0.05) return '最接近';
    return y < 0 ? `最接近の ${(-y).toFixed(1)} 億年前` : `最接近から ${y.toFixed(1)} 億年後`;
  };
  const fmtSigned = (t, u = U) => { const y = t * u.t; return Math.abs(y) < 0.05 ? '0' : (y < 0 ? '−' : '+') + Math.abs(y).toFixed(1) + ' 億年'; };

  // ---- 空の図 ----
  class Sky {
    constructor(wrap, o = {}) {
      this.wrap = wrap; this.cv = wrap.querySelector('canvas'); this.ctx = this.cv.getContext('2d');
      this.o = Object.assign({ span: 9, yaw: 0, pitch: 0, labels: false, trails: false, color: 'gal', fit: null, sun: -1, names: null, u: U, scale: true, arrows: null }, o);
      this.sticky = {}; this.fate = null;
    }
    set(run) { this.run = run; this.sticky = {}; this.fate = null; }
    size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(this.cv.clientWidth * dpr)), h = Math.max(1, Math.round(this.cv.clientHeight * dpr));
      if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
      return [w, h, dpr];
    }
    // 視点: yaw は軌道面の中の回転、pitch は真上（0）から真横（90）への傾き
    proj() {
      const cy = Math.cos(this.o.yaw * D), sy = Math.sin(this.o.yaw * D), cp = Math.cos(this.o.pitch * D), sp = Math.sin(this.o.pitch * D);
      return { cy, sy, cp, sp };
    }
    draw(t) {
      const run = this.run; if (!run) return;
      const [W, H, dpr] = this.size();
      const ctx = this.ctx;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#05070c'; ctx.fillRect(0, 0, W, H);
      const S = run.snaps;
      const i = run.at(t), j = Math.min(i + 1, S.length - 1);
      const a = S[i], b = S[j];
      const f = j > i ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
      const C = a.c.map((v, k) => v + (b.c[k] - v) * f);
      const { cy, sy, cp, sp } = this.proj();
      const dims = run.dims;
      const PX = (x, y, z) => x * cy + y * sy;
      const PY = (x, y, z) => (-x * sy + y * cy) * cp + z * sp;
      // 表示の範囲
      let ox = 0, oy = 0, span = this.o.span;
      if (this.o.fit) {
        const fx = this.o.fit(C); this.fx = fx;
        ox = PX(fx.x, fx.y, fx.z || 0); oy = PY(fx.x, fx.y, fx.z || 0); span = fx.span;
      }
      let sc = Math.min(W / span, H / (span * 0.6));
      if (this.o.fit && this.fx && this.fx.spanY) sc = Math.min(W / span, H / this.fx.spanY);
      const X0 = W / 2 - ox * sc, Y0 = H / 2 + oy * sc;
      this.tf = { X0, Y0, sc, PX, PY, W, H, dpr };
      const sx = (x, y, z) => X0 + PX(x, y, z) * sc;
      const sy2 = (x, y, z) => Y0 - PY(x, y, z) * sc;

      // 中心の通り道
      if (this.o.trails) {
        for (let g = 0; g < 2; g++) {
          const col = g ? COL.g2 : COL.g1;
          ctx.strokeStyle = `rgba(${col},.55)`; ctx.lineWidth = 1.3 * dpr; ctx.beginPath();
          let px = 0, py = 0, qx = 0, qy = 0;
          for (let k = 0; k <= i; k += 2) {
            const c = S[k].c; const x = sx(c[3 * g], c[3 * g + 1], c[3 * g + 2]), y = sy2(c[3 * g], c[3 * g + 1], c[3 * g + 2]);
            if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            qx = px; qy = py; px = x; py = y;
          }
          const ex = sx(C[3 * g], C[3 * g + 1], C[3 * g + 2]), ey = sy2(C[3 * g], C[3 * g + 1], C[3 * g + 2]);
          ctx.lineTo(ex, ey); ctx.stroke();
          if (i > 4) arrowHead(ctx, qx, qy, ex, ey, 7 * dpr, `rgba(${col},.85)`);
        }
      }

      // 星
      ctx.globalCompositeOperation = 'lighter';
      const p0 = a.p, p1 = b.p, N = run.N, nE = run.nExtra;
      const s = Math.max(1.3, 1.5 * dpr) * (this.o.dot ?? 1);
      const groups = this.groups();
      for (const [col, test, al] of groups) {
        ctx.fillStyle = `rgba(${col},${al})`;
        for (let n = 0; n < N - nE; n++) {
          if (!test(n)) continue;
          let x, y, z;
          if (dims === 3) { const o = 3 * n; x = p0[o] + (p1[o] - p0[o]) * f; y = p0[o + 1] + (p1[o + 1] - p0[o + 1]) * f; z = p0[o + 2] + (p1[o + 2] - p0[o + 2]) * f; }
          else { const o = 2 * n; x = p0[o] + (p1[o] - p0[o]) * f; y = p0[o + 1] + (p1[o + 1] - p0[o + 1]) * f; z = 0; }
          const X = X0 + (x * cy + y * sy) * sc, Y = Y0 - ((-x * sy + y * cy) * cp + z * sp) * sc;
          if (X < -2 || Y < -2 || X > W + 2 || Y > H + 2) continue;
          ctx.fillRect(X - s / 2, Y - s / 2, s, s);
        }
      }
      // 中心（バルジ）の光
      for (let g = 0; g < 2; g++) {
        if (g === 1 && !run.cfg.d2 && this.o.color === 'gal' && !this.o.showComp) { /* 円盤のない相手も中心は描く */ }
        const X = sx(C[3 * g], C[3 * g + 1], C[3 * g + 2]), Y = sy2(C[3 * g], C[3 * g + 1], C[3 * g + 2]);
        const m = g ? run.m2 : 1;
        const r = Math.max(5 * dpr, 0.16 * Math.sqrt(m) * sc);
        const gr = ctx.createRadialGradient(X, Y, 0, X, Y, r);
        gr.addColorStop(0, 'rgba(255,246,228,.95)'); gr.addColorStop(0.25, 'rgba(255,226,180,.45)'); gr.addColorStop(1, 'rgba(255,210,150,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, r, 0, 2 * Math.PI); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';

      // 潮汐力の矢印（しくみの図）
      if (this.o.arrows) this.o.arrows(ctx, C, sx, sy2, dpr);

      // 札
      const tags = [];
      if (this.o.labels && !this.o.labelsOff) tags.push(...this.labelsAt(a, C));
      if (this.o.names) {
        const sep = Math.hypot(C[3] - C[0], C[4] - C[1], C[5] - C[2]);
        const nm = this.o.names(sep);
        // 名前は相手と反対の側に置く
        const xs = [sx(C[0], C[1], C[2]), sx(C[3], C[4], C[5])], ys = [sy2(C[0], C[1], C[2]), sy2(C[3], C[4], C[5])];
        for (let g = 0; g < nm.length; g++) if (nm[g]) {
          let ux = xs[g] - xs[1 - g], uy = ys[g] - ys[1 - g]; const L = Math.hypot(ux, uy);
          if (L < 1 || !nm[1 - g]) { ux = 0; uy = 1; } else { ux /= L; uy /= L; }
          const k = W < 600 * dpr ? 0.7 : 1;
          tags.push({ x: xs[g] + ux * 58 * k * dpr, y: ys[g] + uy * 40 * k * dpr, s: nm[g] });
        }
        if (this.o.dist && sep > 2.2) {
          const x1 = sx(C[0], C[1], C[2]), y1 = sy2(C[0], C[1], C[2]), x2 = sx(C[3], C[4], C[5]), y2 = sy2(C[3], C[4], C[5]);
          const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L, g0 = 34 * dpr;
          ctx.strokeStyle = 'rgba(220,226,234,.55)'; ctx.lineWidth = 1 * dpr; ctx.setLineDash([4 * dpr, 4 * dpr]);
          ctx.beginPath(); ctx.moveTo(x1 + ux * g0, y1 + uy * g0); ctx.lineTo(x2 - ux * g0, y2 - uy * g0); ctx.stroke(); ctx.setLineDash([]);
          tags.push({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 14 * dpr, s: this.o.dist(sep), dim: true });
        }
      }
      if (this.o.sun >= 0) {
        const n = N - nE + this.o.sun;
        let x, y, z = 0;
        if (dims === 3) { x = p0[3 * n] + (p1[3 * n] - p0[3 * n]) * f; y = p0[3 * n + 1] + (p1[3 * n + 1] - p0[3 * n + 1]) * f; z = p0[3 * n + 2] + (p1[3 * n + 2] - p0[3 * n + 2]) * f; }
        else { x = p0[2 * n] + (p1[2 * n] - p0[2 * n]) * f; y = p0[2 * n + 1] + (p1[2 * n + 1] - p0[2 * n + 1]) * f; }
        const X = sx(x, y, z), Y = sy2(x, y, z);
        ctx.strokeStyle = '#ff8a4c'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(X, Y, 6 * dpr, 0, 2 * Math.PI); ctx.stroke();
        ctx.fillStyle = '#ff8a4c'; ctx.beginPath(); ctx.arc(X, Y, 2 * dpr, 0, 2 * Math.PI); ctx.fill();
        tags.push({ x: X + 30 * dpr, y: Y - 14 * dpr, s: '太陽', sun: true });
      }
      for (const tg of tags) pill(ctx, tg, dpr, W, H);
      if (this.o.scale) scaleBar(ctx, sc, this.o.u, W, H, dpr);
    }
    groups() {
      const run = this.run;
      if (this.o.color === 'fate' && this.fate) {
        const fz = this.fate;
        return [[COL.f0, (n) => fz[n] === 0, 0.42], [COL.f1, (n) => fz[n] === 1, 0.75], [COL.f2, (n) => fz[n] === 2, 0.8]];
      }
      const gal = run.gal;
      return [[COL.g1, (n) => gal[n] === 0, 0.42], [COL.g2, (n) => gal[n] === 1, 0.5]];
    }
    // 潮汐尾と橋の札。外へ出た星から 1 つを選び、その位置に付ける（選んだ星は続けて使う）
    labelsAt(snap, C) {
      const run = this.run, out = [];
      if (snap.t < 0.6) return out;
      const sep = Math.hypot(C[3] - C[0], C[4] - C[1], C[5] - C[2]);
      const N = run.N - run.nExtra, p = snap.p, dims = run.dims;
      const pos = (n) => dims === 3 ? [p[3 * n], p[3 * n + 1], p[3 * n + 2]] : [p[2 * n], p[2 * n + 1], 0];
      let bridge = { n: 0, best: null };
      for (let g = 0; g < 2; g++) {
        const own = [C[3 * g], C[3 * g + 1], dims === 3 ? C[3 * g + 2] : 0], oth = [C[3 - 3 * g], C[4 - 3 * g], dims === 3 ? C[5 - 3 * g] : 0];
        const ax = [oth[0] - own[0], oth[1] - own[1], oth[2] - own[2]], L2 = ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2;
        const tail = [], br = [];
        let cnt = 0;
        for (let n = 0; n < N; n++) {
          if (run.gal[n] !== g) continue; cnt++;
          if (GX.where(run, snap, n) !== 2) continue;
          const q = pos(n), r = [q[0] - own[0], q[1] - own[1], q[2] - own[2]];
          const d = Math.hypot(r[0], r[1], r[2]);
          if (sep < 0.35) { tail.push([n, d]); continue; }
          const tt = (r[0] * ax[0] + r[1] * ax[1] + r[2] * ax[2]) / L2;
          const pp = Math.hypot(r[0] - tt * ax[0], r[1] - tt * ax[1], r[2] - tt * ax[2]);
          if (tt > 0.2 && tt < 0.8 && pp < 0.3 * Math.sqrt(L2)) br.push([n, d]); else if (tt < 0.55) tail.push([n, d]);
        }
        if (!cnt) continue;
        const pick = (arr, key, q) => {
          const set = new Set(arr.map((x) => x[0]));
          let id = this.sticky[key];
          if (id == null || !set.has(id)) { arr.sort((u, v) => u[1] - v[1]); id = arr[Math.floor(arr.length * q)][0]; this.sticky[key] = id; }
          return id;
        };
        if (tail.length > 0.08 * cnt) { const id = pick(tail, 't' + g, 0.45); out.push(this.tagAt(pos(id), '潮汐尾')); }
        if (br.length > 0.03 * cnt && br.length > bridge.n) bridge = { n: br.length, arr: br, g };
      }
      if (bridge.arr) { const id = (() => { const set = new Set(bridge.arr.map((x) => x[0])); let id = this.sticky.b; if (id == null || !set.has(id)) { bridge.arr.sort((u, v) => u[1] - v[1]); id = bridge.arr[Math.floor(bridge.arr.length * 0.5)][0]; this.sticky.b = id; } return id; })(); out.push(this.tagAt(pos(id), '橋')); }
      return out;
    }
    tagAt(q, s) {
      const { X0, Y0, sc, PX, PY, dpr } = this.tf;
      return { x: X0 + PX(q[0], q[1], q[2]) * sc, y: Y0 - PY(q[0], q[1], q[2]) * sc - 16 * dpr, s, lead: true };
    }
    computeFate(tf) {
      const run = this.run;
      if (this.fate || run.last() < tf) return false;
      const snap = run.snaps[run.at(tf)], N = run.N;
      const fz = new Uint8Array(N);
      for (let n = 0; n < N - run.nExtra; n++) fz[n] = GX.where(run, snap, n);
      this.fate = fz; this.fateT = tf;
      return true;
    }
  }
  function arrowHead(ctx, x0, y0, x1, y1, L, col) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x1 - L * Math.cos(a - 0.45), y1 - L * Math.sin(a - 0.45)); ctx.lineTo(x1 - L * Math.cos(a + 0.45), y1 - L * Math.sin(a + 0.45));
    ctx.closePath(); ctx.fill();
  }
  function pill(ctx, tg, dpr, W, H) {
    ctx.font = `600 ${(tg.dim ? 13 : 15) * dpr}px system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif`;
    const w = ctx.measureText(tg.s).width + 12 * dpr, h = (tg.dim ? 19 : 22) * dpr;
    const x = clamp(tg.x - w / 2, 4 * dpr, W - w - 4 * dpr), y = clamp(tg.y - h / 2, 36 * dpr, H - h - 4 * dpr);
    if (tg.lead) {
      ctx.strokeStyle = 'rgba(236,235,228,.6)'; ctx.lineWidth = 1 * dpr;
      ctx.beginPath(); ctx.moveTo(tg.x, y + h); ctx.lineTo(tg.x, tg.y + 16 * dpr - 3 * dpr); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(13,16,22,.66)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 3 * dpr); ctx.fill();
    ctx.fillStyle = tg.sun ? '#ffb085' : tg.dim ? '#c9d0d8' : '#ecebe4';
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.fillText(tg.s, x + w / 2, y + h / 2 + 0.5 * dpr);
  }
  function scaleBar(ctx, sc, u, W, H, dpr) {
    const want = 0.16 * W / sc * u.l; // 万光年
    const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500];
    let L = nice[0]; for (const v of nice) if (v <= want) L = v;
    const px = L / u.l * sc, x = 14 * dpr, y = H - 14 * dpr;
    ctx.strokeStyle = 'rgba(236,235,228,.8)'; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(x, y - 5 * dpr); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 5 * dpr); ctx.stroke();
    ctx.font = `500 ${13 * dpr}px system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif`;
    ctx.fillStyle = 'rgba(236,235,228,.9)'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(`${L} 万光年`, x, y - 7 * dpr);
  }

  // ---- 再生 ----
  class Player {
    constructor(o) { this.o = o; this.t = o.t0; this.rate = 1; this.playing = !RM; this.last = 0; this.raf = 0; this.loop = this.loop.bind(this); this.stopAt = null; }
    start() { this.raf = requestAnimationFrame(this.loop); }
    stop() { cancelAnimationFrame(this.raf); }
    loop(now) {
      const runs = this.o.runs().filter(Boolean);
      const busy = runs.filter((r) => !r.done);
      if (busy.length) { const per = 12 / busy.length; for (const r of busy) r.step(per); }
      const lim = runs.length ? Math.min(...runs.map((r) => r.done ? r.t1 : r.last())) : this.o.t0;
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0; this.last = now;
      if (this.playing) {
        this.t += dt * this.o.speed(this.t) * this.rate;
        if (this.stopAt != null && this.t >= this.stopAt) { this.t = this.stopAt; this.stopAt = null; this.playing = false; }
        if (this.t >= this.o.t1) { this.t = this.o.t1; this.playing = false; }
      }
      if (this.t > lim) this.t = lim;
      this.o.frame(this.t, lim, busy.length > 0);
      this.raf = requestAnimationFrame(this.loop);
    }
    restart(play = true) { this.t = this.o.t0; this.playing = play && !RM; this.stopAt = null; }
  }

  const ICON = {
    home: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="1.8" height="9"/><path d="M10.5 1.5v9L4 6z"/></svg>',
    play: '<svg class="i-play" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.2l7.6 4.8L3 10.8z"/></svg><svg class="i-pause" viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="1.5" width="2.8" height="9"/><rect x="7.2" y="1.5" width="2.8" height="9"/></svg>',
  };
  // 再生の枠。update(t, lim) を返す
  function transport(el, P, o) {
    el.innerHTML = `<button type="button" class="tp-ib" title="最初から" aria-label="最初から">${ICON.home}</button>
      <button type="button" class="tp-pp" title="再生" aria-label="再生">${ICON.play}</button>
      <div class="tp-tl"><div class="tp-trk" role="slider" tabindex="0" aria-label="時刻"><div class="tp-rail"></div><div class="tp-done"></div><div class="tp-fill"></div><div class="tp-tks"></div><div class="tp-th"></div></div>
      <div class="tp-tm"><span class="now"></span><span class="end"></span></div></div>
      <div class="seg" role="group" aria-label="再生の速さ"><button type="button" data-v="0.25">1/4</button><button type="button" data-v="0.5">1/2</button><button type="button" data-v="1" aria-pressed="true">標準</button><button type="button" data-v="2">2 倍</button></div>`;
    const [home, pp] = el.querySelectorAll('button');
    const trk = $('.tp-trk', el), fill = $('.tp-fill', el), th = $('.tp-th', el), done = $('.tp-done', el), tks = $('.tp-tks', el);
    const fr = (t) => clamp((t - P.o.t0) / (P.o.t1 - P.o.t0), 0, 1);
    home.onclick = () => { P.t = P.o.t0; P.stopAt = null; };
    pp.onclick = () => { if (P.t >= P.o.t1 - 1e-6) P.t = P.o.t0; P.playing = !P.playing; P.stopAt = null; };
    $$('.seg button', el).forEach((b) => b.onclick = () => { P.rate = +b.dataset.v; $$('.seg button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
    const seek = (e) => { const r = trk.getBoundingClientRect(); P.t = P.o.t0 + clamp((e.clientX - r.left) / r.width, 0, 1) * (P.o.t1 - P.o.t0); };
    trk.addEventListener('pointerdown', (e) => { trk.setPointerCapture(e.pointerId); P.playing = false; seek(e); trk.onpointermove = seek; });
    trk.addEventListener('pointerup', () => { trk.onpointermove = null; });
    trk.addEventListener('keydown', (e) => { const st = (P.o.t1 - P.o.t0) / 50; if (e.key === 'ArrowRight') P.t += st; else if (e.key === 'ArrowLeft') P.t = Math.max(P.o.t0, P.t - st); else return; e.preventDefault(); });
    $('.end', el).textContent = o.end();
    let tkKey = '';
    return (t, lim) => {
      const f = fr(t);
      fill.style.width = f * 100 + '%'; th.style.left = f * 100 + '%'; done.style.width = fr(lim) * 100 + '%';
      pp.classList.toggle('on', P.playing); pp.setAttribute('aria-label', P.playing ? '一時停止' : '再生');
      $('.now', el).innerHTML = `<b>${o.now(t)}</b>`;
      const ticks = o.ticks ? o.ticks() : [];
      const key = ticks.join(',');
      if (key !== tkKey) { tkKey = key; tks.innerHTML = ticks.map((x) => `<i class="tp-tk" style="left:${fr(x) * 100}%"></i>`).join(''); $('.end', el).textContent = o.end(); }
    };
  }
  // 工程の帯
  function stages(el, P, list) {
    el.innerHTML = list.map((s, i) => `<button type="button" data-i="${i}" aria-pressed="false"><b>${s.nm}</b><span>—</span></button>`).join('');
    const bs = $$('button', el);
    bs.forEach((b, i) => b.onclick = () => { const s = list[i]; if (s.t() == null) return; P.t = s.t(); P.playing = false; });
    return (t) => {
      let cur = -1;
      list.forEach((s, i) => { const x = s.t(); bs[i].disabled = x == null; bs[i].querySelector('span').textContent = x == null ? s.none || 'なし' : s.lab(x); if (x != null && t >= x - 0.02) cur = i; });
      bs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === cur)));
    };
  }

  // ---- 入力の行 ----
  const ARW = (d) => `<button type="button" class="sc-a" data-d="${d}" tabindex="-1" aria-hidden="true"><svg viewBox="0 0 6 10"><path d="${d < 0 ? 'M5 1L1 5L5 9' : 'M1 1L5 5L1 9'}"/></svg></button>`;
  function numRow(label, list, val, fmt, unit, on) {
    const el = document.createElement('div'); el.className = 'prow';
    el.innerHTML = `<span class="pn">${label}</span><div class="sc" tabindex="0" role="slider" aria-label="${label}"><span class="sc-f"></span>${ARW(-1)}<span class="sc-v"></span>${ARW(1)}</div><span class="offt"></span><span class="u">${unit}</span>`;
    const sc = $('.sc', el), v = $('.sc-v', el), fl = $('.sc-f', el);
    let idx = Math.max(0, list.indexOf(val));
    const show = () => { v.textContent = fmt(list[idx]); fl.style.width = (idx / (list.length - 1)) * 100 + '%'; };
    const set = (k) => { k = clamp(k, 0, list.length - 1); if (k === idx) return; idx = k; show(); on(list[idx]); };
    $$('.sc-a', el).forEach((b) => b.onclick = (e) => { e.stopPropagation(); set(idx + +b.dataset.d); });
    let x0 = 0, i0 = 0, drag = false;
    const step = clamp(160 / list.length, 4, 14);
    sc.addEventListener('pointerdown', (e) => { if (e.target.closest('.sc-a')) return; x0 = e.clientX; i0 = idx; drag = false; sc.setPointerCapture(e.pointerId); });
    sc.addEventListener('pointermove', (e) => { if (!sc.hasPointerCapture(e.pointerId)) return; const dx = e.clientX - x0; if (Math.abs(dx) > 4) drag = true; if (drag) set(i0 + Math.round(dx / step)); });
    sc.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') set(idx + 1); else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set(idx - 1); else return; e.preventDefault(); });
    show();
    el.setVal = (x) => { idx = Math.max(0, list.indexOf(x)); show(); };
    el.setOff = (s) => { el.classList.toggle('off', !!s); $('.offt', el).textContent = s || ''; };
    return el;
  }
  function segRow(label, choices, val, on) {
    const el = document.createElement('div'); el.className = 'prow sg';
    el.innerHTML = `<span class="pn">${label}</span><div class="seg" role="group" aria-label="${label}">${choices.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div><span class="offt"></span>`;
    const bs = $$('button', el);
    const show = (x) => bs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(x))));
    bs.forEach((b) => b.onclick = () => { show(b.dataset.v); on(b.dataset.v); });
    show(val);
    el.setVal = show;
    el.setOff = (s) => { el.classList.toggle('off', !!s); $('.offt', el).textContent = s || ''; };
    return el;
  }
  // 衝突の条件の枠。state を書き換えて onChange を呼ぶ
  function condPanel(box, st, onChange, o = {}) {
    box.innerHTML = (o.presets ? `<div class="pre"><span class="pn">実在の例</span><div class="chips">${PRESETS.map((p, i) => `<button type="button" class="chip" data-i="${i}" aria-pressed="false" title="${p.title}">${p.nm}</button>`).join('')}</div></div>` : '') + '<div class="ptab"></div>';
    const tab = $('.ptab', box);
    const clearPre = () => { for (const k of ['e', 'w1', 'w2', 'i2', 'rp0', 'eps', 'center', 'view']) delete st[k]; $$('.chip', box).forEach((c) => c.setAttribute('aria-pressed', 'false')); };
    const ch = (k, conv) => (v) => { clearPre(); st[k] = conv(v); onChange(k); };
    const rows = {
      dir: segRow('回る向き', [['pro', '順行'], ['retro', '逆行']], st.dir, ch('dir', String)),
      tilt: numRow('円盤の傾き', TILT_LIST, st.tilt, (x) => String(x), '°', ch('tilt', Number)),
      rp: numRow('最接近の距離', RP_LIST, st.rp, (x) => x.toFixed(1), '万光年', ch('rp', Number)),
      q: segRow('質量比', Q_LIST.map(([v, l]) => [String(v), l]), String(st.q), ch('q', Number)),
      comp: segRow('相手の円盤', [['1', 'あり'], ['0', 'なし']], String(st.comp), ch('comp', Number)),
    };
    for (const k in rows) tab.appendChild(rows[k]);
    $$('.chip', box).forEach((c) => c.onclick = () => {
      const pr = PRESETS[+c.dataset.i];
      Object.assign(st, DEF, pr.p);
      for (const k in rows) rows[k].setVal(k === 'q' || k === 'comp' ? String(st[k]) : st[k]);
      $$('.chip', box).forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
      st.view = pr.view;
      onChange('preset', pr);
    });
    return rows;
  }
  function metric(dl, items) {
    dl.innerHTML = items.map(([id, nm, main]) => `<div class="m${main ? ' m-main' : ''}"><dt>${nm}</dt><dd id="${id}">—</dd></div>`).join('');
  }
  const pct = (x) => `${Math.round(x * 100)}<span class="u">%</span>`;
  const withU = (v, u) => `${v}<span class="u">${u}</span>`;
  function periSpeed(run, u) {
    if (!run.peri || !run.peri.length) return null;
    const S = run.snaps, i = run.at(run.peri[0].t);
    const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
    const r = (s) => [s.c[3] - s.c[0], s.c[4] - s.c[1], s.c[5] - s.c[2]];
    const ra = r(a), rb = r(b);
    return Math.hypot(rb[0] - ra[0], rb[1] - ra[1], rb[2] - ra[2]) / (b.t - a.t) * u.v;
  }

  // 実在の例は、その銀河が見える向きで描く（案 A・E）
  function setView(sky, st) {
    sky.o.yaw = st.view ? st.view.yaw : 0; sky.o.pitch = st.view ? st.view.pitch : 0;
    sky.o.labelsOff = !!st.center;
    sky.o.fit = st.center ? (C) => ({ x: C[0], y: C[1], z: C[2], span: 5 }) : null;
  }
  // ---- 共通の図の枠（案 A・E） ----
  function figPanel(id, title, legend, extra = '') {
    return `<div class="pnl"><h2>${title}</h2><div class="aux"><span class="st"><i class="led" id="${id}-led"></i><span id="${id}-st">計算中</span></span></div>
      <div class="sbar">${legend}</div>
      <div class="sky" id="${id}-sky"><canvas role="img" aria-label="${title}の図"></canvas><div class="tag" id="${id}-tag"></div><i class="busy"></i></div>
      ${extra}
      <div class="stg" id="${id}-stg"></div>
      <div class="tp" id="${id}-tp"></div></div>`;
  }
  const LEG_GAL = '<span class="stag"><i class="dt g1"></i>銀河 1 の星</span><span class="stag"><i class="dt g2"></i>銀河 2 の星</span>';
  function setState(id, P, busy) {
    const led = $(`#${id}-led`), st = $(`#${id}-st`);
    if (led) led.classList.toggle('on', P.playing);
    if (st) st.textContent = busy && P.t >= P.lim - 1e-6 && P.playing ? '計算待ち' : P.playing ? '再生中' : busy ? '計算中' : '停止';
  }
  function abStages(core) {
    return [
      { nm: '接近', t: () => -2.5, lab: (x) => fmtSigned(x) },
      { nm: 'すれ違い', t: () => core().peri[0] ? core().peri[0].t - 0.3 : -0.3, lab: () => '0 億年' },
      { nm: '潮汐尾', t: () => 2, lab: (x) => fmtSigned(x) },
      { nm: '合体', t: () => core().merged, lab: (x) => fmtSigned(x), none: '6.6 億年までなし' },
    ];
  }

  // ======== 案 A: すれ違いを眺める ========
  function planA(view) {
    view.innerHTML = figPanel('a', 'すれ違い', LEG_GAL + '<span class="stag"><i class="ln"></i>中心の通り道</span>',
      `<div class="tog"><div><span>中心の通り道</span><div class="seg" id="a-tr"><button type="button" data-v="1">表示</button><button type="button" data-v="0" aria-pressed="true">非表示</button></div></div>
       <div><span>潮汐尾と橋の札</span><div class="seg" id="a-lb"><button type="button" data-v="1" aria-pressed="true">表示</button><button type="button" data-v="0">非表示</button></div></div></div>`) +
      `<div class="grid2"><div class="pnl"><h2>衝突の条件</h2><div id="a-in"></div></div><div class="pnl res"><h2>計算結果</h2><dl class="metrics" id="a-out"></dl></div></div>`;
    const st = Object.assign({}, DEF);
    const sky = new Sky($('#a-sky'), { span: 8, labels: true });
    let run, core;
    const P = new Player({ t0: -2.5, t1: 14, runs: () => [run], speed: () => 0.6, frame });
    const upd = transport($('#a-tp'), P, { now: fmtAgo, end: () => '+6.6 億年', ticks: () => [0] });
    const stg = stages($('#a-stg'), P, abStages(() => core));
    metric($('#a-out'), [['a-o1', '円盤の外へ出た星', 1], ['a-o2', '相手の銀河へ移った星'], ['a-o3', '最接近の距離'], ['a-o4', '最接近の速さ'], ['a-o5', '合体']]);
    function build() { const c = cfgOf(st, 1, st.view ? 3 : 2); core = coresOf(c); run = GX.create(c); sky.set(run); setView(sky, st); P.restart(); }
    condPanel($('#a-in'), st, build, { presets: true });
    const tog = (id, fn) => $$(`#${id} button`).forEach((b) => b.onclick = () => { $$(`#${id} button`).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); fn(b.dataset.v === '1'); });
    tog('a-tr', (v) => sky.o.trails = v); tog('a-lb', (v) => sky.o.labels = v);
    build();
    function frame(t, lim, busy) {
      P.lim = lim; sky.draw(t); upd(t, lim); stg(t); setState('a', P, busy);
      $('#a-tag').textContent = fmtAgo(t);
      $('#a-sky').classList.toggle('busy', busy);
      const f = GX.outFrac(run, run.snaps[run.at(t)]);
      $('#a-o1').innerHTML = pct(f.out); $('#a-o2').innerHTML = pct(f.moved);
      $('#a-o3').textContent = '—'; $('#a-o4').textContent = '—';
      if (core.peri[0]) { $('#a-o3').innerHTML = withU((core.peri[0].d * U.l).toFixed(1), '万光年'); $('#a-o4').innerHTML = withU(Math.round(periSpeed(core, U)), 'km/s'); }
      $('#a-o5').innerHTML = core.merged != null ? withU((core.merged * U.t).toFixed(1), '億年後') : 'なし';
    }
    window.__gx.P = P; P.start();
    return () => P.stop();
  }

  // ======== 案 B: 並べて比べる ========
  const CMP = {
    tilt: { nm: '回る向き', vals: [['pro', 0, '順行'], ['pro', 60, '順行 60°'], ['retro', 60, '逆行 60°'], ['retro', 0, '逆行']], apply: (s, v) => { s.dir = v[0]; s.tilt = v[1]; }, rows: ['dir', 'tilt'] },
    rp: { nm: '最接近の距離', vals: [[2, '2.0 万光年'], [3, '3.0 万光年'], [4.5, '4.5 万光年'], [7, '7.0 万光年']].map(([v, l]) => [v, 0, l]), apply: (s, v) => { s.rp = v[0]; }, rows: ['rp'] },
    q: { nm: '質量比', vals: Q_LIST.map(([v, l]) => [v, 0, l]), apply: (s, v) => { s.q = v[0]; }, rows: ['q'] },
  };
  function planB(view) {
    view.innerHTML = `<div class="pnl"><h2>並べて比べる</h2><div class="aux"><div class="seg" id="b-cmp" role="group" aria-label="比べる条件">${Object.entries(CMP).map(([k, c]) => `<button type="button" data-k="${k}">${c.nm}</button>`).join('')}</div></div>
      <div class="sbar">${LEG_GAL}<span class="stag" id="b-now"></span></div>
      <div class="quad">${[0, 1, 2, 3].map((i) => `<div class="sky" id="b-sky${i}"><canvas role="img" aria-label="比べる図 ${i + 1}"></canvas><div class="tag" id="b-c${i}"></div><div class="tag r" id="b-r${i}"></div><i class="busy"></i></div>`).join('')}</div>
      <div class="tp" id="b-tp"></div></div>
      <div class="grid2"><div class="pnl"><h2>衝突の条件</h2><div id="b-in"></div></div><div class="pnl res"><h2>円盤の外へ出た星</h2><dl class="metrics" id="b-out"></dl></div></div>`;
    const st = Object.assign({}, DEF);
    let cmp = 'tilt';
    const skies = [0, 1, 2, 3].map((i) => new Sky($(`#b-sky${i}`), { span: 8.5, dot: 0.9, scale: i === 0 }));
    let runs = [], cores = [];
    const P = new Player({ t0: -2.5, t1: 14, runs: () => runs, speed: () => 0.6, frame });
    const upd = transport($('#b-tp'), P, { now: fmtAgo, end: () => '+6.6 億年', ticks: () => [0] });
    let rows;
    function build() {
      const C = CMP[cmp];
      runs = []; cores = [];
      C.vals.forEach((v, i) => { const s = Object.assign({}, st); C.apply(s, v); const c = cfgOf(s, 0.4); cores.push(coresOf(c)); runs.push(GX.create(c)); skies[i].set(runs[i]); $(`#b-c${i}`).textContent = v[2]; });
      for (const k in rows) rows[k].setOff(C.rows.includes(k) ? '4 通りで比較中' : '');
      metric($('#b-out'), C.vals.map((v, i) => [`b-o${i}`, v[2]]));
      P.restart();
    }
    rows = condPanel($('#b-in'), st, build, {});
    const showCmp = () => $$('#b-cmp button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === cmp)));
    $$('#b-cmp button').forEach((b) => b.onclick = () => { cmp = b.dataset.k; showCmp(); build(); });
    showCmp(); build();
    function frame(t, lim, busy) {
      upd(t, lim);
      $('#b-now').textContent = fmtAgo(t);
      skies.forEach((s, i) => {
        s.draw(t); $(`#b-sky${i}`).classList.toggle('busy', !runs[i].done && t >= lim - 1e-6);
        const f = GX.outFrac(runs[i], runs[i].snaps[runs[i].at(t)]);
        $(`#b-r${i}`).textContent = `外へ ${Math.round(f.out * 100)} %`;
        $(`#b-o${i}`).innerHTML = pct(f.out);
      });
      $('#b-c0').title = fmtAgo(t);
    }
    window.__gx.P = P; P.start();
    return () => P.stop();
  }

  // ======== 案 C: 見る向き ========
  const VIEWS = [['上から', 0], ['斜め', 50], ['横から', 88]];
  function planC(view) {
    view.innerHTML = `<div class="pnl"><h2>空に見える姿</h2><div class="aux"><div class="chips" id="c-vw">${VIEWS.map(([l, p]) => `<button type="button" class="chip" data-p="${p}">${l}</button>`).join('')}</div></div>
      <div class="sbar">${LEG_GAL}<span class="hint">ドラッグで見る向きを変更</span></div>
      <div class="sky rot" id="c-sky"><canvas role="img" aria-label="空に見える銀河の姿"></canvas><div class="tag" id="c-tag"></div><div class="tag r" id="c-now" hidden></div><i class="busy"></i></div>
      <div class="tp" id="c-tp"></div></div>
      <div class="grid2"><div class="pnl orb"><h2>上から見た軌道</h2><canvas id="c-orb" role="img" aria-label="軌道面を上から見た図と見る向き"></canvas><div class="cap2"><span>軌道面からの角度 <b id="c-el">90°</b></span><span>方位 <b id="c-az">0°</b></span></div></div>
      <div class="pnl"><h2>衝突の条件</h2><div id="c-in"></div></div></div>`;
    const st = Object.assign({}, DEF, PRESETS[0].p);
    const sky = new Sky($('#c-sky'), { span: 11, yaw: PRESETS[0].view.yaw, pitch: PRESETS[0].view.pitch });
    let run, core, pre = PRESETS[0];
    const P = new Player({ t0: -2.5, t1: 14, runs: () => [run], speed: () => 0.6, frame });
    const upd = transport($('#c-tp'), P, { now: fmtAgo, end: () => '+6.6 億年', ticks: () => pre ? [0, pre.now] : [0] });
    function build(k, pr) {
      if (k === 'preset') { pre = pr; sky.o.yaw = pr.view.yaw; sky.o.pitch = pr.view.pitch; } else if (k) pre = null;
      sky.o.labelsOff = !!st.center;
    sky.o.fit = st.center ? (C) => ({ x: C[0], y: C[1], z: C[2], span: 5 }) : null;
      const c = cfgOf(st, 0.8, 3); core = coresOf(c); run = GX.create(c); sky.set(run); P.restart(); P.stopAt = pre ? pre.now : null;
    }
    condPanel($('#c-in'), st, build, { presets: true });
    $('#c-in .chip').setAttribute('aria-pressed', 'true');
    $$('#c-vw .chip').forEach((b) => b.onclick = () => { sky.o.pitch = +b.dataset.p; });
    // ドラッグで回す
    const cv = $('#c-sky canvas');
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: sky.o.yaw, pitch: sky.o.pitch }; cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; sky.o.yaw = (drag.yaw - (e.clientX - drag.x) * 0.4 + 360) % 360; sky.o.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.4, 0, 90); });
    const end = () => { drag = null; cv.classList.remove('drag'); };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    build();
    const orb = $('#c-orb'), octx = orb.getContext('2d');
    function drawOrbit(t) {
      const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(orb.clientWidth * dpr), H = Math.round(orb.clientHeight * dpr);
      if (orb.width !== W || orb.height !== H) { orb.width = W; orb.height = H; }
      const ctx = octx; ctx.clearRect(0, 0, W, H);
      const dark = root.dataset.theme === 'dark';
      const ink = css('--ink') || '#15191c', ink3 = css('--ink-3') || '#687078', line = css('--line-2') || '#abb2aa';
      const cols = dark ? ['#ffcf8a', '#8cb8ff'] : ['#a8670f', '#2f62b8'];
      const S = core.snaps, X0 = W / 2, Y0 = H / 2;
      let ext = 0.5; for (const s of S) for (let k = 0; k < 2; k++) ext = Math.max(ext, Math.abs(s.c[k]), Math.abs(s.c[3 + k]));
      const sc = Math.min(W, H) * 0.4 / Math.min(ext, 4);
      const i = core.at(t);
      for (let g = 0; g < 2; g++) {
        ctx.strokeStyle = line; ctx.lineWidth = 1 * dpr; ctx.setLineDash([3 * dpr, 3 * dpr]); ctx.beginPath();
        S.forEach((s, k) => { const x = X0 + s.c[3 * g] * sc, y = Y0 - s.c[3 * g + 1] * sc; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = cols[g]; ctx.lineWidth = 2 * dpr; ctx.beginPath();
        let qx = 0, qy = 0, px = 0, py = 0;
        for (let k = 0; k <= i; k++) { const s = S[k]; const x = X0 + s.c[3 * g] * sc, y = Y0 - s.c[3 * g + 1] * sc; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); if (k % 3 === 0) { qx = px; qy = py; } px = x; py = y; }
        ctx.stroke();
        if (i > 6) arrowHead(ctx, qx, qy, px, py, 9 * dpr, cols[g]);
        ctx.fillStyle = cols[g]; ctx.beginPath(); ctx.arc(px, py, 4.5 * dpr, 0, 2 * Math.PI); ctx.fill();
      }
      // 見る向き: 目の位置から中心へ向かう矢印
      const sy = Math.sin(sky.o.yaw * D), cyw = Math.cos(sky.o.yaw * D), sp = Math.sin(sky.o.pitch * D);
      ctx.font = `600 ${13 * dpr}px system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (sp > 0.09) {
        const ex = sy * sp, ey = -cyw * sp, L = Math.hypot(ex, ey);
        const R = Math.min(W, H) * 0.44, ux = ex / L, uy = ey / L;
        const x1 = X0 + ux * R, y1 = Y0 - uy * R, x2 = X0 + ux * R * 0.62, y2 = Y0 - uy * R * 0.62;
        ctx.strokeStyle = ink; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        arrowHead(ctx, x1, y1, x2, y2, 9 * dpr, ink);
        ctx.fillStyle = ink; ctx.fillText('見る向き', clamp(x1 + ux * 6 * dpr, 34 * dpr, W - 34 * dpr), clamp(y1 - uy * 12 * dpr, 10 * dpr, H - 10 * dpr));
      } else {
        ctx.fillStyle = ink3; ctx.fillText('真上から見ている', W / 2, 14 * dpr);
      }
      $('#c-el').textContent = `${Math.round(90 - sky.o.pitch)}°`;
      $('#c-az').textContent = `${Math.round(sky.o.yaw)}°`;
    }
    function frame(t, lim, busy) {
      sky.draw(t); upd(t, lim); drawOrbit(t);
      $('#c-tag').textContent = fmtAgo(t);
      const nw = $('#c-now'); const at = pre && Math.abs(t - pre.now) < 0.03;
      nw.hidden = !at; nw.textContent = at ? `${pre.nm}の今の姿` : '';
      $('#c-sky').classList.toggle('busy', busy && t >= lim - 1e-6);
      $$('#c-vw .chip').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.p - sky.o.pitch) < 0.5)));
    }
    window.__gx.P = P; P.start();
    return () => P.stop();
  }

  // ======== 案 D: 天の川銀河とアンドロメダ銀河 ========
  function planD(view) {
    view.innerHTML = `<div class="pnl"><h2>天の川銀河とアンドロメダ銀河</h2><div class="aux"><span class="st"><i class="led" id="d-led"></i><span id="d-st">計算中</span></span></div>
      <div class="sbar"><span class="stag"><i class="dt g1"></i>天の川銀河の星</span><span class="stag"><i class="dt g2"></i>アンドロメダ銀河の星</span><span class="stag"><i class="dt sun"></i>太陽</span></div>
      <div class="sky wide" id="d-sky"><canvas role="img" aria-label="天の川銀河とアンドロメダ銀河の図"></canvas><div class="tag" id="d-tag"></div><i class="busy"></i></div>
      <div class="stg" id="d-stg"></div><div class="tp" id="d-tp"></div></div>
      <div class="grid2"><div class="pnl res"><h2>計算結果</h2><dl class="metrics" id="d-out"></dl></div></div>`;
    const suns = []; for (let k = 0; k < 8; k++) suns.push({ g: 0, r: 0.32, ph: k * Math.PI / 4 });
    const cfg = { m2: 1.5, rel0: { p: [31, 0, 0], v: [-0.265, 0.08, 0] }, t0: 0, t1: 136, dims: 2, d1: { i: 21, w: 0, R: 0.7, n: 2600 }, d2: { i: 77, w: 60, R: 0.85, n: 1500 }, drag: 0.35, rd: 0.9, snap: 0.1, snapFar: 0.25, extra: suns, seed: 5 };
    const core = coresOf(cfg), run = GX.create(cfg);
    const sepAt = (t) => { const c = core.snaps[core.at(t)].c; return Math.hypot(c[3] - c[0], c[4] - c[1]); };
    const sky = new Sky($('#d-sky'), {
      u: UD, sun: 5, dist: (s) => `${Math.round(s * UD.l / 10) * 10} 万光年`,
      names: (s) => s > 0.5 ? ['天の川銀河', 'アンドロメダ銀河'] : ['合体後の銀河', ''],
      fit: (C) => { const dx = Math.abs(C[3] - C[0]), dy = Math.abs(C[4] - C[1]); return { x: (C[0] + C[3]) / 2, y: (C[1] + C[4]) / 2, span: Math.max(7, dx * 1.3 + 3.4), spanY: Math.max(4.2, dy * 1.3 + 3.4) }; },
    });
    sky.set(run);
    const ago = (t) => t < 0.05 ? '今' : `今から ${(t * UD.t).toFixed(0)} 億年後`;
    const P = new Player({ t0: 0, t1: 136, runs: () => [run], speed: (t) => 1.3 * clamp(sepAt(t) / 2.5, 1, 12), frame });
    const ev = [core.peri[0] && core.peri[0].t, core.peri[1] && core.peri[1].t, core.merged];
    const upd = transport($('#d-tp'), P, { now: ago, end: () => `${Math.round(136 * UD.t)} 億年後`, ticks: () => ev.filter((x) => x != null) });
    const stg = stages($('#d-stg'), P, [
      { nm: '今', t: () => 0, lab: () => '250 万光年' },
      { nm: '1 回目の接近', t: () => ev[0] != null ? ev[0] - 0.6 : null, lab: (x) => `${((x + 0.6) * UD.t).toFixed(0)} 億年後` },
      { nm: '2 回目の接近', t: () => ev[1] != null ? ev[1] - 0.6 : null, lab: (x) => `${((x + 0.6) * UD.t).toFixed(0)} 億年後` },
      { nm: '合体', t: () => ev[2], lab: (x) => `${(x * UD.t).toFixed(0)} 億年後` },
    ]);
    metric($('#d-out'), [['d-o1', '中心どうしの距離', 1], ['d-o2', '太陽と天の川銀河の中心'], ['d-o3', '1 回目の接近'], ['d-o4', '合体']]);
    function frame(t, lim, busy) {
      P.lim = lim; sky.draw(t); upd(t, lim); stg(t); setState('d', P, busy);
      $('#d-tag').textContent = ago(t);
      $('#d-sky').classList.toggle('busy', busy && t >= lim - 1e-6);
      const s = run.snaps[run.at(t)], n = run.N - run.nExtra + 5;
      const sep = Math.hypot(s.c[3] - s.c[0], s.c[4] - s.c[1]) * UD.l;
      $('#d-o1').innerHTML = withU(sep >= 10 ? Math.round(sep) : sep.toFixed(1), '万光年');
      $('#d-o2').innerHTML = withU((Math.hypot(s.p[2 * n] - s.c[0], s.p[2 * n + 1] - s.c[1]) * UD.l).toFixed(1), '万光年');
      $('#d-o3').innerHTML = ev[0] != null ? withU((ev[0] * UD.t).toFixed(0), '億年後') : '—';
      $('#d-o4').innerHTML = ev[2] != null ? withU((ev[2] * UD.t).toFixed(0), '億年後') : 'なし';
    }
    window.__gx.P = P; P.start();
    return () => P.stop();
  }

  // ======== 案 E: 星の行き先 ========
  function planE(view) {
    view.innerHTML = figPanel('e', '星の行き先', '<span class="stag"><i class="dt f0"></i>円盤に残る</span><span class="stag"><i class="dt f1"></i>相手へ移る</span><span class="stag"><i class="dt f2"></i>外へ出る</span><span class="stag" id="e-ft"></span>',
      `<div class="tog"><div><span>星の色</span><div class="seg" id="e-cl"><button type="button" data-v="fate" aria-pressed="true">行き先</button><button type="button" data-v="gal">銀河</button></div></div></div>`) +
      `<div class="grid2"><div class="pnl"><h2>衝突の条件</h2><div id="e-in"></div></div><div class="pnl res"><h2>計算結果</h2><dl class="metrics" id="e-out"></dl></div></div>`;
    const st = Object.assign({}, DEF);
    const sky = new Sky($('#e-sky'), { span: 8, color: 'fate' });
    let run, core, tf;
    const P = new Player({ t0: -2.5, t1: 14, runs: () => [run], speed: () => 0.6, frame });
    const upd = transport($('#e-tp'), P, { now: fmtAgo, end: () => '+6.6 億年', ticks: () => [0, tf] });
    const stg = stages($('#e-stg'), P, abStages(() => core));
    metric($('#e-out'), [['e-o2', '外へ出る星', 1], ['e-o1', '相手へ移る星'], ['e-o0', '円盤に残る星']]);
    function build() {
      const c = cfgOf(st, 1, st.view ? 3 : 2); core = coresOf(c); run = GX.create(c); sky.set(run); setView(sky, st);
      // 行き先は、1 回目の最接近のあと中心どうしが最も離れた時刻の位置で決める
      const p2 = core.peri.find((p) => p.t > 1), end = p2 ? p2.t : 14;
      let best = 0, bt = 3;
      core.snaps.forEach((s, i) => { if (s.t > 1 && s.t < end && core.sep[i] > best) { best = core.sep[i]; bt = s.t; } });
      tf = clamp(bt, 2, 9);
      $('#e-ft').textContent = `行き先は ${fmtSigned(tf)} の位置`;
      P.restart();
    }
    condPanel($('#e-in'), st, build, { presets: true });
    $$('#e-cl button').forEach((b) => b.onclick = () => { $$('#e-cl button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); sky.o.color = b.dataset.v; });
    build();
    function frame(t, lim, busy) {
      sky.computeFate(tf);
      P.lim = lim; sky.draw(t); upd(t, lim); stg(t); setState('e', P, busy && !sky.fate);
      $('#e-tag').textContent = sky.fate || sky.o.color !== 'fate' ? fmtAgo(t) : '行き先を計算中';
      $('#e-sky').classList.toggle('busy', !sky.fate);
      if (sky.fate) {
        const n = [0, 0, 0]; const N = run.N - run.nExtra; for (let i = 0; i < N; i++) n[sky.fate[i]]++;
        for (let k = 0; k < 3; k++) $(`#e-o${k}`).innerHTML = pct(n[k] / N);
      }
    }
    window.__gx.P = P; P.start();
    return () => P.stop();
  }

  // ======== しくみ（どの案にも共通） ========
  function buildHow() {
    const box = $('#how');
    const steps = [
      ['接近', '相手の銀河が近づく', -1.6, [-3, -0.6]],
      ['潮汐力', '近い側と遠い側で引かれ方に差', 0.0, [-0.8, 0.6]],
      ['橋と潮汐尾', '近い側は橋に、遠い側は尾に', 3.0, [0.4, 4.5]],
      ['合体', '中心どうしが沈んで 1 つに', 13, [6, 14]],
    ];
    box.innerHTML = `<div class="pnl"><h2>しくみ</h2><ol class="how">${steps.map(([h, p], i) => `<li class="how-c"><div class="how-h"><span class="how-n">${i + 1}</span><span>${h}</span></div><div class="sky"><canvas role="img" aria-label="${h}の図"></canvas></div><p>${p}</p></li>`).join('')}</ol></div>`;
    const c = cfgOf({ dir: 'pro', tilt: 0, rp: 4, q: 0.5, comp: 0 }, 0.3);
    c.seed = 3;
    const run = GX.create(c);
    while (!run.done) run.step(200);
    const eps2 = Math.max(0.06, 0.13 * Math.sqrt(c.m2));
    const arrows = (ctx, C, sx, sy, dpr) => {
      // 銀河 1 の中心から見た、相手に引かれる力の差
      const acc = (x, y) => { const dx = C[3] - x, dy = C[4] - y, r2 = dx * dx + dy * dy + eps2 * eps2, f = c.m2 / (r2 * Math.sqrt(r2)); return [dx * f, dy * f]; };
      const a0 = acc(C[0], C[1]);
      const pts = []; for (let k = 0; k < 12; k++) { const ph = k * Math.PI / 6, r = 0.62; const x = C[0] + r * Math.cos(ph), y = C[1] + r * Math.sin(ph); const a = acc(x, y); pts.push([x, y, a[0] - a0[0], a[1] - a0[1]]); }
      const mx = Math.max(...pts.map((p) => Math.hypot(p[2], p[3])));
      for (const [x, y, ax, ay] of pts) {
        const L = Math.hypot(ax, ay) / mx * 34 * dpr; if (L < 5 * dpr) continue;
        const X = sx(x, y, 0), Y = sy(x, y, 0), u = Math.atan2(-ay, ax);
        const X2 = X + Math.cos(u) * L, Y2 = Y + Math.sin(u) * L;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4 * dpr; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X2, Y2); ctx.stroke();
        arrowHead(ctx, X, Y, X2, Y2, 9 * dpr, '#ffffff');
      }
    };
    const skies = $$('.how-c .sky', box).map((w, i) => { const s = new Sky(w, { span: [6, 3.6, 7, 7][i], scale: false, dot: 0.8, arrows: i === 1 ? arrows : null, fit: i === 1 ? (C) => ({ x: C[0] + 0.6, y: C[1], span: 3.6 }) : null }); s.set(run); return s; });
    const draw = (i, t) => skies[i].draw(t);
    steps.forEach((s, i) => draw(i, s[2]));
    // 指を乗せている間だけ、その工程の時間を 1 秒に 12 回のコマ送りで動かす
    $$('.how-c', box).forEach((card, i) => {
      let tm = 0;
      const [a, b] = steps[i][3];
      const stop = () => { clearInterval(tm); tm = 0; draw(i, steps[i][2]); };
      const go = (once) => {
        if (RM) return; clearInterval(tm); let t = a, hold = 0;
        tm = setInterval(() => { if (t >= b) { if (++hold > 8) { if (once) return stop(); t = a; hold = 0; } } else t = Math.min(b, t + (b - a) / 30); draw(i, t); }, 1000 / 12);
      };
      card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') go(false); });
      card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') stop(); });
      card.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') go(true); });
    });
    addEventListener('resize', () => steps.forEach((s, i) => draw(i, s[2])));
  }

  // ======== 案の切り替え ========
  const PLANS = [
    ['A', 'すれ違い', '尾ができていく様子', planA, ['見せること: 潮汐尾ができていく様子', '1 枚の大きな図', '開くとすぐ再生']],
    ['B', '並べて比べる', '条件で変わる形', planB, ['見せること: 条件の違いで変わる形', '同じ時刻の 4 つの図', '比べる条件を枠の右上で選択']],
    ['C', '見る向き', '実在の銀河の姿', planC, ['見せること: 見る向きで変わる姿', 'ドラッグで回転', '実在の例は今の姿で停止']],
    ['D', '天の川とアンドロメダ', '太陽の行方', planD, ['見せること: 天の川銀河の未来', '今から 80 億年後まで', '太陽の位置に印']],
    ['E', '星の行き先', 'どこの星が尾になるか', planE, ['見せること: 尾になる星の元の場所', '行き先で星を色分け', '始めの円盤で尾になる星が黄']],
  ];
  let cleanup = null;
  window.__gx = {};
  const plans = $('#plans');
  plans.innerHTML = PLANS.map(([k, nm, sub]) => `<button type="button" data-k="${k}"><b>案 ${k} ${nm}</b><span>${sub}</span></button>`).join('');
  function pick(k) {
    if (cleanup) cleanup();
    const p = PLANS.find((x) => x[0] === k);
    $$('button', plans).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    $('#pts').innerHTML = p[4].map((s) => `<li>${s}</li>`).join('');
    cleanup = p[3]($('#view'));
  }
  $$('button', plans).forEach((b) => b.onclick = () => pick(b.dataset.k));
  window.__gx.pick = pick;
  pick('A');
  buildHow();
})();
