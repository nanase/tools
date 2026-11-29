'use strict';
/* 案 C: 銀河団の向こうの銀河の群れ。同じ銀河が何か所にも写る */
PLANS.C = {
  name: '銀河団', sub: '同じ銀河が何か所にも',
  pts: ['見せること: 銀河団の質量で奥の銀河が弧に伸び、同じ銀河が何か所にも写る', '像を指すと同じ銀河の像を囲む', '質量 0 % がレンズのない空'],
  how: 'lens',
  mount(view) {
    const st = { m: 0, play: true, t: 0.3, sel: 0, dirty: true };
    view.__st = st;
    view.innerHTML = `<section class="pnl"><h2>銀河団の空</h2><div class="aux">${playBtn(true)}</div>
        <div class="cvw"><canvas class="sky" id="cCv"></canvas></div>
        <div class="lgd static"><span><i class="k-sel"></i>同じ銀河の像</span><span><i class="k-dash"></i>レンズなしの位置</span><span><i class="k-dot"></i>銀河団の銀河</span></div>
      </section>
      <div class="gB2">
        <section class="pnl"><h2>操作</h2>${rangeRow('cM', '質量', 0, 100, 1, 0, '100 %')}</section>
        <section class="pnl"><h2>結果</h2><div class="res r2">${resItem('cN', '同じ銀河の像', '00 か所')}${resItem('cMag', 'その銀河の明るさ', '×00.0')}</div></section>
      </div>`;
    const cv = $('#cCv', view), ctx = cv.getContext('2d'), pb = $('[data-play]', view);
    /* 奥の銀河を並べる */
    const T = texNew(1280, 800, -3.2, -2.0, 0.005, true), gals = [], rnd = rng(21);
    const special = [[0.06, 0.1], [-0.42, 0.22], [0.3, -0.42], [0.78, 0.46], [-0.7, -0.55], [0.15, 0.62]];
    for (let n = 0; n < 150; n++) {
      const sp = n < special.length;
      const x = sp ? special[n][0] : -3.1 + rnd() * 6.2, y = sp ? special[n][1] : -1.9 + rnd() * 3.8, r = rnd();
      let fn, R;
      if (sp || r < 0.55) { R = sp ? 0.065 + rnd() * 0.02 : 0.025 + rnd() * 0.04; fn = spiralFn({ pa: rnd() * 6.28, inc: 0.35 + rnd() * 0.6, R, rd: R * 0.3, seed: n + 2, gain: 0.8 + rnd() * 0.8 }); }
      else if (r < 0.82) { R = 0.1; fn = ellipFn({ re: 0.008 + rnd() * 0.014, q: 0.5 + rnd() * 0.5, pa: rnd() * 6.28, col: [1, 0.62, 0.42], gain: 1.2 + rnd() * 1.5 }); }
      else { R = 0.07; fn = ellipFn({ re: 0.007 + rnd() * 0.01, q: 0.4 + rnd() * 0.5, pa: rnd() * 6.28, col: [0.45, 0.7, 1.0], gain: 1.5 + rnd() * 1.5 }); }
      gals.push({ x, y, R }); texSplat(T, x, y, R * 1.25, fn, n);
    }
    texDone(T);
    const gFlux = new Float32Array(gals.length);
    for (let k = 0; k < T.nx * T.ny; k++) if (T.id[k] >= 0) gFlux[T.id[k]] += (T.rgb[k * 3] + T.rgb[k * 3 + 1] + T.rgb[k * 3 + 2]) * T.d * T.d;
    /* 銀河団の質量: 全体の暗い質量と、明るい銀河ひとつずつ */
    const members = [[0, 0, 0.2, 1.6], [0.78, 0.32, 0.12, 1], [-0.92, -0.18, 0.1, 0.9], [0.32, -0.82, 0.09, 0.8], [-0.4, 0.86, 0.1, 0.8], [1.45, -0.52, 0.08, 0.7], [-1.55, 0.62, 0.08, 0.7], [1.9, 0.75, 0.07, 0.6], [-1.9, -0.9, 0.07, 0.6]];
    const lens = Lens.sum([Lens.at(Lens.sie(0.72, 0.35, 0.12), 0, 0, 0.95), ...members.map(([x, y, b]) => Lens.at(Lens.sis, x, y, b))]);
    let G, F, FL, img, ids, mask;
    function setup() {
      const narrow = view.clientWidth < 620;
      G = fit(cv, narrow ? 1.0 : 0.56, 300000);
      G.sc = G.H / (narrow ? 3.6 : 3.3); G.cx = G.W / 2; G.cy = G.H / 2;
      F = field(G.W, G.H, G.sc, G.cx, G.cy, lens);
      FL = new Float32Array(G.W * G.H);
      for (let j = 0, k = 0; j < G.H; j++) for (let i = 0; i < G.W; i++, k++) {
        const x = (i + 0.5 - G.cx) / G.sc, y = (G.cy - j - 0.5) / G.sc;
        let v = 0;
        for (const [mx, my, , g] of members) { const r = Math.hypot((x - mx) * 0.9, y - my); v += g * 9 * Math.exp(-3.3 * Math.sqrt(r / 0.035)); }
        FL[k] = v;
      }
      img = ctx.createImageData(G.W, G.H); ids = new Int16Array(G.W * G.H); mask = new Uint8Array(G.W * G.H);
      st.dirty = true;
    }
    function render() {
      const { W, H, sc, cx, cy } = G, d = img.data, o = [0, 0, 0], m = st.m, sel = st.sel;
      const thr = 0.05;
      let fl = 0;
      for (let j = 0, p = 0; j < H; j++) {
        const y = (cy - j - 0.5) / sc;
        for (let i = 0; i < W; i++, p++) {
          const x = (i + 0.5 - cx) / sc, id = texSample(T, x - m * F.ax[p], y - m * F.ay[p], o);
          const v = o[0] + o[1] + o[2];
          ids[p] = v > thr ? id : -1;
          mask[p] = id === sel && v > thr ? 1 : 0;
          if (mask[p]) fl += v;
          const l = FL[p];
          d[p * 4] = 4 + tone(o[0] + l); d[p * 4 + 1] = 6 + tone(o[1] + l * 0.82); d[p * 4 + 2] = 12 + tone(o[2] + l * 0.5); d[p * 4 + 3] = 255;
        }
      }
      /* 選んだ銀河の像の縁取り */
      for (let j = 1, p; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
        p = j * W + i;
        if (mask[p]) continue;
        if (mask[p - 1] || mask[p + 1] || mask[p - W] || mask[p + W]) { d[p * 4] = 255; d[p * 4 + 1] = 120; d[p * 4 + 2] = 40; }
      }
      ctx.putImageData(img, 0, 0);
      const s = G.s, g = gals[sel];
      if (g) {
        const gx = cx + g.x * sc, gy = cy - g.y * sc;
        dashCircle(ctx, gx, gy, (g.R * 1.05) * sc + 3 * s, 'rgba(160,200,255,0.95)', 1.4 * s, [5 * s, 4 * s]);
      }
      const n = countBlobs(mask, W, H, 3, null);
      $('#cN', view).textContent = n + ' か所';
      $('#cMag', view).textContent = '×' + (fl / (sc * sc) / gFlux[sel]).toFixed(1);
      $('#cM', view).value = Math.round(m * 100); $('#cMV', view).textContent = Math.round(m * 100) + ' %';
      label(ctx, s, '質量 ' + Math.round(m * 100) + ' %', 12 * s, 18 * s, { size: 15, bold: true, mono: false });
    }
    $('#cM', view).addEventListener('input', (e) => { st.m = e.target.value / 100; if (st.play) { st.play = false; setPlay(pb, false); } st.dirty = true; });
    pb.addEventListener('click', () => { st.play = !st.play; setPlay(pb, st.play); });
    dragOn(cv, (ev, x, y) => {
      if (ev === 'leave') return;
      const i = Math.floor(x * G.s), j = Math.floor(y * G.s);
      if (i < 0 || j < 0 || i >= G.W || j >= G.H) return;
      /* 指した所の近くの像を探す */
      let best = -1;
      for (let r = 0; r <= 6 && best < 0; r++) for (let dj = -r; dj <= r && best < 0; dj++) for (let di = -r; di <= r; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= G.W || jj >= G.H) continue;
        if (ids[jj * G.W + ii] >= 0) { best = ids[jj * G.W + ii]; break; }
      }
      if (best >= 0 && best !== st.sel) { st.sel = best; st.dirty = true; }
    });
    const ro = new ResizeObserver(() => { const g = fit(cv, view.clientWidth < 620 ? 1.0 : 0.56, 300000); if (g.changed) { setup(); st.dirty = false; render(); } });
    ro.observe(cv.parentElement);
    setup();
    const ease = (u) => u * u * (3 - 2 * u);
    const stop = loop((dt) => {
      if (st.play) {
        st.t += dt; const p = (st.t % 12) / 12;
        st.m = p < 0.08 ? 0 : p < 0.42 ? ease((p - 0.08) / 0.34) : p < 0.82 ? 1 : 1 - ease((p - 0.82) / 0.18);
        st.dirty = true;
      }
      if (st.dirty) { st.dirty = false; render(); }
    });
    return () => { stop(); ro.disconnect(); };
  },
};
