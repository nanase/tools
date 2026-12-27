/** 信号つき交差点のページのエントリポイント。車線・信号・交通量と、場面の進行・立体図・集計をつなぐ */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { commaJa } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { SceneGL } from '@lib/street/scene-gl';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedBoolean } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { drawHistory } from './history';
import { Labels } from './labels';
import { lanesSvg } from './lanes';
import {
  AXIS_NAMES,
  CAR_KEYS,
  FLOW_DEFS,
  flowOf,
  type PKey,
  TIME_DEFS,
  TIME_KEYS,
  type TimeKey,
  timingOf,
  WALK_DEF,
} from './params';
import { axisOf, type Bay, bayOf, demandOf, type ExampleId, exampleOf, PRESETS } from './presets';
import { type Cross, type Layout, Road } from './road';
import { Scenario, type Setup, type Stats, waiting } from './scenario';
import { Plan } from './signal';
import { Timeline } from './timeline';
import { DT } from './traffic';
import { View } from './view';

initToolPage();

const WORK_MS = 9;
/** 1 コマで進める時間の上限 [s]。遅い環境では、遅れを取り戻さずにゆっくり流す */
const FRAME_S = 0.1;
const REPORT_MS = 250;

/* ---------- 条件 ---------- */
let values = {} as Record<PKey, number>,
  base: Setup | null = null,
  dirty = true;

const params = new ParamGroup<PKey>([...TIME_DEFS, WALK_DEF, ...FLOW_DEFS], (v, k) => {
  const old = values;
  values = v;
  if (!k || old[k] === v[k]) return;
  if ((TIME_KEYS as readonly string[]).includes(k)) retime();
  else scenario.setFlow(flowOf(v));
  sync();
});
const through = [0, 1].map((a) => choice(`through${a}`, () => reshape())),
  bays = [0, 1].map((a) => choice<Bay>(`bay${a}`, () => reshape())),
  cross = choice<Cross>('cross', () => reshape());

const layout = (): Layout => ({
  axes: [axisOf(Number(through[0].value), bays[0].value), axisOf(Number(through[1].value), bays[1].value)],
  cross: cross.value,
});
const setup = (): Setup => ({ layout: layout(), timing: timingOf(values) });
let road = new Road(layout());

/** 車線か横断歩道が変わった */
function reshape(): void {
  road = new Road(layout());
  scenario.build(setup(), flowOf(values), base);
  sync();
}

/** 信号の長さが変わった */
function retime(): void {
  scenario.setTiming(timingOf(values));
}

const examples = new Choice<ExampleId>($('#sig-ex'), (id) => {
  const d = demandOf(id, layout());
  CAR_KEYS.forEach((k, i) => {
    params.set(k, d.cars[i], { silent: true });
  });
  params.set('right', d.right, { silent: true });
  params.set('walkers', d.walkers, { silent: true });
  values = params.values();
  scenario.build(setup(), flowOf(values), base);
  sync();
});

/** スクランブルの例を選んだときに、歩行者を増やしたか */
let crowded = storedBoolean('crowded') ?? false;
function setCrowded(on: boolean): void {
  crowded = on;
  if (on) store('crowded', true);
  else forget('crowded');
}
const menu = new PickMenu($('#sig-pre'), (id) => {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) return;
  const was = exampleOf(
    { cars: CAR_KEYS.map((k) => values[k]), right: values.right, walkers: values.walkers },
    layout(),
  );
  p.layout.axes.forEach((a, i) => {
    through[i].choose(String(a.through));
    bays[i].choose(bayOf(a));
  });
  cross.choose(p.layout.cross);
  const t = p.timing,
    set: Record<TimeKey, number> = {
      green0: t.green[0],
      green1: t.green[1],
      arrow0: t.arrow[0],
      arrow1: t.arrow[1],
      yellow: t.yellow,
      allRed: t.allRed,
      walk: t.walk,
    };
  for (const k of TIME_KEYS) params.set(k, set[k], { silent: true });
  /* 交通量の例を選んでいれば、新しい車線の数に合わせる。スクランブルでは人を増やし、ほかの例へ移ると戻す */
  let next = was;
  if (p.id === 'scramble') {
    if (was === 'normal') {
      next = 'walkers';
      setCrowded(true);
    }
  } else {
    if (crowded && was === 'walkers') next = 'normal';
    setCrowded(false);
  }
  if (next) {
    const d = demandOf(next, p.layout);
    CAR_KEYS.forEach((k, i) => {
      params.set(k, d.cars[i], { silent: true });
    });
    params.set('right', d.right, { silent: true });
    params.set('walkers', d.walkers, { silent: true });
  }
  values = params.values();
  reshape();
});

