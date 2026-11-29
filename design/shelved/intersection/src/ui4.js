/* 4 回目の画面。形・車線・信号と優先・きまりを地図の下で選ぶ */
/* 計算を進める係。描くときに前の位置からなめらかにつなぐ割合（alpha）も渡す */
function runner(sims) {
  const R = { on: true, speed: 1, sims, acc: 0 };
  let last = performance.now();
  FR.unshift((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (R.on) {
      R.acc += dt * R.speed;
      let n = 0;
      while (R.acc >= 0.1 && n++ < 60) { for (const s of R.sims()) s.step(0.1); R.acc -= 0.1; }
      if (n >= 60) R.acc = 0;
    }
    for (const s of R.sims()) s.alpha = Math.min(1, R.acc / 0.1);
  });
  return R;
}
function state(id = 'cross') {
  return { id, lanes: '1', ctrl: 'major', green: 30, turn: 0.3, bike: 0.1, bus: 0.05, auto: true, ringPri: true, turnWait: 'inside', courtesy: true, noBlock: true, term: 'stop', type: 'car', want: '' };
}
function applyOpt(sim, st) {
  Object.assign(sim.opt, { green: st.green, turn: st.turn, bike: st.bike, bus: st.bus, auto: st.auto, courtesy: st.courtesy, noBlock: st.noBlock });
}
const CTRL_NAMES = { major: '優先道路', equal: '左方優先', sig: '信号', arrow: '信号と右折矢印' };
const TERM_NAMES = { stop: 'とまれ', sig: '信号', round: 'ラウンドアバウト' };
function buildPage(root) {
  const st = state('cross');
  let sim = new Sim(st.id, st, 7);
  sim.warm();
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
  const clock = h('span', 'ix-clock');
  p.bd.appendChild(transport(R, () => sim.reset(), clock));
  const under = h('div', 'ix-under');
  p.bd.appendChild(under);
  /* 交差点のつくり */
  const lanesSeg = seg(Object.entries(LANE_NAMES), st.lanes, (v) => { st.lanes = v; paintShape(); reload(); });
  const ctrlSeg = seg(Object.entries(CTRL_NAMES), st.ctrl, (v) => { st.ctrl = v; paintShape(); reload(); });
  const rowL = h('div', 'ix-row'); rowL.append(h('span', 'ix-k', '車線'), lanesSeg);
  const rowC = h('div', 'ix-row'); rowC.append(h('span', 'ix-k', '信号と優先'), ctrlSeg);
  const termSeg = seg(Object.entries(TERM_NAMES), 'stop', (v) => { st.term = v; paintShape(); reload(); });
  const rowT = h('div', 'ix-row'); rowT.append(h('span', 'ix-k', '一般道との交差点'), termSeg);
  const green = slider('青の時間', 10, 60, 5, st.green, '秒', (v) => { st.green = v; applyOpt(sim, st); });
  const buildBox = h('div', 'ix-grp');
  const bRow = h('div', 'ix-inl'); bRow.append(rowL, rowC, rowT, green);
  buildBox.append(bRow);
  under.appendChild(buildBox);
  /* 出し方と交通量 */
  const modeSeg = seg([['auto', '自動'], ['hand', '手で置く']], 'auto', (v) => { st.auto = v === 'auto'; applyOpt(sim, st); paintMode(); });
  const handRow = h('div', 'ix-row ix-hand');
  const clr = h('button', 'ix-btn', 'すべて消す'); clr.type = 'button'; clr.addEventListener('click', () => sim.clearAll());
  handRow.append(seg(TYPE_OPTS, 'car', (v) => (st.type = v)), seg(WANTS, '', (v) => (st.want = v)), clr);
  const m1 = h('div', 'ix-row'); m1.append(h('span', 'ix-k', '出し方'), modeSeg, handRow);
  const qBox = h('div', 'ix-grp');
  qBox.appendChild(m1);
  const autoBox = h('div');
  const qRow = h('div', 'ix-inl');
  const mixRow = h('div', 'ix-inl');
  mixRow.append(
    slider('曲がる車', 0, 100, 5, st.turn * 100, '%', (v) => { st.turn = v / 100; applyOpt(sim, st); }),
    slider('バイク', 0, 40, 5, st.bike * 100, '%', (v) => { st.bike = v / 100; applyOpt(sim, st); }),
    slider('バス', 0, 30, 5, st.bus * 100, '%', (v) => { st.bus = v / 100; applyOpt(sim, st); }));
  autoBox.append(h('div', 'ix-gk', '交通量'), qRow, mixRow);
  qBox.appendChild(autoBox);
  under.appendChild(qBox);
  /* きまり */
  const ruleBox = h('div', 'ix-grp');
  const rTurn = h('div', 'ix-row'); rTurn.append(h('span', 'ix-k', '右折待ち'), seg([['inside', '交差点の中'], ['line', '停止線']], st.turnWait, (v) => { st.turnWait = v; reload(); }));
  const rBlock = h('div', 'ix-row'); rBlock.append(h('span', 'ix-k', '先が詰まっているとき'), seg([['1', '手前で待つ'], ['0', '交差点に入る']], '1', (v) => { st.noBlock = v === '1'; applyOpt(sim, st); }));
  const rMerge = h('div', 'ix-row'); rMerge.append(h('span', 'ix-k', '合流で本線の車'), seg([['1', '譲る'], ['0', '譲らない']], '1', (v) => { st.courtesy = v === '1'; applyOpt(sim, st); }));
  const rRing = h('div', 'ix-row'); rRing.append(h('span', 'ix-k', '優先'), seg([['ring', '環道の車'], ['in', '入る車']], 'ring', (v) => { st.ringPri = v === 'ring'; reload(); }));
  const rRow = h('div', 'ix-inl'); rRow.append(rTurn, rBlock, rMerge, rRing);
  ruleBox.append(h('div', 'ix-gk', 'きまり'), rRow);
  under.appendChild(ruleBox);
  /* グラフ */
  const cp = panel('通過台数の移り変わり');
  root.appendChild(cp);
  const ch = h('canvas', 'ix-chart');
  cp.bd.append(ch, h('div', 'ix-leg', '<span><i class="ln"></i>通過台数（1 分ごと）</span><span><i class="dl"></i>交通量の設定</span>'));
  const paintMode = () => { handRow.hidden = st.auto; autoBox.hidden = !st.auto; };
  function paintQ() {
    qRow.innerHTML = '';
    sim.net.entries.forEach((e, i) => qRow.appendChild(slider(entryName(e), 0, qMax(e), 50, e.q, '台/時', (v) => sim.setQ(i, v))));
  }
  function paintShape() {
    const L = LAYOUTS[st.id];
    const lanes = L.lanes || [];
    if (!lanes.includes(st.lanes)) st.lanes = '1';
    for (const b of lanesSeg.children) b.hidden = !lanes.includes(b.dataset.v);
    lanesSeg.set(st.lanes);
    rowL.hidden = lanes.length < 2;
    const bay = st.lanes.endsWith('b');
    if (st.ctrl === 'arrow' && !bay) st.ctrl = 'sig';
    for (const b of ctrlSeg.children) b.hidden = b.dataset.v === 'arrow' && !bay;
    ctrlSeg.set(st.ctrl);
    rowC.hidden = !L.ctrl;
    rowT.hidden = !L.term;
    green.hidden = !((L.ctrl && (st.ctrl === 'sig' || st.ctrl === 'arrow')) || (L.term && st.term === 'sig'));
    buildBox.hidden = rowL.hidden && rowC.hidden && rowT.hidden;
    rTurn.hidden = !L.turn; rBlock.hidden = !L.turn; rMerge.hidden = !L.merge; rRing.hidden = !(L.ring || (L.term && st.term === 'round'));
  }
  function reload() { sim = new Sim(st.id, st, 7); sim.warm(); view.fit(); paintQ(); paintShape(); }
  paintQ(); paintShape(); paintMode();
  FR.push(() => {
    view.draw();
    const s = sim.stats();
    hud.innerHTML = `<div><span>通過台数</span><b>${fmt(s.flow)}</b><small>台/時</small></div><div><span>平均の遅れ</span><b>${s.delay.toFixed(1)}</b><small>秒/台</small></div><div><span>止まっている車</span><b>${fmt(s.stopped)}</b><small>台</small></div><div><span>入れない車</span><b>${fmt(s.wait)}</b><small>台</small></div>`;
    clock.textContent = `経過 ${mmss(sim.t - sim.t0)}`;
    chart(ch, [{ sim, col: cssv('--ch2', '#0a6e8a') }]);
  });
}
