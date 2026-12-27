/** 踏切の遮断機のページのエントリポイント。進行・映像・視点・音と、映像に重ねた操作をつなぐ */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { Camera } from './camera';
import { type Pick as Choice, IFS, INFOS, infoOf, viewsOf } from './catalog';
import { OPEN } from './dims';
import { listen } from './drag';
import { Ears } from './ears';
import { Gfx } from './gfx';
import { mountHow } from './how';
import { lineMap } from './line-map';
import { Marks } from './marks';
import { clamp } from './math';
import type { Dev } from './places';
import { Pointing } from './pointing';
import { say } from './say';
import { INNER_CAM, LAMP_CAM, Shots, type Want } from './shots';
import { Sim, type Story } from './sim';
import { Sound } from './sound';
import { type Shot, Stage } from './stage';

initToolPage();
mountHow($('#lxg-how'));

const fig = $('#lxg-fig'),
  canvas = $<HTMLCanvasElement>('#lxg-cv'),
  mixer = $<HTMLCanvasElement>('#lxg-mix'),
  busy = $('#lxg-busy'),
  msg = $('#lxg-msg'),
  title = $('#lxg-cap em'),
  text = $('#lxg-cap b'),
  value = $('#lxg-cap small'),
  later = $('#lxg-later'),
  rush = $('#lxg-rush'),
  pip = $('#lxg-pip'),
  card = $('#lxg-dev'),
  line = $<SVGSVGElement>('#lxg-line'),
  play = $<HTMLButtonElement>('#lxg-play'),
  call = $<HTMLButtonElement>('#lxg-call'),
  again = $<HTMLButtonElement>('#lxg-again');
/** 進行を計算する間隔 [s] */
const TICK = 1 / 60;
const sim = new Sim(),
  shots = new Shots(sim),
  snd = new Sound(),
  ears = new Ears(sim, snd);
/** WebGL2 の準備が済むとそろう物 */
interface World {
  st: Stage;
  cam: Camera;
  marks: Marks;
}
let world: World | null = null,
  playing = !RM.matches,
  shown = true,
  paper = 1;

/* ---------- 選んでいる設備 ---------- */
/** 縁取りを出し始めてからの時間 */
let ringAt = 0;
function select(d: Dev | null): void {
  shots.sel = d;
  ringAt = 0;
  card.hidden = !d;
  if (d) {
    const { name, text: t } = infoOf(d);
    setText($('h3', card), name);
    setText($('p', card), t);
  }
  sync();
}
const step = (k: number): void => {
  const i = INFOS.findIndex((q) => q.id === shots.sel);
  select(INFOS[(i + k + INFOS.length) % INFOS.length].id);
};
$('#lxg-prev').addEventListener('click', () => step(-1));
$('#lxg-next').addEventListener('click', () => step(1));
$('#lxg-shut').addEventListener('click', () => {
  select(null);
  canvas.focus({ preventScroll: true });
});
fig.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && shots.sel && !e.defaultPrevented) {
    e.preventDefault();
    e.stopPropagation();
    select(null);
  } else if (e.key === ' ' && e.target === canvas) {
    e.preventDefault();
    run(!playing);
  }
});

/* ---------- 場面の切り替え ---------- */
const mixTo = mixer.getContext('2d');
let drawn: Shot | null = null,
  frame = 0,
  mixed = -1;
const ratio = (): number => (canvas.clientWidth < 700 ? 2 : 1.75);
/** 切り替わる前の絵を重ね、次の絵へ溶け込ませる */
function melt(ms = 700): void {
  if (RM.matches || !world || !drawn || !mixTo || mixed === frame) return;
  mixed = frame;
  /* 描いた絵は次のフレームで消えるので、写す直前にもう一度描く */
  world.st.draw(sim, drawn, ratio());
  mixer.width = canvas.width;
  mixer.height = canvas.height;
  mixTo.drawImage(canvas, 0, 0);
  /* 部品の名前と拡大図の囲みは、次の絵と同じ速さで出す */
  for (const el of [mixer, pip, $('#lxg-marks')]) {
    for (const a of el.getAnimations()) a.cancel();
    const old = el === mixer ? 1 : 0;
    el.animate([{ opacity: old }, { opacity: 1 - old }], { duration: ms, easing: 'ease-in-out' });
  }
}
sim.onCut = () => melt(900);
/** 場面を始めからにする前に呼ぶ。次のフレームは視点も切り替わるが、始めからになった場面で上書きしない */
function leave(): void {
  melt();
  mixed = frame + 1;
  skipped(0);
  world?.cam.release();
  if (world) world.cam.jump = true;
}
let laterOff: ReturnType<typeof setTimeout> | undefined;
/** 飛ばした時間を短く出す */
function skipped(s: number): void {
  clearTimeout(laterOff);
  setText(later, s ? `約 ${Math.round(s)} 秒後` : '');
  later.classList.toggle('on', s > 0);
  if (s) laterOff = setTimeout(() => later.classList.remove('on'), 2400);
}

