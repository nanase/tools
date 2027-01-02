/** エレベーターのページのエントリポイント。条件・人の流れ・割り当て方と、4 つのビルの進行・立体図・比べる表をつなぐ */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { Curve } from './curve';
import { EXAMPLES, exampleOf, type FlowId } from './flows';
import { BuildingGL } from './gl';
import { Labels } from './labels';
import { DT, METHODS, type Method } from './lift';
import { floorName, noteOf } from './names';
import { DEFS, type PKey, setupOf } from './params';
import { View } from './view';
import { type Setup, World } from './world';

initToolPage();

/** 1 コマで進める時間の上限 [s]。遅い環境では、遅れを取り戻さずにゆっくり流す */
const FRAME_S = 0.1;
/** 1 コマで計算に使う時間の上限 [ms] */
const WORK_MS = 12;
/** 表を書き直す間隔 [ms] */
const REPORT_MS = 250;
/** 条件の変更が落ち着いたとみなす間 [ms] */
const SETTLE_MS = 30;

/* ---------- 条件 ---------- */
let flow: FlowId =
    storedOneOf(
      'flow',
      EXAMPLES.map((e) => e.v),
    ) ?? EXAMPLES[0].v,
  dirty = true,
  settle: ReturnType<typeof setTimeout> | undefined;

const params = new ParamGroup<PKey>([...DEFS], () => rebuild());
const menu = new PickMenu<FlowId>($('#ev-flow'), (next) => {
  flow = next;
  if (next === EXAMPLES[0].v) forget('flow');
  else store('flow', next);
  params.set('people', exampleOf(next).people, { silent: true });
  showFlow();
  rebuild();
});
function showFlow(): void {
  menu.set(flow);
  menu.btn.textContent = `人の流れ：${exampleOf(flow).name}`;
}

const world = new World(setupOf(params.values(), flow));
const switcher = $('#ev-method');
const methods = new Choice<Method>(switcher, () => {
  view?.reset();
  showMethod();
});

function rebuild(): void {
  clearTimeout(settle);
  settle = setTimeout(() => {
    const next = setupOf(params.values(), flow),
      { setup } = world;
    /* 保存した値を戻した直後にも項目ごとに呼ばれるが、値は変わっていない */
    if ((Object.keys(next) as (keyof Setup)[]).every((k) => next[k] === setup[k])) return;
    world.build(next);
    curve.set(world.setup);
    board(-1);
  }, SETTLE_MS);
}
/** 作り直したビルに入れ替わった */
function renew(): void {
  acc = 0;
  view?.reset();
  board(-1);
  showMethod();
  showBusy();
}
function showMethod(): void {
  setText('#ev-note', noteOf(methods.value, world.lifts.zone.split));
  for (const m of METHODS) $(`#ev-row-${m}`).classList.toggle('ev-on', m === methods.value);
  dirty = true;
}

/* ---------- 自分も乗る。階を 2 つ押すと、乗る階と行き先が決まる ---------- */
let from = -1;
function press(floor: number): void {
  if (from < 0) {
    board(floor);
    return;
  }
  if (floor !== from) world.call(from, floor);
  board(-1);
}
function board(floor: number): void {
  from = floor;
  labels.choose(floor);
  dirty = true;
}
function rideText(): string {
  if (from >= 0) return '次に、降りる階を押してください';
  const { you } = world;
  return you
    ? `自分は ${floorName(you.from)} 階から ${floorName(you.to)} 階へ`
    : '乗る階と降りる階を押すと自分も乗れます';
}

