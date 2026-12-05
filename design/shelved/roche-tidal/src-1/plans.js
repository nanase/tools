// 各案。build(root) は { tick(dtWall), show() } を返す
const DT = 0.01;
const SPEEDS = { s: 6, m: 14, f: 36 };
const BUDGET = 11;

function figPanel(title, cls) {
  return `<section class="pnl"><h2>${title}</h2><div class="aux"><div data-sp></div><button data-play></button></div><div class="sky ${cls}"><canvas></canvas><div class="tag" data-tag></div><div class="tag r b" data-tag2 hidden></div></div></section>`;
}

/* ---------------- 案 A: 砕けて環に ---------------- */
function planA(root) {
  root.innerHTML = `<div class="lay">${figPanel('上から見た図', 'sq')}<div class="side">
    <section class="pnl"><h2>条件</h2><div data-pl></div><div data-mt></div><div data-d></div><div class="btns"><button type="button" class="tg" data-re>最初から</button></div></section>
    <section class="pnl"><h2>計算結果</h2><div data-res></div></section></div></div>`;
  const st = { pl: 'saturn', mt: 'ice', d: 1.8, play: true, sp: 'm' };
  let sim, an, frame = 0;
  const T = () => 2 * Math.PI * Math.sqrt(st.d ** 3);
  const roche = () => RO.rocheFluid(PL[st.pl].rho, MAT[st.mt].rho);
  const reset = () => { sim = RO.satellite(st.d, MAT[st.mt].rho / PL[st.pl].rho, 0.14, 0.015, 3); an = analyze(sim); };
  chipRow($('[data-pl]', root), { label: '惑星', items: [['saturn', '土星', '0.69'], ['jupiter', '木星', '1.33'], ['earth', '地球', '5.51']], value: st.pl, onChange: (k) => { st.pl = k; reset(); } });
  chipRow($('[data-mt]', root), { label: '衛星', items: [['comet', '彗星', '0.5'], ['ice', '氷', '0.92'], ['rock', '岩', '3.0']], value: st.mt, onChange: (k) => { st.mt = k; reset(); } });
  numRow($('[data-d]', root), { label: '距離（半径の何倍）', unit: 'R', vals: range(1.2, 5, 0.05), value: st.d, presets: [1.8, 3], fmt: f2, onChange: (v) => { st.d = v; reset(); } });
  $('[data-re]', root).onclick = reset;
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => (st.play = v));
  segRow($('[data-sp]', root), [['s', 'ゆっくり'], ['m', 'ふつう'], ['f', '速く']], st.sp, (k) => (st.sp = k));
  const res = resBox($('[data-res]', root), [['big', '一番大きな塊', 1], ['n', '塊の数（5 粒以上）'], ['orb', '公転'], ['t', '経過'], ['rl', 'ロッシュ限界']]);
  const view = canvasOf($('canvas', root)), tag = $('[data-tag]', root);
  reset();
  return {
    tick() {
      if (st.play) runSteps(sim, SPEEDS[st.sp], DT, BUDGET);
      if (++frame % 6 === 0 || !st.play) an = analyze(sim);
      const { ctx } = view, { w, h } = view.fit();
      drawSky(ctx, w, h);
      const ext = Math.max(st.d, roche()) * 1.12 + 0.25, sc = Math.min(w, h) / 2 / ext, cx = w / 2, cy = h / 2;
      const map = (x, y) => [cx + x * sc, cy - y * sc];
      drawPlanet(ctx, cx, cy, sc, st.pl);
      drawRoche(ctx, cx, cy, roche() * sc, 'ロッシュ限界', -2.3, w);
      arcArrow(ctx, cx, cy, sc * 1.0 + 12, -0.35, -1.15, 'rgba(236,233,224,.7)', 1.6);
      pill(ctx, '公転', cx + Math.cos(-0.75) * (sc + 12) + 8, cy + Math.sin(-0.75) * (sc + 12) - 8, { size: 13, w: 500, bg: 'rgba(0,0,0,0)', col: '#cfd3d8' });
      drawParticles(ctx, sim, map, MAT[st.mt].col, Math.max(1.8, 0.015 * sc), 0.25);
      const orb = sim.t / T();
      tag.innerHTML = `${phaseOf(an)}<small>公転 ${orb.toFixed(1)} 周</small>`;
      res('big', `${Math.round(an.frac * 100)} <small>%</small>`);
      res('n', `${an.clumps} <small>個</small>`);
      res('orb', `${orb.toFixed(1)} <small>周</small>`);
      res('t', fmtDur(sim.t * PL[st.pl].unit));
      res('rl', `${f2(roche())} <small>R</small>`);
      showPlay();
    },
  };
}

