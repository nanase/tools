/* 3 案の画面。どの案も計算・入力・文言は同じで、置き方だけが違う */
const FR = [];
const ALL = [];
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const fmt = (x) => Math.round(x).toLocaleString('ja-JP');
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/* 形の図柄（18×18） */
const SHAPE_IC = {
  cross: '<path d="M9 1V17M1 9H17"/>',
  tee: '<path d="M1 6H17M9 6V17"/>',
  five: '<path d="M9 9H17M9 9H1M9 9V1M9 9L13.5 16.5M9 9L4.5 16.5"/>',
  round: '<circle cx="9" cy="9" r="4"/><path d="M9 1V5M9 13V17M1 9H5M13 9H17"/>',
  ic: '<path d="M1 9H17M7 1V17M11 1V17"/><path d="M11 3C15 5 15 7 15 9M15 9C15 11 15 13 11 15"/>',
  jct: '<path d="M1 9H8C11 9 13 12 17 14M8 9C11 9 13 6 17 3"/>',
};
const icon = (k) => `<svg class="ix-si" viewBox="0 0 18 18" aria-hidden="true">${SHAPE_IC[k]}</svg>`;

function seg(opts, cur, on, cls = 'ix-seg') {
  const e = h('div', cls);
  const set = (v) => { for (const b of e.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  for (const [v, label] of opts) { const b = h('button', null, label); b.type = 'button'; b.dataset.v = v; e.appendChild(b); }
  e.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; set(b.dataset.v); on(b.dataset.v); });
  set(cur);
  e.set = set;
  return e;
}
function slider(label, min, max, step, val, unit, on) {
  const e = h('label', 'ix-sl');
  e.innerHTML = `<span class="ix-slh"><span>${label}</span><span class="ix-v"></span></span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}">`;
  const inp = e.querySelector('input'), out = e.querySelector('.ix-v');
  const show = () => (out.textContent = `${fmt(+inp.value)} ${unit}`);
  inp.addEventListener('input', () => { show(); on(+inp.value); });
  show();
  e.set = (v) => { inp.value = v; show(); };
  return e;
}
function led(label, on, click) {
  const b = h('button', 'ix-led', `<i></i>${label}`);
  b.type = 'button';
  b.setAttribute('aria-pressed', String(on));
  b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); click(v); });
  return b;
}
function panel(title, extra) {
  const p = h('section', 'ix-pn');
  const hd = h('header', null, `<h3>${title}</h3>`);
  if (extra) hd.appendChild(extra);
  p.appendChild(hd);
  const bd = h('div', 'ix-bd');
  p.appendChild(bd);
  p.bd = bd;
  p.hd = hd;
  return p;
}
function shapeChips(cur, on) {
  const e = h('div', 'ix-shapes');
  for (const k of Object.keys(LAYOUTS)) {
    const b = h('button', null, `${icon(k)}<span>${LAYOUTS[k].name}</span>`);
    b.type = 'button'; b.dataset.v = k;
    e.appendChild(b);
  }
  const set = (v) => { for (const b of e.children) b.setAttribute('aria-pressed', String(b.dataset.v === v)); };
  e.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; set(b.dataset.v); on(b.dataset.v); });
  set(cur);
  return e;
}
function zoomBox(view) {
  const z = h('div', 'ix-zoom');
  const mk = (html, title, f) => { const b = h('button', null, html); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('click', f); z.appendChild(b); };
  mk('<svg viewBox="0 0 16 16"><path d="M3 8H13M8 3V13"/></svg>', '拡大', () => view.zoom(1.4));
  mk('<svg viewBox="0 0 16 16"><path d="M3 8H13"/></svg>', '縮小', () => view.zoom(1 / 1.4));
  mk('<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.5V4M8 12V14.5M1.5 8H4M12 8H14.5"/></svg>', '交差点', () => view.fit());
  mk('<svg viewBox="0 0 16 16"><path d="M2 6V2H6M10 2H14V6M14 10V14H10M6 14H2V10"/></svg>', '全体', () => view.fitAll());
  return z;
}

