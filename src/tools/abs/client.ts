/** ABS のページのエントリポイント: 条件 → 2 台の走りの記録（record.ts）→ 時刻ごとに試験コース・ブレーキの中・グラフを描く */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { WHEEL_R } from '@lib/street/car-mesh';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { latestWorker } from '@lib/ui/latest-worker';
import { ParamGroup } from '@lib/ui/param';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { NOSE } from './car';
import { EDGE, HOME } from './course';
import { inside } from './inside';
import { lens } from './lens';
import { EXAMPLES, OWN, V0, type Way } from './params';
import { Player } from './player';
import { curve, SpeedChart } from './plots';
import { at } from './record';
import { pressureTop, ROADS, type RoadId } from './road';
import { type Pose, Stage, strikeAt } from './stage';
import { type Job, ride, type Trip } from './trip';
import { QUIT } from './wheel';

initToolPage();

/** ペダルを踏み切るまで [s] */
const PUSH = 0.12;
/** 当たった瞬間のマークを出している長さ [s] */
const FLASH = 0.16;
/** 摩擦の曲線に残す跡の、記録の数 */
const TRAIL = 40;
const CARS = [0, 1] as const;

const fig = $('#ab-fig');
const road3d = $<HTMLCanvasElement>('#ab-cv');
const brake = $<HTMLCanvasElement>('#ab-in');
const chart = new SpeedChart($('#ab-sp'));
const tags = CARS.map((i) => $(`#ab-tag${i}`));
const crash = CARS.map((i) => $(`#ab-hit${i}`));
const flash = CARS.map((i) => $(`#ab-boom${i}`));
const wheels = CARS.map((i) => $<HTMLCanvasElement>(`#ab-wh${i}`));

const isDark = (): boolean => cssVars()('--ab-dark') === '1';

/* ---------- 走り ---------- */
let v0 = V0.v / 3.6;
let trip: Trip | null = null;
/** 線の色だけを塗り直す */
let repaint = true;
let stage: Stage | null = null;
/** 図が画面にあるか */
let seen = true;

const endOf = (tr: Trip): number => Math.max(...tr.runs.map((r) => r.time));
/** 速さのグラフの線を、いまの配色で用意する */
function plot(tr: Trip): void {
  const css = cssVars();
  chart.set(
    tr.runs.map(({ abs, shots }) => ({
      shots,
      col: css(abs ? '--ab-on' : '--ab-off'),
      name: abs ? 'ABS あり' : 'ABS なし',
    })),
    endOf(tr),
    tr.v0,
  );
}
/** 計算の終わった走りに替えて、初めから見せる */
function show(tr: Trip): void {
  const { road, gate, runs } = tr,
    end = endOf(tr);
  trip = tr;
  repaint = true;
  play.load(end);
  plot(tr);
  const [a, b] = runs.map((r) => r.hit?.t ?? null),
    /* 2 台とも当たってマークが近いときは、1 つにまとめて書く */
    both = a !== null && b !== null && Math.abs(a - b) / end < 0.2,
    far = Math.max(...runs.map((r) => r.dist));
  runs.forEach(({ hit, dist, halt, count, abs }, i) => {
    const tick = $(`#ab-tick${i}`),
      row = $(`#ab-res${i}`),
      kmh = hit ? (hit.v * 3.6).toFixed(0) : '',
      pace = `1 秒に約 ${Math.round(count / halt)} 回緩め`,
      did = !abs ? '' : gate === null || hit ? `・${pace}る` : `・${pace}て障害物を回避`;
    tick.hidden = !hit;
    tick.style.left = `${((hit?.t ?? 0) / end) * 100}%`;
    tick.textContent = both ? (i ? '' : '2 台が衝突') : `ABS ${abs ? 'あり' : 'なし'}が衝突`;
    setText($('b', crash[i]), kmh);
    setText($('b span', row), dist.toFixed(1));
    row.style.setProperty('--w', `${(dist / far) * 100}%`);
    setText($('em', row), `${halt.toFixed(1)} 秒で停止${did}${hit ? `・障害物に ${kmh} km/h で衝突` : ''}`);
  });
  setText('#ab-note', road === 'gravel' ? '砂利では滑りが大きいほど摩擦が増えます。' : '');
  stage?.set(tr);
}
const calc = latestWorker<Trip>({
  spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  onReply: got,
  onFail: ask,
});
/** いまの条件の走りを計算する。終わるまでは、前の走りを見せておく */
function ask(): void {
  calc.request<Job>(
    () => ({ road: roads.value, way: way.value, v0 }),
    (job) => got(ride(job)),
  );
}
function got(tr: Trip): void {
  if (calc.settle()) ask();
  show(tr);
}