/* ---------------- 案 B: 距離で比べる ---------------- */
function planB(root) {
  const DS = [1.3, 1.6, 1.9, 2.3, 2.75, 3.1];
  root.innerHTML = `<section class="pnl"><h2>距離ごとの図</h2><div class="aux"><div data-sp></div><button data-play></button></div>
    <div class="minis">${DS.map((d, i) => `<div class="mini sky sq"><canvas data-i="${i}"></canvas><div class="tag">${f2(d)} R</div><div class="tag b" data-st="${i}"></div></div>`).join('')}</div>
    <div data-mt style="margin-top:10px"></div></section>
    <section class="pnl ruler" style="margin-top:26px"><h2>結果</h2><svg data-ru></svg></section>`;
  const st = { mt: 'ice', play: true, sp: 'm' };
  let sims = [], ans = [], frame = 0, verdict = [];
  const roche = () => RO.rocheFluid(PL.saturn.rho, MAT[st.mt].rho);
  const reset = () => { sims = DS.map((d, i) => RO.satellite(d, MAT[st.mt].rho / PL.saturn.rho, 0.14, 0.02, 11 + i)); ans = sims.map(analyze); verdict = DS.map(() => null); };
  chipRow($('[data-mt]', root), { label: '衛星（土星のまわり）', items: [['comet', '彗星', '0.5'], ['ice', '氷', '0.92'], ['rock', '岩', '3.0']], value: st.mt, onChange: (k) => { st.mt = k; reset(); } });
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => (st.play = v));
  segRow($('[data-sp]', root), [['s', 'ゆっくり'], ['m', 'ふつう'], ['f', '速く']], st.sp, (k) => (st.sp = k));
  const views = $$('canvas', root).map(canvasOf), stTags = $$('[data-st]', root), ru = $('[data-ru]', root);
  reset();
  function ruler() {
    const W = Math.max(300, ru.clientWidth || 640), x0 = 46, x1 = W - 16, x = (d) => x0 + ((d - 1) / 2.1) * (x1 - x0), rl = roche(), Y = 52;
    let s = `<path d="M${x0} ${Y - 24} A 24 24 0 0 1 ${x0} ${Y + 24}" fill="#c9a86a"/><line x1="${x0}" y1="${Y}" x2="${x1}" y2="${Y}" stroke="currentColor" stroke-width="1" opacity=".5"/>`;
    for (let d = 1.5; d <= 3.05; d += 0.5) s += `<line x1="${x(d)}" y1="${Y - 4}" x2="${x(d)}" y2="${Y + 4}" stroke="currentColor" opacity=".6"/><text x="${x(d)}" y="${Y + 22}" text-anchor="middle">${d.toFixed(1)} R</text>`;
    if (rl <= 3.1) s += `<line x1="${x(rl)}" y1="${Y - 26}" x2="${x(rl)}" y2="${Y + 12}" stroke="${YEL}" stroke-width="2" stroke-dasharray="5 4"/><text class="big" x="${Math.max(x0 + 110, Math.min(W - 84, x(rl)))}" y="${Y - 34}" text-anchor="middle">ロッシュ限界 ${f2(rl)} R</text>`;
    else s += `<text class="big" x="${x1}" y="${Y - 34}" text-anchor="end">ロッシュ限界 ${f2(rl)} R →</text>`;
    DS.forEach((d, i) => {
      const v = verdict[i];
      if (v === 'ring') s += `<circle cx="${x(d)}" cy="${Y}" r="9" fill="none" stroke="var(--on)" stroke-width="2.5" stroke-dasharray="3 2.2"/>`;
      else if (v === 'lump') s += `<circle cx="${x(d)}" cy="${Y}" r="7" fill="var(--ink-2)"/>`;
      else s += `<circle cx="${x(d)}" cy="${Y}" r="7" fill="var(--bg)" stroke="var(--line-2)" stroke-width="1.5"/>`;
    });
    s += `<g transform="translate(${x0 + 30} 102)"><circle cx="0" cy="-4" r="6" fill="var(--ink-2)"/><text x="11" y="0">塊のまま</text><circle cx="96" cy="-4" r="7" fill="none" stroke="var(--on)" stroke-width="2.5" stroke-dasharray="3 2.2"/><text x="108" y="0">環</text><circle cx="150" cy="-4" r="6" fill="none" stroke="var(--line-2)" stroke-width="1.5"/><text x="161" y="0">計算中</text></g>`;
    if (ru._s !== s) { ru.setAttribute('viewBox', `0 0 ${W} 110`); ru.innerHTML = s; ru._s = s; }
  }
  return {
    tick() {
      if (st.play) { const per = Math.max(1, Math.floor(SPEEDS[st.sp])); for (const s of sims) runSteps(s, per, DT, BUDGET / sims.length); }
      frame++;
      sims.forEach((s, i) => {
        if ((frame + i) % 8 === 0) ans[i] = analyze(s);
        const a = ans[i], orb = s.t / (2 * Math.PI * Math.sqrt(DS[i] ** 3));
        if (a.frac < 0.6) verdict[i] = 'ring';
        else if (orb > 3 && a.frac > 0.95) verdict[i] = 'lump';
        const { ctx } = views[i], { w, h } = views[i].fit();
        drawSky(ctx, w, h);
        const sc = Math.min(w, h) / 2 / 3.4, cx = w / 2, cy = h / 2;
        drawPlanet(ctx, cx, cy, sc, 'saturn');
        drawRoche(ctx, cx, cy, roche() * sc, null);
        drawParticles(ctx, s, (x, y) => [cx + x * sc, cy - y * sc], MAT[st.mt].col, Math.max(1.3, 0.02 * sc), 0.25);
        const ph = a.frac < 0.6 ? (a.cover > 0.96 ? '環' : '砕けた') : verdict[i] === 'lump' ? '塊のまま' : a.frac < 0.9 ? '崩れ始め' : '　';
        stTags[i].textContent = ph; stTags[i].style.visibility = ph.trim() ? 'visible' : 'hidden'; stTags[i].classList.toggle('on', a.frac < 0.6);
      });
      ruler(); showPlay();
    },
  };
}

