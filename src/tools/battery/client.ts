/** 電池のページのエントリポイント: 入力 → 時間を進める計算（run.ts）→ 図・計器・放電曲線 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { CASES, type CaseId, LAMPS, type LampId } from './cases';
import { CELLS, type CellId, cellOf } from './cells';
import { drawCurve, type Mark, usedAt } from './curve';
import { desk, PITCH } from './desk';
import { drawShot, type Held } from './figure';
import type { Reading } from './meters';
import { Micro, SHUT, type XY } from './micro';
import { type Plan, SLIM, type Spots, spotsOf, WIDE } from './plan';
import { curve, FREEZE, type Load, ROOM, Run, round125, span, steady, type Volts } from './run';
import { Bench, Cam } from './view';

initToolPage();

/* ---------- 状態 ---------- */
let id: CellId =
  storedOneOf(
    'cell',
    CELLS.map((c) => c.id),
  ) ?? 'alk';
let lamp: LampId =
  storedOneOf(
    'lamp',
    LAMPS.map((l) => l.v),
  ) ?? '3.3';
let what: CaseId = 'run';
/** 電子を 1 回ずつ手で送る */
let hand = false;
let on = true;
const loadOf = (): Load => ({
  cell: cellOf(id),
  ohm: Number(lamp),
  temp: what === 'cold' ? FREEZE : ROOM,
  charge: what === 'charge',
});
let run = new Run(loadOf());
/** 時間を進めずに見せる条件か */
const held0 = (): boolean => hand || what === 'block' || what === 'same';
/** 手で送る間とイオンを止める間の、電流の流れ具合（0〜1） */
let flow = 1;
let glow = 0;
/** スイッチの開き [rad] */
let open = 0;
let phase = 0;
let trail: Mark[] = [];
let plan: ReturnType<typeof curve> = [];
let dragging = false;

/* ---------- 図 ---------- */
const fig = $('#bd-fig');
const glCanvas = $<HTMLCanvasElement>('#bd-gl');
const cv = $<HTMLCanvasElement>('#bd-cv');
const sw = $('#bd-sw');
const cam = new Cam();
let bench: Bench | null = null;
let box: Plan = WIDE;
/** 図の座標の 1 が、画面の何 px か */
let scale = 1;
let at: Spots;
let m: Micro;
let held: Held | null = null;
let parts: ReturnType<typeof desk>;
const loss = watchGLLoss(
  glCanvas,
  { msg: $('#bd-msg'), view: fig, busy: $('#bd-busy') },
  {
    kept: () => false,
    stop: () => {
      bench = null;
    },
  },
);
async function prepare(): Promise<void> {
  try {
    const b = new Bench(glCanvas, cam);
    await b.prepare();
    if (loss.lost) return;
    bench = b;
    b.set(parts);
    $('#bd-busy').hidden = true;
    loop.start();
  } catch (e) {
    loss.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、回路の立体図を表示できません。'
        : '回路の立体図を準備できませんでした。',
    );
  }
}
/** 部品の置き場所を、図の幅に合わせて決める */
function place(): void {
  const w = fig.clientWidth;
  box = w > 700 ? WIDE : SLIM;
  scale = w / box.w;
  cam.set([0, 0, 0], PITCH, (box.w / 1000) * 17, box.w, box.top);
  parts = desk(cam, box, id, what === 'charge');
  bench?.set(parts);
  at = spotsOf(cam, box, parts);
  glCanvas.style.height = `${box.top * scale}px`;
  cv.style.height = `${box.bottom * scale}px`;
  sw.style.left = `${(at.sw[0] - (box.wide ? 62 : 0)) * scale}px`;
  sw.style.top = `${(at.sw[1] - (box.wide ? 26 : 62)) * scale}px`;
}
/** 粒の図を、いまの条件と残りの量で作り直す */
function fresh(): void {
  const many = (box.wide ? 1.45 : 1.15) * (id === 'pb' ? 0.75 : 1);
  m = new Micro(id, { w: box.w, top: box.top, bottom: box.bottom, edge: box.xl * 2, many }, at.lane.pts);
  m.same = what === 'same';
  m.charge = what === 'charge';
  m.use(worn());
  pace(now().i, 1);
  /* 開いたときに、電子とイオンがもう流れている */
  if (!hand && m.wire) for (let i = 0; i < (box.wide ? 260 : 150); i++) m.step(1 / 30);
  m.use(worn());
  m.pass = what !== 'block';
  m.hand = hand;
  held = null;
}
/** 粒の図で、変わったあとの物質にする割合。電流が流れている間は、反応する物質をいくらか残す */
const worn = (): number => (run.spent ? 1 : run.d * 0.9);
/** 電流に合わせた電子の速さ。0.6 乗で、差が見える範囲に縮める */
function pace(i: number, k: number): void {
  const q = i < 0.0005 ? 0 : Math.min(1.8, (i / 0.43) ** 0.6) * k;
  m.speed = 210 * q;
  m.rate = 1.35 * q * (box.wide ? 1 : 0.42);
  m.wire = on && q > 0;
}

