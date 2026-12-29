import { Rig } from '@lib/circuit/board/rig';
import { W as world } from '@lib/circuit/board/view';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store, stored } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { compose } from './board';
import { sym } from './draw';
import { EDGES, type Edge, nudge, pack, partAt, placed, unpack } from './edit';
import { type Law, NAME, warning } from './format';
import { at, mid, NODES, type Pt, plan } from './geo';
import { type Acts, label, type Pane, valueText } from './labels';
import { spotAt } from './law-voltage';
import { loops } from './loops';
import { across, col, HOT, type Kind, type Part, row, solve } from './net';
import { PRESETS } from './presets';
import { sideFig } from './side';
import { byId, currentOf, degreeOf, goal, hops, S } from './state';
import { type Spot, Tags } from './tags';

initToolPage();
const lab = $('#ohm-lab'),
  fig = $('#ohm-rig'),
  side = $<SVGSVGElement>('#ohm-side'),
  lines = $<SVGSVGElement>('#ohm-lines'),
  /** 1 周する丸 */
  ball = $<SVGCircleElement>('#ohm-ball'),
  msg = $('#ohm-msg'),
  tags = new Tags($('#ohm-tags'));

/* ---------- 図 ---------- */
/** 1 mA あたりの粒の速さ。大きな電流が流れる回路では遅くして、電流の違いが分かるようにする */
let gain = 16;
/** 組み立てた回数 */
let made = 0;
const rig = new Rig(fig, plan([], { w: 400, h: 300, slim: true, build: false, warned: false }).frame, {
  /* i は mA。目で追える速さを上限にする */
  speed: (i) => (Math.abs(i) < 5e-4 ? 0 : Math.min(130, Math.abs(i) * gain)),
  ready: () => {
    fig.classList.remove('cb-wait');
    fail('');
  },
  lost: () => fig.classList.add('cb-wait'),
  fail: (e) =>
    fail(
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、回路図を表示できません。'
        : '回路図を準備できませんでした。ページを再読み込みしてください。',
    ),
});
function fail(s: string): void {
  setText('#ohm-fail', s);
  lab.classList.toggle('ohm-nogl', !!s);
}
const slim = (): boolean => fig.clientWidth < 560 || fig.clientHeight < 380;
const unit = (): number => fig.clientWidth / (2 * rig.view.f.hw);
function to(p: Pt, z = 0): Spot {
  const [x, y] = rig.view.at(...world(...p, z)),
    k = unit();
  return [x * k, y * k];
}
/** 格子の間隔と図の範囲を決め直す */
function layout(): void {
  const { clientWidth: w, clientHeight: h } = fig;
  if (!w || !h) return;
  const { geo, frame } = plan(S.parts, { w, h, slim: slim(), build: S.build, warned: S.sol.hot.size > 0 });
  S.geo = geo;
  rig.frame(frame);
  scene();
  paint();
}
function scene(): void {
  /* 値を変えるたびに形を作り直すので、粒の位置を引き継ぐ */
  rig.show(String(++made), () => compose(rig.view.f), true);
}
/** ラベルとボタン、横の図 */
function paint(): void {
  const pane: Pane = { tags, lines, w: fig.clientWidth, h: fig.clientHeight, slim: slim(), unit: unit(), to };
  if (!pane.w) return;
  label(pane, acts);
  roll();
  draw();
  read();
}
function draw(): void {
  const [w, h] = [side.clientWidth, side.clientHeight];
  if (!w || S.build) return;
  side.setAttribute('viewBox', `0 0 ${w} ${h}`);
  side.innerHTML = sideFig(w, h);
}
/** 横の図の読み上げ。法則の名前と式にする */
function read(): void {
  if (S.build) return;
  const words = [...side.querySelectorAll('.ohm-f-h, .ohm-f-q, .ohm-f-Q')].map((e) => e.textContent);
  side.setAttribute('aria-label', words.length ? words.join('。') : (side.textContent ?? ''));
}
/** 1 周する丸を、今の位置に置く */
function roll(): void {
  const steps = S.rings[S.ring]?.steps,
    on = S.law === 'kvl' && !S.build && !RM.matches && !!steps;
  ball.toggleAttribute('hidden', !on);
  if (!on || !steps) return;
  const { hop, f } = spotAt(hops(), Math.min(1, S.lap)),
    s = steps[hop],
    [a, b] = [at(S.geo, s.from), at(S.geo, s.to)],
    [x, y] = to([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], s.p.k === 'wire' ? 0 : 16);
  ball.setAttribute('cx', x.toFixed(1));
  ball.setAttribute('cy', y.toFixed(1));
  ball.setAttribute('r', slim() ? '9' : '12');
}