/* ---------- 操作 ---------- */
const run = (on: boolean): void => {
  playing = on;
  sync();
};
const fast = new Toggle($('#lxg-x2'), { onChange: () => sync() });
const xray = new Toggle($('#lxg-xray'), {
  onChange: (on) => {
    select(null);
    mechanism(on);
  },
});
const cut = new Toggle($('#lxg-power'), {
  onChange: (on) => {
    sim.power = !on;
    if (on) {
      shots.mech = 'auto';
      world?.cam.release();
      playing = true;
    }
    select(null);
  },
});
new Toggle($('#lxg-snd'), { onChange: (on) => snd.set(on) });
/** 「しくみ」を見せる。見る物がないときは列車を呼ぶ */
function mechanism(on: boolean): void {
  xray.set(on);
  shots.xray = on;
  world?.cam.release();
  if (!on) {
    sim.power = true;
    cut.set(false);
  } else if (!sim.trains.length && sim.th >= OPEN) sim.call();
  sync();
}
const view = new PickMenu<Choice>($('#lxg-view'), (v) => {
  select(null);
  world?.cam.release();
  shots.choose(v);
  if (v === 'driver' && shots.driven() < 0) sim.call();
  sync();
});
const devs = new PickMenu<Dev>($('#lxg-devs'), (v) => select(v));
new PickMenu<Story>($('#lxg-if'), (v) => begin(v));
function begin(v: Story): void {
  leave();
  select(null);
  mechanism(false);
  fast.set(false);
  sim.start(v);
  shots.begin();
  run(true);
  /* 押したボタンは隠れるので、選択を映像へ移す */
  canvas.focus({ preventScroll: true });
}
again.addEventListener('click', () => {
  if (sim.story) begin(sim.story);
});
$('#lxg-back').addEventListener('click', () => {
  leave();
  sim.reset();
  select(null);
  run(true);
  canvas.focus({ preventScroll: true });
});
call.addEventListener('click', () => {
  sim.call();
  run(true);
});
play.addEventListener('click', () => run(!playing));

/** ボタンの表示を、今の場面に合わせる */
function sync(): void {
  const tale = !!sim.story,
    name = playing ? '一時停止' : '再生';
  play.toggleAttribute('data-on', playing);
  play.setAttribute('aria-label', name);
  play.title = name;
  for (const [id, on] of [
    ['x2', !tale],
    ['xray', !tale],
    ['devs', !tale],
    ['call', !tale],
    ['if', !tale && !shots.xray],
    ['power', !tale && shots.xray],
    ['back', tale],
    ['again', tale && sim.done],
  ] as const)
    $(`#lxg-${id}`).hidden = !on;
  const list = viewsOf(tale, shots.xray);
  for (const b of $$('.pk-l button', $('#lxg-view'))) b.hidden = !list.includes(b.dataset.v as Choice);
  view.set(shots.picked);
  devs.set(shots.sel ?? ('' as Dev));
  title.hidden = !tale;
  setText(title, IFS.find((q) => q.v === sim.story)?.name ?? '');
  fig.classList.toggle('lxg-map', (tale || shots.xray) && !shots.sel);
  fig.classList.toggle('lxg-tale', tale);
}

/* ---------- 毎フレーム ---------- */
/** 警報灯と発光機の点滅に使う時間。映像が 2 倍速でも実際の速さで進める */
const sig = { alarm: -1, flash: -1 };
let rest = 0,
  clock = 0,
  white = 0,
  now: Want = shots.want(),
  said = '';
