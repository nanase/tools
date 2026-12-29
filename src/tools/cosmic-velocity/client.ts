/** 宇宙速度のページのエントリポイント */
import { pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { perfNow } from '@lib/num/clock';
import { addTip, initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store, stored } from '@lib/ui/store';
import type { Way } from './climb';
import { Fan } from './fan';
import { distance, duration, speed } from './format';
import { mountHow } from './how';
import type { Box } from './labels';
import { ALT_MAX, altitudeKnob, FIRST, PRESETS, presetOf, rulerAt, toAltitude } from './presets';
import { Sky } from './sky';
import { across, Slope, ZONE } from './slope';
import { AU, fromGround, KPC, R_E, toGround, V2 } from './space';
import { type Mark, type Mode, marks, marksHtml, reach, snap, step, toKnob, toSpeed, V_MAX, V_MIN } from './speed';
import { type Aim, COLOR, Stage } from './stage';
import type { End, Track, Stage as Zone } from './track';

initToolPage();
mountHow($('#uv-how'));

const fig = $('#uv-stage'),
  cv = $<HTMLCanvasElement>('#uv-cv'),
  glcv = $<HTMLCanvasElement>('#uv-gl'),
  hill = $<HTMLCanvasElement>('#uv-hill'),
  go = $<HTMLButtonElement>('#uv-go'),
  res = $('#uv-res'),
  stat = $('#uv-stat'),
  ruler = $('#uv-ruler'),
  speedIn = $<HTMLInputElement>('#uv-v'),
  angleIn = $<HTMLInputElement>('#uv-angle'),
  altIn = $<HTMLInputElement>('#uv-alt');
const EARTH = `${import.meta.env.BASE_URL}gps/earth.webp`;
const TABLE = JSON.parse(hill.dataset.climb ?? '{}') as Record<Way, number[]>;

for (const [btn, tip, box] of [
  ['#uv-q', '#uv-tip', '.uv-main'],
  ['#uv-hq', '#uv-htip', '.uv-main'],
])
  addTip($(btn), $(tip), $(box), true);

/* ---------- 値 ---------- */
const saved = (k: string, lo: number, hi: number, first: number): number => {
  const v = stored(k);
  return typeof v === 'number' && v >= lo && v <= hi ? v : first;
};
const keep = (k: string, v: number, first: number): void => (v === first ? forget(k) : store(k, v));

const wayUI = new Choice<Way>($('#uv-way'), (way) => {
  leave();
  setAim({ ...stage.aim, way });
});
const modeUI = new Choice<Mode>($('#uv-mode'), () => showMode());
const context = cv.getContext('2d');
if (!context) throw new Error('2d');
const stage = new Stage(
  context,
  {
    v: snap(saved('v', V_MIN, V_MAX, FIRST.v)),
    angle: saved('angle', 0, 90, FIRST.angle),
    alt: saved('alt', 0, ALT_MAX, FIRST.alt),
    way: wayUI.value,
  },
  RM.matches,
);
const { sim } = stage,
  { cam } = sim;
const slope = new Slope(hill, TABLE, EARTH);
const fan = new Fan(
  { earth: $('#uv-c-earth'), sun: $('#uv-c-sun'), galaxy: $('#uv-c-galaxy') },
  EARTH,
  RM.matches,
  (id, n, total) => {
    setHtml(`#uv-n-${id}`, `<b>${n}</b> / ${total} 方向`);
    $(`#uv-b-${id}`).style.width = `${(n / total) * 100}%`;
  },
  () => wake(),
);

let scale: Mark[] = [];
function setAim(aim: Aim): void {
  stage.setAim(aim);
  const { v, angle, alt, way } = aim,
    mode = modeUI.value;
  keep('v', v, FIRST.v);
  keep('angle', angle, FIRST.angle);
  keep('alt', alt, FIRST.alt);
  const slide = (el: HTMLInputElement, at: number, text: string): void => {
    el.value = String(at);
    el.style.setProperty('--p', String(at / Number(el.max)));
    el.setAttribute('aria-valuetext', text);
  };
  const angleText = angle === 0 ? '水平' : angle === 90 ? '真上' : `${angle}°`,
    altText = alt ? `${alt.toLocaleString('en-US')} km` : '地上';
  slide(speedIn, Math.round(toKnob(v) * 1000), `${speed(v)} km/s`);
  slide(angleIn, angle, angleText);
  slide(altIn, altitudeKnob(alt), altText);
  setText('#uv-v-n', speed(v));
  setText('#uv-angle-v', angleText);
  setText('#uv-alt-v', altText);
  scale = marks(TABLE[mode === 'one' ? way : 'with'], mode, way, alt, angle);
  setHtml('#uv-marks', marksHtml(scale));
  menu.set(presetOf(mode, aim));
  $('#uv-out').classList.toggle('uv-none', v < fromGround(V2, alt) - 0.05);
  fan.speed = v;
  showState();
}
const change = (part: Partial<Aim>): void => {
  leave();
  setAim({ ...stage.aim, ...part });
};

speedIn.addEventListener('input', () => {
  const x = Number(speedIn.value) / 1000,
    near = scale.find((m) => Math.abs(x - toKnob(m.v)) < 0.007);
  change({ v: near ? reach(near.v) : snap(toSpeed(x)) });
});
/* つまみを丸めた位置に戻すので、矢印キーでは目盛りの 1 つでなく速さの 1 段を動かす */
speedIn.addEventListener('keydown', (e) => {
  const d = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as const)[e.key];
  if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  change({ v: snap(step(stage.aim.v, d)) });
});
for (const b of $$<HTMLButtonElement>('[data-step]'))
  b.addEventListener('click', () => change({ v: snap(step(stage.aim.v, b.dataset.step === '1' ? 1 : -1)) }));
