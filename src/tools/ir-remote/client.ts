import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store, storeToggle } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { CASES, type CaseId, caseOf } from './cases';
import { type Fmt, POWER } from './code';
import { RoomGL } from './gl';
import { Link, type Pace } from './link';
import { drawMarks } from './marks';
import { type Grab, Stage } from './stage';
import { type Box, Waves, type Zoom } from './waves';

initToolPage();

const fig = $('#ir-fig');
const view = $('#ir-room');
const roomCv = $<HTMLCanvasElement>('#ir-gl');
const over = $<HTMLCanvasElement>('#ir-ov');
const hit = $('#ir-hit');
const wav = $('#ir-wav');
const busy = $('#ir-busy');
const res = $('#ir-res');
const say = $('#ir-say');
const led = $('#ir-led');
const note = $('#ir-note');
const { fontFamily: sans } = getComputedStyle(document.body);
const mono = '"Fira Mono",ui-monospace,monospace';

/* ---------- 送信と受信 ---------- */
const still = RM.matches;
const link = new Link(!still, still, {
  shot: () => {
    stage.pattern();
    waves.fit();
  },
  tv: () => paintTv(),
});
const stage = new Stage(link, roomCv);
const waves = new Waves(link, sans, mono, (z) => zoom.set(z));

const screen = document.createElement('canvas');
screen.width = 640;
screen.height = 360;
function paintTv(): void {
  const g = screen.getContext('2d');
  if (!g || !stage.gl) return;
  link.tv.paint(g, screen.width, screen.height);
  stage.gl.screen(screen, link.tv.on);
}

/* ---------- 描画 ---------- */
let wave: Box;
let small = false;
let grab: Grab | null = null;
/** リモコンを動かしたので、届くかを確かめ直す。1 コマに 1 回にまとめる */
let moved = false;
/** リモコンを動かしたことがある。ドラッグの案内を消す */
let tried = false;
/** 結果のメッセージを読み上げるか。例を順に送っている間は読み上げない */
let heard = false;
/** 矢印キーで動かした後に送り直すまでの待ち */
let wait = 0;

/** 図の中の寸法。場所は style.css が決める */
function measure(): void {
  small = getComputedStyle(fig).getPropertyValue('--ir-m').trim() === 'small';
  const fold = fig.classList.contains('ir-shut');
  stage.resize(view.offsetLeft, view.offsetTop, view.clientWidth, view.clientHeight);
  const [x, w] = [wav.offsetLeft, wav.clientWidth];
  const map = wav.offsetTop + 6;
  wave = small
    ? { name: x, x, w, map, y: map + (fold ? 17 : 30), hs: [30, 24, 26, 20], gap: 20, small, fold }
    : { name: 14, x, w, map, y: map + (fold ? 1 : 15), hs: [42, 32, 36, 25], gap: 9, small, fold };
}

function draw(dt: number): void {
  stage.draw(dt, !!grab);
  const g = fitContext(over, fig.clientWidth, fig.clientHeight, pixelRatio(2));
  if (!g) return;
  g.clearRect(0, 0, fig.clientWidth, fig.clientHeight);
  if (stage.gl)
    drawMarks(g, {
      l: link,
      box: stage.box,
      small,
      sans,
      see: stage.see,
      turning: grab === 'turn',
      hint: !small && !tried,
      at: stage.at,
    });
  waves.draw(g, wave);
  led.classList.toggle('ir-on', link.run && link.lit(link.t));
  setText('#ir-wide', `表示の幅 ${waves.width}`);
  setText(res, link.said);
  const { end } = link.shot.read;
  res.classList.toggle('ir-ng', end !== 'ok');
  fig.classList.toggle('ir-told', !!link.said);
}

const loop = frameLoop(
  (dt) => {
    if (moved) {
      moved = false;
      link.probe();
      place();
    }
    const run = link.step(dt);
    down(link.held || (link.run ? link.shot.n : 0));
    waves.step(dt);
    draw(dt);
    return run || waves.busy || stage.busy;
  },
  { maxDt: 0.1, noNegative: true },
);