const count = (t: number, on: boolean, dt: number): number => (on ? (t < 0 ? 0 : t + dt) : -1);
function advance(dt: number, rate: number): void {
  rest += dt * rate;
  for (let n = 0; rest >= TICK; n++) {
    rest -= TICK;
    sim.tick(TICK);
    for (const h of sim.hits) ears.joint(h, ((n + h.f) * TICK) / rate);
    for (const e of sim.events) {
      if (e === 'skip') skipped(sim.skipped);
      else ears.horn();
    }
    sim.events.length = 0;
    sim.hits.length = 0;
  }
  sig.alarm = count(sig.alarm, sim.alarm >= 0, dt);
  sig.flash = count(sig.flash, sim.flash >= 0, dt);
  ears.ring(dt);
  clock += dt * rate;
}
/** 選んだ設備の縁取り。視点が着いてから 2 回点滅して消える。動きを減らす設定では、しばらく出してから消す */
function ring(settled: boolean): number {
  if (!shots.sel || !settled) return 0;
  if (RM.matches) return ringAt < 2 ? 1 : 0;
  return ringAt < 1.5 ? clamp(Math.sin((ringAt / 0.75 - 0.25) * 2 * Math.PI) * 1.6 + 0.8) : 0;
}
/** 拡大図の位置。遮断機の中と発光機のどちらかだけを出す */
function boxes(w: number, h: number, free: boolean): Pick<Shot, 'inside' | 'lamp'> {
  const thin = w < 600;
  if (now.key === 'brake' && !free)
    return {
      inside: null,
      lamp: {
        ...(thin ? { x: w - 170, y: 196, w: 160, h: 128 } : { x: w * 0.62, y: 176, w: 230, h: 176 }),
        cam: LAMP_CAM,
      },
    };
  if (white <= 0.9 || shots.sel || now.key.startsWith('detect')) return { inside: null, lamp: null };
  const side = Math.min(420, w * 0.42);
  return {
    inside: {
      ...(thin
        ? { x: 10, y: Math.round(h * 0.44), w: w - 20, h: Math.round(h * 0.56) - 122 }
        : { x: w - side - 12, y: 166, w: side, h: h - 238 }),
      cam: INNER_CAM(thin),
    },
    lamp: null,
  };
}
function render(dt: number, { st, cam, marks }: World): void {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    rate = playing ? (fast.on && !sim.story ? 2 : 1) : 0;
  frame++;
  shots.w = w;
  shots.h = h;
  snd.play(rate > 0);
  if (rate) advance(dt, rate);
  white = clamp(white + (shots.xray ? dt : -dt) / (RM.matches ? 0.001 : 0.6));
  now = shots.want();
  if (cam.aim(now.key, now.cam, dt)) melt();
  if (shots.sel && cam.settled) ringAt += dt;
  const ride = cam.free ? -1 : now.train,
    box = boxes(w, h, cam.free),
    shot: Shot = {
      cam: cam.cam,
      w: white,
      paper,
      sel: shots.sel,
      ring: ring(cam.settled),
      time: clock,
      driver: ride,
      sig,
      ...box,
    };
  st.draw(sim, shot, ratio());
  drawn = shot;
  ears.at(cam.cam, ride, now.key === 'gate' || now.key === 'all');
  ears.hum();

  const b = box.inside ?? box.lamp;
  pip.hidden = !b;
  pip.classList.toggle('lxg-lamp', !!box.lamp);
  if (b) pip.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
  marks.update({
    key: now.key,
    on: !shots.sel && (shots.xray ? white > 0.7 : now.key === 'brake'),
    ...box,
  });
  if (fig.classList.contains('lxg-map')) lineMap(line, sim, Math.max(200, line.clientWidth));
  const [a, v] = say(sim, shots.xray, shots.since);
  if (`${a}|${v}` !== said) {
    said = `${a}|${v}`;
    setText(text, a);
    setText(value, v);
    value.hidden = !v;
  }
  rush.hidden = rate < 2;
  const off = !sim.canCall();
  if (call.disabled !== off) call.disabled = off;
  if (sim.story && again.hidden === sim.done) sync();
}
const loop = frameLoop(
  (dt) => {
    if (!world || !shown) return false;
    render(dt, world);
    return true;
  },
  { maxDt: 0.1 },
);
const gl = watchGLLoss(
  canvas,
  { msg, view: fig, busy },
  {
    kept: () => false,
    stop: () => {
      world = null;
      snd.play(false);
    },
  },
);
const tone = (): void => {
  paper = getComputedStyle(fig).getPropertyValue('--lxg-paper').trim() === 'dark' ? 0.93 : 1;
};
async function start(): Promise<void> {
  const gfx = new Gfx(canvas);
  await gfx.prepare();
  if (gl.lost) return;
  const st = new Stage(gfx),
    cam = new Camera(st.solids, RM.matches);
  listen(canvas, cam);
  new Pointing(canvas, $('#lxg-tip'), { sim, st, gfx, cam, get: () => shots.sel, set: select });
  world = { st, cam, marks: new Marks($('#lxg-marks'), gfx, sim, st) };
  busy.hidden = true;
  loop.resume();
}
tone();
sync();
start().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、映像を表示できません。'));

onThemeChange(tone);
RM.addEventListener('change', (e) => {
  if (world) world.cam.calm = e.matches;
});
new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
  if (!shown) snd.play(false);
  else if (world) loop.resume();
}).observe(fig);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) snd.play(false);
});
initFullscreen({
  root: fig,
  btn: $<HTMLButtonElement>('#lxg-fs'),
  move: () => [[$('#lxg-snd'), $('#lxg-tr')]],
});