$('#uv-marks').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button'),
    i = Number(b?.dataset.i);
  if (!b) return;
  change({ v: snap(reach(scale[i].v)) });
  /* 押したボタンを作り直すので、フォーカスを戻す */
  $<HTMLElement>(`#uv-marks [data-i="${i}"]`).focus({ preventScroll: true });
});
angleIn.addEventListener('input', () => change({ angle: Number(angleIn.value) }));
altIn.addEventListener('input', () => {
  const at = Number(altIn.value);
  change({ alt: toAltitude(at) });
  /* 高度を丸めても、つまみは動かした所に置く */
  altIn.value = String(at);
  altIn.style.setProperty('--p', String(at / 100));
});

/* ---------- 例 ---------- */
const menu = new PickMenu($('#uv-ex'), (id) => {
  const p = PRESETS.find((q) => q.v === id);
  if (!p) return;
  if (p.aim) {
    cam.yaw = 0;
    cam.pitch = 0;
    wayUI.choose(p.aim.way);
  }
  change({ v: p.speed, ...p.aim });
});

/* ---------- 打ち出し方 ---------- */
function showMode(): void {
  const mode = modeUI.value,
    one = mode === 'one';
  for (const el of $$('[data-mode]')) el.hidden = el.dataset.mode !== mode;
  for (const b of $$<HTMLElement>('#uv-ex-l button'))
    b.hidden = PRESETS.find((p) => p.v === b.dataset.v)?.mode !== mode;
  /* 「全方向」では 2 段目の操作がないので、例のメニューを 1 段目に置く */
  $(one ? '#uv-aim' : '#uv-row').append($('#uv-ex'));
  setAim(stage.aim);
}

/* ---------- 打つ ---------- */
function showState(): void {
  const { busy } = stage;
  go.toggleAttribute('data-on', busy);
  setText('#uv-go-t', busy ? '発射前に戻る' : '発射');
  stat.hidden = !busy;
  ruler.hidden = !busy && !sim.zoom;
  cover();
  wake();
}
/** 図に重なっている部品の場所を測り、天体などの名前が避けるようにする */
function cover(): void {
  const o = fig.getBoundingClientRect();
  stage.overlay.covers = [stat, res, ruler, ...$$('#uv-ruler span')].flatMap((el): Box[] => {
    const b = el.getBoundingClientRect();
    return b.width ? [[b.left - o.left - 6, b.top - o.top - 2, b.right - o.left + 6, b.bottom - o.top + 2]] : [];
  });
}
/** 弾が飛んでいれば、打ち出す前に戻す */
function leave(): void {
  if (!stage.busy) return;
  stage.home();
  res.hidden = true;
  showState();
}
/** 坂の上で、弾がこれまでに届いた横の位置 */
let climbed = 0;
go.addEventListener('click', () => {
  if (stage.busy) {
    leave();
    return;
  }
  stage.launch();
  climbed = across(0, R_E + stage.aim.alt);
  res.hidden = true;
  showStat(0, 0, R_E + stage.aim.alt, stage.aim.v);
  showState();
});

