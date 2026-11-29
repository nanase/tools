'use strict';
/* 案 E: 1919 年の日食。太陽のそばの星が外へずれる */
PLANS.E = {
  name: '1919 年の日食', sub: '太陽のそばの星のずれ',
  pts: ['見せること: 太陽の近くの星ほど外へずれる', '太陽を押して動かせる', 'ずれは拡大して表示'],
  how: 'eclipse',
  mount(view) {
    const st = { ex: 1000, th: 'gr', play: true, t: 0, sx: -6, sy: 0.4, showTrue: true, dirty: true };
    view.__st = st;
    view.innerHTML = `<div class="gA">
      <section class="pnl"><h2>日食中の空</h2><div class="aux">${playBtn(true)}</div>
        <div class="cvw"><canvas class="sky grab" id="eCv"></canvas></div>
        <div class="lgd static"><span><i class="k-hol"></i>夜の位置</span><span><i class="k-star"></i>日食中の位置</span><span><i class="k-arr"></i>ずれ</span></div>
      </section>
      <div class="col">
        <section class="pnl"><h2>操作</h2>
          <div class="row"><span class="lb">ずれ</span>${chips('ex', [['100', '×100'], ['300', '×300'], ['1000', '×1000']], '1000')}</div>
          <div class="row"><span class="lb">予言</span>${chips('th', [['gr', 'アインシュタイン'], ['nw', 'ニュートン']], 'gr')}</div>
          <div class="row"><span class="lb">表示</span><button type="button" class="tg" id="eTrue" aria-pressed="true"><span class="led on"></span>夜の位置</button></div>
        </section>
        <section class="pnl"><h2>結果</h2><div class="res r2">${resItem('eLimb', '太陽の縁', '0.00″')}${resItem('eNear', 'いちばん近い星', '0.00″')}</div>
          <div class="obs"><span>1919 年の観測</span><b>1.98″ ± 0.12″</b><small>ソブラル</small><b>1.61″ ± 0.30″</b><small>プリンシペ</small></div></section>
      </div></div>`;
    const cv = $('#eCv', view), ctx = cv.getContext('2d'), pb = $('[data-play]', view);
    /* 星（太陽の半径を 1 とする）。モックでは乱数で置く */
    const rnd = rng(1919), stars = [];
    for (let n = 0; n < 34; n++) stars.push({ x: -13 + rnd() * 26, y: -7.5 + rnd() * 15, m: 0.6 + rnd() * rnd() * 2.6 });
    stars.push({ x: -1.8, y: 1.6, m: 2.6 }, { x: 2.3, y: -1.3, m: 2.2 }, { x: 0.6, y: 2.4, m: 1.8 }, { x: 3.6, y: 1.9, m: 2.4 });
    const streamers = []; for (let n = 0; n < 26; n++) streamers.push([rnd() * Math.PI * 2, 1.6 + rnd() * 2.2, 0.05 + rnd() * 0.12]);
    let G;
    function setup() { const narrow = view.clientWidth < 620; G = fit(cv, narrow ? 0.95 : 0.62, 600000); st.dirty = true; }
    function draw() {
      const { w, h, s } = G, c = ctx, sc = h / 15, cx = w / 2, cy = h / 2;
      c.setTransform(s, 0, 0, s, 0, 0);
      c.fillStyle = '#0a1222'; c.fillRect(0, 0, w, h);
      const X = (x) => cx + x * sc, Y = (y) => cy - y * sc, sx = X(st.sx), sy = Y(st.sy);
      /* コロナ */
      const gr = c.createRadialGradient(sx, sy, sc, sx, sy, sc * 3.2);
      gr.addColorStop(0, 'rgba(236,240,255,0.85)'); gr.addColorStop(0.25, 'rgba(200,215,245,0.35)'); gr.addColorStop(1, 'rgba(160,180,230,0)');
      c.fillStyle = gr; c.beginPath(); c.arc(sx, sy, sc * 3.2, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(225,232,255,0.22)';
      for (const [a, L, wd] of streamers) {
        c.beginPath(); c.moveTo(sx + Math.cos(a - wd) * sc, sy + Math.sin(a - wd) * sc); c.lineTo(sx + Math.cos(a) * sc * L, sy + Math.sin(a) * sc * L); c.lineTo(sx + Math.cos(a + wd) * sc, sy + Math.sin(a + wd) * sc); c.fill();
      }
      c.fillStyle = '#05070c'; c.beginPath(); c.arc(sx, sy, sc * 1.02, 0, Math.PI * 2); c.fill();
      const d0 = (st.th === 'gr' ? 1.75 : 0.875) / 959.6; /* 縁での曲がり（太陽の半径の単位） */
      let near = Infinity;
      for (const p of stars) {
        const dx = p.x - st.sx, dy = p.y - st.sy, r = Math.hypot(dx, dy);
        if (r < 1.08) continue;
        const k = d0 * st.ex / (r * r), ax = p.x + dx * k, ay = p.y + dy * k;
        near = Math.min(near, r);
        const x0 = X(p.x), y0 = Y(p.y), x1 = X(ax), y1 = Y(ay), rad = 1.2 + p.m;
        if (st.showTrue) { c.strokeStyle = '#8fa4c8'; c.lineWidth = 1.3; c.beginPath(); c.arc(x0, y0, rad + 2.5, 0, Math.PI * 2); c.stroke(); }
        if (Math.hypot(x1 - x0, y1 - y0) > rad + 6) arrow(c, x0, y0, x1, y1, '#ff9a52', 1.8, 8);
        c.fillStyle = '#fff6df'; c.beginPath(); c.arc(x1, y1, rad, 0, Math.PI * 2); c.fill();
      }
      label(c, 1, 'ずれ ×' + st.ex, 12, 18, { size: 15, bold: true });
      label(c, 1, '月に隠れた太陽', Math.max(52, Math.min(w - 52, sx)), sy + sc * 1.02 + 14, { size: 13, align: 'center', color: '#c9d6f2' });
      $('#eLimb', view).textContent = (st.th === 'gr' ? '1.75' : '0.87') + '″';
      $('#eNear', view).textContent = isFinite(near) ? (d0 * 959.6 / near).toFixed(2) + '″' : '–';
    }
    onChips(view, (k, v) => { if (k === 'ex') st.ex = +v; else st.th = v; st.dirty = true; });
    $('#eTrue', view).addEventListener('click', (e) => { st.showTrue = !st.showTrue; setPlay(e.currentTarget, st.showTrue); st.dirty = true; });
    pb.addEventListener('click', () => { st.play = !st.play; setPlay(pb, st.play); });
    dragOn(cv, (ev, x, y) => {
      if (ev !== 'down' && ev !== 'move') return;
      if (st.play) { st.play = false; setPlay(pb, false); }
      const sc = G.h / 15; st.sx = (x - G.w / 2) / sc; st.sy = (G.h / 2 - y) / sc; st.dirty = true;
    });
    const ro = new ResizeObserver(() => { setup(); st.dirty = false; draw(); }); ro.observe(view);
    setup();
    st.t = 3;
    const stop = loop((dt) => {
      if (st.play) {
        st.t += dt; const u = Math.sin(st.t * Math.PI * 2 / 24);
        const half = (G.w / 2) / (G.h / 15) - 1.5;
        st.sx = u * Math.min(9, half); st.sy = 0.4 + 0.18 * st.sx; st.dirty = true;
      }
      if (st.dirty) { st.dirty = false; draw(); }
    });
    return () => { stop(); ro.disconnect(); };
  },
};
