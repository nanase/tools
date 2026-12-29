/** カーブと緩和曲線のページのエントリポイント: 条件 → 2 台の走りの記録（drive.ts）→ 時刻ごとに映像・グラフ・上から見た図を描く */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { initTips } from '@lib/ui/bubble';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { FASTEST, FRAME, type Pace, type Pair, pair, type Run } from './drive';
import { Film } from './film';
import { graph, type Kind, LEFT, type Plot, RIGHT } from './graph';
import { mountHow } from './how';
import type { CourseId, ShapeId } from './line';
import { EXAMPLES, HAND, L, MU, nameOf, OWN, R, type RoadId, type Setup, V, VOL } from './params';
import { plan } from './plan';
import { Player } from './player';
import { Sound } from './sound';
import { Stage } from './stage';

initToolPage();
initTips();
mountHow($('#rdc-how'));

const CARS = [0, 1] as const;
const canvas = $<HTMLCanvasElement>('#rdc-gl');
const chart = $<HTMLCanvasElement>('#rdc-graph');
const map = $<HTMLCanvasElement>('#rdc-plan');
const shapes = CARS.map((i) => $<HTMLSelectElement>(`#rdc-s${i}`));

/* ---------- 条件 ---------- */
const val = { v: V.v, r: R.v, l: L.v, hand: HAND.v };
let trip: Pair = { runs: [], t0: 0, t1: 1 };
let asked = false;
/** 条件を変えた。続けて変わった分をまとめて、1 回だけ計算する */
function change(): void {
  if (asked) return;
  asked = true;
  queueMicrotask(() => {
    asked = false;
    calc();
  });
}
const road = new Choice<RoadId>($('#rdc-road'), change);
const pace = new Choice<Pace>($('#rdc-pace'), change);
const course = new Choice<CourseId>($('#rdc-course'), change);
const nums = new ParamGroup<'v' | 'r' | 'l' | 'hand'>(
  [V, R, L, HAND],
  (v) => {
    Object.assign(val, v);
    change();
  },
  null,
  { save: false },
);
for (const s of shapes) s.addEventListener('change', change);
const setup = (): Setup => ({
  v: Math.round(val.v),
  r: val.r,
  l: val.l,
  road: road.value,
  course: course.value,
  pace: pace.value,
  a: shapes[0].value as ShapeId,
  b: shapes[1].value as ShapeId,
});
const example = $<HTMLSelectElement>('#rdc-eg');
example.addEventListener('change', () => {
  const e = EXAMPLES[Number(example.value)];
  if (!e) return;
  shapes[0].value = e.a;
  shapes[1].value = e.b;
  road.choose(e.road);
  pace.choose(e.pace);
  course.choose(e.course);
  for (const k of ['v', 'r', 'l'] as const) nums.set(k, e[k]);
  nums.set('hand', HAND.v);
  change();
});

/* ---------- 音 ---------- */
const sound = new Sound(VOL.v);
const ears = CARS.map((i) => $<HTMLButtonElement>(`#rdc-m${i}`));
/** 車ごとの消音のボタン。音を入れている間だけ出す */
function showEars(): void {
  ears.forEach((b, i) => {
    b.hidden = !sound.on;
    b.classList.toggle('rdc-wait', !sound.ready);
    b.setAttribute('aria-pressed', String(!sound.mute[i]));
    b.title = `${'左右'[i]}からの音（${nameOf(shapes[i].value as ShapeId)}）`;
    b.setAttribute('aria-label', b.title);
  });
}
sound.onReady = showEars;
new Toggle($('#rdc-snd'), {
  onChange: (on) => {
    sound.set(on);
    showEars();
  },
});
ears.forEach((b, i) => {
  b.addEventListener('click', () => {
    sound.toggle(i);
    showEars();
  });
});
new ParamGroup<'vol'>([VOL], (v) => sound.vol(v.vol), null, { save: false });

/* ---------- 走り ---------- */
/** 流し始める時刻 [s]。カーブの少し手前か、そこで減速するときはブレーキの少し前 */
const startOf = (runs: readonly Run[]): number =>
  Math.min(
    -2.2,
    ...runs.map((r) => {
      const i = r.shots.findIndex((s) => s.brake > 0);
      return i < 0 ? 0 : i * FRAME - r.lead - 0.6;
    }),
  );