const RESULT: Record<End, (t: Track) => [string, string]> = {
  fall: (t) => [
    '地球に落下',
    `最高高度 ${distance(Math.max(stage.aim.alt, t.far - R_E))}${t.range ? `・飛距離 ${distance(t.range)}` : ''}`,
  ],
  orbit: (t) => ['地球を周回', `1 周 ${duration(t.period)}・最高高度 ${distance(t.far - R_E)}`],
  sun: (t) => ['地球から脱出し、太陽を周回', `1 周 ${duration(t.period)}・太陽から最大 ${distance(t.far)}`],
  sunfall: () => ['太陽に落下', '地球の公転の速さがほぼ打ち消された'],
  galaxy: (t) => ['太陽系から脱出し、銀河系を周回', `銀河系の中心から最大 ${distance(t.far * KPC)}`],
  free: () => ['銀河系から脱出', '銀河系の重力を振り切った'],
};
/** 行き先が図から読み取れるころに、結果を出す */
function settled(t: Track, r: number): boolean {
  const now = sim.t;
  if (sim.done) return true;
  if (t.end === 'orbit') return now > 0.3 * t.period;
  if (t.end === 'sun') return now > t.leaveEarth * 2.4 && now > t.leaveEarth + 0.12 * t.period;
  if (t.end === 'galaxy') return now > t.leaveSun + 6e15;
  return t.end === 'free' && now > t.leaveSun && r > 45 * KPC;
}
function showResult(t: Track): void {
  const [name, detail] = RESULT[t.end](t);
  res.style.setProperty('--c', COLOR[t.end]);
  setText('#uv-res-n', name);
  setText('#uv-res-d', detail);
  res.hidden = false;
  cover();
  /* 弾が止まった後も、結果に隠れる名前を置き直すまで描く */
  wake();
}

const FROM = ['地表からの高さ', '太陽からの距離', '銀河系の中心から'],
  AGAINST = ['地球に対する速さ', '太陽に対する速さ', '銀河系に対する速さ'];
function showStat(t: number, zone: Zone, r: number, v: number): void {
  stat.style.setProperty('--z', ZONE[zone]);
  setText('#uv-st-t', duration(t));
  setText('#uv-st-from', FROM[zone]);
  setText('#uv-st-r', distance(Math.max(0, zone ? r : r - R_E)));
  setText('#uv-st-to', AGAINST[zone]);
  setText('#uv-st-v', speed(v));
}

/* ---------- 描く ---------- */
let sky: Sky | null = null;
let seen = true;
/** 止まっていても描き続ける時刻の終わり [ms] */
let until = 0;
let ticks = 0;
let ruled = -1;
const loop = frameLoop(
  (dt, now) => {
    const dpr = pixelRatio(2);
    if (!seen || document.hidden) return false;
    if (modeUI.value === 'all') {
      fan.draw(dt, dpr);
      return !RM.matches || now < until;
    }
    drawOne(dt, dpr);
    return now < until || (!!sim.track && !sim.done);
  },
  { maxDt: 0.05 },
);
function wake(): void {
  until = perfNow() + 2500;
  loop.resume();
}
function drawOne(dt: number, dpr: number): void {
  const w = fig.clientWidth,
    h = fig.clientHeight;
  if (!w) return;
  stage.resize(w, h);
  stage.advance(dt);
  stage.sim.cam.update(sim.earth(), sim.sun());
  sky?.draw(cam, dpr, sim.earth(), sim.sun());
  stage.draw(dt, dpr);
  const at = Math.round(rulerAt(cam.scale) * 1000) / 10;
  if (at !== ruled) {
    ruled = at;
    $('#uv-at').style.top = `${at}%`;
  }
  const { track, t } = sim,
    zone = track ? track.stage(t) : 0,
    { aim } = stage;
  let ball: Parameters<Slope['draw']>[0]['ball'] = null;
  if (track) {
    const { r, v } = track.measure(t),
      /* 地球の軌道の内側では太陽の坂を上っていないので、地球の坂を上り切った所に置く */
      low = zone === 1 && r < AU * 1.002,
      z = low ? 0 : zone,
      at = low ? 1.2e6 : Math.max(r, z ? 0 : R_E);
    if (t > 0) climbed = Math.max(climbed, across(z, at));
    ball = { zone: z, r: at, far: climbed, color: stage.color };
    if (ticks++ % 4 === 0) showStat(t, zone, r, v);
    if (res.hidden && settled(track, r)) showResult(track);
  }
  slope.draw(
    {
      way: aim.way,
      alt: aim.alt,
      vertical: aim.angle === 90,
      speed: toGround(track?.speed ?? aim.v, aim.alt),
      ball,
      zone,
    },
    dt,
    dpr,
  );
}