/* 計算を進める係。sims を同じ速さで進める */
function runner(sims) {
  const R = { on: true, speed: 1, sims, acc: 0 };
  let last = performance.now();
  FR.push((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!R.on) return;
    R.acc += dt * R.speed;
    let n = 0;
    while (R.acc >= 0.1 && n++ < 60) { for (const s of R.sims()) s.step(0.1); R.acc -= 0.1; }
    if (n >= 60) R.acc = 0;
  });
  return R;
}
function transport(R, onReset, clockEl) {
  const e = h('div', 'ix-tp');
  e.appendChild(led('再生', true, (v) => (R.on = v)));
  e.appendChild(seg([[1, '×1'], [2, '×2'], [4, '×4'], [8, '×8']], 1, (v) => (R.speed = +v)));
  const rs = h('button', 'ix-btn', '最初から'); rs.type = 'button'; rs.addEventListener('click', onReset);
  e.appendChild(rs);
  if (clockEl) e.appendChild(clockEl);
  return e;
}

/* 流れのグラフ。通過台数（1 分ごと）と、設定した交通量 */
function chart(cv, list) {
  const c = cv.getContext('2d');
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  const d = devicePixelRatio || 1;
  if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
  c.setTransform(d, 0, 0, d, 0, 0);
  const W = r.width, H = r.height, l = 46, b = 20, t = 8, rr = 26;
  c.clearRect(0, 0, W, H);
  let ymax = 100;
  for (const it of list) { ymax = Math.max(ymax, it.sim.stats().demand); for (const p of it.sim.hist) ymax = Math.max(ymax, p.q60); }
  const step = [100, 200, 500, 1000, 2000, 5000].find((s) => ymax / s <= 4) || 5000;
  ymax = Math.ceil((ymax * 1.08) / step) * step;
  const span = 600;
  const tNow = Math.max(...list.map((it) => it.sim.t));
  const t0 = Math.max(list[0].sim.t0 || 0, tNow - span);
  const X = (tt) => l + ((tt - t0) / span) * (W - l - rr);
  const Y = (q) => H - b - (q / ymax) * (H - b - t);
  c.strokeStyle = cssv('--grid', '#dde1d8'); c.lineWidth = 1;
  c.fillStyle = cssv('--ink-3', '#687078'); c.font = '12px system-ui,sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
  for (let q = 0; q <= ymax; q += step) { c.beginPath(); c.moveTo(l, Y(q)); c.lineTo(W - rr, Y(q)); c.stroke(); c.fillText(fmt(q), l - 6, Y(q)); }
  c.textAlign = 'center'; c.textBaseline = 'top';
  const T0 = list[0].sim.t0 || 0;
  for (let m = Math.ceil((t0 - T0) / 120) * 120; m + T0 <= t0 + span; m += 120) c.fillText(`${m / 60} 分`, X(m + T0), H - b + 4);
  for (const it of list) {
    const dm = it.sim.stats().demand;
    c.strokeStyle = it.col; c.setLineDash([4, 4]); c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(l, Y(dm)); c.lineTo(W - rr, Y(dm)); c.stroke(); c.setLineDash([]);
    c.lineWidth = 2.2; c.beginPath();
    let first = true;
    for (const p of it.sim.hist) { if (p.t < t0) continue; const x = X(p.t), y = Y(p.q60); first ? c.moveTo(x, y) : c.lineTo(x, y); first = false; }
    c.stroke();
  }
}

