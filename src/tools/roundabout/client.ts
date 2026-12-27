/** ラウンドアバウトのページのエントリポイント。交通量・大きさ・「もしも」と、場面の進行・立体図・集計をつなぐ */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { commaJa } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { SceneGL } from '@lib/street/scene-gl';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedRecord } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import type { Rule } from './driving';
import { drawHistory } from './history';
import { Labels } from './labels';
import { CAR_KEYS, FLOW_DEFS, flowOf, type PKey, SIZE_DEF } from './params';
import { QUICK, Scenario, type Stats } from './scenario';
import { DT } from './traffic';
import { View } from './view';
import { type Demand, EXAMPLES, type ExampleId, exampleOf, raised, WHAT_IFS, whatIf } from './whatif';

initToolPage();

/** 1 コマで暖機に使う時間と、大きさの変更が落ち着いたとみなす間 [ms] */
const WORK_MS = 9;
const SETTLE_MS = 300;
/** 1 コマで進める時間の上限 [s]。遅い環境では、遅れを取り戻さずにゆっくり流す */
const FRAME_S = 0.1;
/** 集計と折れ線を書き直す間隔 [ms] */
const REPORT_MS = 250;
/** 「もしも」を始めてからこの間は、1 分あたりに直した値が定まらないので出さない [s] */
const EARLY_S = 15;

/* ---------- 条件 ---------- */
type Values = Record<PKey, number>;
let values = {} as Values,
  rule: Rule = 'none',
  /** 「もしも」のために交通量を増やしている間の、元の交通量 */
  kept: Demand | null = null,
  settle: ReturnType<typeof setTimeout> | undefined;

const demand = (): Demand => ({ cars: CAR_KEYS.map((k) => values[k]), walkers: values.walkers });
const scene = () => ({ size: values.size, flow: flowOf(values), rule });

const params = new ParamGroup<PKey>([SIZE_DEF, ...FLOW_DEFS], (v, k) => {
  const old = values;
  values = v;
  /* 保存した値を戻した直後にも項目ごとに呼ばれるが、値は変わっていない */
  if (!k || old[k] === v[k]) return;
  if (k === 'size') {
    scenario.build(scene(), QUICK);
    clearTimeout(settle);
    settle = setTimeout(() => scenario.build(scene()), SETTLE_MS);
    return;
  }
  scenario.setFlow(flowOf(v));
  /* 自分で変えた交通量は、「もしも」をやめても戻さない */
  if (k === 'walkers' || CAR_KEYS.some((c) => c === k)) kept = null;
  sync();
});
const examples = new Choice<ExampleId>($('#rab-ex'), (id) => {
  const { cars, walkers } = EXAMPLES[id];
  kept = null;
  setDemand({ cars: [...cars], walkers });
  scenario.build(scene());
  sync();
});

function setDemand(d: Demand): void {
  CAR_KEYS.forEach((k, i) => {
    params.set(k, d.cars[i], { silent: true });
  });
  params.set('walkers', d.walkers, { silent: true });
  values = params.values();
}

const menu = new PickMenu<Rule>($('#rab-if'), (next) => {
  if (next === rule) return;
  const base = kept ?? demand(),
    up = raised(base, whatIf(next)),
    fresh = rule !== 'none' || !!up;
  if (kept || up) setDemand(up ?? base);
  kept = up ? base : null;
  rule = next;
  if (fresh) scenario.build(scene());
  else {
    scenario.setRule(rule);
    showRoad();
  }
  sync();
});

/** 例・メニュー・メッセージを今の条件に合わせ、「もしも」を保存する */
function sync(): void {
  examples.set(exampleOf(demand()) ?? ('' as ExampleId));
  menu.set(rule, rule !== 'none');
  menu.btn.textContent = `もしも：${whatIf(rule).name}`;
  setText('#rab-raised', kept ? (whatIf(rule).need?.say ?? '') : '');
  if (rule === 'none') forget('if');
  else store('if', { rule, ...(kept && { cars: kept.cars, walkers: kept.walkers }) });
  dirty = true;
}

