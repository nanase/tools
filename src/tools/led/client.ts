/** LED のページのエントリポイント: 入力 → 回路の計算 → 図の動き・グラフ・計算結果 */
import { onContextLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { ContextLostError } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { type ColorKey, DIGIT_KEYS, encode, multKey } from '@lib/num/colorcode';
import { fixed } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { onThemeChange } from '@lib/ui/theme';
import { Turn } from '@lib/ui/turn';
import { Carriers } from './carriers';
import { breaks, type Circuit, DIM, type Point, solve, statusOf } from './circuit';
import { EnergyFlat } from './energy-flat';
import { EnergySolid } from './energy-solid';
import { drawIv, milliamps } from './iv-plot';
import { kindOf } from './kinds';
import { LampFlat } from './lamp-flat';
import { LampSolid, type LampState } from './lamp-solid';
import { PARAMS, type PKey } from './params';

initToolPage();

/* ---------- 状態 ---------- */
const circuit: Circuit = { kind: kindOf('r'), e: 5, r: 150, forward: true };
/** 抵抗器をつないでいるか。外している間も、抵抗値は残す */
let fitted = true;
let ohms = circuit.r;
let point: Point = solve(circuit);
let broken = false;
/** 壊れるまでにたまる熱。1 を超えると壊れる */
let heat = 0;
/** 図に出している明るさ（0 で消灯、20 mA で 1）と、電流の点の進み */
let lit = 0,
  flow = 0,
  time = 0;
const carriers = new Carriers();
/** 図に出す電流 [A] */
const amps = (): number => (broken || point.i < DIM ? 0 : point.i);
/** 実際の明るさは電流に比例するが、弱い電流でも光るようすが見えるよう差を縮める */
const target = (): number => clamp((amps() / 0.02) ** 0.42, 0, circuit.kind.visible ? 1.25 : 1);

/* ---------- 図 ---------- */
const stage = $('#ld-stage'),
  msg = $('#ld-msg'),
  busy = $('#ld-busy'),
  lampBox = $('#ld-lamp'),
  energyBox = $('#ld-energy');
const TURN = { prefix: 'ld', perPx: 0.007, perKey: 0.12 };
const lampTurn = new Turn(lampBox, { yaw: -0.56, pitch: 0.34 }, { yaw: 1.3, low: 0.06, high: 0.85 }, TURN),
  energyTurn = new Turn(energyBox, { yaw: -0.34, pitch: 0.36 }, { yaw: 0.8, low: 0.12, high: 0.75 }, TURN);
const layers = (box: HTMLElement): [HTMLCanvasElement, HTMLCanvasElement] => [
  $<HTMLCanvasElement>('.ld-gl', box),
  $<HTMLCanvasElement>('.ld-over', box),
];
const lamp = { solid: new LampSolid(...layers(lampBox), lampTurn.pose), flat: new LampFlat($('.ld-flat', lampBox)) },
  energy = {
    solid: new EnergySolid(...layers(energyBox), energyTurn.pose),
    flat: new EnergyFlat($<HTMLCanvasElement>('.ld-flat', energyBox)),
  };
/** 立体図の準備。描けない間は why に理由が入り、平面の図を代わりに出す */
const solids = [
  { fig: lamp.solid, cv: layers(lampBox)[0], ready: false },
  { fig: energy.solid, cv: layers(energyBox)[0], ready: false },
];
let wantSolid = true,
  started = false,
  why = '';
const usable = (): boolean => solids.every((s) => s.ready);
function showDim(): void {
  if (wantSolid && !started) void start();
  const solid = wantSolid && !why;
  stage.dataset.dim = solid ? '3' : '2';
  busy.hidden = !solid || usable();
  msg.hidden = !wantSolid || !why;
  setText(msg, why);
}
async function prepare(s: (typeof solids)[number]): Promise<void> {
  try {
    await s.fig.init();
    s.ready = true;
    if (usable()) why = '';
  } catch (e) {
    /* 文脈を失ったときは、失ったことを伝えるメッセージのほうを出す */
    if (e instanceof ContextLostError) return;
    why = isUnsupportedGL(e)
      ? 'このブラウザでは WebGL2 を使えないため、平面の図を表示しています。'
      : '立体図を準備できなかったため、平面の図を表示しています。';
  }
}
/** 立体図を初めて出すときに用意する */
async function start(): Promise<void> {
  started = true;
  for (const s of solids)
    onContextLoss(s.cv, {
      lost: () => {
        s.ready = false;
        s.fig.drop();
        why = 'GPU の描画が止まったため、平面の図を表示しています。';
        showDim();
      },
      restored: () => void prepare(s).then(showDim),
    });
  await Promise.all(solids.map(prepare));
  if (usable()) for (const t of [lampTurn, energyTurn]) t.sweep();
  showDim();
}
/** 抵抗器の色の並び（4 本線・許容差 ±5 %） */
function bandsOf(r: number): readonly ColorKey[] | null {
  const c = encode(r, 2);
  return c && [DIGIT_KEYS[c.d[0]], DIGIT_KEYS[c.d[1]], multKey(c.m) ?? 'k', 'gd'];
}
let bands = bandsOf(ohms);
function draw(): void {
  const { kind } = circuit,
    flowing = amps() > 0,
    s: LampState = { kind, bands: fitted ? bands : null, forward: circuit.forward, broken, lit, flowing, flow, time };
  if (stage.dataset.dim === '3') {
    if (!usable()) return;
    /* 青は暗く沈み、見えない光は弱く見せる */
    lamp.solid.draw({ ...s, lit: lit * (kind.visible ? (kind.nm < 490 ? 1.9 : 1) : 0.35) });
    energy.solid.draw(carriers, { kind, broken, lit: lit * (kind.visible ? 1 : 0.5) });
  } else {
    lamp.flat.draw(s);
    energy.flat.draw(carriers, { kind, broken, lit });
  }
}

/* ---------- グラフと計算結果 ---------- */
const plot = $<HTMLCanvasElement>('#ld-iv');
const plotIv = (): void => drawIv(plot, circuit.kind, circuit.forward && !broken ? point : null);
function show(): void {
  const s = statusOf(circuit, point, broken),
    say = $('#ld-say'),
    v = broken ? (circuit.forward ? circuit.e : -circuit.e) : point.v;
  setText(say, s.text);
  say.classList.toggle('ld-warn', s.warn);
  setText($('#ld-i'), milliamps(broken ? 0 : point.i));
  setText($('#ld-v'), `${fixed(v, 2)} V`);
  setText($('#ld-nm'), `${circuit.kind.nm} nm`);
  plotIv();
}

/* ---------- 時間を進める ---------- */
function advance(dt: number): void {
  if (!broken && circuit.forward && breaks(circuit.kind, point.i)) {
    heat += dt * (0.35 + point.i);
    if (heat > 1) {
      broken = true;
      show();
    }
  }
  const i = amps();
  lit += (target() - lit) * Math.min(1, dt * 12);
  if (!target() && lit < 0.03) lit = 0;
  flow += dt * 46 * clamp((i / 0.02) ** 0.5, 0, 3);
  time += dt;
  carriers.step(dt, circuit.kind, point.v, i);
}
/** 動きを減らす設定で見せる、止まった場面までの時間 [s] と刻み */
const STILL_S = 3,
  STILL_DT = 1 / 30;
const frames = frameLoop(
  (dt) => {
    if (!RM.matches) advance(dt);
    draw();
  },
  { maxDt: 0.05 },
);
new IntersectionObserver((es) => {
  if (es.at(-1)?.isIntersecting) frames.resume();
  else frames.cancel();
}).observe(stage);

/** 入力が変わったとき。壊れた LED は新しいものに替わる */
function update(): void {
  circuit.r = fitted ? ohms : 0;
  bands = bandsOf(ohms);
  point = solve(circuit);
  broken = false;
  heat = 0;
  if (RM.matches) for (let t = 0; t < STILL_S; t += STILL_DT) advance(STILL_DT);
  show();
}

/* ---------- 入力 ---------- */
new Choice($('#ld-kind'), (id) => {
  circuit.kind = kindOf(id);
  update();
});
new Choice($('#ld-dim'), (v) => {
  wantSolid = v === '3';
  showDim();
});
choice('res', (v) => {
  fitted = v === '1';
  params.setOff('r', !fitted, '抵抗器なし');
  update();
});
choice('dir', (v) => {
  circuit.forward = v === '1';
  update();
});
const params = new ParamGroup<PKey>(PARAMS, (v) => {
  circuit.e = v.e;
  ohms = v.r;
  update();
});
new ResizeObserver(plotIv).observe(plot);
onThemeChange(plotIv);
/* 保存した選択を戻してから、図を用意する */
queueMicrotask(showDim);