/* 案ごとに同じ状態を持つ */
function state(id = 'cross') {
  return { id, signal: false, lanes: 1, green: 30, turn: 0.3, bike: 0.1, bus: 0.05, auto: true, type: 'car', want: '' };
}
function applyOpt(sim, st) {
  Object.assign(sim.opt, { lanes: st.lanes, signal: st.signal, green: st.green, turn: st.turn, bike: st.bike, bus: st.bus, auto: st.auto });
}
const WANTS = [['', 'おまかせ'], ['L', '左折'], ['S', '直進'], ['R', '右折']];
const TYPE_OPTS = [['car', '乗用車'], ['bike', 'バイク'], ['bus', 'バス']];
function entryName(e) { return e.hw ? e.label.replace('高速 ', '高速道路の') + 'から' : `${e.label}から`; }
function qMax(e) { return e.hw ? 3600 : e.lanes === 2 ? 2400 : 1200; }

function resultsDl(sim) {
  const s = sim.stats();
  const row = (k, v, u) => `<div><dt>${k}</dt><dd>${v}<small> ${u}</small></dd></div>`;
  return row('通過台数', fmt(s.flow), '台/時') + row('交通量の設定', fmt(s.demand), '台/時') + row('平均の遅れ', s.delay.toFixed(1), '秒/台') + row('止まっている車', fmt(s.stopped), '台') + row('入れない車', fmt(s.wait), '台');
}
function tapHandler(sim, st) {
  return (w, view) => {
    if (st.auto) return;
    const hit = view.vehAt(w);
    if (hit) { sim().remove(hit); return; }
    const pk = view.pick(w);
    if (pk) sim().place(st.type, pk.L, pk.s, st.want || null);
  };
}

/* ===== A 案: 地図と操作の枠を横に並べる ===== */
function buildA(root) {
  const st = state('cross');
  let sim = new Sim(st.id, st, 7); sim.warm();
  ALL.push(() => sim);
  const R = runner(() => [sim]);
  const g = h('div', 'ix-g2');
  const colL = h('div', 'ix-col'), colR = h('div', 'ix-col');
  g.append(colL, colR);
  root.appendChild(g);
  const mapP = panel('交差点');
  colL.appendChild(mapP);
  mapP.bd.appendChild(shapeChips(st.id, (v) => { st.id = v; reload(); }));
  const mw = h('div', 'ix-mw ix-mw-a');
  mapP.bd.appendChild(mw);
  const view = new View(mw, () => sim, { onTap: tapHandler(() => sim, st), ghost: () => (st.auto ? null : st.type) });
  mw.appendChild(zoomBox(view));
  const clock = h('span', 'ix-clock');
  mapP.bd.appendChild(transport(R, () => { sim.reset(); }, clock));
  /* 右の列 */
  const sp = panel('車の出し方');
  colR.appendChild(sp);
  const modeSeg = seg([['auto', '自動'], ['hand', '手で置く']], 'auto', (v) => { st.auto = v === 'auto'; applyOpt(sim, st); paintMode(); });
  sp.bd.appendChild(modeSeg);
  const autoBox = h('div', 'ix-sub'), handBox = h('div', 'ix-sub');
  sp.bd.append(autoBox, handBox);
  const qBox = h('div');
  autoBox.appendChild(qBox);
  autoBox.appendChild(h('div', 'ix-rule'));
  autoBox.appendChild(slider('曲がる車', 0, 100, 5, st.turn * 100, '%', (v) => { st.turn = v / 100; applyOpt(sim, st); }));
  autoBox.appendChild(slider('バイク', 0, 40, 5, st.bike * 100, '%', (v) => { st.bike = v / 100; applyOpt(sim, st); }));
  autoBox.appendChild(slider('バス', 0, 30, 5, st.bus * 100, '%', (v) => { st.bus = v / 100; applyOpt(sim, st); }));
  handBox.appendChild(h('div', 'ix-k', '車種'));
  handBox.appendChild(seg(TYPE_OPTS, 'car', (v) => (st.type = v)));
  handBox.appendChild(h('div', 'ix-k', '行き先'));
  handBox.appendChild(seg(WANTS, '', (v) => (st.want = v)));
  const clr = h('button', 'ix-btn', 'すべて消す'); clr.type = 'button'; clr.addEventListener('click', () => sim.clearAll());
  handBox.appendChild(clr);
  handBox.appendChild(h('p', 'ix-note', '道路を押して置く · 車を押して消す'));
  const paintMode = () => { autoBox.hidden = !st.auto; handBox.hidden = st.auto; };
  const sigP = panel('信号と車線');
  colR.appendChild(sigP);
  const sigSeg = seg([['0', 'なし'], ['1', 'あり']], '0', (v) => { st.signal = v === '1'; reload(); });
  const lanesSeg = seg([['1', '片側 1 車線'], ['2', '片側 2 車線']], '1', (v) => { st.lanes = +v; reload(); });
  const rowS = h('div', 'ix-row'); rowS.append(h('span', 'ix-k', '信号'), sigSeg);
  const rowL = h('div', 'ix-row'); rowL.append(h('span', 'ix-k', '車線'), lanesSeg);
  const green = slider('青の時間', 10, 60, 5, st.green, '秒', (v) => { st.green = v; applyOpt(sim, st); });
  sigP.bd.append(rowS, rowL, green);
  const resP = panel('流れ');
  colR.appendChild(resP);
  const dl = h('dl', 'ix-res');
  resP.bd.appendChild(dl);
  const ch = h('canvas', 'ix-chart');
  colL.appendChild((() => { const p = panel('通過台数の移り変わり'); p.bd.appendChild(ch); p.bd.appendChild(h('div', 'ix-leg', '<span><i class="ln"></i>通過台数（1 分ごと）</span><span><i class="dl"></i>交通量の設定</span>')); return p; })());
  function paintQ() {
    qBox.innerHTML = '';
    sim.net.entries.forEach((e, i) => qBox.appendChild(slider(entryName(e), 0, qMax(e), 50, e.q, '台/時', (v) => sim.setQ(i, v))));
  }
  function paintSig() {
    const L = LAYOUTS[st.id];
    sigP.hidden = !L.sig && !L.lanes;
    rowS.hidden = !L.sig; rowL.hidden = !L.lanes; green.hidden = !(L.sig && st.signal);
  }
  function reload() {
    sim = new Sim(st.id, st, 7); sim.warm();
    view.fit();
    paintQ(); paintSig();
  }
  paintQ(); paintSig(); paintMode();
  FR.push(() => {
    view.draw();
    dl.innerHTML = resultsDl(sim);
    clock.textContent = `経過 ${mmss(sim.t - sim.t0)}`;
    chart(ch, [{ sim, col: cssv('--ch2', '#0a6e8a') }]);
  });
}