/* ---------- 値 ---------- */
/** 計器に出す値 */
function now(): Volts {
  if (what === 'same') return { i: 0, v: 0, e: 0 };
  if (!held0()) return { i: run.i, v: run.v, e: run.e };
  const s = steady(run.load, run.d);
  if (!on) return { i: 0, v: s.e, e: s.e };
  /* イオンを止めると、つないだまま電圧も 0 へ近づく */
  return { i: s.i * flow, v: what === 'block' && !hand ? s.v * flow : s.e + (s.v - s.e) * flow, e: s.e };
}
function reading(): Reading {
  const why =
    what === 'block'
      ? '電荷の偏り'
      : what === 'charge'
        ? '内部抵抗'
        : !on
          ? '分極'
          : id === 'vol'
            ? '分極など'
            : '内部抵抗';
  return { ...now(), charge: what === 'charge', why, idle: hand && what !== 'same' && flow < 0.03 };
}
/** 手で送る間とイオンを止める間の、流れ具合の目標 */
function wanted(): number {
  if (!on) return 0;
  if (hand) return m.els.length || held?.on ? 1 : 0;
  return what === 'block' ? Math.max(0, Math.min(1, 1 - m.bias / SHUT)) : 1;
}
/** 電球の明るさ。目に見える差に近づけるため、光の量を 0.6 乗にする */
function lightOf(): number {
  const { cell, ohm, charge } = run.load;
  if (charge || what === 'same') return 0;
  const share = cell.lamp ** 2 / ohm / (1.5 ** 2 / 3.3);
  const lit = held0() ? flow ** 3.4 * litAt : run.light;
  return Math.min(1.5, 0.75 * (lit * share) ** 0.6);
}
/** 時間を止めて見せるときの、電球の光の量 */
let litAt = 1;
function ease(dt: number, at1 = false): void {
  const k = (speed: number): number => (at1 ? 1 : 1 - Math.exp(-dt * speed));
  const go = wanted();
  flow += (go - flow) * k(hand ? 9 : 7);
  if (Math.abs(go - flow) < 0.004) flow = go;
  open += ((on ? 0 : 0.85) - open) * k(16);
  glow = lightOf();
}

