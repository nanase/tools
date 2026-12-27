import { pixelRatio } from '@lib/gfx/canvas';
import { type GLWatch, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { store, storeToggle } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { Bench } from './bench';
import { CASES, type CaseId, IDS, initial, isScene, pct, SCENES, sayOf } from './cases';
import { Pace } from './pace';
import { View } from './view';

initToolPage();

const root = $('#pol');
const slider = $<HTMLInputElement>('#pol-a');
const more = $<HTMLInputElement>('#pol-x');
const s = initial();

/* ---------- 時刻と自動の回転 ---------- */
/** 操作されるまではデモとして自動で回す。動きを減らす設定では、見どころの角度で止めておく */
let auto = !RM.matches;
/** 例を開いてからの時間 [s]。デモの進み方を決める */
let demo = 0;
let t = 0;
/** 電圧の行き先。分子は少しずつ向きを変える */
let volt = 0;
/** デモの 1 往復の半分と、その中で回り始める時刻・回る長さ [s] */
const LEG = 7;
const WAIT = 1.2;
const TURN = 3.4;

/** 操作されたので、デモをやめる */
function touched(): void {
  auto = false;
  loop.start();
}
function play(dt: number): void {
  demo += dt;
  const { sweep, extra } = CASES[s.id];
  const u = 0.5 - 0.5 * Math.cos(clamp((demo % LEG) - WAIT, 0, TURN) * (Math.PI / TURN));
  const k = Math.floor(demo / LEG) % 2 ? 1 - u : u;
  s.ang = sweep[0] + (sweep[1] - sweep[0]) * k;
  if (extra !== 'volt') return;
  const on = Math.floor(demo / 4.5) % 2;
  if (on === volt) return;
  volt = on;
  volts.set(String(on));
}

/* ---------- 2 つの図 ---------- */
interface Fig {
  el: HTMLElement;
  gl: HTMLCanvasElement;
  over: HTMLCanvasElement;
  hit: HTMLElement;
  busy: HTMLElement;
  msg: HTMLElement;
}
const parts = (k: string): Fig => ({
  el: $(`#pol-${k}`),
  gl: $<HTMLCanvasElement>(`#pol-${k}-gl`),
  over: $<HTMLCanvasElement>(`#pol-${k}-ov`),
  hit: $(`#pol-${k}-hit`),
  busy: $(`#pol-${k}-busy`),
  msg: $(`#pol-${k}-msg`),
});
const [benchFig, viewFig] = [parts('bench'), parts('view')];
let bench: Bench | null = null;
let view: View | null = null;
const watch = ({ gl, el, busy, msg }: Fig, stop: () => void): GLWatch =>
  watchGLLoss(gl, { msg, view: el, busy }, { kept: () => false, stop });
const benchLoss = watch(benchFig, () => {
  bench = null;
});
const viewLoss = watch(viewFig, () => {
  view = null;
});
const reason = (e: unknown): string =>
  isUnsupportedGL(e)
    ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。'
    : '図を準備できませんでした。ページを再読み込みしてください。';

/** 図の大きさを CSS に合わせる */
function measure(): void {
  bench?.resize(benchFig.el.clientWidth, benchFig.el.clientHeight);
  if (viewFig.el.clientWidth) view?.resize(viewFig.el.clientWidth, viewFig.el.clientHeight);
  loop.start();
}

/* ---------- 値の表示 ---------- */
const fill = (el: HTMLInputElement): void =>
  el.style.setProperty('--p', String((Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min))));