function calc(): void {
  const c = setup(),
    shape = [c.a, c.b],
    same = (e: Setup): boolean => (Object.keys(c) as (keyof Setup)[]).every((k) => e[k] === c[k]);
  example.value = String(val.hand === HAND.v ? EXAMPLES.findIndex(same) : OWN);
  trip = pair(
    shape.map((s) => ({ shape: s, course: c.course, r: c.r, l: c.l })),
    { v: c.v / 3.6, mu: MU[c.road], pace: c.pace, hand: val.hand },
  );
  const { runs, t0, t1 } = trip;
  film.load(runs);
  runs.forEach((r, i) => {
    /* 狭い所では、語の切れ目で折り返す */
    const name = nameOf(shape[i]).replace(/で|線(?=[つだ])/g, '$&\u200b');
    setText($('b', $(`#rdc-p${i}`)), name);
    setText(`#rdc-n${i}`, name);
    table(r, i, c);
  });
  const most = Math.max(...runs.map((r) => r.jerk));
  runs.forEach((r, i) => {
    $(`#rdc-j${i}`).parentElement?.style.setProperty('--w', `${(r.jerk / most) * 100}%`);
  });
  for (const e of document.querySelectorAll<HTMLElement>('.rdc-tight')) e.hidden = !shape.includes('tight');
  setText('#rdc-cut', shortened(runs, c.l));
  showEars();
  sound.load({ runs, mu: MU[c.road], wet: c.road === 'wet', t1 });
  /* 動きを減らす設定では、曲がり始めたところの 1 コマを見せる */
  const from = startOf(runs);
  player.clock.load(t0, t1, from, RM.matches ? 1.2 : from);
  player.touch();
}
/** 緩和曲線が、選んだ長さより短くなったときの断り */
function shortened(runs: readonly Run[], l: number): string {
  const cut = runs.filter(({ line }) => ['spiral', 'tight'].includes(line.spec.shape) && line.segs[0].len < l - 0.01);
  if (!cut.length) return '';
  return `カーブの長さに合わせて、緩和曲線を ${Math.floor(Math.min(...cut.map((r) => r.line.segs[0].len)))} m に短くしています。`;
}
/** 比較の表の、i 台目の列 */
function table(r: Run, i: number, c: Setup): void {
  const put = (id: string, value: string): void => setText(`#rdc-${id}${i}`, value),
    slow = c.v > r.top,
    brake = $(`#rdc-b${i}`);
  put('j', r.jerk.toFixed(2));
  put('g', r.g.toFixed(2));
  put('q', r.rate.toFixed(0));
  put('t', r.top >= FASTEST ? `${FASTEST} 以上` : String(r.top));
  put('b', !slow ? '不要' : c.pace === 'slow' ? `手前で ${Math.round(r.enter)} km/h まで減速` : '必要');
  brake.classList.toggle('rdc-ng', slow);
}

/* ---------- 1 コマ ---------- */
function draw(t: number): void {
  const css = cssVars(),
    c = setup(),
    p: Plot = {
      ...trip,
      t,
      cols: [css('--rdc-a'), css('--rdc-b')],
      kind: kind.value,
      mu: MU[c.road],
    };
  film.draw({ runs: trip.runs, t, kmh: c.v, wet: c.road === 'wet' }, css);
  graph(chart, p, css);
  plan(map, p, css);
}
const kind = new Choice<Kind>($('#rdc-kind'), (k) => {
  $('#rdc-ideal').hidden = k === 'off';
  player.touch();
});
const player = new Player(sound, draw);
const touch = (): void => player.touch();
const film = new Film(canvas, touch);
player.scrub(chart, LEFT, RIGHT);
new Choice($('#rdc-rate'), (v) => {
  player.clock.rate = Number(v);
});
calc();

/* ---------- 図の準備 ---------- */
onThemeChange(touch);
const fig = $('#rdc-fig');
const size = new ResizeObserver(touch);
for (const e of [fig, chart, map]) size.observe(e);

/** 図のどれかが画面にあり、ページが隠れていない間だけ動かす */
const shown = new Map<Element, boolean>();
const run = (): void => player.run(!document.hidden && [...shown.values()].some(Boolean));
const watch = new IntersectionObserver((es) => {
  for (const e of es) shown.set(e.target, e.isIntersecting);
  run();
});
document.addEventListener('visibilitychange', run);

const loss = watchGLLoss(
  canvas,
  { msg: $('#rdc-msg'), view: fig, busy: $('#rdc-busy') },
  { kept: () => false, stop: () => film.show(null) },
);
async function prepare(): Promise<void> {
  try {
    const s = new Stage(canvas);
    await s.prepare();
    if (!loss.lost) film.show(s, trip.runs);
    $('#rdc-busy').hidden = true;
  } catch (e) {
    loss.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、映像を表示できません。'
        : '映像を準備できませんでした。',
    );
  }
  player.clock.ready = true;
  touch();
  for (const e of [fig, chart, map]) watch.observe(e);
}
void prepare();
