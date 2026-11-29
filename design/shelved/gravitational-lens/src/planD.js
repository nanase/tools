'use strict';
/* 案 D: 重力マイクロレンズ。手前の星が通ると奥の星が明るくなり、惑星があると小さな山が出る */
PLANS.D = {
  name: '重力マイクロレンズ', sub: '明るさの山と惑星',
  pts: ['見せること: 手前の星が横切ると奥の星の明るさが山になり、惑星で小さな山が足される', '空の図は像の形、右は記録した明るさ', '明るさの図を押すとその日へ'],
  how: 'micro',
  mount(view) {
    const Q = 0.004, DP = 1.25, RHO = 0.07, TE = 25; /* 惑星の質量比・惑星の離れ（θE）・奥の星の半径・横切る日数 */
    const ang = 35 * Math.PI / 180, V = [Math.cos(ang), Math.sin(ang)], P0 = [DP - 1 / DP, 0];
    const T0 = -1.5, T1 = 1.3, NT = 300;
    const st = { planet: true, play: true, t: T0, hold: 0, rec: T0, dirty: true };
    view.__st = st;
    view.innerHTML = `<div class="gD">
      <section class="pnl"><h2>空（拡大）</h2>
        <div class="cvw"><canvas class="sky" id="dCv"></canvas></div>
        <div class="lgd static"><span><i class="k-ring"></i>手前の星</span><span><i class="k-dot2"></i>惑星</span><span><i class="k-dash"></i>レンズなしの位置</span><span><i class="k-dot3"></i>アインシュタイン半径</span></div>
      </section>
      <section class="pnl"><h2>明るさ</h2><div class="aux">${playBtn(true)}</div>
        <svg class="lc" id="dLc" role="img" aria-label="明るさの変化"></svg>
        <div class="lgd static"><span><i class="k-ln ac"></i>記録した明るさ</span><span class="dash-only"><i class="k-dash3"></i>惑星がない場合</span></div>
        <div class="row" style="margin-top:12px"><span class="lb">惑星</span>${chips('planet', [['1', 'あり'], ['0', 'なし']], '1')}</div>
        <div class="res" style="margin-top:14px">${resItem('dMag', '明るさ', '×00.00')}${resItem('dDay', '日', '+00 日')}${resItem('dBump', '惑星の山', '+00 %')}</div>
      </section></div>`;
    const cv = $('#dCv', view), ctx = cv.getContext('2d'), svg = $('#dLc', view), pb = $('[data-play]', view);
    /* 光線を放って、奥の星の面に落ちた数を数える（増光の地図） */
    function magMap(q) {
      const N = 2200, L = 2.6, h = 2 * L / N, B = 2.0, C = 0.0085, NC = Math.round(2 * B / C), map = new Float32Array(NC * NC);
      const m1 = 1 / (1 + q), m2 = q / (1 + q);
      for (let j = 0; j < N; j++) {
        const y = -L + (j + 0.5) * h;
        for (let i = 0; i < N; i++) {
          const x = -L + (i + 0.5) * h;
          const r1 = x * x + y * y + 1e-9, dx = x - DP, r2 = dx * dx + y * y + 1e-9;
          const bx = x - m1 * x / r1 - m2 * dx / r2, by = y - m1 * y / r1 - m2 * y / r2;
          const ci = Math.floor((bx + B) / C), cj = Math.floor((by + B) / C);
          if (ci >= 0 && cj >= 0 && ci < NC && cj < NC) map[cj * NC + ci]++;
        }
      }
      const per = (C / h) * (C / h);
      const curve = new Float32Array(NT);
      for (let n = 0; n < NT; n++) {
        const t = T0 + (T1 - T0) * n / (NT - 1), sx = P0[0] + t * V[0], sy = P0[1] + t * V[1];
        let a = 0, w0 = 0;
        const c0 = Math.floor((sx - RHO + B) / C), c1 = Math.floor((sx + RHO + B) / C), d0 = Math.floor((sy - RHO + B) / C), d1 = Math.floor((sy + RHO + B) / C);
        for (let cj = d0; cj <= d1; cj++) for (let ci = c0; ci <= c1; ci++) {
          const px = -B + (ci + 0.5) * C - sx, py = -B + (cj + 0.5) * C - sy, r2 = (px * px + py * py) / (RHO * RHO);
          if (r2 >= 1) continue;
          const w = 1 - 0.6 * (1 - Math.sqrt(1 - r2));
          a += w * map[cj * NC + ci]; w0 += w * per;
        }
        curve[n] = a / w0;
      }
      return curve;
    }
    const curves = { 1: magMap(Q), 0: magMap(0) };
    let bump = 0; for (let n = 0; n < NT; n++) bump = Math.max(bump, curves[1][n] / curves[0][n] - 1);
    const at = (c, t) => { const u = (t - T0) / (T1 - T0) * (NT - 1), n = Math.max(0, Math.min(NT - 2, Math.floor(u))), f = u - n; return c[n] * (1 - f) + c[n + 1] * f; };
    const star = starDiskFn(RHO, [1.0, 0.72, 0.45]);
    let G, img;
    function setup() {
      G = fit(cv, 1, 150000); G.sc = G.W / 4.2; G.cx = G.W / 2; G.cy = G.H / 2;
      img = ctx.createImageData(G.W, G.H); st.dirty = true;
    }
    function drawSky() {
      const { W, H, sc, cx, cy } = G, d = img.data, o = [0, 0, 0], t = st.t;
      const q = st.planet ? Q : 0, m1 = 1 / (1 + q), m2 = q / (1 + q);
      /* 奥の星を中心に置き、手前の星が動く */
      const Lx = -(P0[0] + t * V[0]), Ly = -(P0[1] + t * V[1]), Px = Lx + DP, Py = Ly;
      for (let j = 0, p = 0; j < H; j++) {
        const y = (cy - j - 0.5) / sc;
        for (let i = 0; i < W; i++, p++) {
          const x = (i + 0.5 - cx) / sc, ax = x - Lx, ay = y - Ly, r1 = ax * ax + ay * ay + 1e-9, bx = x - Px, by = y - Py, r2 = bx * bx + by * by + 1e-9;
          star(x - m1 * ax / r1 - m2 * bx / r2, y - m1 * ay / r1 - m2 * by / r2, o);
          const l = 7 * Math.exp(-r1 / 0.0012);
          d[p * 4] = 5 + tone(o[0] * 2.2 + l); d[p * 4 + 1] = 7 + tone(o[1] * 2.2 + l * 0.95); d[p * 4 + 2] = 13 + tone(o[2] * 2.2 + l * 0.85); d[p * 4 + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const s = G.s, lx = cx + Lx * sc, ly = cy - Ly * sc;
      dashCircle(ctx, lx, ly, sc, 'rgba(150,160,190,0.75)', 1 * s, [1.5 * s, 4 * s]);
      dashCircle(ctx, cx, cy, RHO * sc + 4 * s, 'rgba(160,200,255,0.95)', 1.4 * s, [4 * s, 3 * s]);
      ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.6 * s; ctx.beginPath(); ctx.arc(lx, ly, 10 * s, 0, Math.PI * 2); ctx.stroke();
      label(ctx, s, '手前の星', lx, ly + 22 * s, { size: 13, align: 'center', color: '#ffd27a' });
      if (st.planet) {
        const px = cx + Px * sc, py = cy - Py * sc;
        ctx.fillStyle = '#9fd0ff'; ctx.beginPath(); ctx.arc(px, py, 3.5 * s, 0, Math.PI * 2); ctx.fill();
        label(ctx, s, '惑星', px, py - 14 * s, { size: 13, align: 'center', color: '#9fd0ff' });
      }
      label(ctx, s, '奥の星', cx + RHO * sc + 9 * s, cy - RHO * sc - 8 * s, { size: 13, color: '#b9d3ff' });
    }
    const PAD = { l: 40, r: 12, t: 12, b: 30 };
    function drawLc() {
      const w = svg.clientWidth || 400, h = Math.round(Math.min(300, Math.max(200, w * 0.5)));
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.style.height = h + 'px';
      const c = curves[st.planet ? 1 : 0], ymax = Math.ceil(Math.max(...curves[1], ...curves[0]) + 0.3);
      const X = (t) => PAD.l + (t - T0) / (T1 - T0) * (w - PAD.l - PAD.r), Y = (a) => h - PAD.b - (a - 1) / (ymax - 1) * (h - PAD.t - PAD.b);
      let g = '';
      for (let a = 1; a <= ymax; a++) g += `<line class="gd" x1="${PAD.l}" x2="${w - PAD.r}" y1="${Y(a)}" y2="${Y(a)}"/><text class="tk" x="${PAD.l - 6}" y="${Y(a) + 4}" text-anchor="end">×${a}</text>`;
      for (let dd = -30, stp = w < 520 ? 20 : 10; dd <= 30; dd += stp) { const t = dd / TE; if (t < T0 || t > T1) continue; g += `<text class="tk" x="${X(t)}" y="${h - 10}" text-anchor="middle">${dd > 0 ? '+' : ''}${dd} 日</text>`; }
      const path = (cc, t1) => { let p = ''; for (let n = 0; n < NT; n++) { const t = T0 + (T1 - T0) * n / (NT - 1); if (t > t1) break; p += (p ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(cc[n]).toFixed(1); } return p; };
      if (st.planet) g += `<path class="ref" d="${path(curves[0], T1)}"/>`;
      const p = path(c, st.rec) + `L${X(st.rec).toFixed(1)} ${Y(at(c, st.rec)).toFixed(1)}`;
      g += `<path class="cur" d="${p}"/><line class="now" x1="${X(st.t)}" x2="${X(st.t)}" y1="${PAD.t}" y2="${h - PAD.b}"/><circle class="dot" cx="${X(st.t)}" cy="${Y(at(c, st.t))}" r="5"/>`;
      g += `<text class="vl" x="${Math.min(w - PAD.r - 4, X(st.t) + 9)}" y="${Math.max(PAD.t + 14, Y(at(c, st.t)) - 10)}" text-anchor="${X(st.t) > w - 90 ? 'end' : 'start'}">×${at(c, st.t).toFixed(2)}</text>`;
      svg.innerHTML = g;
      svg._X = X; svg._w = w;
      $('#dMag', view).textContent = '×' + at(c, st.t).toFixed(2);
      const day = Math.round(st.t * TE); $('#dDay', view).textContent = (day > 0 ? '+' : '') + day + ' 日';
      $('#dBump', view).textContent = st.planet ? '+' + Math.round(bump * 100) + ' %' : '–';
      $('.dash-only', view).style.visibility = st.planet ? 'visible' : 'hidden';
    }
    onChips(view, (k, v) => { st.planet = v === '1'; st.dirty = true; });
    pb.addEventListener('click', () => { st.play = !st.play; setPlay(pb, st.play); if (st.play && st.t >= T1) { st.t = st.rec = T0; } });
    dragOn(svg, (ev, x) => {
      if (ev !== 'down' && ev !== 'move') return;
      if (st.play) { st.play = false; setPlay(pb, false); }
      const t = T0 + (x - PAD.l) / (svg._w - PAD.l - PAD.r) * (T1 - T0);
      st.t = Math.max(T0, Math.min(T1, t)); st.rec = Math.max(st.rec, st.t); st.dirty = true;
    });
    const ro = new ResizeObserver(() => { setup(); st.dirty = false; drawSky(); drawLc(); }); ro.observe(view);
    setup();
    st.t = st.rec = -1.1;
    const stop = loop((dt) => {
      if (st.play) {
        if (st.t < T1) { st.t = Math.min(T1, st.t + dt * (T1 - T0) / 16); st.rec = Math.max(st.rec, st.t); }
        else { st.hold += dt; if (st.hold > 2) { st.hold = 0; st.t = st.rec = T0; } }
        st.dirty = true;
      }
      if (st.dirty) { st.dirty = false; drawSky(); drawLc(); }
    });
    return () => { stop(); ro.disconnect(); };
  },
};