/* ---------- 縮尺と見る向き ---------- */
for (const [i, b] of $$<HTMLButtonElement>('#uv-ruler button').entries())
  b.addEventListener('click', () => {
    sim.pick(i ? Number(b.dataset.w) : stage.busy ? sim.home : 0);
    showState();
  });
function zoom(k: number): void {
  sim.pick((sim.zoom || cam.scale) * k);
  showState();
}
function turn(yaw: number, pitch: number): void {
  cam.yaw += yaw;
  cam.pitch = Math.max(-1.7, Math.min(1.15, cam.pitch + pitch));
  wake();
}
fig.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.0022));
  },
  { passive: false },
);
const fingers = new Map<number, [number, number]>();
let drag: 'aim' | 'view' | null = null;
let apart = 0;
const spread = (): number => {
  const [a, b] = [...fingers.values()];
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (fingers.size === 2) {
    apart = spread();
    drag = null;
  } else drag = stage.grabs(e.offsetX, e.offsetY, 30) ? 'aim' : 'view';
});
cv.addEventListener('pointermove', (e) => {
  const x = e.offsetX,
    y = e.offsetY,
    was = fingers.get(e.pointerId);
  if (!was) {
    cv.style.cursor = stage.grabs(x, y, 26) ? 'grab' : '';
    return;
  }
  fingers.set(e.pointerId, [x, y]);
  if (fingers.size === 2) {
    const d = spread();
    if (d > 0) zoom(apart / d);
    apart = d;
  } else if (drag === 'aim') {
    const angle = stage.angleTo(x, y);
    if (angle !== stage.aim.angle) change({ angle });
  } else if (drag === 'view') turn((was[0] - x) * 0.006, (y - was[1]) * 0.005);
});
for (const type of ['pointerup', 'pointercancel'] as const)
  cv.addEventListener(type, (e) => {
    fingers.delete(e.pointerId);
    drag = null;
  });
cv.addEventListener('keydown', (e) => {
  const view = { ArrowLeft: [0.08, 0], ArrowRight: [-0.08, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key],
    k = { '+': 0.8, ';': 0.8, '-': 1.25 }[e.key];
  if (e.ctrlKey || e.metaKey || (!view && !k)) return;
  e.preventDefault();
  if (view) turn(view[0], view[1]);
  if (k) zoom(k);
});

/* ---------- 「全方向」の図の大きさ ---------- */
/** スマホでは 1 つを大きく出し、ほかを押すと入れ替える */
const panes = $$<HTMLButtonElement>('.uv-pane');
for (const p of panes)
  p.addEventListener('click', () => {
    for (const q of panes) q.setAttribute('aria-pressed', String(q === p));
    wake();
  });

/* ---------- 始める ---------- */
new ResizeObserver(() => {
  cover();
  wake();
}).observe($('.uv-main'));
new IntersectionObserver((list) => {
  seen = list[list.length - 1].isIntersecting;
  if (seen) wake();
}).observe($('.uv-main'));
document.addEventListener('visibilitychange', wake);
showMode();

const FAIL = '映像を用意できませんでした。ページを再読み込みしてください。';
const watch = watchGLLoss(
  glcv,
  { msg: $('#uv-msg'), view: fig, busy: $('#uv-busy') },
  {
    kept: () => false,
    stop: () => {
      sky = null;
    },
  },
);
Sky.open(glcv, wake).then(
  (s) => {
    if (watch.lost) return;
    sky = s;
    $('#uv-busy').hidden = true;
    wake();
  },
  (e: unknown) =>
    watch.fail(e, isUnsupportedGL(e) ? 'このブラウザでは WebGL2 を使えないため、映像を表示できません。' : FAIL),
);
