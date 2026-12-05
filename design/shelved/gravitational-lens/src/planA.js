'use strict';
/* 案 A: 手前の天体をレンズのように動かし、奥の天体の像のゆがみを見る */
PLANS.A = {
  name: '像のゆがみ', sub: 'レンズを動かすと輪や十字架',
  pts: ['見せること: 奥の天体の像が伸びる・増える・輪になる', '空の図を押すと手前の天体がそこへ', '画素ごとにレンズ方程式を逆にたどって描画'],
  how: 'lens',
  mount(view) {
    const st = { lens: 'sis', src: 'gal', M: 1, show: true, play: true, t: 0, lx: -1.6, ly: 0, dirty: true };
    view.__st = st;
    view.innerHTML = `<div class="gA">
      <section class="pnl"><h2>空</h2><div class="aux">${playBtn(true)}</div>
        <div class="cvw"><canvas class="sky grab" id="aCv"></canvas></div>
        <div class="lgd static"><span><i class="k-dash"></i>レンズなしの位置</span><span><i class="k-ring"></i>手前の天体</span></div>
      </section>
      <div class="col">
        <section class="pnl"><h2>操作</h2>
          <div class="row"><span class="lb">手前</span>${chips('lens', [['point', '星'], ['sis', '丸い銀河'], ['sie', '楕円の銀河']], st.lens)}</div>
          <div class="row"><span class="lb">奥</span>${chips('src', [['gal', '渦巻銀河'], ['qso', 'クエーサー']], st.src)}</div>
          ${rangeRow('aM', '質量', 0.4, 2, 0.05, st.M, '×0.00')}
          <div class="row"><span class="lb">表示</span><button type="button" class="tg" id="aShow" aria-pressed="true"><span class="led on"></span>レンズなしの位置</button></div>
        </section>
        <section class="pnl"><h2>結果</h2><div class="res r2">${resItem('aMag', '明るさ', '×00.00')}${resItem('aN', '像の数', '00')}</div></section>
      </div></div>`;
    const cv = $('#aCv', view), ctx = cv.getContext('2d'), pb = $('[data-play]', view);
    let G = null, F = null, L = null, img = null, mask = null;
    const tex = {};
    const getTex = () => {
      if (tex[st.src]) return tex[st.src];
      const t = st.src === 'gal' ? texNew(480, 480, -0.6, -0.6, 0.0025) : texNew(400, 400, -0.3, -0.3, 0.0015);
      if (st.src === 'gal') texSplat(t, 0, 0, 0.6, spiralFn({ pa: 0.7, inc: 0.62, R: 0.4, seed: 5 }), 0);
      else texSplat(t, 0, 0, 0.3, quasarFn(), 0);
      return (tex[st.src] = texDone(t));
    };
    const lensFn = () => st.lens === 'point' ? Lens.point : st.lens === 'sis' ? Lens.sis : Lens.sie(0.55, 0.5);
    function setup() {
      const narrow = view.clientWidth < 620;
      G = fit(cv, narrow ? 0.92 : 0.66, 260000);
      G.sc = Math.min(G.W, G.H) * 0.2; G.cx = G.W / 2; G.cy = G.H / 2;
      F = field(G.W * 2, G.H * 2, G.sc, G.W, G.H, lensFn());
      /* 手前の天体そのものの光 */
      L = new Float32Array(G.W * G.H * 4);
      const W2 = G.W * 2, q = st.lens === 'sie' ? 0.55 : 0.9, c = Math.cos(0.5), s = Math.sin(0.5);
      for (let j = 0, k = 0; j < G.H * 2; j++) for (let i = 0; i < W2; i++, k++) {
        const x = (i + 0.5 - G.W) / G.sc, y = (G.H - j - 0.5) / G.sc;
        if (st.lens === 'point') { const r2 = x * x + y * y; L[k] = 5 * Math.exp(-r2 / 0.0006) + 0.5 * Math.exp(-Math.sqrt(r2) / 0.03); }
        else { const xr = c * x + s * y, yr = (-s * x + c * y) / q; L[k] = 9 * Math.exp(-3.6 * Math.sqrt(Math.sqrt(xr * xr + yr * yr) / 0.05)); }
      }
      img = ctx.createImageData(G.W, G.H); mask = new Uint8Array(G.W * G.H);
      st.dirty = true;
    }
    function render() {
      const T = getTex(), { W, H, sc, cx, cy } = G, d = img.data, o = [0, 0, 0];
      const lxp = Math.round(cx + st.lx * sc), lyp = Math.round(cy - st.ly * sc), W2 = W * 2, M = st.M;
      const thr = T.peak * (st.src === 'gal' ? 0.05 : 0.08);
      let flux = 0;
      for (let j = 0, p = 0; j < H; j++) {
        const y = (cy - j - 0.5) / sc, row = (j - lyp + H) * W2 - lxp + W;
        for (let i = 0; i < W; i++, p++) {
          const k = row + i, x = (i + 0.5 - cx) / sc;
          texSample(T, x - M * F.ax[k], y - M * F.ay[k], o);
          const v = o[0] + o[1] + o[2]; flux += v; mask[p] = v > thr ? 1 : 0;
          const l = L[k];
          d[p * 4] = 5 + tone(o[0] + l * 1.0); d[p * 4 + 1] = 7 + tone(o[1] + l * 0.86); d[p * 4 + 2] = 13 + tone(o[2] + l * 0.62); d[p * 4 + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const mag = flux / (sc * sc) / T.flux, n = countBlobs(mask, W, H, Math.max(4, (W * H) / 40000), null);
      /* 札 */
      const s = G.s, R = st.src === 'gal' ? 0.42 : 0.12;
      if (st.show) {
        dashCircle(ctx, cx, cy, R * sc, 'rgba(160,200,255,0.95)', 1.4 * s, [5 * s, 4 * s]);
        label(ctx, s, 'レンズなしの位置', cx + R * sc * 0.75, cy - R * sc * 0.75 - 10 * s, { size: 13, color: '#b9d3ff' });
      }
      const lx = lxp, ly = lyp;
      ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.6 * s;
      ctx.beginPath(); ctx.arc(lx, ly, 13 * s, 0, Math.PI * 2); ctx.stroke();
      label(ctx, s, st.lens === 'point' ? '手前の星' : '手前の銀河', lx, ly + 26 * s, { size: 13, color: '#ffd27a', align: 'center' });
      const off = Math.hypot(st.lx, st.ly);
      let tag = '';
      if (off < 0.12 * Math.sqrt(M) && st.lens !== 'sie') tag = 'アインシュタインリング';
      else if (off < 0.12 * Math.sqrt(M) && st.lens === 'sie' && st.src === 'qso') tag = 'アインシュタインの十字架';
      else if (off < 0.12 * Math.sqrt(M)) tag = 'アインシュタインリング';
      if (tag) label(ctx, s, tag, 12 * s, 18 * s, { size: 15, bold: true, color: '#fff1c7' });
      $('#aMag', view).textContent = '×' + mag.toFixed(2);
      $('#aN', view).textContent = String(n);
    }
    onChips(view, (k, v) => { st[k] = v; if (k === 'lens') setup(); st.dirty = true; });
    const rg = $('#aM', view), rgv = $('#aMV', view);
    const showM = () => { rgv.textContent = '×' + st.M.toFixed(2); };
    rg.addEventListener('input', () => { st.M = +rg.value; showM(); st.dirty = true; }); showM();
    $('#aShow', view).addEventListener('click', (e) => { st.show = !st.show; setPlay(e.currentTarget, st.show); st.dirty = true; });
    pb.addEventListener('click', () => { st.play = !st.play; setPlay(pb, st.play); });
    dragOn(cv, (ev, x, y) => {
      if (ev !== 'down' && ev !== 'move') return;
      if (st.play) { st.play = false; setPlay(pb, false); }
      const lim = (v, a) => Math.max(-a, Math.min(a, v));
      st.lx = lim((x * G.s - G.cx) / G.sc, G.cx / G.sc - 0.05); st.ly = lim((G.cy - y * G.s) / G.sc, G.cy / G.sc - 0.05); st.dirty = true;
    });
    const ro = new ResizeObserver(() => { const g = fit(cv, view.clientWidth < 620 ? 0.92 : 0.66, 260000); if (g.changed || !G) { setup(); st.dirty = false; render(); } });
    ro.observe(cv.parentElement);
    setup();
    /* 開いたら手前の天体が奥の銀河の前を横切る */
    st.t = 7.2;
    const stop = loop((dt) => {
      if (st.play) {
        st.t += dt;
        const u = Math.sin(st.t * Math.PI * 2 / 16), a = 0.28, sx = Math.sign(u) * Math.pow(Math.abs(u), 1.8) * 1.75;
        st.lx = sx * Math.cos(a) - 0.035 * Math.sin(a); st.ly = sx * Math.sin(a) + 0.035 * Math.cos(a); st.dirty = true;
      }
      if (st.dirty) { st.dirty = false; render(); }
    });
    return () => { stop(); ro.disconnect(); };
  },
};
