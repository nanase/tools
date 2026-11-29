// 砂場の案（C・D）

/* ---------------- 案 C: 投げて砕く ---------------- */
const VK = 0.42; // ドラッグの長さ（惑星の半径の何倍）を速さに直す係数

/** 質点の通り道（惑星の重力だけ）。戻り値は点の並びと、惑星に当たったか */
function pathOf(p, v, ext) {
  let [x, y] = p, [vx, vy] = v;
  const pts = [[x, y]], dt = 0.02;
  for (let k = 0; k < 3000; k++) {
    const r2 = x * x + y * y, r = Math.sqrt(r2);
    vx -= (x / (r2 * r)) * dt * 0.5; vy -= (y / (r2 * r)) * dt * 0.5;
    x += vx * dt; y += vy * dt;
    const q2 = x * x + y * y, q = Math.sqrt(q2);
    vx -= (x / (q2 * q)) * dt * 0.5; vy -= (y / (q2 * q)) * dt * 0.5;
    if (k % 3 === 0) pts.push([x, y]);
    if (q < 1) return { pts, hit: true };
    if (q > ext * 1.6) return { pts, hit: false };
    // 1 周したら止める
    if (k > 60 && Math.hypot(x - p[0], y - p[1]) < 0.04) break;
  }
  return { pts, hit: false };
}