/* ---------- 動かす ---------- */
function draw(): void {
  const dpr = pixelRatio(2);
  bench?.draw(Math.round(fig.clientWidth * dpr), Math.round(box.top * scale * dpr), glow, open);
  const g = fitContext(cv, fig.clientWidth, Math.round(box.bottom * scale), dpr);
  if (!g) return;
  g.clearRect(0, 0, fig.clientWidth, box.bottom * scale);
  g.scale(scale, scale);
  const r = reading();
  const shown = held0() ? flow : Math.min(1, r.i / 0.03);
  const ready = hand && !held && m.idle && m.bias < SHUT;
  drawShot(g, {
    plan: box,
    at,
    m,
    glow,
    open,
    phase,
    flow: what === 'same' ? 0 : shown,
    reading: r,
    hand,
    held,
    home: ready ? home() : null,
  });
}
const loop = frameLoop(
  (dt) => {
    if (RM.matches && !hand) {
      /* 動かさずに、止まったあとの場面を見せる */
      if (what === 'block' && on) {
        m.bias = SHUT;
        m.els = [];
      }
      ease(0, true);
      draw();
      return false;
    }
    if (!held0() && !dragging) {
      run.tick(dt);
      follow();
    }
    ease(dt);
    const slow = hand ? 0.55 : 1;
    const { i } = now();
    if (hand) pace(steady(run.load, run.d).i, 1);
    else if (what === 'block') pace(steady(run.load, run.d).i, Math.max(flow, 0.25));
    else pace(i, 1);
    if (what !== 'block') m.follow(worn(), dt * slow);
    m.step(dt * slow);
    phase += dt * slow * m.speed * (m.wire ? (held0() ? flow : 1) : 0) * (m.charge ? -1 : 1);
    if (held) held.hit = Math.max(0, held.hit - dt);
    draw();
    return true;
  },
  { maxDt: 0.05, noNegative: true },
);
new IntersectionObserver((es) => {
  if (es.at(-1)?.isIntersecting) loop.resume();
  else loop.cancel();
}).observe(fig);

/* ---------- 放電曲線と、残りの量 ---------- */
const graph = $('#bd-curve');
const graphCanvas = $<HTMLCanvasElement>('canvas', graph);
let shown = '';
function follow(): void {
  const last = trail.at(-1);
  if (!last || Math.abs(last.d - run.d) > 0.004 || Math.abs(last.v - run.v) > 0.012) trail.push({ d: run.d, v: run.v });
  showLife();
}
function showLife(): void {
  const left = Math.round((1 - Math.min(1, run.d)) * 100);
  const rate = held0() || RM.matches ? 0 : run.rate;
  const key = `${left}|${span(run.t)}|${rate && round125(rate)}|${run.v.toFixed(2)}|${run.d.toFixed(3)}`;
  if (key === shown) return;
  shown = key;
  setText('#bd-left', `${left} %`);
  setText('#bd-span', span(run.t));
  setText('#bd-rate', rate ? `×${round125(rate)}` : '');
  graph.setAttribute('aria-valuenow', String(left));
  graph.setAttribute('aria-valuetext', `残り ${left} %`);
  drawCurve(graphCanvas, { plan, trail, now: { d: run.d, v: run.v, e: run.e } });
  say();
}
const redraw = (): void => {
  shown = '';
  showLife();
};
/** いまの条件の線を引き直し、通ってきた跡を start から始める */
function newCurve(start: Mark[]): void {
  plan = curve(run.load);
  trail = start;
  redraw();
}
/** 残りの量を決めたときの跡。はじめからこの条件で使ってきたとみなす */
const past = (): Mark[] => (run.load.charge ? [] : plan.filter((p) => p.d < run.d).map(({ d, v }) => ({ d, v })));
function setUsed(d: number): void {
  run.jump(d);
  m.use(worn());
  litAt = lit();
  trail = past();
  redraw();
  loop.start();
}
/** 指で触れた位置。縦のスクロールと見分けるため、横に動くか、離すまで待つ */
let touch: XY | null = null;
const usedOf = (e: PointerEvent): number =>
  usedAt(e.clientX - graphCanvas.getBoundingClientRect().left, graphCanvas.clientWidth);
graph.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  if (e.pointerType === 'touch') {
    touch = [e.clientX, e.clientY];
    return;
  }
  dragging = true;
  graph.setPointerCapture(e.pointerId);
  setUsed(usedOf(e));
});
graph.addEventListener('pointermove', (e) => {
  if (touch && Math.abs(e.clientX - touch[0]) > Math.max(4, Math.abs(e.clientY - touch[1]))) {
    touch = null;
    dragging = true;
    graph.setPointerCapture(e.pointerId);
  }
  if (dragging) setUsed(usedOf(e));
});
graph.addEventListener('pointerup', (e) => {
  if (touch) setUsed(usedOf(e));
});
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  graph.addEventListener(k, () => {
    touch = null;
    dragging = false;
  });