/* ===== B 案: 地図を横いっぱいにして、入り口ごとの交通量を地図の上で変える ===== */
function buildB(root) {
  const st = state('round');
  let sim = new Sim(st.id, st, 7); sim.warm();
  ALL.push(() => sim);
  const R = runner(() => [sim]);
  const p = panel('交差点');
  root.appendChild(p);
  p.bd.appendChild(shapeChips(st.id, (v) => { st.id = v; reload(); }));
  const mw = h('div', 'ix-mw ix-mw-b');
  p.bd.appendChild(mw);
  const view = new View(mw, () => sim, { onTap: tapHandler(() => sim, st), ghost: () => (st.auto ? null : st.type) });
  mw.appendChild(zoomBox(view));
  const hud = h('div', 'ix-hud');
  mw.appendChild(hud);
  const tags = h('div', 'ix-tags');
  mw.appendChild(tags);
  const bar = h('div', 'ix-float');
  mw.appendChild(bar);
  const clock = h('span', 'ix-clock');
  bar.appendChild(transport(R, () => sim.reset(), clock));
  const modeSeg = seg([['auto', '自動'], ['hand', '手で置く']], 'auto', (v) => { st.auto = v === 'auto'; applyOpt(sim, st); paintMode(); });
  const handRow = h('div', 'ix-row ix-hand');
  handRow.append(seg(TYPE_OPTS, 'car', (v) => (st.type = v)), seg(WANTS, '', (v) => (st.want = v)));
  const clr = h('button', 'ix-btn', 'すべて消す'); clr.type = 'button'; clr.addEventListener('click', () => sim.clearAll());
  handRow.appendChild(clr);
  /* 地図の下に 1 行で */
  const under = h('div', 'ix-under');
  p.bd.appendChild(under);
  const m1 = h('div', 'ix-row'); m1.append(h('span', 'ix-k', '出し方'), modeSeg, handRow);
  under.appendChild(m1);
  const autoRow = h('div', 'ix-inl');
  autoRow.append(
    slider('曲がる車', 0, 100, 5, st.turn * 100, '%', (v) => { st.turn = v / 100; applyOpt(sim, st); }),
    slider('バイク', 0, 40, 5, st.bike * 100, '%', (v) => { st.bike = v / 100; applyOpt(sim, st); }),
    slider('バス', 0, 30, 5, st.bus * 100, '%', (v) => { st.bus = v / 100; applyOpt(sim, st); }));
  const sigSeg = seg([['0', 'なし'], ['1', 'あり']], '0', (v) => { st.signal = v === '1'; reload(); });
  const lanesSeg = seg([['1', '片側 1 車線'], ['2', '片側 2 車線']], '1', (v) => { st.lanes = +v; reload(); });
  const rowS = h('div', 'ix-row'); rowS.append(h('span', 'ix-k', '信号'), sigSeg);
  const rowL = h('div', 'ix-row'); rowL.append(h('span', 'ix-k', '車線'), lanesSeg);
  const green = slider('青の時間', 10, 60, 5, st.green, '秒', (v) => { st.green = v; applyOpt(sim, st); });
  const sigRow = h('div', 'ix-inl'); sigRow.append(rowS, rowL, green);
  under.append(autoRow, sigRow);
  const paintMode = () => { handRow.hidden = st.auto; autoRow.hidden = !st.auto; tags.hidden = !st.auto; };
  function paintSig() { const L = LAYOUTS[st.id]; rowS.hidden = !L.sig; rowL.hidden = !L.lanes; green.hidden = !(L.sig && st.signal); sigRow.hidden = !L.sig && !L.lanes; }
  let tagEls = [];
  function paintTags() {
    tags.innerHTML = '';
    tagEls = sim.net.entries.map((e, i) => {
      const t = h('div', 'ix-tag');
      t.innerHTML = `<b>${e.hw ? e.label.replace(' ', '') : e.label}</b><button type="button" aria-label="減らす">−</button><span class="q"></span><button type="button" aria-label="増やす">＋</button><span class="w"></span>`;
      const [mi, pl] = t.querySelectorAll('button');
      const stp = e.hw ? 200 : 50;
      mi.addEventListener('click', () => sim.setQ(i, Math.max(0, e.q - stp)));
      pl.addEventListener('click', () => sim.setQ(i, Math.min(qMax(e), e.q + stp)));
      tags.appendChild(t);
      return { t, e };
    });
  }
  function reload() { sim = new Sim(st.id, st, 7); sim.warm(); view.fit(); paintTags(); paintSig(); }
  paintTags(); paintSig(); paintMode();
  FR.push(() => {
    view.draw();
    const s = sim.stats();
    hud.innerHTML = `<div><span>通過台数</span><b>${fmt(s.flow)}</b><small>台/時</small></div><div><span>平均の遅れ</span><b>${s.delay.toFixed(1)}</b><small>秒/台</small></div><div><span>止まっている車</span><b>${fmt(s.stopped)}</b><small>台</small></div>`;
    clock.textContent = `経過 ${mmss(sim.t - sim.t0)}`;
    /* 入り口の札を地図の端に沿わせる */
    for (const { t, e } of tagEls) {
      const sp = view.toS(e.at.x, e.at.y);
      const c = view.toS(0, 0);
      const W = view.W, H = view.H, tw = t.offsetWidth, th = t.offsetHeight;
      let x = sp.x, y = sp.y;
      const inside = x > 0 && x < W && y > 0 && y < H;
      if (!inside) {
        /* 中心から入り口へ向かう線と画面の端の交点 */
        const dx = sp.x - c.x, dy = sp.y - c.y;
        let k = 1;
        if (dx) k = Math.min(k, ((dx > 0 ? W - 8 : 8) - c.x) / dx);
        if (dy) k = Math.min(k, ((dy > 0 ? H - 8 : 8) - c.y) / dy);
        x = c.x + dx * k; y = c.y + dy * k;
      }
      x = Math.max(6, Math.min(W - tw - 48, x - tw / 2));
      y = Math.max(52, Math.min(H - th - 56, y - th / 2));
      t.style.transform = `translate(${x}px,${y}px)`;
      t.querySelector('.q').textContent = fmt(e.q);
      const w = e.wait.length + e.links.reduce((a, L) => a + L.veh.filter((v) => v.v < 1).length, 0);
      const we = t.querySelector('.w');
      we.textContent = w ? `待ち ${w}` : '';
      we.hidden = !w;
    }
  });
}

