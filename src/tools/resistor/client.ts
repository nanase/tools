import { Rig } from '@lib/circuit/board/rig';
import { open as openChart } from '@lib/circuit/charts';
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { autoPause } from '@lib/music/auto-pause';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { mark } from '@lib/ui/reset';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { draw } from './charts';
import { DEMOS, type DemoId, Demos } from './demos';
import { voltText } from './format';
import { Inside } from './inside';
import { RATED } from './model';
import { Opened, REALS } from './opened';
import { DEMO_ROWS, IN_ROWS, OPEN, ROWS, SET } from './params';
import type { Scene } from './scene';
import type { RealKind } from './shapes';
import { Sound } from './sound';

initToolPage();
type Mode = 'in' | 'ci' | 'ki';
const inside = new Inside(),
  demos = new Demos(),
  opened = new Opened(),
  snd = new Sound();
let mode: Mode = 'in',
  playing = !RM.matches,
  /** 最初の場面を開いたか */
  ready = false;
/** 開いている回路例。ほかの場面では null */
const demo = (): DemoId | null => (mode === 'ci' ? demos.id : null);

/* ---------- 図 ---------- */
const fig = $('#rst-fig'),
  box = $('#rst-rig'),
  cv = $<HTMLCanvasElement>('#rst-cv');
let scene: Scene = inside,
  rig: Rig | null = null,
  width = 0,
  /** 組み立てた回数 */
  made = 0,
  /** つまみを動かしている指と、つかむ前の位置 [%] */
  grab: { id: number; was: number } | null = null;
/** 場面が組み立てた図を表示する */
function rebuild(): void {
  const b = scene.built;
  if (!b) return;
  box.style.height = `${scene.top}px`;
  cv.style.height = fig.style.height = `${scene.h}px`;
  rig ??= new Rig(box, scene.frame, {
    msg: $('#rst-msg'),
    yield: () => {
      if (grab) params.set('vol', grab.was);
      grab = null;
    },
  });
  rig.frame(scene.frame);
  /* つまみの図は同じ名前のまま替え、動かしているつまみを作り直さない */
  rig.show(demo() === 'volume' ? 'volume' : `${++made}`, () => b.kit);
  knob();
}
/** 図を今の条件と幅で組み立てる */
function place(): void {
  width = fig.clientWidth;
  if (!width) return;
  scene.place(width);
  rebuild();
}
opened.onMove = rebuild;

/* ---------- 図の操作（ボタン・つまみ） ---------- */
const potOf = (e: Event): SVGElement | null => (e.target as Element).closest<SVGElement>('.cb-pot');
const isButton = (e: Event): boolean => !!(e.target as Element).closest<SVGElement>('.cb-hit')?.dataset.btn;
/** つまみの位置を読み上げに伝える */
function knob(): void {
  const el = box.querySelector('.cb-pot');
  if (!el) return;
  const v = String(Math.round(demos.ops.vol * 100));
  for (const [k, s] of [
    ['valuemin', '0'],
    ['valuemax', '100'],
    ['valuenow', v],
    ['valuetext', `${v} %`],
  ])
    el.setAttribute(`aria-${k}`, s);
}
/** つまみのキーと、動かす量 [%] */
const KEYS: Partial<Record<string, number>> = {
  ArrowLeft: -5,
  ArrowDown: -5,
  ArrowRight: 5,
  ArrowUp: 5,
  PageDown: -20,
  PageUp: 20,
  Home: -100,
  End: 100,
};
box.addEventListener('click', (e) => {
  if (isButton(e)) press();
});
box.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const d = KEYS[e.key];
  if (d && potOf(e)) {
    e.preventDefault();
    params.set('vol', clamp(params.get('vol') + d, 0, 100));
  } else if (isButton(e) && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    if (!e.repeat) press();
  }
});
const slide = (e: PointerEvent): void => {
  if (rig) params.set('vol', Math.round(clamp(rig.potAt(e), 0, 1) * 100));
};
box.addEventListener('pointerdown', (e) => {
  const el = potOf(e);
  if (grab || !el) return;
  grab = { id: e.pointerId, was: params.get('vol') };
  el.setPointerCapture(e.pointerId);
  slide(e);
});
box.addEventListener('pointermove', (e) => {
  if (e.pointerId === grab?.id) slide(e);
});
for (const k of ['pointerup', 'pointercancel'] as const)
  box.addEventListener(k, (e) => {
    if (e.pointerId === grab?.id) grab = null;
  });