/* ---------- 部屋の絵 ---------- */
const watch = watchGLLoss(
  roomCv,
  { msg: $('#ir-msg'), view: fig, busy },
  {
    kept: () => false,
    stop: () => {
      stage.gl = null;
      loop.start();
    },
  },
);
async function openRoom(): Promise<void> {
  const gl = new RoomGL(roomCv, stage.eye);
  await gl.prepare();
  if (watch.lost) return;
  stage.gl = gl;
  busy.hidden = true;
  paintTv();
  stage.pattern();
  place();
  loop.start();
}

/* ---------- リモコン ---------- */
const keys = $$<HTMLButtonElement>('#ir-rm button');
let shown = 0;
/** 押しているボタンの見た目。0 ならすべて戻す */
function down(n: number): void {
  if (n === shown) return;
  shown = n;
  for (const b of keys) b.classList.toggle('ir-down', Number(b.dataset.n) === n);
  stage.gl?.press(n || -1);
}
const place = (): void => stage.place(shown || -1);
/** 人が操作したので、デモを止めて結果を読み上げる */
function touched(): void {
  link.auto = false;
  if (heard) return;
  heard = true;
  res.setAttribute('role', 'status');
}
/** ボタン n の点滅を、今の条件と場所で送り始める */
function send(n: number): void {
  clearTimeout(wait);
  link.press(n);
  if (moved) place();
  moved = false;
  /* 止まっていた間の時間を足すと、実際の速さでは 1 コマで送り終わる */
  loop.rebase();
  loop.start();
}
function press(n: number): void {
  touched();
  send(n);
}
/** 押し下げたときに送ったボタン。続く click では送らない */
let sent = 0;
for (const b of keys) {
  const n = Number(b.dataset.n);
  b.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    link.held = n;
    /* 音量は押している間も変わり続けるので、離すのを待たない */
    sent = n > POWER ? n : 0;
    if (sent) press(n);
  });
  b.addEventListener('click', (e) => {
    if (!e.detail || sent !== n) press(n);
    sent = 0;
  });
  /* 長押しで出るメニューは、押し続ける操作を止めてしまう */
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
for (const k of ['pointerup', 'pointercancel'] as const)
  addEventListener(k, () => {
    link.held = 0;
    loop.start();
  });

/* ---------- 条件 ---------- */
const ids = CASES.map((c) => c.v);
/** 保存した条件を戻し終えたか。戻すときは、デモを止めない */
let ready = false;
const change = (): void => (ready ? press : send)(link.shot.n);
function choose(id: CaseId): void {
  link.c = caseOf(id);
  menu.set(id, id !== 'ok');
  setText(say, CASES.find((c) => c.v === id)?.say ?? '');
  change();
  place();
  stage.frame();
}
const menu = new PickMenu<CaseId>($('#ir-case'), (id) => {
  if (id === 'ok') forget('case');
  else store('case', id);
  choose(id);
});
const setPace = (v: Pace): void => {
  link.pace = v;
  note.hidden = !link.slow;
};
new Choice<Pace>($('#ir-pace'), (v) => {
  setPace(v);
  change();
});
new Choice<Fmt>($('#ir-fmt'), (v) => {
  link.fmt = v;
  change();
  waves.go(waves.zoom, small);
});
const zoom = new Choice<Zoom>($('#ir-zoom'), (v) => {
  waves.go(v, small);
  loop.start();
});
const see = $('#ir-see');
new Toggle(see, {
  onChange(on) {
    stage.see = on;
    loop.start();
  },
});
storeToggle(see);
const open = $('#ir-open');
new Toggle(open, {
  onChange(on) {
    fig.classList.toggle('ir-shut', !on);
    measure();
    loop.start();
  },
});
storeToggle(open);