/* ===== C 案: 2 つの形を同じ交通量で並べて比べる ===== */
function buildC(root) {
  const st = [state('cross'), state('round')];
  st[0].signal = true;
  const shared = { per: 300, turn: 0.3, bike: 0.1, bus: 0.05, green: 30, auto: true, type: 'car', want: '' };
  const sims = [null, null];
  const views = [];
  const COLS = [() => cssv('--ch2', '#0a6e8a'), () => cssv('--ch1', '#9a6c00')];
  const mk = (i) => {
    const o = { ...st[i], ...shared, signal: st[i].signal, lanes: st[i].lanes };
    sims[i] = new Sim(st[i].id, o, 7);
    sims[i].net.entries.forEach((e, k) => sims[i].setQ(k, shared.per * e.lanes));
    sims[i].warm();
  };
  mk(0); mk(1);
  ALL.push(() => sims[0], () => sims[1]);
  const R = runner(() => sims);
  const g = h('div', 'ix-g2c');
  root.appendChild(g);
  const sts = [];
  for (const i of [0, 1]) {
    const sel = h('select', 'ix-select');
    for (const k of Object.keys(LAYOUTS)) sel.appendChild(new Option(LAYOUTS[k].name, k));
    sel.value = st[i].id;
    const p = panel(`<i class="ix-dot d${i}"></i>${i ? '右' : '左'}`, sel);
    g.appendChild(p);
    const mw = h('div', 'ix-mw ix-mw-c');
    p.bd.appendChild(mw);
    const sx = { get auto() { return shared.auto; }, get type() { return shared.type; }, get want() { return shared.want; } };
    const view = new View(mw, () => sims[i], { onTap: tapHandler(() => sims[i], sx), ghost: () => (shared.auto ? null : shared.type) });
    views.push(view);
    mw.appendChild(zoomBox(view));
    const sigSeg = seg([['0', '信号なし'], ['1', '信号あり']], st[i].signal ? '1' : '0', (v) => { st[i].signal = v === '1'; mk(i); view.fit(); paint(); });
    const lanesSeg = seg([['1', '片側 1 車線'], ['2', '片側 2 車線']], '1', (v) => { st[i].lanes = +v; mk(i); view.fit(); paint(); });
    const row = h('div', 'ix-row ix-wrap'); row.append(sigSeg, lanesSeg);
    p.bd.appendChild(row);
    const paint = () => { const L = LAYOUTS[st[i].id]; sigSeg.hidden = !L.sig; lanesSeg.hidden = !L.lanes; row.hidden = !L.sig && !L.lanes; };
    sel.addEventListener('change', () => { st[i].id = sel.value; mk(i); view.fit(); paint(); });
    paint();
    sts.push(paint);
  }
  const ctl = panel('共通の設定');
  root.appendChild(ctl);
  const clock = h('span', 'ix-clock');
  ctl.bd.appendChild(transport(R, () => { sims.forEach((s) => s.reset()); }, clock));
  const inl = h('div', 'ix-inl');
  const each = (f) => { for (const s of sims) f(s); };
  inl.append(
    slider('交通量（1 車線あたり）', 0, 1200, 50, shared.per, '台/時', (v) => { shared.per = v; each((s) => s.net.entries.forEach((e, k) => s.setQ(k, v * e.lanes))); }),
    slider('曲がる車', 0, 100, 5, 30, '%', (v) => { shared.turn = v / 100; each((s) => (s.opt.turn = v / 100)); }),
    slider('バイク', 0, 40, 5, 10, '%', (v) => { shared.bike = v / 100; each((s) => (s.opt.bike = v / 100)); }),
    slider('バス', 0, 30, 5, 5, '%', (v) => { shared.bus = v / 100; each((s) => (s.opt.bus = v / 100)); }),
    slider('青の時間', 10, 60, 5, 30, '秒', (v) => { shared.green = v; each((s) => (s.opt.green = v)); }));
  ctl.bd.appendChild(inl);
  const handRow = h('div', 'ix-row ix-hand');
  handRow.append(seg(TYPE_OPTS, 'car', (v) => (shared.type = v)), seg(WANTS, '', (v) => (shared.want = v)));
  const m1 = h('div', 'ix-row');
  m1.append(h('span', 'ix-k', '出し方'), seg([['auto', '自動'], ['hand', '手で置く']], 'auto', (v) => { shared.auto = v === 'auto'; each((s) => (s.opt.auto = shared.auto)); handRow.hidden = shared.auto; }), handRow);
  handRow.hidden = true;
  ctl.bd.prepend(m1);
  const res = panel('比べる');
  root.appendChild(res);
  const g2 = h('div', 'ix-cmp');
  res.bd.appendChild(g2);
  const tbl = h('table', 'ix-tbl');
  const ch = h('canvas', 'ix-chart');
  const cw = h('div');
  cw.append(ch, h('div', 'ix-leg', '<span><i class="ln"></i>通過台数（1 分ごと）</span><span><i class="dl"></i>交通量の設定</span>'));
  g2.append(tbl, cw);
  FR.push(() => {
    views.forEach((v) => v.draw());
    const a = sims[0].stats(), b = sims[1].stats();
    const cell = (x, y, f, better) => { const wa = better(x, y), wb = better(y, x); return `<td class="${wa ? 'win' : ''}">${f(x)}</td><td class="${wb ? 'win' : ''}">${f(y)}</td>`; };
    const hi = (x, y) => x > y * 1.03, lo = (x, y) => x < y * 0.97;
    tbl.innerHTML = `<thead><tr><th></th><th><i class="ix-dot d0"></i>${LAYOUTS[st[0].id].name}</th><th><i class="ix-dot d1"></i>${LAYOUTS[st[1].id].name}</th></tr></thead><tbody>`
      + `<tr><th>通過台数 <small>台/時</small></th>${cell(a.flow, b.flow, fmt, hi)}</tr>`
      + `<tr><th>交通量の設定 <small>台/時</small></th><td>${fmt(a.demand)}</td><td>${fmt(b.demand)}</td></tr>`
      + `<tr><th>平均の遅れ <small>秒/台</small></th>${cell(a.delay, b.delay, (x) => x.toFixed(1), lo)}</tr>`
      + `<tr><th>止まっている車 <small>台</small></th>${cell(a.stopped, b.stopped, fmt, lo)}</tr>`
      + `<tr><th>入れない車 <small>台</small></th>${cell(a.wait, b.wait, fmt, lo)}</tr></tbody>`;
    clock.textContent = `経過 ${mmss(sims[0].t - sims[0].t0)}`;
    chart(ch, [{ sim: sims[0], col: COLS[0]() }, { sim: sims[1], col: COLS[1]() }]);
  });
}