const KEYS: Record<string, (d: number) => number> = {
  ArrowRight: (d) => d + 0.05,
  ArrowDown: (d) => d + 0.05,
  ArrowLeft: (d) => d - 0.05,
  ArrowUp: (d) => d - 0.05,
  PageDown: (d) => d + 0.2,
  PageUp: (d) => d - 0.2,
  Home: () => 1,
  End: () => 0,
};
graph.addEventListener('keydown', (e) => {
  const f = KEYS[e.key];
  if (!f) return;
  e.preventDefault();
  setUsed(f(Math.min(1, run.d)));
});
$('#bd-new').addEventListener('click', () => {
  on = true;
  run.on = true;
  run.reset();
  make();
});
new ResizeObserver(redraw).observe(graphCanvas);
onThemeChange(redraw);

/* ---------- 文字と入力 ---------- */
const cellMenu = new PickMenu<CellId>($('#bd-cell'), (v) => {
  id = v;
  if ((what === 'charge' && !cellOf(v).charge) || (what === 'cold' && !cellOf(v).cold)) what = 'run';
  store('cell', v);
  renew(true);
});
const lampMenu = new PickMenu<LampId>($('#bd-lamp'), (v) => {
  lamp = v;
  store('lamp', v);
  renew(false);
});
const caseMenu = new PickMenu<CaseId>($('#bd-if'), (v) => {
  const was = what;
  what = v;
  renew((v === 'charge') !== (was === 'charge'));
});
const mode = new Choice($('#bd-mode'), () => {
  hand = mode.value === 'hand';
  renew(false);
});
/** 条件が変わったので、値を計算し直す。anew なら新しい電池から始める */
function renew(anew: boolean): void {
  on = true;
  if (anew) run = new Run(loadOf());
  else {
    run.on = true;
    run.change(loadOf());
  }
  make();
}
/** 時間を止めて見せるときの、電球の光の量 */
function lit(): number {
  const r = new Run(run.load);
  r.jump(run.d);
  return r.light;
}
function say(): void {
  const it = CASES.find((c) => c.v === what);
  const still = what === 'same' || what === 'block';
  const text =
    run.spent && !still
      ? '使い切りました。'
      : run.full && !hand
        ? '満充電になりました。'
        : hand && !still
          ? `電子を導線に沿って${what === 'charge' ? '負極' : '正極'}へ運んでください。`
          : (it?.say ?? '');
  setText('#bd-say', text);
}
function words(): void {
  const c = cellOf(id);
  const ch = what === 'charge';
  const same = what === 'same';
  cellMenu.set(id);
  lampMenu.set(lamp, lamp !== '3.3');
  caseMenu.set(what, what !== 'run');
  setText('#bd-cell .pk-b', c.name);
  setText('#bd-lamp .pk-b', LAMPS.find((l) => l.v === lamp)?.name ?? '');
  setText('#bd-if .pk-b', CASES.find((k) => k.v === what)?.name ?? '');
  $('#bd-lamp').hidden = ch;
  $('#bd-if [data-v="charge"]').hidden = !c.charge;
  $('#bd-if [data-v="cold"]').hidden = !c.cold;
  $('#bd-send').hidden = !hand || same;
  setText('#bd-new', ch ? 'はじめから' : '新しい電池');
  $('#bd-life').inert = same || what === 'block';
  sw.setAttribute('aria-pressed', String(on));
  const back = (s: string): string => (ch ? s.split(' → ').reverse().join(' → ') : s);
  setText('#bd-nn', c.neg);
  setText('#bd-pn', same ? c.neg : c.pos);
  setText('#bd-en', c.elyte);
  setText('#bd-nw', same ? '' : ch ? '還元' : '酸化');
  setText('#bd-pw', same ? '' : ch ? '酸化' : '還元');
  setText('#bd-nq', same ? '' : back(c.negE));
  setText('#bd-pq', same ? '' : back(c.posE));
}
/** 図と文字を、いまの条件で作り直す */
function make(): void {
  if (RM.matches) run.rest();
  litAt = lit();
  flow = hand ? 0 : 1;
  place();
  fresh();
  newCurve([]);
  trail = past();
  redraw();
  words();
  loop.start();
}
function flip(): void {
  on = !on;
  run.flip(on);
  if (RM.matches) run.rest();
  sw.setAttribute('aria-pressed', String(on));
  redraw();
  loop.start();
}
sw.addEventListener('click', flip);
$('#bd-send').addEventListener('click', () => {
  if (!m.idle) return;
  m.send();
  loop.start();
});