/* ---------- 比べる表 ---------- */
const rows = METHODS.map((m) => {
  const r = $(`#ev-row-${m}`),
    cell = (k: string): HTMLElement => $(`.ev-${k}`, r);
  return {
    m,
    btn: $(`[data-v="${m}"]`, switcher),
    bar: cell('bar'),
    wait: cell('wait'),
    long: cell('long'),
    ride: cell('ride'),
    me: cell('me'),
  };
});
function report(): void {
  const all = METHODS.map((m) => world.stats(m)),
    most = Math.max(40, ...all.map((s) => s.wait));
  rows.forEach(({ m, btn, bar, wait, long, ride, me }, i) => {
    const s = all[i],
      sec = String(Math.round(s.wait)),
      p = world.me(m);
    setText(wait, sec);
    /* 押す前に比べられるよう、割り当て方のボタンにも出す（style.css の ::after） */
    btn.dataset.sec = `${sec} 秒`;
    setText(long, String(Math.round(s.long * 100)));
    setText(ride, String(Math.round(s.ride)));
    bar.style.width = `${(s.wait / most) * 100}%`;
    setText(me, p ? String(Math.round((p.on < 0 ? world.t : p.on) - p.t)) : '—');
    me.classList.toggle('ev-none', !p);
    me.classList.toggle('ev-yet', !p || p.on < 0);
  });
  setText('#ev-say', rideText());
}

const curve = new Curve($<HTMLCanvasElement>('#ev-curve'), $('#ev-tip'), (people) => params.set('people', people));

/* ---------- 進行 ---------- */
let view: View | null = null,
  shown = true,
  /** 初めのビルを見せられるようになった */
  ready = false,
  acc = 0,
  reportAt = 0;
const speed = new Choice($('#ev-rate'));
const play = new Toggle($('#ev-play'), {
  onChange: () => {
    dirty = true;
  },
});
play.set(!RM.matches);

const loop = frameLoop(
  (dt, now) => {
    let run = 0;
    const end = performance.now() + WORK_MS;
    if (world.busy) {
      if (world.warm(() => performance.now() > end)) {
        ready = true;
        renew();
      } else if (!dirty || !ready) return;
    } else if (play.on) {
      run = dt * Number(speed.value);
      acc += run;
      for (; acc >= DT; acc -= DT) {
        world.step();
        if (performance.now() > end) {
          acc = 0;
          break;
        }
      }
    } else if (!dirty) return;
    if (shown) view?.draw(world.lifts[methods.value], run, acc);
    if (dirty || now >= reportAt) {
      reportAt = now + REPORT_MS;
      report();
    }
    dirty = false;
  },
  { maxDt: FRAME_S },
);

/* ---------- 立体図 ---------- */
const fig = $('#ev-fig'),
  canvas = $<HTMLCanvasElement>('#ev-cv'),
  busy = $('#ev-busy'),
  labels = new Labels($('#ev-marks'), press),
  gl = watchGLLoss(
    canvas,
    { msg: $('#ev-msg'), view: fig, busy },
    {
      kept: () => false,
      stop: () => {
        view = null;
      },
    },
  );

async function openView(): Promise<void> {
  const g = new BuildingGL(canvas);
  await g.prepare();
  if (gl.lost) return;
  const v = new View(canvas, g, labels, () => {
      dirty = true;
    }),
    act: Readonly<Record<string, () => void>> = {
      in: () => v.zoom(1.3),
      out: () => v.zoom(1 / 1.3),
      home: () => v.home(),
    };
  for (const b of $$('#ev-view button[data-v]')) b.addEventListener('click', act[b.dataset.v ?? '']);
  view = v;
  dirty = true;
  showBusy();
}
function showBusy(): void {
  /* 立体図を出せないときは、メッセージがある */
  if (!gl.lost && !fig.classList.contains('nogl')) busy.hidden = !!view && ready;
}
openView().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'));

onThemeChange(() => {
  view?.recolor();
  curve.draw();
  dirty = true;
});
new ResizeObserver(() => {
  dirty = true;
}).observe(canvas);
/* 図が画面の外にある間は描かない。4 つのビルは進める */
new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
  dirty = true;
}).observe(fig);

/* 全画面では見出しが隠れるので、再生と速さを図の上へ移し、条件を浮かべる */
initFullscreen({
  root: $('#ev-stage'),
  btn: $<HTMLButtonElement>('#ev-fs'),
  move: () => ['#ev-rate', '#ev-play'].map((s): [HTMLElement, HTMLElement] => [$(s), $('#ev-ops')]),
  pop: () => [DEFS.map((d) => $(`#p-${d.k}`))],
  popTitle: '条件',
});

showFlow();
showMethod();
curve.set(world.setup);
loop.start();