function show(): void {
  slider.value = String(s.ang);
  fill(slider);
  setText('#pol-ao', `${Math.round(s.ang)}°`);
  if (!isScene(s.id)) return;
  for (const [i, v] of s.pass.entries()) {
    setText(`#pol-n${i}`, v === null ? '―' : pct(v));
    $(`#pol-r${i}`).style.setProperty('--v', String(v ?? 0));
  }
}
/** 例ごとの、角度のほかの操作 */
function showMore(): void {
  const { extra } = CASES[s.id];
  $('#pol-xb').hidden = extra !== 'layers' && extra !== 'pitch';
  $('#pol-vb').hidden = extra !== 'volt';
  $('#pol-eb').hidden = extra !== 'eye';
  if (extra !== 'layers' && extra !== 'pitch') return;
  const tape = extra === 'layers';
  setText('#pol-xn', tape ? 'テープの枚数' : '見下ろす角度');
  [more.min, more.max] = tape ? ['1', '6'] : ['30', '75'];
  more.value = String(tape ? s.layers : s.pitch);
  showAmount();
}
function showAmount(): void {
  setText('#pol-xo', s.id === 'tape' ? `${s.layers} 枚` : `${s.pitch}°`);
  fill(more);
}

/* ---------- 描画 ---------- */
const pace = new Pace();
/** 図が画面の中にあるか。外では、値が変わったときの 1 コマだけを描く */
let seen = true;
const loop = frameLoop(
  (dt) => {
    const still = RM.matches;
    const step = still ? 0 : dt;
    /* 動きを減らす設定では操作のたびに 1 コマだけ描くので、間隔は速さを表さない */
    if (!still) pace.note(dt);
    t += step;
    if (auto) play(step);
    if (s.lift !== volt) {
      s.lift += (volt - s.lift) * (still ? 1 : Math.min(1, dt * 3.2));
      if (Math.abs(s.lift - volt) < 0.002) s.lift = volt;
    }
    const dpr = pixelRatio(2) * pace.scale;
    if (isScene(s.id)) view?.draw(t, step, Math.min(1.75, dpr));
    bench?.draw(t, dpr);
    show();
    return !still && seen;
  },
  { maxDt: 0.1, noNegative: true },
);

/* ---------- 例 ---------- */
async function openView(): Promise<void> {
  const { id } = s;
  if (!isScene(id) || !view) return;
  viewFig.busy.hidden = false;
  viewFig.msg.hidden = true;
  viewFig.el.classList.remove('nogl');
  try {
    if (!(await view.open(id))) return;
    viewFig.busy.hidden = true;
    loop.start();
  } catch (e) {
    if (s.id === id) viewLoss.fail(e, reason(e));
  }
}
function open(id: CaseId): void {
  const c = CASES[id];
  s.id = id;
  s.ang = c.sweep[auto ? 0 : 1];
  s.pass = [null, null];
  s.lift = volt = demo = 0;
  volts.set('0');
  [slider.min, slider.max] = [String(c.range[0]), String(c.range[1])];
  setText('#pol-an', c.knob);
  setText('#pol-say', sayOf(s));
  setText(menu.btn, c.name);
  menu.set(id);
  showMore();
  const scene = isScene(id);
  root.classList.toggle('pol-duo', scene);
  for (const el of document.querySelectorAll<HTMLElement>('.pol-scene')) el.hidden = !scene;
  if (isScene(id)) {
    setText('#pol-l0', SCENES[id].one);
    setText('#pol-l1', SCENES[id].two);
    void openView();
  }
  bench?.reset();
  pace.rest();
  measure();
}

/* ---------- 操作の列 ---------- */
const menu = new PickMenu<CaseId>($('#pol-case'), (id) => {
  store('case', id);
  open(id);
});
const volts = new Choice<string>($('#pol-volt'), (v) => {
  volt = Number(v);
  touched();
});
new Choice<string>($('#pol-eye'), (v) => {
  s.eye = Number(v);
  touched();
});
const range = new Choice<string>($('#pol-range'), (v) => {
  view?.setAll(v === 'all');
  loop.start();
});
const see = new Toggle($('#pol-see'), {
  onChange: (on) => {
    if (view) view.see = on;
    loop.start();
  },
});
storeToggle($('#pol-see'));
for (const el of [slider, more]) el.addEventListener('pointerdown', touched);
/* 選んである値をクリックしたときも、デモを止める */
$('#pol-volt').addEventListener('click', touched);
slider.addEventListener('input', () => {
  s.ang = Number(slider.value);
  touched();
});
more.addEventListener('input', () => {
  if (s.id === 'tape') s.layers = Number(more.value);
  else {
    s.pitch = Number(more.value);
    view?.dirty();
    setText('#pol-say', sayOf(s));
  }
  showAmount();
  touched();
});