/* ---------- 計算 ---------- */
function calc(): void {
  const hot = S.sol.hot.size;
  /* ドラッグ中の部品は、つながっていないものとして解く */
  S.sol = solve(S.parts.filter((p) => p.id !== S.drag?.id));
  turn();
  const big = Math.max(1, ...[...S.sol.i.values()].map(Math.abs).filter((x) => x <= HOT));
  gain = Math.min(16, 100 / big);
  const w = warning(S.parts, S.sol);
  msg.hidden = !w;
  setHtml(msg, w ? `<b>${w.what}</b><span>${w.why}</span>` : '');
  /* メッセージの分だけ、回路を上に寄せる */
  if (!hot !== !S.sol.hot.size) layout();
}
/** 1 周を電圧の最も低い端子から始める。グラフの 0 V が回路の 0 V と同じ高さになる */
function turn(): void {
  for (const l of S.rings) {
    const v = l.steps.map((q) => S.sol.v[q.from]),
      low = Math.min(...v) + 1e-3;
    if (v[0] > low)
      l.steps.push(
        ...l.steps.splice(
          0,
          v.findIndex((x) => x <= low),
        ),
      );
  }
}
/** 部品のつなぎ方を変えた後に、見ているものを選び直す */
function rewire(): void {
  S.rings = [];
  calc();
  S.rings = loops(S.parts);
  turn();
  S.ring = Math.min(S.ring, Math.max(0, S.rings.length - 1));
  if (S.node < 0 || degreeOf(S.node) < 3) S.node = NODES.find((n) => degreeOf(n) > 2) ?? -1;
  if (byId(S.pick)?.k !== 'res') S.pick = S.parts.find((p) => p.k === 'res')?.id ?? '';
  const cur = byId(S.cur);
  if (!cur) S.cur = '';
  /* 小さい図では、下の行でいつも何かの値を変えられるようにする */
  if (slim() && !S.build && (!cur || cur.k === 'wire'))
    S.cur = S.pick || (S.parts.find((p) => p.k === 'bat')?.id ?? '');
  if (!byId(S.spot)) S.spot = '';
  panel();
  layout();
}

/* ---------- 回路と法則の選択 ---------- */
/** 開いた直後の回路と、組み替えた回路 */
const FIRST = 'mix',
  OWN = 'own';
let net = FIRST;
const menu = new PickMenu($('#ohm-net'), (v) => load(v));
function title(v: string): void {
  net = v;
  menu.set(v);
  setText(menu.btn, PRESETS.find((p) => p.v === v)?.name ?? '組み替えた回路');
}
/** 初めの回路のままなら保存を消し、違えば保存する */
function save(): void {
  if (net === FIRST) forget('net');
  else store('net', net);
  const now = JSON.stringify(pack(S.parts.map((p) => ({ ...p, v: goal(p) })))),
    p = PRESETS.find((q) => q.v === net);
  if (p && JSON.stringify(pack(p.parts)) === now) forget('parts');
  else store('parts', JSON.parse(now));
}
function load(v: string): void {
  const p = PRESETS.find((q) => q.v === v) ?? PRESETS[0];
  open(p.parts, p.v);
  save();
}
function open(list: readonly Part[], v: string): void {
  S.parts = list.map((q) => ({ ...q }));
  S.aim.clear();
  Object.assign(S, { ring: 0, node: -1, pins: null, was: null, lap: 0, spot: '', drag: null });
  S.pick = byId('R2') ? 'R2' : 'R1';
  /* 初めは電池を選んでおく。電圧を変えると電流が比例して変わることが、先に分かる */
  S.cur = 'E1';
  title(v);
  mode(false);
  play(true);
  rewire();
}
const tabs = new Choice<Law>($('#ohm-law'), (v) => go(v));
function go(v: Law): void {
  if (v !== S.law) play(true);
  S.law = v;
  if (tabs.value !== v) tabs.choose(v);
  S.lap = 0;
  panel();
  scene();
  paint();
}

/* ---------- 値 ---------- */
function step(id: string, d: 1 | -1): void {
  const p = byId(id);
  if (!p) return;
  const now = goal(p),
    n = nudge(p, now, d);
  if (n === now) return;
  if (p.k === 'res' && id === S.pick && !(S.was && S.was.t < 1.6))
    S.was = { r: now, v: Math.abs(S.sol.v[p.a] - S.sol.v[p.b]), i: Math.abs(currentOf(p)), t: 0 };
  else if (S.was && id === S.pick) S.was.t = 0;
  S.aim.set(id, n);
  /* 電池は、途中の半端な電圧で大きな電流が流れないように、すぐ変える */
  if (RM.matches || p.k === 'bat') {
    p.v = n;
    calc();
  }
  save();
  panel();
  scene();
  paint();
}