/* ---------- 電子を手で運ぶ ---------- */
/** 手で運ぶ電子の位置。次に変わる物質の場所 */
function home(): XY | null {
  const s = m.next;
  return s ? [s.x + (m.charge ? 4 : -4), Math.max(box.top + 16, s.y - 20)] : null;
}
const spot = (e: MouseEvent): XY => {
  const r = cv.getBoundingClientRect();
  return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
};
const onSwitch = (p: XY): boolean => Math.hypot(p[0] - at.sw[0], p[1] - at.sw[1]) < 34;
/** 押し始めがスイッチの上だった。電子を運び終えた所がスイッチでも、切り替えない */
let pressed = false;
cv.addEventListener('pointerdown', (e) => {
  const p = spot(e);
  pressed = onSwitch(p);
  if (e.button || !hand || held || !m.idle || m.bias >= SHUT || what === 'same') return;
  const h = home();
  if (!h || Math.hypot(p[0] - h[0], p[1] - h[1]) > 46) return;
  held = { x: p[0], y: p[1], s: m.charge ? at.lane.length : 0, on: false, hit: 0 };
  cv.setPointerCapture(e.pointerId);
  e.preventDefault();
});
/* スイッチの絵も押せる */
cv.addEventListener('click', (e) => {
  if (pressed && onSwitch(spot(e))) flip();
});
cv.addEventListener('pointermove', (e) => {
  if (held) carry(held, spot(e));
});
function carry(h: Held, [x, y]: XY): void {
  const { lane } = at;
  const L = lane.length;
  h.on = false;
  h.hit = 0;
  if (y >= box.top + 4) {
    /* 導線の途中からは、極の図へ下りられない */
    if (h.s > 60 && h.s < L - 60) {
      [h.x, h.y] = lane.point(h.s);
      return;
    }
    /* 極の中。電解質へは入れない */
    const left = h.s < L / 2;
    const edge = left ? m.L - 22 : m.R + 22;
    if (left ? x > edge : x < edge) {
      h.x = edge;
      h.hit = (left ? x > m.L - 6 : x < m.R + 6) ? 1.1 : 0;
    } else h.x = Math.max(24, Math.min(box.w - 24, x));
    h.y = Math.min(box.bottom - 16, y);
    return;
  }
  /* 導線の上。近くの点だけを探し、道を飛び越えない。スイッチが開いていれば、その手前で止まる */
  let [from, to] = [Math.max(0, h.s - 150), Math.min(L, h.s + 150)];
  if (!on) {
    const gap = lane.nearest(at.sw);
    if (m.charge) from = Math.max(from, gap + 40);
    else to = Math.min(to, gap - 20);
  }
  const s = lane.nearest([x, y], from, to);
  h.on = Math.abs(s - h.s) > 1;
  h.s = s;
  [h.x, h.y] = lane.point(s);
}
cv.addEventListener('pointerup', () => {
  if (!held) return;
  const h = held;
  held = null;
  if (on && (m.charge ? h.s < at.lane.length - 6 : h.s > 6)) m.send([h.x, h.y]);
});
cv.addEventListener('pointercancel', () => {
  held = null;
});
cv.addEventListener(
  'touchmove',
  (e) => {
    if (held) e.preventDefault();
  },
  { passive: false },
);

make();
new ResizeObserver(() => {
  if (Math.abs(fig.clientWidth / box.w - scale) < 0.001) return;
  place();
  fresh();
  loop.start();
}).observe(fig);
void prepare();