/** 今の条件に当てはまる交差点の例 */
const presetOf = (): string => {
  const s = JSON.stringify(setup());
  return PRESETS.find((p) => JSON.stringify({ layout: p.layout, timing: p.timing }) === s)?.id ?? '';
};

/** 例・メニュー・図・使えない行を、今の条件に合わせる */
function sync(): void {
  const l = layout(),
    id = presetOf(),
    plan = new Plan(road, timingOf(values)),
    longer: string[] = [];
  examples.set(
    exampleOf({ cars: CAR_KEYS.map((k) => values[k]), right: values.right, walkers: values.walkers }, l) ??
      ('' as ExampleId),
  );
  menu.set(id);
  menu.btn.textContent = `交差点：${PRESETS.find((p) => p.id === id)?.name ?? '自分で設定'}`;
  for (const a of [0, 1] as const) {
    params.setOff(`arrow${a}`, !l.axes[a].right, '右折レーンなし');
    const short = plan.green[a] > values[`green${a}`];
    if (short) longer.push(`${AXIS_NAMES[a]} ${Math.round(plan.green[a])} 秒`);
    const fig = $(`#sig-l${a}`),
      { svg, label } = lanesSvg(road, a);
    setText(`#sig-n${a}`, label);
    fig.innerHTML = svg;
    fig.setAttribute('aria-label', `左から順に${label}`);
  }
  params.setOff('walk', l.cross !== 'scramble', 'スクランブル用');
  params.setOff('walkers', l.cross === 'none', '横断歩道なし');
  if (l.cross === 'scramble' && plan.walk > values.walk) longer.push(`歩行者 ${Math.round(plan.walk)} 秒`);
  setText('#sig-min', longer.length ? `歩行者が渡りきれる青に延長：${longer.join('・')}` : '');
  timeline.set(plan, road);
  dirty = true;
}

const timeline = new Timeline($('#sig-tl'), (k, v) => {
  params.set(k, v);
});

/* ---------- 進行 ---------- */
let view: View | null = null,
  labels: Labels | null = null,
  shown = true,
  acc = 0,
  reportAt = 0;
values = params.values();
const speed = new Choice($('#sig-rate'));
const scenario = new Scenario(setup(), flowOf(values));
scenario.build(setup(), flowOf(values), null);

const play = new Toggle($('#sig-play'), {
  onChange: () => {
    dirty = true;
  },
});
play.set(!RM.matches);

new Toggle($('#sig-cmp'), {
  onChange: (on) => {
    base = on ? setup() : null;
    $('#sig-kb').hidden = !on;
    if (on) scenario.build(setup(), flowOf(values), base);
    else scenario.drop();
    dirty = true;
  },
});

const LAMP_TEXT = { G: '青', Y: '黄', R: '赤' } as const;
function showSignal(): void {
  const { plan, clock } = scenario.traffic;
  for (const a of [0, 1]) {
    const { main, arrow } = plan.head(a, clock),
      box = $(`#sig-s${a}`),
      key = `${main}${arrow}`;
    if (box.dataset.k !== key) {
      box.dataset.k = key;
      $('i', box).className = `sig-dot sig-dot-${arrow ? 'A' : main}`;
      setText($('b', box), arrow ? '右折矢印' : LAMP_TEXT[main]);
    }
    setText($('em', box), String(Math.max(1, Math.ceil(plan.left(a, clock)))));
  }
}