/* ---------- グラフ ---------- */
const plots = [0, 1].map((k) => ({
  cv: $<HTMLCanvasElement>(`#rst-w${k}`),
  title: $(`#hd-w${k}`),
  keys: $(`#rst-k${k}`),
  was: '',
}));
function plot(): void {
  scene.charts().forEach((c, k) => {
    const p = plots[k],
      lines = c.kind === 'wave' ? c.traces.filter((l) => l.name) : [],
      now = [c.title, ...lines.map((l) => l.name)].join();
    if (p.was !== now) {
      p.was = now;
      setText(p.title, c.title);
      p.cv.setAttribute('aria-label', `${c.title}のグラフ`);
      p.keys.replaceChildren(
        ...lines.map((l) => {
          const s = document.createElement('span');
          s.append(document.createElement('i'), l.name);
          s.style.setProperty('--c', `var(${l.color})`);
          return s;
        }),
      );
    }
    const o = openChart(p.cv);
    if (o) draw(o, c);
  });
}

/* ---------- 時間 ---------- */
function paint(dt: number): void {
  const b = scene.built;
  if (!rig || !b) return;
  for (const [k, t] of Object.entries(b.texts())) rig.text(k, t);
  rig.update({
    n: b.volts(),
    I: {},
    q: b.moved(),
    gain: scene.gain,
    vmax: b.vmax,
    dt,
    down: { go: demos.ops.down },
    lit: scene.lit,
    off: scene.off,
    turn: scene.turn,
  });
  const g = fitContext(cv, width, scene.h, pixelRatio(2));
  if (!g) return;
  g.clearRect(0, 0, width, scene.h);
  scene.over?.(g, rig.view, width);
  /* 立体がないときは、立体の上に重ねる線を消し、下の図だけを残す */
  if (rig.failed) g.clearRect(0, 0, width, scene.top);
}
const loop = frameLoop(
  (sec) => {
    const dt = playing ? sec : 0;
    /* 分解の動きに一時停止はない */
    if (scene === opened) scene.step(sec);
    else if (dt) scene.step(dt);
    /* 一時停止中に変えた設定も、針と明るさへ反映する */
    scene.pose(sec);
    paint(dt);
    plot();
  },
  { maxDt: 0.05, noNegative: true },
);
/** 図もグラフも画面の外にある間は止める */
const seen = new Set<Element>();
const watch = new IntersectionObserver((es) => {
  for (const e of es) {
    if (e.isIntersecting) seen.add(e.target);
    else seen.delete(e.target);
  }
  if (seen.size) loop.resume();
  else loop.cancel();
});
watch.observe(fig);
watch.observe($('#rst-two'));
new ResizeObserver(() => {
  if (fig.clientWidth !== width) place();
}).observe(fig);

const pp = $<HTMLButtonElement>('#rst-pp');
function play(on: boolean): void {
  playing = on;
  pp.classList.toggle('on', on);
  pp.title = on ? '一時停止' : '再生';
  pp.setAttribute('aria-label', pp.title);
}
pp.addEventListener('click', () => play(!playing));

/* ---------- 図の下 ---------- */
const act = $<HTMLButtonElement>('#rst-act'),
  sndB = $<HTMLButtonElement>('#rst-snd'),
  noteEl = $('#rst-note'),
  rate = $('#rst-rate'),
  tp = $('#rst-tp');
/** 分解した形へ向かっているか */
let apart = false;
/** 結果の 1 文と、注意する値か */
function result(): [text: string, bad: boolean] {
  if (mode === 'in')
    return [
      `消費電力 ${inside.p.toFixed(3)} W（定格 ${RATED} W の ${Math.round((inside.p / RATED) * 100)} %）`,
      inside.hot,
    ];
  switch (demo()) {
    case 'divide':
      return demos.v > 3.3
        ? ['入力の電圧がマイコンの電源電圧 3.3 V を超過', true]
        : ['入力の電圧はマイコンの電源電圧 3.3 V 以下', false];
    case 'led':
      return [`抵抗器にかかる電圧 ${voltText(5 - demos.v)}・LED にかかる電圧 ${voltText(demos.v)}`, false];
    default:
      return ['', false];
  }
}
/** 図の下の文とボタンを、今の場面と設定に合わせる */
function label(): void {
  const [text, bad] = result();
  setText(noteEl, text);
  noteEl.classList.toggle('rst-bad', bad);
  noteEl.hidden = !text;
  setText(rate, scene.rate);
  rate.hidden = !scene.rate;
  /* 動きを減らす設定では、電流の変わらない場面でも粒を動かせるようにする */
  pp.hidden = mode === 'ki' || !(scene.live || RM.matches);
  act.hidden = mode !== 'ki' && demo() !== 'pull';
  setText(act, mode === 'ki' ? (apart ? '元に戻す' : '分解') : demos.ops.down ? 'ボタンを離す' : 'ボタンを押す');
  sndB.hidden = demo() !== 'volume';
  setText(sndB, snd.on ? '音を停止' : '音を再生');
  tp.hidden = [pp, noteEl, rate, act, sndB].every((el) => el.hidden);
}
/* 開いた後に動きを減らす設定を変えても、開いた直後と同じ扱いにする */
RM.addEventListener('change', () => {
  play(!RM.matches);
  if (!playing) inside.settle();
  label();
});
/** 回路例のボタンを押すか離す */
function press(): void {
  demos.ops.down = !demos.ops.down;
  play(true);
  label();
}
act.addEventListener('click', () => {
  if (mode === 'ki') steps.set('open', apart ? 0 : 100);
  else press();
});

