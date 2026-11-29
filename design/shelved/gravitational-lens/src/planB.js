'use strict';
/* 案 B: 横から見た光の道すじと、地球から見た空を並べる */
PLANS.B = {
  name: '光の道すじ', sub: '横から見た光と見える空',
  pts: ['見せること: 光が曲がって届き、ずれた向きに像が見える', '奥の銀河を上下に動かせる', '上を通った光と下を通った光を色で分ける'],
  how: 'lens',
  mount(view) {
    const st = { y: 0.5, M: 1, play: true, t: 0, dirty: true };
    view.__st = st;
    view.innerHTML = `<div class="gB">
      <section class="pnl"><h2>横から見た図</h2><div class="aux">${playBtn(true)}</div>
        <div class="cvw"><canvas class="side grab" id="bSide"></canvas></div>
        <div class="lgd static"><span><i class="k-ln up"></i>上を通る光</span><span><i class="k-ln dn"></i>下を通る光</span><span><i class="k-dash2"></i>見える向き</span></div>
      </section>
      <section class="pnl"><h2>地球から見た空</h2>
        <div class="cvw"><canvas class="sky" id="bSky"></canvas></div>
      </section></div>
      <div class="gB2">
        <section class="pnl"><h2>操作</h2>${rangeRow('bM', '質量', 0.3, 2, 0.05, st.M, '×0.00')}${rangeRow('bY', '奥の銀河', -1, 1, 0.01, st.y, '下 0.00')}</section>
        <section class="pnl"><h2>結果</h2><div class="res">${resItem('bAll', '明るさ', '×00.00')}${resItem('bUp', '上の像', '×00.00')}${resItem('bDn', '下の像', '×00.00')}</div></section>
      </div>`;
    const side = $('#bSide', view), sx = side.getContext('2d'), sky = $('#bSky', view), kx = sky.getContext('2d'), pb = $('[data-play]', view);
    const UP = '#3fb0d8', DN = '#e8a23a';
    let S = null, K = null, F = null, img = null;
    const T = texDone((() => { const t = texNew(360, 360, -0.45, -0.45, 0.0025); texSplat(t, 0, 0, 0.45, spiralFn({ pa: 0.3, inc: 0.9, R: 0.3, rd: 0.08, seed: 9 }), 0); return t; })());
    const RS = 0.3; /* 奥の銀河の半径（θE を 1 とする） */
    function setup() {
      const narrow = view.clientWidth < 760;
      S = fit(side, narrow ? 0.62 : 0.44, 400000);
      K = fit(sky, 1, 140000);
      K.sc = K.W / 4.6; K.cx = K.W / 2; K.cy = K.H / 2;
      F = field(K.W, K.H, K.sc, K.cx, K.cy, Lens.point);
      img = kx.createImageData(K.W, K.H);
      st.dirty = true;
    }
    function geo() {
      const W = S.w, H = S.h, xO = 34, xL = W * 0.5, xS = W - 44, Dl = xL - xO, Dls = xS - xL, Ds = xS - xO;
      const hE = H * 0.17, thE1 = hE / Dl, k1 = thE1 * thE1 * Dl * Ds / Dls, k = k1 * st.M;
      const yc = H / 2, ymax = Math.max(20, H / 2 - RS * thE1 * Ds - 14) * 0.62;
      return { W, H, xO, xL, xS, Dl, Dls, Ds, thE1, k, yc, ymax };
    }
    function drawSide() {
      const g = geo(), s = S.s, c = sx;
      c.setTransform(s, 0, 0, s, 0, 0); c.clearRect(0, 0, g.W, g.H);
      const ink = cssv('--ink'), ink3 = cssv('--ink-3'), line = cssv('--line');
      const ys = st.y * g.ymax, r = RS * g.thE1 * g.Ds;
      const th = (y, sg) => (y + sg * Math.sqrt(y * y + 4 * g.Ds * g.Dls * g.k / g.Dl)) / (2 * g.Ds);
      const Y = (v) => g.yc - v;
      /* 軸 */
      c.strokeStyle = line; c.lineWidth = 1; c.setLineDash([2, 4]);
      c.beginPath(); c.moveTo(g.xO, g.yc); c.lineTo(g.xS + 20, g.yc); c.stroke(); c.setLineDash([]);
      for (const [sg, col] of [[1, UP], [-1, DN]]) {
        const ta = th(ys + r, sg), tb = th(ys - r, sg), t0 = th(ys, sg);
        /* 届く光の束 */
        c.fillStyle = col + '38';
        c.beginPath(); c.moveTo(g.xS, Y(ys + r)); c.lineTo(g.xL, Y(g.Dl * ta)); c.lineTo(g.xO, g.yc); c.lineTo(g.xL, Y(g.Dl * tb)); c.lineTo(g.xS, Y(ys - r)); c.closePath(); c.fill();
        /* 見える向き */
        const ya = g.Ds * ta, yb = g.Ds * tb, ym = g.Ds * t0;
        c.strokeStyle = col; c.lineWidth = 1.3; c.setLineDash([5, 4]);
        c.beginPath(); c.moveTo(g.xO, g.yc); c.lineTo(g.xS, Y(ym)); c.stroke(); c.setLineDash([]);
        c.beginPath(); c.ellipse(g.xS, Y((ya + yb) / 2), 5, Math.max(2, Math.abs(ya - yb) / 2), 0, 0, Math.PI * 2);
        c.setLineDash([3, 3]); c.stroke(); c.setLineDash([]);
        /* 中心の光線 */
        c.strokeStyle = col; c.lineWidth = 2.2;
        c.beginPath(); c.moveTo(g.xS, Y(ys)); c.lineTo(g.xL, Y(g.Dl * t0)); c.stroke();
        const ex = g.xO + 16, ey = g.yc - (g.Dl * t0) * (16 / g.Dl);
        arrow(c, g.xL, Y(g.Dl * t0), ex, ey, col, 2.2, 10);
      }
      /* 天体 */
      c.fillStyle = '#ffcf6a'; c.beginPath(); c.arc(g.xL, g.yc, 7, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#5f8fe0'; c.beginPath(); c.ellipse(g.xS, Y(ys), 5, r, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#3b7fd0'; c.beginPath(); c.arc(g.xO, g.yc, 9, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#5bb36a'; c.beginPath(); c.arc(g.xO - 2, g.yc - 3, 4, 0, Math.PI * 2); c.fill();
      const tl = (t, x, y, a, col) => label(c, 1, t, x, y, { size: 13, align: a, color: col || ink, halo: false });
      tl('地球', g.xO, g.yc + 22, 'center');
      tl('手前の銀河', g.xL, g.yc + 22, 'center');
      tl('奥の銀河', g.xS + 8, Y(ys) + (ys > 0 ? -r - 10 : r + 10), 'right');
      tl('縦を拡大', g.W - 4, g.H - 8, 'right', ink3);
    }
    function drawSky() {
      const { W, H, sc, cx, cy } = K, d = img.data, o = [0, 0, 0], g = geo();
      const by = (st.y * g.ymax) / g.Ds / g.thE1, M = st.M;
      let up = 0, dn = 0;
      for (let j = 0, p = 0; j < H; j++) {
        const y = (cy - j - 0.5) / sc;
        for (let i = 0; i < W; i++, p++) {
          const x = (i + 0.5 - cx) / sc;
          texSample(T, x - M * F.ax[p], y - M * F.ay[p] - by, o);
          const v = o[0] + o[1] + o[2]; if (y > 0) up += v; else dn += v;
          const r2 = x * x + y * y, l = 6 * Math.exp(-r2 / 0.004) + 0.6 * Math.exp(-Math.sqrt(r2) / 0.06);
          d[p * 4] = 5 + tone(o[0] + l); d[p * 4 + 1] = 7 + tone(o[1] + l * 0.85); d[p * 4 + 2] = 13 + tone(o[2] + l * 0.55); d[p * 4 + 3] = 255;
        }
      }
      kx.putImageData(img, 0, 0);
      const n = sc * sc * T.flux, s = K.s;
      /* 像の位置の札 */
      const tp = (by + Math.sqrt(by * by + 4 * M)) / 2, tm = (by - Math.sqrt(by * by + 4 * M)) / 2;
      if (Math.abs(by) < 0.05) label(kx, s, 'アインシュタインリング', 10 * s, 16 * s, { size: 15, bold: true, color: '#fff1c7' });
      else {
        label(kx, s, '上の像', cx + 0.62 * sc, cy - tp * sc, { size: 13, color: UP });
        label(kx, s, '下の像', cx + 0.62 * sc, cy - tm * sc, { size: 13, color: DN });
      }
      $('#bAll', view).textContent = '×' + ((up + dn) / n).toFixed(2);
      $('#bUp', view).textContent = '×' + (up / n).toFixed(2);
      $('#bDn', view).textContent = '×' + (dn / n).toFixed(2);
    }
    const rg = $('#bM', view), rgv = $('#bMV', view), ry = $('#bY', view), ryv = $('#bYV', view);
    const showV = () => { rgv.textContent = '×' + st.M.toFixed(2); ryv.textContent = (st.y >= 0 ? '上 ' : '下 ') + Math.abs(st.y).toFixed(2); ry.value = st.y; };
    rg.addEventListener('input', () => { st.M = +rg.value; st.dirty = true; showV(); });
    ry.addEventListener('input', () => { st.y = +ry.value; if (st.play) { st.play = false; setPlay(pb, false); } st.dirty = true; showV(); });
    pb.addEventListener('click', () => { st.play = !st.play; setPlay(pb, st.play); });
    dragOn(side, (ev, x, y) => {
      if (ev !== 'down' && ev !== 'move') return;
      if (st.play) { st.play = false; setPlay(pb, false); }
      const g = geo(); st.y = Math.max(-1, Math.min(1, (g.yc - y) / g.ymax)); st.dirty = true; showV();
    });
    const onTheme = () => { st.dirty = true; }; view.addEventListener('theme', onTheme);
    const ro = new ResizeObserver(() => { setup(); st.dirty = false; drawSide(); drawSky(); }); ro.observe(view);
    setup();
    st.t = 1.2;
    const stop = loop((dt) => {
      if (st.play) { st.t += dt; st.y = 0.85 * Math.sin(st.t * Math.PI * 2 / 12); st.dirty = true; showV(); }
      if (st.dirty) { st.dirty = false; drawSide(); drawSky(); }
    });
    return () => { stop(); ro.disconnect(); view.removeEventListener('theme', onTheme); };
  },
};