/* ---------- 組み替え ---------- */
const make = $<HTMLButtonElement>('#ohm-make'),
  tools = $$<HTMLButtonElement>('#ohm-pal [data-kind]'),
  kindOf = (b: HTMLElement): Kind => b.dataset.kind as Kind;
function mode(on: boolean): void {
  S.build = on;
  make.classList.toggle('ohm-fin', on);
  setText(make, on ? '完了' : '組み替え');
  lab.classList.toggle('ohm-build', on);
  $('#ohm-law').classList.toggle('ohm-off', on);
  if (on) Object.assign(S, { spot: '', pins: null, hand: 'res', cur: '' });
}
make.addEventListener('click', () => {
  mode(!S.build);
  const p = byId(S.cur);
  if (!S.build && p?.k === 'wire') S.cur = '';
  if (!S.build && p?.k === 'res') S.pick = p.id;
  rewire();
});
/** 値を変える行と、組み替えの部品の一覧 */
function panel(): void {
  const p = byId(S.cur),
    name = p ? (p.k === 'wire' ? NAME.wire : `${NAME[p.k]} ${sym(p.id)}`) : '';
  $('#ohm-adj').classList.toggle('ohm-off', !p || p.k === 'wire');
  if (p && p.k !== 'wire') {
    setHtml('#ohm-adj-name', name);
    setText('#ohm-adj-val', valueText(p));
  }
  for (const b of tools) b.setAttribute('aria-pressed', String(kindOf(b) === S.hand));
  setText('#ohm-do', S.hand[0] === '@' ? '図の ＋ を押すか、ドラッグで移動' : '図の ＋ を押すか、ドラッグで配置');
  $('#ohm-lp').hidden = S.build || S.law !== 'ohm';
  $('#ohm-ln').hidden = S.build || S.law !== 'kcl' || NODES.filter((n) => degreeOf(n) > 2).length < 2;
  $('#ohm-pick').hidden = !p;
  if (!p) return;
  setHtml('#ohm-pick-name', name);
  $('#ohm-pick-val').hidden = p.k === 'wire';
  setText('#ohm-num', p.k === 'wire' ? '' : valueText(p));
  $('#ohm-turn').hidden = p.k !== 'bat';
}
for (const b of $$('#ohm-lab [data-step]'))
  b.addEventListener('click', () => step(S.cur, b.dataset.step === '1' ? 1 : -1));
$('#ohm-turn').addEventListener('click', () => {
  const p = byId(S.cur);
  if (!p) return;
  [p.a, p.b] = [p.b, p.a];
  changed();
});
$('#ohm-del').addEventListener('click', () => remove(S.cur));
function remove(id: string): void {
  S.parts = S.parts.filter((q) => q.id !== id);
  S.aim.delete(id);
  if (S.hand === `@${id}`) S.hand = 'res';
  changed();
}
function changed(): void {
  title(OWN);
  Object.assign(S, { pins: null, was: null });
  save();
  rewire();
}
/** 部品を場所 e に置く。id を渡すと、その部品を移す */
function put(e: Edge, kind: Kind, id: string | null): void {
  if (partAt(S.parts, e)) return;
  const q = placed(S.parts, kind, e, id ? byId(id) : undefined);
  if (!id) S.aim.delete(q.id);
  S.parts = [...S.parts.filter((x) => x.id !== q.id), q];
  S.cur = q.id;
  changed();
}