/* ---------- 部屋の中のドラッグ ---------- */
let last: [number, number] = [0, 0];
/** つかんでからリモコンを動かした */
let dragged = false;
const point = (e: PointerEvent): [number, number] => {
  const r = fig.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
function shifted(): void {
  touched();
  moved = true;
  tried = true;
  setText(say, 'リモコンを動かしました。ボタンを押すと送ります。');
  loop.start();
}
function resend(): void {
  press(link.shot.n);
  stage.frame();
  setText(say, '動かした位置から送っています。');
}
hit.addEventListener('pointerdown', (e) => {
  if (!stage.gl || !e.isPrimary || e.button) return;
  last = point(e);
  grab = stage.grab(last, e.pointerType === 'mouse');
  if (!grab) return;
  dragged = false;
  hit.setPointerCapture(e.pointerId);
  e.preventDefault();
  hit.focus({ preventScroll: true });
});
/* リモコンをつかんだときは、ページをスクロールしない */
hit.addEventListener(
  'touchstart',
  (e) => {
    if (grab) e.preventDefault();
  },
  { passive: false },
);
hit.addEventListener('pointermove', (e) => {
  if (!grab || !e.isPrimary) return;
  const p = point(e);
  if (stage.drag(grab, last, p)) {
    dragged = true;
    shifted();
  } else loop.start();
  last = p;
});
for (const k of ['pointerup', 'pointercancel'] as const)
  hit.addEventListener(k, (e) => {
    if (!e.isPrimary) return;
    grab = null;
    if (dragged) resend();
    dragged = false;
    loop.start();
  });
hit.addEventListener('keydown', (e) => {
  const turn = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key] ?? 0;
  const go = { ArrowUp: 0.15, ArrowDown: -0.15 }[e.key] ?? 0;
  if (!turn && !go) return;
  e.preventDefault();
  stage.nudge(turn, go);
  shifted();
  clearTimeout(wait);
  wait = window.setTimeout(resend, 350);
});

/* ---------- 波形の移動と拡大 ---------- */
/** 触れている指の、波形の中の x */
const fingers = new Map<number, number>();
/** 2 本の指の間 */
let pinch = 0;
const waved = (): void => {
  touched();
  loop.start();
};
wav.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  wav.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, e.offsetX);
  pinch = 0;
  /* 上の線は全体を表すので、押した位置へ移る */
  if (!wave.fold && e.offsetY < 18 && waves.zoom !== 'all') waves.jump(e.offsetX / wave.w);
  waved();
});
wav.addEventListener('pointermove', (e) => {
  const x = fingers.get(e.pointerId);
  if (x === undefined) return;
  fingers.set(e.pointerId, e.offsetX);
  if (fingers.size > 1) {
    const [a, b] = fingers.values();
    const d = Math.max(20, Math.abs(a - b));
    if (pinch) waves.scale(pinch / d, (a + b) / 2 / wave.w);
    pinch = d;
  } else waves.move((x - e.offsetX) / wave.w);
  waved();
});
for (const k of ['pointerup', 'pointercancel'] as const)
  wav.addEventListener(k, (e) => {
    fingers.delete(e.pointerId);
    pinch = 0;
  });
/* ホイールは、波形を選んでいるときだけ使う。選んでいなければページをスクロールする */
wav.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey && document.activeElement !== wav) return;
    e.preventDefault();
    waves.scale(Math.exp(e.deltaY * 0.002), e.offsetX / wave.w);
    waved();
  },
  { passive: false },
);
wav.addEventListener('keydown', (e) => {
  const go = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key];
  const k = { ArrowUp: 0.8, ArrowDown: 1.25 }[e.key];
  if (go) waves.move(go);
  else if (k) waves.scale(k, 0.5);
  else return;
  e.preventDefault();
  waved();
});

/* ---------- 開始 ---------- */
new ResizeObserver(() => {
  measure();
  loop.start();
}).observe(fig);
measure();
const kept = storedOneOf('case', ids);
if (kept && kept !== 'ok') choose(kept);
else if (still) send(link.shot.n);
/* 選択肢の部品は、保存した値を戻したことをこの後に知らせる */
queueMicrotask(() => {
  ready = true;
});
openRoom().catch((e: unknown) =>
  watch.fail(e, 'このブラウザでは WebGL2 を使えないため、部屋の立体図を表示できません。'),
);
void document.fonts?.ready.then(() => {
  paintTv();
  loop.start();
});
loop.start();