function restore(): void {
  const s = storedRecord('if');
  const found = WHAT_IFS.find((w) => w.rule === s?.rule);
  if (!s || !found) return;
  rule = found.rule;
  const { cars, walkers } = s,
    count = (v: unknown, k: PKey): v is number =>
      typeof v === 'number' && v >= params.def(k).min && v <= params.def(k).max;
  if (Array.isArray(cars) && cars.length === CAR_KEYS.length && cars.every((v, i) => count(v, CAR_KEYS[i])))
    if (count(walkers, 'walkers')) kept = { cars, walkers };
}

/* ---------- 進行 ---------- */
let dirty = true,
  view: View | null = null,
  labels: Labels | null = null,
  shown = true,
  acc = 0,
  reportAt = 0;
const speed = new Choice($('#rab-rate'));
const scenario = new Scenario(flowOf(values));
restore();
scenario.build(scene());

const play = new Toggle($('#rab-play'), {
  onChange: () => {
    dirty = true;
  },
});
play.set(!RM.matches);

function showRoad(): void {
  view?.setRoad(scenario.traffic.road, rule, scenario.quick);
  dirty = true;
}

const loop = frameLoop(
  (dt, now) => {
    if (scenario.work(WORK_MS)) {
      acc = 0;
      showRoad();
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
    if (now >= reportAt || dirty) {
      reportAt = now + REPORT_MS;
      report();
    }
    dirty = false;
  },
  { maxDt: FRAME_S },
);
loop.start();

/* ---------- 集計 ---------- */
const hist = $<HTMLCanvasElement>('#rab-hist');
const STATS = ['passed', 'took', 'queue', 'walkers', 'speed'] as const satisfies readonly (keyof Stats)[];

function report(): void {
  const { traffic, twin } = scenario,
    now = scenario.stats(traffic),
    was = twin && scenario.stats(twin),
    /* 短い暖機の場面では、通り抜けた車がまだ少ない */
    early = scenario.quick || (!!twin && now.span < EARLY_S),
    text = (s: Stats, k: (typeof STATS)[number]): string => {
      if (early && (k === 'passed' || k === 'took')) return '計測中';
      const v = s[k];
      return v === null ? '—' : commaJa(Math.round(v));
    };
  for (const k of STATS) {
    setText(`#rab-${k}`, text(now, k));
    setText(`#rab-${k}-0`, was ? `もしもなし ${text(was, k)}` : '');
  }
  setText('#rab-stuck', scenario.stuck ? '30 秒以上、どの車も通り抜けていません' : '');
  drawHistory(hist, scenario);
}
new ResizeObserver(() => {
  dirty = true;
}).observe(hist);

/* ---------- 立体図 ---------- */
const fig = $('#rab-fig'),
  canvas = $<HTMLCanvasElement>('#rab-cv'),
  busy = $('#rab-busy'),
  gl = watchGLLoss(
    canvas,
    { msg: $('#rab-msg'), view: fig, busy },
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
  labels = new Labels(v, fig, $$('.rab-arm', fig), $('#rab-dead'), () =>
    $$('#rab-ex,#rab-ops,#rab-if .pk-b,#rab-size,#rab-view,#rab-fs,#rab-stage .fs-pop'),
  );
  const act: Readonly<Record<string, () => void>> = {
    in: () => v.zoom(0.85),
    out: () => v.zoom(1 / 0.85),
    home: () => v.home(),
    top: () => v.top(),
  };
  for (const b of $$('#rab-view button')) b.addEventListener('click', act[b.dataset.v ?? '']);
  if (scenario.ready) showRoad();
}
openView().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'));

onThemeChange(() => {
  view?.recolor();
  dirty = true;
});
/* 図が画面の外にある間は描かない。流れは進める */
new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
  dirty = true;
}).observe(fig);

/* 全画面では見出しが隠れるので、再生と速さを図の上へ移し、条件を浮かべる */
initFullscreen({
  root: $('#rab-stage'),
  btn: $<HTMLButtonElement>('#rab-fs'),
  move: () => ['#rab-rate', '#rab-play'].map((s): [HTMLElement, HTMLElement] => [$(s), $('#rab-ops')]),
  pop: () => [FLOW_DEFS.map((d) => $(`#p-${d.k}`))],
  popTitle: '条件',
});

sync();