/** 画面の点に最も近い場所。taken なら部品のある場所、そうでなければ空いている場所から探す */
function near(x: number, y: number, taken: boolean): Edge | null {
  const r = fig.getBoundingClientRect();
  let best: Edge | null = null,
    least = taken ? 30 : slim() ? 58 : 80;
  for (const e of EDGES) {
    const q = partAt(S.parts, e);
    if ((!!q && q.id !== S.drag?.id) !== taken) continue;
    const [px, py] = to(mid(S.geo, { a: e[0], b: e[1] })),
      d = Math.hypot(x - r.left - px, y - r.top - py);
    if (d < least) [best, least] = [e, d];
  }
  return best;
}
const ghost = $('#ohm-ghost');
/** 部品に触れている指がある。2 本目の指では動かさない */
let held = false;
/** 部品のドラッグ。id は回路から動かす部品で、一覧から出すなら null */
function pull(e: PointerEvent, kind: Kind, id: string | null): void {
  if (e.button || held) return;
  held = true;
  const [x0, y0] = [e.clientX, e.clientY],
    ac = new AbortController(),
    show = () => {
      lab.classList.toggle('ohm-drag', !!S.drag?.id);
      lab.classList.toggle('ohm-out', !!S.drag?.out);
    };
  const move = (m: PointerEvent): void => {
    if (m.pointerId !== e.pointerId) return;
    const start = !S.drag;
    if (start) {
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < 8) return;
      S.drag = { kind, id, to: null, full: null, out: false };
      S.hand = id ? `@${id}` : kind;
      S.cur = id ?? '';
      ghost.innerHTML = tools.find((b) => kindOf(b) === kind)?.querySelector('svg')?.outerHTML ?? '';
      panel();
      calc();
    }
    const d = S.drag;
    if (!d) return;
    /* ほかの部品の真上なら、近くの空いた場所には置かない */
    const full = near(m.clientX, m.clientY, true),
      to = full ? null : near(m.clientX, m.clientY, false),
      r = $('#ohm-pal').getBoundingClientRect(),
      out = !!id && !to && m.clientX > r.left && m.clientX < r.right && m.clientY > r.top && m.clientY < r.bottom,
      same = `${to}` === `${d.to}` && `${full}` === `${d.full}`;
    Object.assign(d, { to, full, out });
    ghost.hidden = !!to;
    ghost.style.transform = `translate(${m.clientX}px,${m.clientY}px) translate(-50%,-50%)`;
    show();
    if (same && !start) return;
    scene();
    paint();
  };
  const end = (m: PointerEvent): void => {
    if (m.pointerId !== e.pointerId) return;
    held = false;
    ac.abort();
    ghost.hidden = true;
    const d = S.drag;
    S.drag = null;
    show();
    if (!d) return;
    /* ドラッグの後のクリックで選び直さない */
    const eat = new AbortController();
    addEventListener('click', (c) => c.stopPropagation(), { capture: true, signal: eat.signal });
    setTimeout(() => eat.abort(), 0);
    const up = m.type === 'pointerup';
    if (up && d.to && !partAt(S.parts, d.to)) put(d.to, d.kind, d.id);
    else if (up && d.out && d.id) remove(d.id);
    else rewire();
  };
  addEventListener('pointermove', move, { signal: ac.signal });
  for (const ev of ['pointerup', 'pointercancel'] as const) addEventListener(ev, end, { signal: ac.signal });
}
for (const b of tools) {
  b.addEventListener('pointerdown', (e) => pull(e, kindOf(b), null));
  b.addEventListener('click', () => {
    S.hand = kindOf(b);
    S.cur = '';
    panel();
    scene();
    paint();
  });
}
const keyOf = (e: Event): string => (e.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key ?? '';
$('#ohm-tags').addEventListener('pointerdown', (e) => {
  const k = keyOf(e),
    p = S.build && k[0] === 'h' ? byId(k.slice(1)) : undefined;
  if (p) pull(e, p.k, p.id);
});

/* ---------- 図の上の選択 ---------- */
const acts: Acts = {
  /* もう一度押すと、値を変えるボタンをしまう */
  value(id) {
    S.cur = S.cur === id && !slim() ? '' : id;
    if (S.law === 'ohm' && S.cur && byId(id)?.k === 'res') Object.assign(S, { pick: id, pins: null, was: null });
    panel();
    paint();
  },
  step,
  resistor(id) {
    Object.assign(S, { pick: id, cur: id, pins: null, was: null, spot: '' });
    go('ohm');
  },
  wire(id) {
    S.spot = S.spot === id ? '' : id;
    scene();
    paint();
  },
  node(n) {
    S.node = n;
    go('kcl');
  },
  loop(i) {
    S.ring = i;
    go('kvl');
  },
  hold(id) {
    Object.assign(S, { cur: id, hand: `@${id}` });
    panel();
    scene();
    paint();
  },
  slot(e) {
    const { hand } = S;
    if (hand[0] !== '@') return put(e, hand as Kind, null);
    const p = byId(hand.slice(1));
    if (p) put(e, p.k, p.id);
  },
};

/* ---------- 電圧を測る 2 点 ---------- */
/** 選んだ抵抗器の両端から、自由に動かせる 2 点にする */
function free(): [number, number] | null {
  const p = byId(S.pick);
  if (!S.pins && p) S.pins = currentOf(p) >= 0 ? [p.a, p.b] : [p.b, p.a];
  return S.pins;
}
/** 抵抗器の両端に当たったら、その抵抗器のオームの法則に戻す。loose なら、導線の先の端子も両端とみなす */
function settle(loose: boolean): void {
  if (!S.pins) return;
  const [a, b] = S.pins,
    p = across(S.parts, a, b, S.pick, loose);
  if (p && S.sol.v[a] >= S.sol.v[b]) Object.assign(S, { pick: p.id, cur: p.id, pins: null });
  panel();
}
const terminals = (): number[] => [...new Set(S.parts.flatMap((p) => [p.a, p.b]))];
fig.addEventListener('pointerdown', (e) => {
  const k = keyOf(e);
  if (e.button || S.hold || !k.startsWith('pin') || !free()) return;
  const r = fig.getBoundingClientRect();
  S.hold = { k: k === 'pin1' ? 1 : 0, x: e.clientX - r.left, y: e.clientY - r.top };
  fig.setPointerCapture(e.pointerId);
  paint();
});
fig.addEventListener('pointermove', (e) => {
  const { hold, pins } = S;
  if (!hold || !pins || !fig.hasPointerCapture(e.pointerId)) return;
  const r = fig.getBoundingClientRect();
  [hold.x, hold.y] = [e.clientX - r.left, e.clientY - r.top];
  const away = (n: number): number => {
    const [x, y] = to(at(S.geo, n));
    return Math.hypot(x - hold.x, y - hold.y);
  };
  pins[hold.k] = terminals().reduce((a, b) => (away(b) < away(a) ? b : a));
  paint();
});
fig.addEventListener('lostpointercapture', () => {
  if (!S.hold) return;
  S.hold = null;
  settle(true);
  paint();
});
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
fig.addEventListener('keydown', (e) => {
  const k = keyOf(e),
    d = ARROWS[e.key];
  if (!d || !k.startsWith('pin')) return;
  e.preventDefault();
  const pins = free();
  if (!pins) return;
  const i = k === 'pin1' ? 1 : 0,
    n = pins[i],
    /* 押した向きにある、最も近い端子 */
    ahead = (m: number): number => (col(m) - col(n)) * d[0] + (row(m) - row(n)) * d[1],
    away = (m: number): number => Math.hypot(col(m) - col(n), row(m) - row(n));
  const next = terminals()
    .filter((m) => ahead(m) > 0)
    .sort((a, b) => away(a) - away(b))[0];
  if (next !== undefined) pins[i] = next;
  /* 導線の先も両端とみなすと、導線を越えて進めない */
  settle(false);
  paint();
});

/* ---------- 再生 ---------- */
const pp = $<HTMLButtonElement>('#ohm-pp');
let playing = true;
function play(on: boolean): void {
  playing = on;
  pp.classList.toggle('on', on);
  pp.title = on ? '一時停止' : '再生';
  pp.setAttribute('aria-label', pp.title);
}
pp.addEventListener('click', () => play(!playing));
const calmer = (): void => {
  pp.hidden = RM.matches;
};
RM.addEventListener('change', () => {
  calmer();
  paint();
});
calmer();

const loop = frameLoop(
  (sec) => {
    const dt = playing && !RM.matches ? sec : 0;
    let moved = false;
    for (const p of S.parts) {
      const t = goal(p);
      if (p.v === t) continue;
      const n = p.v + (t - p.v) * (1 - Math.exp(-sec * 9));
      p.v = Math.abs(n - t) < 0.01 * Math.max(0.5, t) ? t : n;
      moved = true;
    }
    if (moved) {
      calc();
      if (S.law === 'kcl') scene();
      paint();
    }
    if (S.was) S.was.t += sec;
    if (dt && S.law === 'kvl' && !S.build && S.rings.length) {
      S.lap = (S.lap + dt / 7) % 1.12;
      roll();
      draw();
    }
    rig.update({
      n: Object.fromEntries(S.sol.v.map((v, i) => [`n${i}`, v])),
      I: Object.fromEntries(S.sol.i),
      vmax: Math.max(1.5, ...S.sol.v),
      dt,
      down: {},
      lit: {},
      off: [],
    });
  },
  { maxDt: 0.05, noNegative: true },
);
new IntersectionObserver((es) => {
  if (es.at(-1)?.isIntersecting) loop.resume();
  else loop.cancel();
}).observe(lab);
new ResizeObserver(() => {
  tags.resized();
  layout();
}).observe(fig);
void document.fonts.ready.then(() => {
  tags.resized();
  paint();
});

S.law = tabs.value;
const own = unpack(stored('parts')),
  net0 = storedOneOf('net', [...PRESETS.map((p) => p.v), OWN]) ?? FIRST;
if (own) open(own, net0);
else load(net0 === OWN ? FIRST : net0);