const loop = frameLoop(
  (dt, now) => {
    const done = scenario.work(WORK_MS);
    if (done) dirty = true;
    if (done === 'scene') {
      acc = 0;
      /* 暖機の間に変えた信号に合わせる */
      view?.setRoad(scenario.traffic.road);
    }
    if (view) busy.hidden = !scenario.busy;
    if (!scenario.ready) return;
    if (play.on) {
      acc += dt * Number(speed.value);
      for (; acc >= DT; acc -= DT) scenario.step();
    }
    if (!play.on && !dirty) return;
    if (shown && view) {
      view.draw(scenario.traffic, acc / DT);
      labels?.update(scenario.traffic);
    }
    showSignal();
    timeline.at(scenario.traffic.clock);
    if (now >= reportAt || dirty) {
      reportAt = now + REPORT_MS;
      report();
    }
    dirty = false;
  },
  { maxDt: FRAME_S },
);

/* ---------- 集計 ---------- */
const hist = $<HTMLCanvasElement>('#sig-hist');
const STATS = ['passed', 'halt', 'right', 'walk'] as const satisfies readonly (keyof Stats)[];

function report(): void {
  const { traffic, base: was } = scenario,
    now = scenario.stats('traffic'),
    then = scenario.stats('base'),
    text = (s: Stats | null, k: (typeof STATS)[number]): string => {
      if (!s) return '…';
      const v = s[k];
      return v === null ? '—' : commaJa(Math.round(v));
    };
  for (const k of STATS) {
    setText(`#sig-${k}`, text(now, k));
    setText(`#sig-${k}-0`, was ? `変更前 ${text(then, k)}` : '');
  }
  setText('#sig-queue', String(waiting(traffic)));
  setText('#sig-queue-0', was ? `変更前 ${waiting(was)}` : '');
  const span = `信号 ${scenario.rounds} 周の値`;
  setText(
    '#sig-span',
    base && JSON.stringify(base) === JSON.stringify(setup())
      ? '信号か車線を変えると変更前と比べられます。'
      : scenario.early
        ? `変更した後の${span}を先に計算`
        : `直近の${span}`,
  );
  drawHistory(hist, scenario);
}
new ResizeObserver(() => {
  dirty = true;
}).observe(hist);

/* ---------- 立体図 ---------- */
const fig = $('#sig-fig'),
  canvas = $<HTMLCanvasElement>('#sig-cv'),
  busy = $('#sig-busy'),
  gl = watchGLLoss(
    canvas,
    { msg: $('#sig-msg'), view: fig, busy },
    {
      kept: () => false,
      stop: () => {
        view = null;
      },
    },
  );

async function openView(): Promise<void> {
  const sceneGL = new SceneGL(canvas);
  await sceneGL.prepare();
  if (gl.lost) return;
  const v = new View(canvas, sceneGL, () => {
    dirty = true;
  });
  view = v;
  labels = new Labels(v, fig, $$('.sig-arm', fig), () =>
    $$('#sig-ex,#sig-ops,#sig-pre .pk-b,#sig-sg,#sig-view,#sig-fs,#sig-stage .fs-pop'),
  );
  const act: Readonly<Record<string, () => void>> = {
    in: () => v.zoom(0.85),
    out: () => v.zoom(1 / 0.85),
    home: () => v.home(),
    top: () => v.top(),
  };
  for (const b of $$('#sig-view button')) b.addEventListener('click', act[b.dataset.v ?? '']);
  if (scenario.ready) v.setRoad(scenario.traffic.road);
}

sync();
loop.start();
openView().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'));

onThemeChange(() => {
  view?.recolor();
  dirty = true;
});
new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
  dirty = true;
}).observe(fig);

initFullscreen({
  root: $('#sig-stage'),
  btn: $<HTMLButtonElement>('#sig-fs'),
  move: () => ['#sig-rate', '#sig-play'].map((s): [HTMLElement, HTMLElement] => [$(s), $('#sig-ops')]),
  pop: () => [
    $('#sig-tl'),
    [...TIME_DEFS, WALK_DEF].map((d) => $(`#p-${d.k}`)),
    ['through0', 'bay0', 'through1', 'bay1', 'cross'].map((k) => $(`#p-${k}`)),
  ],
  popTitle: '信号と車線',
  change: () => timeline.redraw(),
});