/* ---------------- 案 C: 彗星の接近 ---------------- */
function planC(root) {
  root.innerHTML = `<div class="lay">${figPanel('木星のそばを通る彗星', 'wd')}<div class="side">
    <section class="pnl"><h2>条件</h2><div data-q></div><div class="btns"><button type="button" class="chip" data-sl>SL9 の 1992 年 7 月</button><button type="button" class="tg" data-re>最初から</button></div></section>
    <section class="pnl"><h2>計算結果</h2><div data-res></div></section></div></div>`;
  const R0 = 9;
  const st = { q: 1.3, play: true, sp: 'm', view: 'all' };
  let sim, an, frame = 0, f0, tp, done = false, cam = null;
  const rr = MAT.comet.rho / PL.jupiter.rho, rl = RO.rocheFluid(PL.jupiter.rho, MAT.comet.rho);
  const reset = () => {
    f0 = -Math.acos(2 * st.q / R0 - 1);
    const p = 2 * st.q, v = Math.sqrt(1 / p);
    sim = RO.make({ a: 0.12, r: 0.012, rhoRatio: rr, pos: [R0 * Math.cos(f0), R0 * Math.sin(f0), 0], vel: [-v * Math.sin(f0), v * (1 + Math.cos(f0)), 0], spin: 0, seed: 5 });
    const D = Math.tan(-f0 / 2); tp = Math.sqrt(2 * st.q ** 3) * (D + D ** 3 / 3);
    an = analyze(sim, 8); done = false; cam = null; st.play = true;
  };
  const qRow = numRow($('[data-q]', root), { label: '一番近づく距離', unit: 'R', vals: range(1.1, 3.6, 0.05), value: st.q, presets: [1.3], fmt: f2, onChange: (v) => { st.q = v; reset(); } });
  $('[data-sl]', root).onclick = () => { st.q = 1.3; qRow.set(1.3); reset(); };
  $('[data-re]', root).onclick = reset;
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => { st.play = v; if (v && done) reset(); });
  segRow($('[data-sp]', root), [['all', '全体'], ['near', '寄る']], st.view, (k) => (st.view = k));
  const res = resBox($('[data-res]', root), [['n', 'かけら（8 粒以上）', 1], ['q', '一番近づく距離'], ['t', '最接近から'], ['rl', 'ロッシュ限界'], ['hit', '木星に落ちた粒']]);
  const view = canvasOf($('canvas', root)), tag = $('[data-tag]', root), tag2 = $('[data-tag2]', root);
  reset();
  return {
    tick() {
      if (st.play && !done) {
        runSteps(sim, 18, DT, BUDGET);
        if (sim.t > tp + 32) { done = true; st.play = false; }
      }
      if (++frame % 6 === 0) an = analyze(sim, 8);
      const { ctx } = view, { w, h } = view.fit();
      drawSky(ctx, w, h);
      // 画面: 右へ sim の y、下へ sim の x（最接近の点が木星の真下に来る）
      // 粒子の広がり（端の 0.5% を除く）。画面の横は sim の y、縦は sim の x
      const xs = [], ys = [];
      for (let i = 0; i < sim.N; i++) if (sim.alive[i]) { xs.push(sim.y[i]); ys.push(sim.x[i]); }
      xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
      const qt = (arr, p) => arr[Math.floor(p * (arr.length - 1))];
      const pb = { x0: qt(xs, 0.005), x1: qt(xs, 0.995), y0: qt(ys, 0.005), y1: qt(ys, 0.995) };
      let tb;
      if (st.view === 'all') {
        const m = rl + 0.3;
        tb = { x0: Math.min(-m, pb.x0 - 0.8), x1: Math.max(m, pb.x1 + 0.8), y0: Math.min(-m, pb.y0 - 0.8), y1: Math.max(m, pb.y1 + 0.8) };
      } else {
        const mxs = (pb.x0 + pb.x1) / 2, mys = (pb.y0 + pb.y1) / 2, half = Math.max(0.5, (pb.x1 - pb.x0) / 2 * 1.25, (pb.y1 - pb.y0) / 2 * 1.25 * (w / h));
        tb = { x0: mxs - half, x1: mxs + half, y0: mys - half * h / w, y1: mys + half * h / w };
      }
      // 上の札の分だけ上に余白を足す
      { const pad = (tb.y1 - tb.y0) * 0.14 + 0.3; tb.y0 -= pad; tb.x0 -= 0.3; tb.x1 += 0.3; }
      // 縦横比を合わせてから滑らかに寄せる
      { const cxb = (tb.x0 + tb.x1) / 2, cyb = (tb.y0 + tb.y1) / 2; let hw = (tb.x1 - tb.x0) / 2, hh = (tb.y1 - tb.y0) / 2;
        if (hw / hh < w / h) hw = hh * w / h; else hh = hw * h / w; tb = { x0: cxb - hw, x1: cxb + hw, y0: cyb - hh, y1: cyb + hh }; }
      cam = cam && cam.v === st.view ? Object.fromEntries(Object.keys(tb).map((k) => [k, cam[k] + (tb[k] - cam[k]) * 0.2])) : tb;
      cam.v = st.view;
      const box = cam;
      const sc = Math.min(w / (box.x1 - box.x0), h / (box.y1 - box.y0));
      const ox = w / 2 - ((box.x0 + box.x1) / 2) * sc, oy = h / 2 - ((box.y0 + box.y1) / 2) * sc;
      const map = (x, y) => [ox + y * sc, oy + x * sc];
      const [jx, jy] = map(0, 0);
      // 通り道（放物線）と矢じり
      ctx.save(); ctx.strokeStyle = 'rgba(220,226,240,.35)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 5]); ctx.beginPath();
      for (let k = 0; k <= 120; k++) { const f = f0 + (-2 * f0) * (k / 120), r = 2 * st.q / (1 + Math.cos(f)); const [sx, sy] = map(r * Math.cos(f), r * Math.sin(f)); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }
      ctx.stroke(); ctx.restore();
      { const fe = -f0, r = 2 * st.q / (1 + Math.cos(fe)), fb = fe - 0.03, rb = 2 * st.q / (1 + Math.cos(fb));
        const [ax, ay] = map(r * Math.cos(fe), r * Math.sin(fe)), [bx, by] = map(rb * Math.cos(fb), rb * Math.sin(fb));
        const ux = ax - bx, uy = ay - by, L = Math.hypot(ux, uy) || 1, tx = ux / L, ty = uy / L;
        ctx.fillStyle = 'rgba(220,226,240,.6)'; ctx.beginPath(); ctx.moveTo(ax + tx * 6, ay + ty * 6); ctx.lineTo(ax - tx * 5 - ty * 5, ay - ty * 5 + tx * 5); ctx.lineTo(ax - tx * 5 + ty * 5, ay - ty * 5 - tx * 5); ctx.fill(); }
      drawPlanet(ctx, jx, jy, sc, 'jupiter');
      drawRoche(ctx, jx, jy, rl * sc, st.view === 'all' ? 'ロッシュ限界' : null, -2.6, w);
      if (st.view === 'all') {
        const [px, py] = map(st.q, 0);
        ctx.fillStyle = '#ece9e0'; ctx.beginPath(); ctx.arc(px, py, 2.5, 0, 7); ctx.fill();
        pill(ctx, `最接近 ${f2(st.q)} R`, px + 8, py + 14, { size: 13, w: 500 });
      }
      drawParticles(ctx, sim, map, MAT.comet.col, Math.max(1.4, 0.012 * sc));
      if (jx < -sc || jx > w + sc || jy < -sc || jy > h + sc) {
        // 木星が画面の外なら、縁に向きの矢印を出す
        const ux = jx - w / 2, uy = jy - h / 2, L = Math.hypot(ux, uy), tx = ux / L, ty = uy / L;
        const k = Math.min((w / 2 - 34) / Math.abs(tx || 1e-9), (h / 2 - 22) / Math.abs(ty || 1e-9));
        const ex = w / 2 + tx * k, ey = h / 2 + ty * k;
        ctx.save(); ctx.strokeStyle = ctx.fillStyle = '#ece9e0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ex - tx * 30, ey - ty * 30); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ex + tx * 7, ey + ty * 7); ctx.lineTo(ex - ty * 5, ey + tx * 5); ctx.lineTo(ex + ty * 5, ey - tx * 5); ctx.fill(); ctx.restore();
        pill(ctx, '木星', ex - tx * 30, ey - ty * 30 + (ty > 0 ? -14 : 14), { align: 'center', size: 13 });
      }
      const dt = (sim.t - tp) * PL.jupiter.unit;
      const ph = sim.t < tp - 1.5 ? '近づく' : sim.t < tp + 1.5 ? '最接近' : an.frac > 0.9 ? (an.elong > 1.6 ? '② 伸びる' : '塊のまま') : an.clumps > 1 ? `数珠つなぎ ${an.clumps} 個` : '③ 砕ける';
      tag.innerHTML = `${ph}<small>${sim.t < tp ? '最接近まで ' + fmtDur(-dt) : '最接近から ' + fmtDur(dt)}</small>`;
      tag2.hidden = !(done && st.q <= 1.35);
      tag2.textContent = '実際の SL9 は 21 個';
      res('n', `${an.clumps} <small>個</small>`);
      res('q', `${f2(st.q)} <small>R</small>`);
      res('t', sim.t < tp ? '—' : fmtDur(dt));
      res('rl', `${f2(rl)} <small>R</small>`);
      res('hit', `${sim.hit} <small>粒</small>`);
      showPlay();
    },
  };
}

