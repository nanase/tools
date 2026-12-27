/** 雪の結晶のページのエントリポイント。空気の条件・結晶の成長・立体図・温度と水蒸気の図をつなぐ */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { random } from '@lib/num/rng';
import { initToolPage } from '@lib/page/tool-page';
import { $, $$, setText } from '@lib/ui/dom';
import { initFullscreen } from '@lib/ui/fullscreen';
import { ParamGroup } from '@lib/ui/param';
import { store, storeToggle } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { ATLAS_FILE } from './atlas';
import { Diagram } from './diagram';
import { type Crystal, Grower } from './grower';
import { IceGL } from './ice-gl';
import { PARAMS, type PKey } from './params';
import { CELL_UM, humidity } from './physics';
import { shapeOf } from './shape';
import { type Pose, View } from './view';

initToolPage();

/** 育ち切った後に条件を変えたとき、次の結晶を育て始めるまでの待ち [ms] */
const RESTART_MS = 300;

/* ---------- 結晶の成長 ---------- */
let view: View | null = null,
  last: Crystal | null = null,
  held = false,
  restart: ReturnType<typeof setTimeout> | undefined;

const grower = new Grower({
  spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  onShow(c) {
    last = c;
    view?.show(c);
    diagram.setTrail(c.history);
    describe(c);
  },
});
const grow = new Toggle($('#sn-grow'), {
  onChange(on) {
    if (on && grower.done) start();
    else grower.run(on);
  },
});

function start(): void {
  clearTimeout(restart);
  grow.set(true);
  grower.start(Math.floor(random() * 1e6));
}
$('#sn-new').addEventListener('click', start);

/** 育ち切った結晶は変えられないので、条件の変更が落ち着いたら次の結晶を育てる */
function restartSoon(): void {
  clearTimeout(restart);
  if (grower.done && !held) restart = setTimeout(start, RESTART_MS);
}

/* ---------- 空気 ---------- */
const params = new ParamGroup<PKey>(PARAMS, (v, k) => {
  grower.setAir(-v.t, v.g, v.amp / 100);
  setText('#sn-rh', humidity(-v.t, v.g).toFixed(0));
  /* 生成時の 1 回目は、図がまだない */
  if (!k) return;
  diagram.set(-v.t, v.g);
  restartSoon();
});
const diagram = new Diagram($('#sn-dg'), $<HTMLCanvasElement>('#sn-dg canvas'), import.meta.env.BASE_URL + ATLAS_FILE, {
  onPick(t, g) {
    params.set('t', -t, { silent: true });
    params.set('g', g);
  },
  onHold(on) {
    held = on;
    if (!on) restartSoon();
  },
});
diagram.set(-params.get('t'), params.get('g'));

/* ---------- 結晶の説明 ---------- */
const mm = (cells: number): string => (((2 * cells + 1) * CELL_UM) / 1000).toFixed(2);
const age = (s: number): string =>
  s < 5400 ? `${Math.max(1, Math.round(s / 60))} 分` : `${(s / 3600).toFixed(1)} 時間`;

function describe(c: Crystal): void {
  const { name, note } = shapeOf(c);
  setText('#sn-name', name);
  setText('#sn-note', note);
  setText('#sn-end', c.done ? '成長が完了しました。条件を変えると次の結晶が育ちます。' : '');
  setText('#sn-broken', c.broken ? `折れた枝: ${c.broken} 本` : '');
  setText('#sn-size', `${mm(c.r)} × ${mm(c.z)}`);
  setText('#sn-time', age(c.time));
  if (c.done) grow.set(false);
}

/* ---------- 立体図 ---------- */
const host = $('#sn-ice'),
  canvas = $<HTMLCanvasElement>('#sn-cv'),
  busy = $('#sn-busy'),
  gl = watchGLLoss(canvas, { msg: $('#sn-msg'), view: host, busy }, { kept: () => false, stop: () => view?.stop() }),
  poses = $$('#sn-pose button');

const markPose = (p: string | null): void => {
  for (const b of poses) b.setAttribute('aria-pressed', String(b.dataset.v === p));
};
const tint = $('#sn-tint'),
  bright = $('#sn-bright');
new Toggle(tint, { onChange: (on) => view?.setLook({ tint: on }) });
new Toggle(bright, {
  onChange(on) {
    host.classList.toggle('sn-bright', on);
    view?.setLook({ bright: on });
  },
});
storeToggle(tint);
storeToggle(bright);

async function openView(): Promise<void> {
  const ice = new IceGL(canvas);
  await ice.prepare();
  if (gl.lost) return;
  const v = new View({ host, canvas, bar: $('#sn-bar i'), barText: $('#sn-bar span') }, ice, () => markPose(null));
  view = v;
  const pressed = (b: HTMLElement): boolean => b.getAttribute('aria-pressed') === 'true';
  v.setLook({ tint: pressed(tint), bright: pressed(bright) });
  const go = (p: Pose): void => {
    markPose(p);
    v.turnTo(p);
  };
  const saved = storedOneOf('pose', ['top', 'tilt', 'side'] as const);
  if (saved) go(saved);
  for (const b of poses)
    b.addEventListener('click', () => {
      const p = b.dataset.v as Pose;
      store('pose', p);
      go(p);
    });
  busy.hidden = true;
  if (last) v.show(last);
}
openView().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'));

/* 全画面では見出しが隠れるので、成長の操作を図の列の上へ移す */
initFullscreen({
  root: $('#sn'),
  btn: $<HTMLButtonElement>('#sn-fs'),
  move: () => ['#sn-grow', '#sn-new'].map((s): [HTMLElement, HTMLElement] => [$(s), $('#sn-ops')]),
});

start();