/** 時刻 t の 2 台の姿。ブレーキを掛ける前は、一定の速さで走ってくる */
const posesOf = ({ runs, v0 }: Trip, t: number): Pose[] =>
  runs.map(({ shots }) => {
    const { a, b, f, i } = at(shots, t),
      mid = (k: 'x' | 'y' | 'yaw' | 'v' | 'ang' | 'angR' | 's' | 'mu' | 'steer'): number => a[k] + (b[k] - a[k]) * f,
      ahead = Math.min(0, t) * v0;
    return {
      x: mid('x') + ahead,
      y: mid('y'),
      yaw: mid('yaw'),
      v: mid('v'),
      ang: mid('ang') + ahead / WHEEL_R,
      angR: mid('angR') + ahead / WHEEL_R,
      s: mid('s'),
      mu: t < 0 ? 0 : mid('mu'),
      steer: mid('steer'),
      p: a.p,
      i,
    };
  });

/* ---------- 試験コース ---------- */
/** 10 m ごとの目盛り。0 m はブレーキを踏む所 */
const marks = Array.from({ length: 128 }, (_, i) => {
  const e = document.createElement('span');
  e.className = 'ab-m';
  e.textContent = i ? `${i * 10} m` : 'ブレーキ';
  e.hidden = true;
  fig.append(e);
  return e;
});
/** 図の中の点へ、ラベルを動かす。図の端や、上の操作に重なる所では隠す */
function pin(el: HTMLElement, p: { x: number; y: number } | null, shift: string): void {
  const ok = !!p && !!stage && p.x > 4 && p.x < stage.w - 10 && p.y > 52 && p.y < stage.h - 4;
  if (el.hidden === ok) el.hidden = !ok;
  if (ok) el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(${shift})`;
}
/** ラベルが左右の端で切れないよう、横の位置を抑える */
const within = (p: { x: number; y: number } | null, lo: number, hi: number): typeof p =>
  p && { x: clamp(p.x, lo, hi), y: p.y };
function drawStage(s: Stage, tr: Trip, now: readonly Pose[], t: number): void {
  const dark = isDark();
  if (repaint) s.repaint(ROADS[tr.road], dark);
  repaint = false;
  s.draw(tr, now, t, dark);
  const near = s.project([now[0].x + 1.4, EDGE + 1, 0]);
  /* 手前の車のラベルは道の外に置き、奥の車と障害物を隠さない */
  pin(tags[0], within(near, 74, s.w - 74), '-50%,2px');
  pin(
    tags[1],
    within(s.project([now[1].x, HOME[1] + now[1].y, 1.8]), 118, s.w - 34),
    `-80%,calc(-100% - ${s.w < 600 ? 12 : 22}px)`,
  );
  const mid = (now[0].x + now[1].x) / 2,
    tall = crash[0].hidden ? 38 : 64,
    /* 視点を引いて間が詰まるときは、1 つおきに出す */
    skip = s.far * (s.w < 600 ? 1.5 : 1) > 2.2 ? 2 : 1;
  marks.forEach((e, i) => {
    const x = i * 10,
      p = i % skip === 0 && x < mid + 60 * s.far && x > mid - 45 * s.far ? s.project([NOSE + x, EDGE + 0.2, 0]) : null,
      /* 右端で切れる所・摩擦の曲線の下・車のラベルに重なる所には出さない */
      over =
        p &&
        (p.x > s.w - 42 ||
          (s.w > 860 && p.x > s.w - 372 && p.y > s.h - 250) ||
          (near &&
            p.x > near.x - 118 &&
            p.x < near.x + 72 &&
            p.y > near.y - (s.far > 1.3 ? 36 : 5) &&
            p.y < near.y + tall));
    pin(e, over ? null : p, '0,-50%');
  });
}
/** 当たった瞬間のマーク。広がりながら消える */
function strike(tr: Trip, t: number): void {
  tr.runs.forEach(({ hit }, i) => {
    const age = hit ? (t - hit.t) / FLASH : -1,
      p = stage && tr.gate !== null && age >= 0 && age < 1 ? stage.project(strikeAt(tr.gate, i)) : null,
      el = flash[i];
    crash[i].hidden = age < 0;
    el.hidden = !p;
    if (!p) return;
    el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-50%) scale(${(0.6 + 0.4 * Math.sqrt(age)).toFixed(3)})`;
    el.style.opacity = (1 - age ** 3).toFixed(3);
  });
}

/* ---------- ブレーキの中 ---------- */
/** 試験コースと同じ記録の、選んだ 1 台を描く */
function drawBrake({ road: id, v0, runs }: Trip, now: readonly Pose[], t: number): void {
  const road = ROADS[id],
    n = Number(car.value),
    { abs, shots, halt, hit } = runs[n],
    { a, b, f } = at(shots, t),
    c = now[n],
    mid = (k: 'w' | 'p' | 'inlet' | 'outlet' | 'flowIn' | 'flowOut' | 'flowPump' | 'tank'): number =>
      a[k] + (b[k] - a[k]) * f,
    w = mid('w'),
    top = pressureTop(road);
  inside(brake, {
    t,
    abs,
    p: t < 0 ? 0 : Math.min(1, mid('p') / top),
    edge: road.peak / top,
    pedal: Math.max(0, Math.min(1, t / PUSH)),
    /* 弁の開きは 2 つの記録の間でつなぐので、段階も近いほうの記録に合わせる */
    phase: (f < 0.5 ? a : b).phase,
    working: abs && c.v > QUIT,
    inlet: mid('inlet'),
    outlet: mid('outlet'),
    flowIn: mid('flowIn'),
    flowOut: mid('flowOut'),
    flowPump: mid('flowPump'),
    tank: mid('tank'),
    ang: c.ang,
    x: c.x,
    v: c.v,
    w,
    slip: c.s,
    mu: c.mu,
    road,
    spin: (w / WHEEL_R) * play.rate,
    shots,
    halt,
    v0,
    hit: hit && t >= hit.t ? hit.v * 3.6 : null,
  });
}