/* ---------------- 案 D: フォボスの将来 ---------------- */
function planD(root) {
  root.innerHTML = `<div class="lay">${figPanel('火星とフォボス', 'sq')}<div class="side">
    <section class="pnl"><h2>時刻</h2><div class="tl" data-tl><div class="tr"></div><div class="fi"></div><div class="sep"></div><div class="kn"></div>
      <span class="mk l" style="left:0">今</span><span class="mk" style="left:26.7%">1,000 万年後</span><span class="mk" style="left:53.3%">2,000 万年後</span><span class="mk" style="left:80%">砕ける</span><span class="mk r" style="left:100%">環</span></div>
      <div class="btns"><div data-sp2></div><button type="button" class="tg" data-re>今に戻す</button></div></section>
    <section class="pnl"><h2>計算結果</h2><div data-res></div></section></div></div>`;
  const A0 = 9376e3 / PL.mars.R, DB = 1.6, YB = 3000; // 万年
  const TAU = YB / (1 - (DB / A0) ** 6.5);
  const BREAK_T = 300; // 砕けてからの計算の長さ（時間の単位）
  const st = { y: 0, play: true, sp: 'm', phase: 'spiral', th: 0.6 };
  const rr = MAT.phobos.rho / PL.mars.rho;
  const body = RO.make({ a: 0.14, r: 0.015, rhoRatio: rr, pos: [0, 0, 0], vel: [0, 0, 0], seed: 21 });
  let sim = null, an = null, frame = 0;
  const aOf = (y) => A0 * Math.max(0, 1 - y / TAU) ** (2 / 13);
  const toBreak = () => {
    const s = RO.satellite(DB, rr, 0.14, 0.015, 21), c = Math.cos(st.th), sn = Math.sin(st.th);
    for (let i = 0; i < s.N; i++) {
      const x = s.x[i], y = s.y[i], vx = s.vx[i], vy = s.vy[i];
      s.x[i] = c * x - sn * y; s.y[i] = sn * x + c * y; s.vx[i] = c * vx - sn * vy; s.vy[i] = sn * vx + c * vy;
    }
    sim = s; an = analyze(sim); st.phase = 'break';
  };
  const reset = () => { st.y = 0; st.phase = 'spiral'; sim = null; st.play = true; };
  $('[data-re]', root).onclick = reset;
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => { st.play = v; if (v && st.phase === 'break' && sim.t >= BREAK_T) reset(); });
  $('[data-sp]', root).remove();
  segRow($('[data-sp2]', root), [['s', 'ゆっくり'], ['m', 'ふつう'], ['f', '速く']], st.sp, (k) => (st.sp = k));
  const res = resBox($('[data-res]', root), [['a', '軌道の半径', 1], ['p', '公転の周期'], ['y', '砕けるまで'], ['big', '一番大きな塊'], ['h', '砕けてから']]);
  const tl = $('[data-tl]', root), fi = $('.fi', tl), kn = $('.kn', tl), sep = $('.sep', tl);
  sep.style.left = '80%';
  let drag = false;
  const scrub = (e) => {
    const r = tl.getBoundingClientRect(), u = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    if (u < 0.8) { st.phase = 'spiral'; sim = null; st.y = (u / 0.8) * YB; } else if (st.phase === 'spiral') { st.y = YB; toBreak(); }
  };
  tl.addEventListener('pointerdown', (e) => { drag = true; try { tl.setPointerCapture(e.pointerId); } catch {} scrub(e); });
  tl.addEventListener('pointermove', (e) => drag && scrub(e));
  tl.addEventListener('pointerup', () => (drag = false));
  const view = canvasOf($('canvas', root)), tag = $('[data-tag]', root), tag2 = $('[data-tag2]', root);
  let last = performance.now();
  return {
    tick() {
      const now = performance.now(), dw = Math.min(0.05, (now - last) / 1000); last = now;
      const k = { s: 0.5, m: 1, f: 2.2 }[st.sp];
      if (st.phase === 'spiral') {
        const a = aOf(st.y);
        if (st.play && !drag) { st.y = Math.min(YB, st.y + dw * k * YB / 9); }
        st.th += dw * 2.6 * (A0 / a) ** 1.5;
        if (st.y >= YB && st.play) toBreak();
      } else if (st.play) {
        runSteps(sim, SPEEDS[st.sp], DT, BUDGET);
        if (++frame % 6 === 0) an = analyze(sim);
        if (sim.t >= BREAK_T) st.play = false;
      }
      const { ctx } = view, { w, h } = view.fit();
      drawSky(ctx, w, h);
      const sc = Math.min(w, h) / 2 / 3.15, cx = w / 2, cy = h / 2;
      // 砕ける範囲の予想（Black & Mittal 2015: 1.1〜2.4 R）
      ctx.save(); ctx.fillStyle = 'rgba(242,194,48,.09)'; ctx.beginPath(); ctx.arc(cx, cy, 2.4 * sc, 0, 7); ctx.moveTo(cx + 1.1 * sc, cy); ctx.arc(cx, cy, 1.1 * sc, 0, 7, true); ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(242,194,48,.55)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.2;
      for (const r of [1.1, 2.4]) { ctx.beginPath(); ctx.arc(cx, cy, r * sc, 0, 7); ctx.stroke(); }
      ctx.restore();
      // 今の軌道
      ctx.save(); ctx.strokeStyle = 'rgba(220,226,240,.35)'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.arc(cx, cy, A0 * sc, 0, 7); ctx.stroke(); ctx.restore();
      drawPlanet(ctx, cx, cy, sc, 'mars');
      let a;
      if (st.phase === 'spiral') {
        a = aOf(st.y);
        ctx.strokeStyle = 'rgba(236,233,224,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, a * sc, 0, 7); ctx.stroke();
        // 公転の向き（フォボスの少し先）
        const sa = -st.th;
        arcArrow(ctx, cx, cy, a * sc, sa - 0.25, sa - 0.75, 'rgba(236,233,224,.8)', 1.8);
        const c = Math.cos(st.th), sn = Math.sin(st.th), bx = a * c, by = a * sn;
        drawParticles(ctx, body, (x, y) => { const X = bx + c * x - sn * y, Y = by + sn * x + c * y; return [cx + X * sc, cy - Y * sc]; }, MAT.phobos.col, Math.max(1.8, 0.015 * sc));
        tag.innerHTML = `${st.y < 1 ? '今' : Math.round(st.y).toLocaleString('ja-JP') + ' 万年後'}<small>内側へ近づく</small>`;
        res('big', '100 <small>%</small>'); res('h', '—');
        res('y', st.y >= YB ? '0 <small>年</small>' : `${Math.round(YB - st.y).toLocaleString('ja-JP')} <small>万年</small>`);
      } else {
        a = DB;
        drawParticles(ctx, sim, (x, y) => [cx + x * sc, cy - y * sc], MAT.phobos.col, Math.max(1.8, 0.015 * sc), 0.25);
        tag.innerHTML = `${phaseOf(an)}<small>砕けてから ${fmtDur(sim.t * PL.mars.unit)}</small>`;
        res('big', `${Math.round(an.frac * 100)} <small>%</small>`); res('h', fmtDur(sim.t * PL.mars.unit)); res('y', '—');
      }
      pill(ctx, '砕ける範囲の予想', cx, cy - 1.75 * sc, { col: YEL, align: 'center', size: 13 });
      pill(ctx, '今の軌道', cx + Math.cos(-0.62) * A0 * sc + 4, cy + Math.sin(-0.62) * A0 * sc - 4, { size: 13, w: 500 });
      tag2.hidden = false; tag2.textContent = 'フォボスは 40 倍';
      res('a', `${f2(a)} <small>R</small>`);
      res('p', fmtDur(2 * Math.PI * Math.sqrt(a ** 3) * PL.mars.unit));
      const u = st.phase === 'spiral' ? (st.y / YB) * 0.8 : 0.8 + 0.2 * Math.min(1, sim.t / BREAK_T);
      fi.style.width = `${u * 100}%`; kn.style.left = `${u * 100}%`;
      showPlay();
    },
  };
}

const PLANS = [
  { k: 'A', n: '砕けて環に', s: '1 つの衛星を時間で追う', b: planA },
  { k: 'B', n: '距離で比べる', s: '6 つの距離を並べる', b: planB },
  { k: 'C', n: '彗星の接近', s: '1 回の通過で数珠つなぎ', b: planC },
  { k: 'D', n: 'フォボスの将来', s: '近づいて砕けるまで', b: planD },
];