function planC(root) {
  root.innerHTML = `<div class="lay"><section class="pnl"><h2>上から見た図</h2><div class="aux"><div data-sp></div><button data-play></button></div>
      <div class="sky sq throw"><canvas></canvas><div class="tag" data-tag></div><div class="tag b" data-tag2>ドラッグで投げる<small>タップで円軌道</small></div></div></section>
    <div class="side"><section class="pnl"><h2>条件</h2><div data-pl></div><div data-mt></div>
      <div class="crow"><span class="nl">投げ方の例</span><div class="chips" data-ex></div></div></section>
    <section class="pnl"><h2>計算結果</h2><div data-res></div></section></div></div>`;
  const EX = [['graze', 'かすめる'], ['circ', '円軌道'], ['far', '外の円軌道'], ['drop', '落とす']];
  $('[data-ex]', root).innerHTML = EX.map(([k, t]) => `<button type="button" class="chip" data-k="${k}">${t}</button>`).join('');
  const st = { pl: 'saturn', mt: 'comet', play: true, sp: 'm', ex: 'circ' };
  let sim = null, an = null, frame = 0, drag = null, shot = null, qmin = 99, rlast = 0;
  const roche = () => RO.rocheFluid(PL[st.pl].rho, MAT[st.mt].rho);
  const ext = () => Math.max(3.4, roche() * 1.35);
  const throwAt = (p, v, spin = 0) => {
    sim = RO.make({ a: 0.14, r: 0.016, rhoRatio: MAT[st.mt].rho / PL[st.pl].rho, pos: [p[0], p[1], 0], vel: [v[0], v[1], 0], spin, seed: 9 });
    an = analyze(sim); shot = { p, v, path: pathOf(p, v, ext()) }; qmin = Math.hypot(p[0], p[1]); st.play = true;
  };
  const circ = (r, ang = 0.4) => { const w = Math.sqrt(1 / r ** 3); throwAt([r * Math.cos(ang), r * Math.sin(ang)], [-w * r * Math.sin(ang), w * r * Math.cos(ang)], w); };
  const example = (k) => {
    st.ex = k; $$('[data-ex] .chip', root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k));
    const E = ext(), rl = roche();
    if (k === 'circ') circ(rl * 0.78);
    else if (k === 'far') circ(Math.min(E * 0.85, rl * 1.3));
    else if (k === 'drop') throwAt([E * 0.8, E * 0.35], [-0.18, -0.04]);
    else {
      // 遠い点から 1.2 R まで寄る細長い楕円（何度も戻ってくる）
      const q = 1.2, Q = E * 0.85, aa = (q + Q) / 2, v = Math.sqrt(2 / Q - 1 / aa);
      throwAt([-Q * 0.8, Q * 0.6], [-v * 0.6, -v * 0.8]);
    }
  };
  chipRow($('[data-pl]', root), { label: '惑星', items: [['saturn', '土星', '0.69'], ['jupiter', '木星', '1.33'], ['earth', '地球', '5.51']], value: st.pl, onChange: (k) => { st.pl = k; example(st.ex || 'circ'); } });
  chipRow($('[data-mt]', root), { label: '衛星', items: [['comet', '彗星', '0.5'], ['ice', '氷', '0.92'], ['rock', '岩', '3.0']], value: st.mt, onChange: (k) => { st.mt = k; example(st.ex || 'circ'); } });
  $$('[data-ex] .chip', root).forEach((b) => (b.onclick = () => example(b.dataset.k)));
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => (st.play = v));
  segRow($('[data-sp]', root), [['s', 'ゆっくり'], ['m', 'ふつう'], ['f', '速く']], st.sp, (k) => (st.sp = k));
  const res = resBox($('[data-res]', root), [['big', '一番大きな塊', 1], ['n', '塊の数（5 粒以上）'], ['q', '一番近づいた距離'], ['hit', '惑星に落ちた粒'], ['rl', 'ロッシュ限界']]);
  const view = canvasOf($('canvas', root)), tag = $('[data-tag]', root), tag2 = $('[data-tag2]', root);
  // 画面と計算の座標
  let M = { cx: 0, cy: 0, sc: 1 };
  const toSim = (e) => { const r = view.c.getBoundingClientRect(); return [(e.clientX - r.left - M.cx) / M.sc, -(e.clientY - r.top - M.cy) / M.sc]; };
  view.c.addEventListener('pointerdown', (e) => {
    const p = toSim(e); if (Math.hypot(p[0], p[1]) < 1.2) return;
    drag = { p, q: p }; try { view.c.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
  });
  view.c.addEventListener('pointermove', (e) => { if (drag) drag.q = toSim(e); });
  const up = () => {
    if (!drag) return;
    const { p, q } = drag, dx = q[0] - p[0], dy = q[1] - p[1];
    drag = null; st.ex = null; $$('[data-ex] .chip', root).forEach((b) => b.setAttribute('aria-pressed', 'false'));
    if (Math.hypot(dx, dy) < 0.08) { circ(Math.hypot(p[0], p[1]), Math.atan2(p[1], p[0])); return; }
    throwAt(p, [dx * VK, dy * VK]);
  };
  view.c.addEventListener('pointerup', up); view.c.addEventListener('pointercancel', () => (drag = null));
  example('circ');
  return {
    tick() {
      if (st.play && sim) runSteps(sim, SPEEDS[st.sp], DT, BUDGET);
      if (sim && (++frame % 6 === 0)) {
        an = analyze(sim);
        rlast = Math.hypot(an.cx, an.cy); if (an.frac > 0.3) qmin = Math.min(qmin, rlast);
      }
      const { ctx } = view, { w, h } = view.fit();
      drawSky(ctx, w, h);
      const E = ext(); M = { cx: w / 2, cy: h / 2, sc: Math.min(w, h) / 2 / E };
      const map = (x, y) => [M.cx + x * M.sc, M.cy - y * M.sc];
      drawPlanet(ctx, M.cx, M.cy, M.sc, st.pl);
      drawRoche(ctx, M.cx, M.cy, roche() * M.sc, 'ロッシュ限界', -2.35, w);
      // 投げた通り道（質点なら）
      const path = drag ? pathOf(drag.p, [(drag.q[0] - drag.p[0]) * VK, (drag.q[1] - drag.p[1]) * VK], E) : shot && shot.path;
      if (path && path.pts.length > 2) {
        ctx.save(); ctx.strokeStyle = drag ? 'rgba(236,233,224,.75)' : 'rgba(236,233,224,.22)'; ctx.setLineDash([3, 5]); ctx.lineWidth = 1.4; ctx.beginPath();
        path.pts.forEach(([x, y], j) => { const [sx, sy] = map(x, y); j ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
        ctx.stroke(); ctx.restore();
      }
      if (drag) {
        const [ax, ay] = map(...drag.p), [bx, by] = map(...drag.q), L = Math.hypot(bx - ax, by - ay);
        ctx.fillStyle = '#ece9e0'; ctx.beginPath(); ctx.arc(ax, ay, 4, 0, TAU); ctx.fill();
        if (L > 6) {
          const ux = (bx - ax) / L, uy = (by - ay) / L;
          ctx.strokeStyle = ctx.fillStyle = '#ff8a4c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx - ux * 8, by - uy * 8); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - ux * 12 - uy * 6, by - uy * 12 + ux * 6); ctx.lineTo(bx - ux * 12 + uy * 6, by - uy * 12 - ux * 6); ctx.fill();
          pill(ctx, `速さ ${(Math.hypot(drag.q[0] - drag.p[0], drag.q[1] - drag.p[1]) * VK / Math.sqrt(1 / Math.hypot(...drag.p))).toFixed(2)} 倍`, bx + 10, by - 14, { size: 13, w: 500 });
        }
      }
      if (sim) drawParticles(ctx, sim, map, MAT[st.mt].col, Math.max(1.7, 0.016 * M.sc), 0.25);
      if (sim && an) {
        const gone = an.alive === 0 ? 1 : 0, fell = sim.hit / sim.N;
        const ph = gone || fell > 0.6 ? '惑星に落ちた' : rlast > E * 1.5 && an.frac > 0.9 ? '飛び去る' : phaseOf(an);
        tag.innerHTML = `${ph}<small>${fmtDur(sim.t * PL[st.pl].unit)}</small>`;
        res('big', `${Math.round(an.frac * 100)} <small>%</small>`);
        res('n', `${an.clumps} <small>個</small>`);
        res('q', qmin < 98 ? `${f2(qmin)} <small>R</small>` : '—');
        res('hit', `${sim.hit} <small>粒</small>`);
      }
      res('rl', `${f2(roche())} <small>R</small>`);
      showPlay();
    },
  };
}

/* ---------------- 案 D: 静止軌道の内と外 ---------------- */
// 地球（半径 R）と、月と同じ重さの岩の衛星。今の月の遠ざかる速さ（60.3 R で年 3.82 cm）から決める
// da/dt ∝ a^(-11/2) なので a^(13/2) が時間に比例して増える（内側では減る）
const C65 = 6.5 * (0.0382 / 6.371e6) * 60.27 ** 5.5; // R^6.5 / 年
const SYNC = (Ph) => Math.cbrt(PL.earth.GM * (Ph * 3600) ** 2 / (4 * Math.PI ** 2)) / PL.earth.R;
const L0 = -1, L1 = 10; // 時間の帯は 10^L0〜10^L1 年

function planD(root) {
  root.innerHTML = `<div class="lay"><section class="pnl"><h2>地球と衛星</h2><div class="aux"><div data-sp></div><button data-play></button></div>
      <div class="sky sq"><canvas></canvas><div class="tag" data-tag></div><div class="tag b lgd"><span class="ao">➜</span>遠ざかる<span class="ai">➜</span>近づく<small>タップで衛星を足す</small></div></div>
      <div data-tl></div></section>
    <div class="side"><section class="pnl"><h2>条件</h2><div data-p></div><div class="btns"><button type="button" class="tg" data-re>最初から</button><button type="button" class="tg" data-cl>衛星を消す</button></div></section>
    <section class="pnl"><h2>計算結果</h2><div data-res></div></section></div></div>`;
  const st = { P: 24, play: true, sp: 'm', u: 0, tv: 0 };
  const rl = RO.rocheFluid(PL.earth.rho, MAT.rock.rho), EXT = 16;
  let moons = [];
  let seed = 5; const R = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const add = (a, th) => { if (moons.length >= 6) moons.shift(); moons.push({ a0: a, th, frag: null, tb: null }); };
  const preset = () => { const as = SYNC(st.P); moons = []; add((as + rl) / 2, 0.3); add(as * 1.4, 2.4); add(Math.min(EXT * 0.8, as * 2), 4.2); };
  const reset = () => { st.u = 0; st.play = true; preset(); };
  chipRow($('[data-p]', root), { label: '地球の自転', items: [['12', '12 時間'], ['24', '24 時間', '今'], ['48', '48 時間']], value: String(st.P), onChange: (k) => { st.P = +k; reset(); } });
  $('[data-re]', root).onclick = reset;
  $('[data-cl]', root).onclick = () => (moons = []);
  const showPlay = playToggle($('[data-play]', root), () => st.play, (v) => { st.play = v; if (v && st.u >= 1) st.u = 0; });
  segRow($('[data-sp]', root), [['s', 'ゆっくり'], ['m', 'ふつう'], ['f', '速く']], st.sp, (k) => (st.sp = k));
  const res = resBox($('[data-res]', root), [['t', '経過', 1], ['s', '静止軌道'], ['rl', 'ロッシュ限界'], ['out', '遠ざかる衛星'], ['in', '砕けた衛星']]);
  const uOf = (L) => (L - L0) / (L1 - L0);
  const bar = timeBar($('[data-tl]', root), [[uOf(0), '1 年', ''], [uOf(4), '1 万年'], [uOf(8), '1 億年']], (u) => { st.u = u; st.play = false; });
  const view = canvasOf($('canvas', root)), tag = $('[data-tag]', root);
  let M = { cx: 0, cy: 0, sc: 1 };
  view.c.addEventListener('pointerdown', (e) => {
    const r = view.c.getBoundingClientRect(), x = (e.clientX - r.left - M.cx) / M.sc, y = -(e.clientY - r.top - M.cy) / M.sc, a = Math.hypot(x, y);
    if (a < 1.3 || a > EXT) return;
    // 今の時刻でこの距離になるように、最初の距離を逆算する
    const t = tNow(), as = SYNC(st.P), s = Math.sign(a - as);
    let a0 = (a ** 6.5 - s * C65 * t); a0 = a0 > 0 ? a0 ** (1 / 6.5) : a;
    if (s < 0 && a < rl) return;
    if ((s > 0 && a0 < as) || (s < 0 && a0 > as)) a0 = a;
    add(a0, Math.atan2(y, x) - st.tv * nVis(a));
    moons[moons.length - 1].born = t;
  });
  const tNow = () => Math.max(0, 10 ** (L0 + (L1 - L0) * st.u) - 10 ** L0);
  const nVis = (a) => Math.min(7, 0.55 * (SYNC(24) / a) ** 1.5);
  preset();
  let last = performance.now();
  return {
    tick() {
      const now = performance.now(), dw = Math.min(0.05, (now - last) / 1000); last = now;
      const k = { s: 0.5, m: 1, f: 2 }[st.sp];
      if (st.play && !bar.drag) { st.u = Math.min(1, st.u + dw * k / 26); if (st.u >= 1) st.play = false; }
      st.tv += dw;
      const t = tNow(), as = SYNC(st.P);
      const { ctx } = view, { w, h } = view.fit();
      drawSky(ctx, w, h);
      M = { cx: w / 2, cy: h / 2, sc: Math.min(w, h) / 2 / EXT };
      const map = (r, a) => [M.cx + Math.cos(a) * r * M.sc, M.cy - Math.sin(a) * r * M.sc];
      // 静止軌道とロッシュ限界
      ctx.save(); ctx.strokeStyle = 'rgba(127,179,255,.8)'; ctx.lineWidth = 1.5; ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.arc(M.cx, M.cy, as * M.sc, 0, TAU); ctx.stroke(); ctx.restore();
      pill(ctx, '静止軌道', M.cx, M.cy - as * M.sc - 12, { col: '#9cc4ff', align: 'center', size: 13 });
      drawRoche(ctx, M.cx, M.cy, rl * M.sc, null);
      pill(ctx, 'ロッシュ限界', M.cx, M.cy + rl * M.sc + 13, { col: YEL, align: 'center', size: 13 });
      // 地球（自転の向きと速さが見えるよう回す）
      ctx.save(); ctx.translate(M.cx, M.cy); ctx.rotate(-st.tv * nVis(as)); drawPlanet(ctx, 0, 0, M.sc, 'earth'); ctx.restore();
      arcArrow(ctx, M.cx, M.cy, M.sc + 9, -st.tv * nVis(as) - 0.2, -st.tv * nVis(as) - 1.2, 'rgba(236,233,224,.75)', 1.6);
      let nOut = 0, nIn = 0;
      for (const m of moons) {
        const tt = Math.max(0, t - (m.born || 0));
        const s = Math.abs(m.a0 - as) < 1e-3 ? 0 : Math.sign(m.a0 - as);
        const q = m.a0 ** 6.5 + s * C65 * tt;
        const a = q > 0 ? q ** (1 / 6.5) : 0;
        if (t < (m.born || 0)) continue;
        if (s < 0 && a <= rl) {
          // ロッシュ限界で砕け、かけらは自分の速さで公転して環に広がる
          if (!m.frag) { m.frag = Array.from({ length: 90 }, () => [rl * (0.9 + R() * 0.16), (R() - 0.5) * 0.25]); m.tb = st.tv; m.thb = m.th + m.tb * nVis(rl); }
          const dtv = st.tv - m.tb;
          ctx.fillStyle = '#d9dce0';
          ctx.beginPath();
          for (const [ra, d] of m.frag) { const [x, y] = map(ra, m.thb + d + dtv * nVis(ra)); ctx.moveTo(x + 1.6, y); ctx.arc(x, y, 1.6, 0, TAU); }
          ctx.fill(); nIn++;
          continue;
        }
        if (m.frag) { m.frag = null; }
        const th = m.th + st.tv * nVis(a);
        if (a > EXT * 0.96) {
          // 画面の外: 縁に矢印と距離
          const [x, y] = map(EXT * 0.9, th);
          radialArrow(ctx, x, y, th, 1, '#9cc4ff');
          pill(ctx, `${Math.round(a)} R`, x + 8, y + 12, { size: 13, w: 500 });
          nOut++; continue;
        }
        const [x, y] = map(a, th);
        ctx.save(); ctx.strokeStyle = 'rgba(220,226,240,.22)'; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.arc(M.cx, M.cy, a * M.sc, 0, TAU); ctx.stroke(); ctx.restore();
        drawBall(ctx, x, y, Math.max(6, M.sc * 0.27), BODY.moon);
        if (s) radialArrow(ctx, x, y, th, s, s > 0 ? '#9cc4ff' : '#ff8a4c', Math.max(6, M.sc * 0.27) + 4);
        if (s > 0) nOut++;
      }
      tag.innerHTML = `${fmtYears(t)}<small>経過</small>`;
      res('t', fmtYears(t));
      res('s', `${f2(as)} <small>R</small>`);
      res('rl', `${f2(rl)} <small>R</small>`);
      res('out', `${nOut} <small>個</small>`);
      res('in', `${nIn} <small>個</small>`);
      bar.set(st.u);
      showPlay();
    },
  };
}

/** 動径の向きの矢印。s = 1 は外向き、-1 は内向き */
function radialArrow(ctx, x, y, th, s, col, off = 0) {
  const ux = Math.cos(th) * s, uy = -Math.sin(th) * s;
  const x0 = x + ux * off, y0 = y + uy * off;
  const L = 16, ex = x0 + ux * L, ey = y0 + uy * L;
  ctx.save(); ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(ex - ux * 5, ey - uy * 5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - ux * 8 - uy * 5, ey - uy * 8 + ux * 5); ctx.lineTo(ex - ux * 8 + uy * 5, ey - uy * 8 - ux * 5); ctx.fill();
  ctx.restore();
}