/* ---------- 1 コマ ---------- */
function draw(t: number): void {
  if (!trip) return;
  const tr = trip,
    road = ROADS[tr.road],
    now = posesOf(tr, t);
  chart.draw(t);
  if (!seen) return;
  if (view.value === 'in') {
    drawBrake(tr, now, t);
    return;
  }
  if (stage) drawStage(stage, tr, now, t);
  strike(tr, t);
  const css = cssVars(),
    cols = [css('--ab-off'), css('--ab-on')];
  now.forEach((c, i) => {
    const going = c.v > 0.02;
    setText($('b', tags[i]), (c.v * 3.6).toFixed(0));
    lens(wheels[i], { ang: c.ang, x: c.x, slip: c.s, mu: c.mu, peak: road.peak, col: cols[i], road });
    setText(`#ab-slip${i}`, going ? `滑り ${(c.s * 100).toFixed(0)}` : '');
    setText(`#ab-unit${i}`, going ? '%' : '停止');
  });
  curve(
    $<HTMLCanvasElement>('#ab-mu'),
    road,
    now.flatMap((c, i) =>
      c.v > 0.02
        ? {
            s: c.s,
            mu: c.mu,
            col: cols[i],
            name: i ? 'あり' : 'なし',
            trail: t > 0 ? tr.runs[i].shots.slice(Math.max(0, c.i - TRAIL), c.i + 1).filter((s) => s.v > 0) : [],
          }
        : [],
    ),
  );
}
const play = new Player(draw);

/* ---------- 操作 ---------- */
const eg = $<HTMLSelectElement>('#ab-eg');
let asked = false;
/** 条件を変えた。続けて変わった分をまとめて、1 回だけ計算する */
function change(): void {
  const kmh = Math.round(v0 * 3.6);
  eg.value = String(EXAMPLES.findIndex((e) => e.road === roads.value && e.way === way.value && e.v === kmh));
  if (asked) return;
  asked = true;
  queueMicrotask(() => {
    asked = false;
    ask();
  });
}
const roads = new Choice<RoadId>($('#ab-road'), change);
const way = new Choice<Way>($('#ab-way'), change);
const setRate = (v: string): void => {
  play.rate = Number(v);
};
const rate = new Choice($('#ab-rate'), setRate);
setRate(rate.value);
const setView = (v: string): void => {
  const inner = v === 'in';
  for (const e of fig.querySelectorAll<HTMLElement>(':scope > :not(.ab-view)'))
    e.inert = e.matches('.ab-in,.ab-car') !== inner;
  play.touch();
};
const view = new Choice<'road' | 'in'>($('#ab-view'), setView);
setView(view.value);
const car = new Choice<'0' | '1'>($('#ab-car'), () => play.touch());
const speed = new ParamGroup<'v0'>([V0], (v) => {
  v0 = v.v0 / 3.6;
  change();
});
eg.addEventListener('change', () => {
  if (eg.value === OWN) return;
  const e = EXAMPLES[Number(eg.value)];
  roads.choose(e.road);
  way.choose(e.way);
  speed.set('v0', e.v);
  change();
});

change();

/* ---------- 図の準備 ---------- */
onThemeChange(() => {
  if (trip) plot(trip);
  repaint = true;
  play.touch();
});
const size = new ResizeObserver(() => play.touch());
for (const e of [fig, $('#ab-sp')]) size.observe(e);
const shown = new Map<Element, boolean>();
const low = $('#ab-low');
const watch = new IntersectionObserver((es) => {
  for (const e of es) shown.set(e.target, e.isIntersecting);
  const was = seen;
  seen = shown.get(fig) ?? true;
  if (seen && !was) play.touch();
  play.run(ready && [...shown.values()].some(Boolean));
});
/** 試験コースの準備が終わるまで、時刻を進めない */
let ready = false;
const loss = watchGLLoss(
  road3d,
  { msg: $('#ab-msg'), view: fig, busy: $('#ab-busy') },
  {
    kept: () => false,
    stop: () => {
      stage = null;
    },
  },
);
async function prepare(): Promise<void> {
  try {
    const s = new Stage(road3d, () => play.touch());
    await s.prepare();
    if (!loss.lost) stage = s;
    if (trip) s.set(trip);
    repaint = true;
    $('#ab-busy').hidden = true;
  } catch (e) {
    loss.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、試験コースを表示できません。'
        : '試験コースを準備できませんでした。',
    );
  }
  ready = true;
  watch.observe(fig);
  watch.observe(low);
}
void prepare();