/* ---------- 図の上の操作 ---------- */
/** 向き [度] まで回す。きりのよい角度の近くでは、その角度に合わせる */
function turnTo(deg: number, near: number): void {
  const [lo, hi] = CASES[s.id].range;
  /* めがねの傾きは、つまみが真上にあるときが 0° */
  const a = s.id === 'glass' ? clamp(((deg + 450) % 360) - 180, lo, hi) : ((deg % 180) + 180) % 180;
  const round = Math.round(a / 45) * 45;
  s.ang = Math.abs(a - round) < near ? round : a;
}
type Grab = { x: number; y: number; to: (x: number, y: number, dx: number, dy: number) => void };
/** 押した位置で start が返す動作を、離すまで続ける */
function drag({ el, hit }: Fig, start: (x: number, y: number) => Grab['to'] | null): void {
  let g: Grab | null = null;
  const at = (e: PointerEvent): [number, number] => {
    const b = el.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  hit.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    touched();
    const [x, y] = at(e);
    const to = start(x, y);
    if (!to) return;
    g = { x, y, to };
    hit.setPointerCapture(e.pointerId);
  });
  hit.addEventListener('pointermove', (e) => {
    if (!g) return;
    const [x, y] = at(e);
    g.to(x, y, x - g.x, y - g.y);
    [g.x, g.y] = [x, y];
    loop.start();
  });
  for (const k of ['pointerup', 'pointercancel'] as const)
    hit.addEventListener(k, () => {
      g = null;
    });
  hit.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: 5, ArrowRight: -5 }[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const { range: r } = CASES[s.id];
    s.ang = s.id === 'glass' ? clamp(s.ang + d, ...r) : (s.ang + d + 180) % 180;
    touched();
  });
}
/** 板を回している間は、指でスクロールさせない */
let turning = false;
for (const { hit } of [benchFig, viewFig]) {
  hit.addEventListener('touchmove', (e) => turning && e.cancelable && e.preventDefault(), { passive: false });
  for (const k of ['pointerup', 'pointercancel'] as const)
    hit.addEventListener(k, () => {
      turning = false;
    });
}
drag(benchFig, (x, y) => {
  const i = bench?.grab(x, y) ?? -1;
  turning = i >= 0;
  if (turning) return (px, py) => bench && turnTo(bench.angleAt(i, px, py), 2.5);
  return (_x, _y, dx, dy) => bench?.drag(dx, dy);
});
drag(viewFig, (x, y) => {
  const z = view?.zone(x, y);
  turning = !!z;
  if (z === 'turn') return (px, py) => view && turnTo(view.angleAt(px, py), 2);
  return z ? (_x, _y, dx, dy) => view?.move(dx, dy) : null;
});
viewFig.hit.addEventListener('pointermove', (e) => {
  if (e.buttons) return;
  const b = viewFig.el.getBoundingClientRect();
  viewFig.hit.dataset.zone = view?.zone(e.clientX - b.left, e.clientY - b.top) ?? '';
});

/* ---------- 開始 ---------- */
new ResizeObserver(measure).observe(root);
new IntersectionObserver((es) => {
  seen = es.at(-1)?.isIntersecting ?? false;
  if (seen) {
    pace.rest();
    loop.resume();
  }
}).observe(root);
RM.addEventListener('change', () => loop.start());

try {
  view = new View(s, viewFig.gl, viewFig.over);
  view.see = see.on;
  view.setAll(range.value === 'all');
} catch (e) {
  viewLoss.fail(e, reason(e));
}
open(storedOneOf('case', IDS) ?? s.id);
void (async () => {
  try {
    const b = new Bench(s, benchFig.gl, benchFig.over);
    await b.prepare();
    if (benchLoss.lost) return;
    bench = b;
    benchFig.busy.hidden = true;
    measure();
  } catch (e) {
    benchLoss.fail(e, reason(e));
  }
})();
