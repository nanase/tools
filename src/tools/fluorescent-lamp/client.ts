/** 蛍光灯のページのエントリポイント: 入力 → 点灯の進み → 図・説明・計算結果 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { camAt, RIN, ROUT, stops, View } from './camera';
import type { Phase } from './circuit';
import { drawFixture } from './fixture';
import { drawFlow } from './flow-plot';
import { Gas } from './gas';
import { ATOM_LOOP, drawInside, drawParticles } from './inside';
import { brightness, shares, vapor } from './light';
import { Lighting } from './lighting';
import { ruler } from './notes';
import { cordAt, drawCord, drawOverview } from './overview';
import { TEMP } from './params';
import { ramp } from './pen';
import { Powder } from './powder';
import { drawPowder, drawPowderNames } from './powder-view';
import type { Scene } from './scene';
import { drawTube } from './tube';
import { WEARS, type Wear } from './wear';
import { explain, reading } from './words';

initToolPage();

const film = $('#fl-film'),
  cv = $<HTMLCanvasElement>('#fl-cv'),
  plot = $<HTMLCanvasElement>('#fl-flow'),
  slider = $<HTMLInputElement>('#fl-z'),
  cord = $('#fl-cord');

/* ---------- 状態 ---------- */
const lamp = new Lighting(),
  gas = new Gas(),
  powder = new Powder();
let coat = true,
  temp = TEMP.v;
/** 今の拡大の度合いと、向かう先（0 器具・1 管の中・2 蛍光体） */
let zoom = 0,
  goal = 0;
/** 図の中で動くものの進み */
const drift = { phase: 0, shift: 0, time: 0, atom: 0, tug: 0 };
/** 蛍光体がないときに部屋を照らす明るさ。計算結果より暗く見せて、管の中の青い光を目立たせる */
const DIM = 0.05;
/** 部屋を照らす明るさ */
function light(): number {
  /* 切れかけの管の揺らぎは、目に負担をかけないように 1 割より小さくする */
  const waver = lamp.wear === 'failing' && !RM.matches ? 0.96 + 0.04 * Math.sin(drift.time * 31) : 1;
  return lamp.lit * (coat ? brightness(temp) : DIM) * WEARS[lamp.wear].light * waver;
}
const scene = (): Scene => ({
  on: lamp.on,
  wear: lamp.wear,
  coat,
  run: lamp.run,
  j: lamp.j,
  lit: lamp.lit,
  heat: lamp.heat,
  spark: lamp.spark,
  light: light(),
  ...drift,
  gas,
  powder,
});

/* ---------- 図 ---------- */
let view: View | null = null;
function draw(): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  const s = scene(),
    v = new View(g, w, h, zoom),
    z = zoom,
    room = 1 - ramp(0.5, 0.95, z);
  view = v;
  g.clearRect(0, 0, w, h);
  if (room > 0.01) drawFixture(v, s.light);
  if (room < 0.99) {
    g.fillStyle = `rgb(9 13 18/${(1 - room).toFixed(3)})`;
    g.fillRect(0, 0, w, h);
  }
  drawTube(v, s);
  drawParticles(v, s);
  drawPowder(v, s);
  drawCord(v, s, room);
  drawOverview(v, s, 1 - ramp(0.1, 0.34, z));
  drawInside(v, s, ramp(0.8, 0.97, z) * (1 - ramp(1.04, 1.2, z)));
  drawPowderNames(v, s, ramp(1.72, 1.95, z));
  ruler(v);
  placeCord(v);
}
function placeCord(v: View): void {
  const { x, top, end } = cordAt(v, 0);
  cord.style.left = `${x}px`;
  cord.style.top = `${top}px`;
  cord.style.height = `${Math.max(40, end - top + 24)}px`;
  cord.style.visibility = zoom < 0.3 ? 'visible' : 'hidden';
}

/* ---------- 説明と計算結果 ---------- */
let shown: Phase | null | undefined;
function show(): void {
  shown = lamp.phase;
  steps.set(shown ?? '');
  setText($('#fl-say'), explain(lamp.wear, shown, coat, lamp.flickers));
  const r = reading(lamp.run, shown, { wear: lamp.wear, temp, coat });
  setText($('#fl-bright'), r.bright);
  setText($('#fl-amps'), r.amps);
  setText($('#fl-volts'), r.volts);
}
const plotFlow = (): void => drawFlow(plot, lamp.wear === 'cut' ? null : shares(temp, coat, WEARS[lamp.wear].light));

/* ---------- 時間を進める ---------- */
/** 粒と電流の点を進める。交流の向きは、目で追える速さで入れ替える */
function move(dt: number): void {
  const d = drift;
  d.time += dt;
  d.tug = Math.max(0, d.tug - dt * 3.2);
  d.phase += dt * 0.95;
  d.shift += dt * Math.cos(d.phase) * 74;
  d.atom = (d.atom + dt * 0.95) % ATOM_LOOP;
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (zoom > 0.4 && zoom < 1.5) {
    const mid = stops(w, h)[1],
      wave = Math.sin(d.phase);
    gas.fit(Math.min(-180, mid.x + w / 2 / mid.s + 2));
    gas.step(dt, {
      run: lamp.lit * (0.25 + 0.75 * Math.abs(wave)),
      heat: lamp.on ? lamp.heat : 0,
      dir: wave > 0 ? 1 : -1,
      weak: lamp.wear === 'failing',
      coat,
    });
  }
  if (zoom > 1.2) {
    const c = camAt(zoom, w, h),
      rate = zoom > 1.55 && lamp.lit > 0.3 ? 3.4 * brightness(temp) : 0;
    powder.step(dt, { x: c.x, y: c.y, w: w / c.s, h: h / c.s }, rate, coat);
  }
}
const frames = frameLoop(
  (dt) => {
    if (!RM.matches) {
      lamp.advance(dt);
      move(dt);
      if (Math.abs(goal - zoom) > 1e-4) {
        const left = goal - zoom;
        zoom += clamp(left, -dt * 0.95, dt * 0.95) * (0.35 + 0.65 * ramp(0, 0.3, Math.abs(left)));
        showZoom();
      }
      if (lamp.phase !== shown) show();
    }
    draw();
  },
  { maxDt: 0.05 },
);
/** 動きを減らす設定で、選んだ場面の止まった図に替える */
const STILL_S = 3,
  STILL_DT = 1 / 30;