/* ---------- 試聴 ---------- */
const sndMsg = $('#rst-snd-msg');
function hush(): void {
  snd.stop();
  label();
}
sndB.addEventListener('click', () => {
  if (snd.on) hush();
  else {
    setText(sndMsg, snd.start(demos.ops.vol) ? '' : '音を出せませんでした。');
    label();
  }
});
autoPause(snd, { pause: hush, hidden: () => undefined });

/* ---------- 入力欄 ---------- */
const params = new ParamGroup<keyof typeof SET>(Object.values(SET), (v) => {
  Object.assign(inside, { e: v.e, r: v.r });
  Object.assign(demos.ops, { led: v.led, r1: v.r1, r2: v.r2, rs: v.rs, vol: v.vol / 100, temp: v.temp });
  if (!ready) return;
  if (snd.on) snd.level(demos.ops.vol);
  if (!playing && mode === 'in') inside.settle();
  label();
  place();
});
/** 分解の程度。見ている途中の姿なので、保存せず、変更した設定にも数えない（既定値を今の値にそろえる） */
const steps = new ParamGroup<'open'>(
  [OPEN],
  (v) => {
    opened.aim(v.open / 100);
    apart = v.open > 0;
    if (!ready) return;
    steps.update('open', { v: v.open });
    label();
  },
  null,
  { save: false },
);
choice<'1' | '0'>('has', (v) => {
  demos.ops.has = v === '1';
  if (ready) place();
});
choice<'1' | '2' | '3'>('n', (v) => {
  demos.ops.n = +v;
  if (ready) place();
});

/* ---------- 場面の切り替え ---------- */
const demoMenu = new PickMenu<DemoId>($('#rst-demo'), (v) => example(v)),
  realMenu = new PickMenu<RealKind>($('#rst-real'), (v) => look(v)),
  tabs = new Choice<Mode>($('#rst-scene'), (v) => {
    if (v === 'in') show('in', inside);
    else if (v === 'ci') example(demos.id);
    else look(opened.kind.id);
  });
/** 場面に合わせて、行・凡例・グラフ・ボタンを出す */
function rows(): void {
  const id = demo(),
    shown = id ? DEMO_ROWS[id] : mode === 'in' ? IN_ROWS : ['open'];
  for (const k of ROWS) $(`#p-${k}`).hidden = !shown.includes(k);
  $('#rst-demo').hidden = mode !== 'ci';
  $('#rst-real').hidden = mode !== 'ki';
  for (const el of $$('#rst-lg [data-in]')) el.hidden = mode !== 'in';
  const top = scene.built?.vmax ?? 5,
    signed = id === 'volume',
    n = scene.charts().length;
  setText($('#rst-v0'), signed ? `−${top} V` : '0 V');
  setText($('#rst-v1'), `${signed ? '+' : ''}${top} V`);
  $('.rst-v').classList.toggle('rst-up', !signed);
  $('#rst-two').hidden = !n;
  $('#rst-two').classList.toggle('one', n === 1);
  label();
  mark();
}
/** 初めの値なら保存から消し、違えば保存する */
const keep = (k: string, v: string, first: string): void => (v === first ? forget(k) : store(k, v));
function show(m: Mode, s: Scene): void {
  mode = m;
  scene = s;
  grab = null;
  snd.stop();
  setText(sndMsg, '');
  tabs.set(m);
  keep('scene', m, 'in');
  keep('demo', demos.id, DEMOS[0].id);
  keep('real', opened.kind.id, REALS[0].id);
  place();
  rig?.view.home();
  play(!RM.matches);
  rows();
}
function example(id: DemoId): void {
  demos.use(id);
  demoMenu.set(id);
  setText(demoMenu.btn, DEMOS.find((d) => d.id === id)?.name ?? '');
  show('ci', demos);
}
/** 種類 v を、閉じた形から見る */
function look(v: RealKind): void {
  opened.kind = REALS.find((r) => r.id === v) ?? REALS[0];
  steps.set('open', 0);
  opened.aim(0, true);
  realMenu.set(v);
  setText(realMenu.btn, opened.kind.name);
  show('ki', opened);
}

const first = {
  scene: storedOneOf('scene', ['in', 'ci', 'ki'] as const),
  demo: storedOneOf(
    'demo',
    DEMOS.map((d) => d.id),
  ),
  real: storedOneOf(
    'real',
    REALS.map((r) => r.id),
  ),
};
inside.settle();
if (first.demo) demos.id = first.demo;
if (first.real) opened.kind = REALS.find((r) => r.id === first.real) ?? REALS[0];
if (first.scene === 'ci') example(demos.id);
else if (first.scene === 'ki') look(opened.kind.id);
else show('in', inside);
ready = true;