function still(): void {
  if (!RM.matches) return;
  zoom = goal;
  lamp.settle();
  powder.clear();
  drift.tug = 0;
  for (let t = 0; t < STILL_S; t += STILL_DT) move(STILL_DT);
  showZoom();
  show();
}
new IntersectionObserver((es) => {
  if (es.at(-1)?.isIntersecting) frames.resume();
  else frames.cancel();
}).observe(film);

/* ---------- 拡大 ---------- */
const scale = new Choice($('#fl-scale'), (v) => zoomTo(+v));
function showZoom(): void {
  if (document.activeElement !== slider || Math.abs(+slider.value - zoom) > 0.01) slider.value = String(zoom);
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (!w || !h) return;
  const m = camAt(zoom, w, h).s / stops(w, h)[0].s;
  setText($('#fl-mag'), `×${m < 9.95 ? m.toFixed(1).replace('.0', '') : Number(m.toPrecision(2))}`);
}
/** z までなめらかに拡大する */
function zoomTo(z: number): void {
  goal = clamp(z, 0, 2);
  scale.set(String(Math.round(goal)));
  still();
}
/** すぐに z の拡大にする */
function zoomAt(z: number): void {
  zoom = clamp(z, 0, 2);
  zoomTo(zoom);
  showZoom();
}
slider.addEventListener('input', () => zoomAt(+slider.value));
$('#fl-in').addEventListener('click', () => zoomTo(goal + 0.25));
$('#fl-out').addEventListener('click', () => zoomTo(goal - 0.25));
/* トラックパッドのピンチは、Ctrl を押したホイールとして届く。ふつうのホイールはページをスクロールする */
film.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomAt(zoom - e.deltaY * 0.006);
  },
  { passive: false },
);
const fingers = new Map<number, PointerEvent>();
let gap = 0;
const spread = (): number => {
  const [a, b] = [...fingers.values()];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
};
cv.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  fingers.set(e.pointerId, e);
  if (fingers.size === 2) gap = spread();
});
cv.addEventListener('pointermove', (e) => {
  cv.style.cursor = spot(e) === null ? '' : 'zoom-in';
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, e);
  if (fingers.size !== 2) return;
  const d = spread();
  if (gap > 0 && d > 0) zoomAt(zoom + Math.log(d / gap) * 0.7);
  gap = d;
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const)
  cv.addEventListener(type, (e) => fingers.delete(e.pointerId));

/** 押すと拡大する所なら、その先の拡大の度合い */
function spot(e: MouseEvent): number | null {
  if (!view) return null;
  const b = cv.getBoundingClientRect(),
    x = e.clientX - b.left,
    y = e.clientY - b.top,
    v = view;
  if (zoom < 0.15 && y > v.y(-22) && y < v.y(22) && x > v.x(-296) && x < v.x(296)) return 1;
  if (Math.abs(zoom - 1) < 0.15 && y > v.y(RIN) - 16 && y < v.y(ROUT) + 16) return 2;
  return null;
}
cv.addEventListener('click', (e) => {
  const z = spot(e);
  if (z !== null) zoomTo(z);
});

/* ---------- 入力 ---------- */
function power(on: boolean): void {
  lamp.power(on);
  drift.tug = 1;
  sw.set(on);
  /* 止まった図では、点く途中でなく点いた後を見せる */
  if (RM.matches && on) lamp.jump('run');
  show();
  still();
}
const sw = new Toggle($('#fl-power'), { onChange: power });
cord.addEventListener('click', () => power(!lamp.on));
new Choice($('#fl-pace'), (v) => {
  lamp.slow = v === 'slow';
});
const steps = new Choice<string>($('#fl-step'), (p) => {
  if (lamp.jump(p as Phase)) sw.set(true);
  show();
  still();
});
new Choice<Wear>($('#fl-wear'), (w) => {
  lamp.setWear(w);
  sw.set(true);
  /* 電極が切れた管は、点灯までの順番へ進めない */
  for (const b of $$<HTMLButtonElement>('#fl-step button')) b.disabled = w === 'cut';
  plotFlow();
  show();
  still();
});
choice('coat', (v) => {
  coat = v === '1';
  powder.clear();
  change();
});
new ParamGroup<'temp'>([TEMP], (v) => {
  temp = v.temp;
  change();
});
function change(): void {
  gas.setMercury(Math.round(clamp(10 * vapor(temp) ** 0.42, 2, 24)));
  plotFlow();
  show();
  still();
}
new ResizeObserver(() => {
  plotFlow();
  showZoom();
}).observe(film);
onThemeChange(plotFlow);

if (RM.matches) lamp.jump('run');
change();
