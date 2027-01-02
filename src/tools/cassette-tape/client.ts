/** カセットテープのページのエントリポイント: 選んだ変化と音 → テープの音・デッキの立体・拡大図・波形 */
import { onPick } from '@lib/audio/gesture';
import { bindAudioFile } from '@lib/audio-input/audio-file';
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { autoPause } from '@lib/music/auto-pause';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { addRow, mark } from '@lib/ui/reset';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { Turn } from '@lib/ui/turn';
import { CAUSES, type Cause, type CauseId, causeOf, type Place, sayOf, strong, tapeOf } from './causes';
import type { Stereo } from './chunks';
import { drawCut } from './cut';
import { Deck } from './deck';
import { Fade } from './fade';
import { FS } from './head';
import { drawLink } from './link';
import { isLong, Look } from './look';
import { VOL } from './params';
import type { Name } from './parts';
import { Sound } from './sound';
import { fromFile, LONG, load, OPEN, SOURCES, type SourceId } from './sources';
import { drawWave } from './wave';

initToolPage();

/* ---------- 状態 ---------- */
const stage = $('#cas-stage'),
  cutCv = $<HTMLCanvasElement>('#cas-cut'),
  waveCv = $<HTMLCanvasElement>('#cas-wave'),
  linkCv = $<HTMLCanvasElement>('#cas-link'),
  glCv = $<HTMLCanvasElement>('#cas-gl'),
  sndMsg = $('#snd-msg'),
  small = widthQuery('--max-720');
let cause: Cause = CAUSES[0],
  tape = tapeOf(cause, 0);

/* ---------- 音 ---------- */
const sound = new Sound(VOL.v),
  look = new Look(sound),
  env = (s: number): number => sound.level(s);
new ParamGroup<'vol'>([VOL], (v) => sound.volume(v.vol));
const toggle = new Toggle($('#cas-play'), { onChange: (on) => void play(on) });
async function play(on: boolean): Promise<void> {
  toggle.set(on);
  setText(sndMsg, '');
  if (on) {
    const went = sound.start();
    grabbable();
    redraw();
    if (await went) return;
    toggle.set(false);
    setText(sndMsg, '音を出せませんでした。');
  } else sound.stop();
  grabbable();
  redraw();
}
/** 止まっている間に選んだら鳴らし始める */
const begin = (): void => {
  if (!sound.on) void play(true);
};
autoPause(sound, { pause: () => void play(false), hidden: () => undefined });
new Choice<'orig' | 'tape'>($('#cas-ab'), (v) => sound.hear(v === 'tape'));
onPick($('#cas-ab'), begin);

/* ---------- 聴く音 ---------- */
const FIRST: SourceId = 'jazz',
  KEY = 'k:cas-src',
  ids = SOURCES.map((s) => s.v),
  fileItem = $(`#cas-src [data-v="file"]`),
  fileMsg = $('#cas-fmsg');
fileItem.hidden = true;
/** 鳴らせる状態の音（まだなければ null）と、頼んでいる音 */
let src: SourceId | null = null,
  asked: SourceId = FIRST,
  /** 転写を選ぶ前の音。転写から離れたら戻す */
  back: SourceId | null = null,
  file: { x: Stereo; name: string } | null = null,
  job = 0,
  loading = false;
const nameOf = (id: SourceId): string => (id === 'file' ? file?.name : SOURCES.find((s) => s.v === id)?.name) ?? '';
function label(id: SourceId): void {
  srcMenu.set(id);
  setText(srcMenu.btn, `音：${nameOf(id)}`);
  mark();
}
/** 音を掛け替える。利用者が選んだ音なら、読み込めたときに保存する（ファイルの音は、次に開いたときには無い） */
async function use(id: SourceId, keep = false): Promise<void> {
  const mine = ++job;
  asked = id;
  loading = true;
  label(id);
  setText(sndMsg, '');
  $('#cas-busy').hidden = false;
  try {
    const x = id === 'file' ? file?.x : await load(id, import.meta.env.BASE_URL);
    if (mine !== job || !x) return;
    src = id;
    if (keep && (id === FIRST || id === 'file')) forget(KEY);
    else if (keep) store(KEY, id);
    sound.thread(x);
    look.jump(cause, tape);
  } catch {
    if (mine !== job) return;
    asked = src ?? id;
    label(asked);
    if (!src) void play(false);
    setText(sndMsg, '曲を読み込めませんでした。もう一度選んでください。');
  }
  loading = false;
  $('#cas-busy').hidden = true;
  redraw();
}
/** 利用者が選んだ音 */
function choose(id: SourceId): void {
  back = null;
  void use(id, true);
}
const srcMenu = new PickMenu<SourceId | typeof OPEN>($('#cas-src'), (v) => {
  /* 読み込めなかった音は、同じ項目を選び直せる */
  if (v !== OPEN && (v !== asked || (v !== src && !loading))) choose(v);
});
onPick($('#cas-src'), begin, `[data-v]:not([data-v="${OPEN}"])`);
addRow($('#cas-src'), { isMod: () => asked !== FIRST && !back, reset: () => choose(FIRST) });

let picked: Stereo | null = null;
const opener = $(`#cas-src [data-v="${OPEN}"]`),
  fileIn = $<HTMLInputElement>('#cas-file');
/* iPhone の Safari は、押した操作の中で動かさないと、読み込んだあとに鳴らせない */
for (const el of [opener, fileIn]) el.addEventListener('click', () => void sound.wake());
bindAudioFile({
  input: fileIn,
  button: opener,
  drop: $('.cas-page'),
  msg: fileMsg,
  max: LONG,
  context: () => new OfflineAudioContext(2, 1, FS),
  take: (b) => {
    picked = fromFile(b);
  },
  onLoad: () => {
    if (!picked) return;
    const name = (fileMsg.textContent ?? '').replace(/・[^・]*$/, '').replace(/\.[^.]+$/, '');
    file = { x: picked, name };
    picked = null;
    setText(fileMsg, '');
    fileItem.hidden = false;
    setText($('small', fileItem), name);
    choose('file');
    begin();
  },
});

/* ---------- 変化 ---------- */
const knobs = new ParamGroup<string>(
  CAUSES.flatMap((c) => (c.knob ? [c.knob.def] : [])),
  (_, k) => {
    if (k && k === cause.knob?.def.k) apply();
  },
  null,
  { save: false },
);
const real = new Choice<'real' | 'more'>($('#cas-real'), (v) => {
  const k = cause.knob;
  if (k?.real !== undefined) knobs.set(k.def.k, v === 'real' ? k.real : k.def.v);
});
onPick($('#cas-real'), begin);
/** 選んでいる変化の値を、音と図に当てる */
function apply(): void {
  const { knob } = cause,
    v = knob ? knobs.get(knob.def.k) : 0;
  tape = tapeOf(cause, v);
  sound.record(tape);
  setText($('#cas-say'), sayOf(cause, v));
  $('#cas-real').hidden = knob?.real === undefined;
  if (knob) real.set(strong(knob, v) ? 'more' : 'real');
  look.tune(cause, tape);
  redraw();
}
const causeMenu = new PickMenu<CauseId>($('#cas-cause'), (id) => {
  if (id !== cause.id) turnTo(id);
});
onPick($('#cas-cause'), begin, '[data-v]');
function turnTo(id: CauseId): void {
  const from = cause.place;
  cause = causeOf(id);
  causeMenu.set(id);
  setText(causeMenu.btn, `変化：${cause.name}`);
  for (const p of $$('#cas-dial [data-c]')) p.hidden = p.dataset.c !== id;
  if (cause.place !== from) glow = GLOW_TIME;
  /* 転写は、音の合間がないと聞こえない */
  if (id === 'print' && asked !== 'voice' && asked !== 'file') {
    back = asked;
    void use('voice');
  } else if (id !== 'print' && back) {
    const b = back;
    back = null;
    void use(b);
  }
  grabbable();
  apply();
  look.jump(cause, tape);
  mark();
}
addRow($('#cas-cause'), { isMod: () => cause !== CAUSES[0], reset: () => turnTo(CAUSES[0].id) });

/* ---------- 図 ---------- */
const deck = new Deck(glCv),
  turn = new Turn(
    stage,
    { yaw: 0, pitch: 0 },
    { yaw: 0.7, low: -0.4, high: 0.4 },
    { prefix: 'cas', perPx: 0.006, perKey: -0.08, changed: () => redraw() },
  );
/** 変化の起きる所の部品を、選んだ直後だけ光らせる */
const GLOW: Record<Place, readonly Name[]> = {
  all: [],
  head: ['can'],
  capstan: ['capstan', 'rubber'],
  tape: ['tape'],
  reel: ['pack1'],
};
const GLOW_TIME = 2.6;
let glow = 0,
  /** テープを送った時間 [s]。リールの回転に使う */
  ran = 0,
  /** 図の動き出しと止まり際の速さ（0〜1） */
  pace = 0,
  /** 図に出した、位置の飛んだ回数 */
  cuts = 0,
  /** 図を引いている間は、テープを自動では送らない */
  held = false,
  drawable = false,
  shown = true;
const fade = new Fade([cutCv, waveCv]),
  /** 動き出しと止まり際にかける時間 [s] */
  START = 0.5;
const gl = watchGLLoss(
  glCv,
  { msg: $('#cas-msg'), view: stage, busy: $('#cas-prep') },
  {
    kept: () => false,
    stop: () => {
      drawable = false;
    },
  },
);
/** cv を、CSS の大きさのまま描けるようにする */
function open(cv: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  return g && [g, w, h];
}
function paint(): void {
  if (drawable) {
    const k = RM.matches ? 0 : 0.55 * (glow / GLOW_TIME);
    deck.draw(glCv.clientWidth, glCv.clientHeight, pixelRatio(2), {
      ran,
      turn: turn.pose,
      glow: Object.fromEntries(GLOW[cause.place].map((n) => [n, k])),
    });
    const l = open(linkCv);
    if (l) drawLink(l[0], deck, cause.place, l[1], l[2], small.matches);
  }
  if (!sound.ready) return;
  if (cuts !== look.cuts) {
    cuts = look.cuts;
    fade.start();
  }
  const f = look.frame(cause.id, tape),
    c = open(cutCv),
    v = open(waveCv);
  if (c) drawCut(...c, f, env);
  if (v) drawWave(...v, f, cause, env);
  fade.lay();
}
const frames = frameLoop(
  (dt) => {
    const still = RM.matches;
    pace = Math.max(0, Math.min(1, pace + ((sound.going ? 1 : -1) * dt) / START));
    ran += dt * pace * deck.ease;
    if (!held && sound.ready && (sound.going || (pace > 0 && !isLong(cause.id)))) look.step(cause, tape, dt, pace);
    glow = still ? 0 : Math.max(0, glow - dt);
    const moving = drawable && deck.aim(cause.place, still ? Number.POSITIVE_INFINITY : dt);
    fade.step(dt);
    paint();
    return sound.on || moving || glow > 0 || pace > 0 || fade.on;
  },
  { maxDt: 0.1 },
);
/** 描き直す。図が画面の外にある間は、戻ったときに描く */
function redraw(): void {
  if (shown) frames.resume();
}
new IntersectionObserver((es) => {
  shown = es.at(-1)?.isIntersecting ?? true;
  if (shown) redraw();
  else frames.cancel();
}).observe(stage);
new ResizeObserver(redraw).observe(stage);

/* ---------- テープを引いて動かす ---------- */
const canDrag = (): boolean => !(sound.on && isLong(cause.id));
function grabbable(): void {
  stage.classList.toggle('cas-hold', canDrag());
}
for (const cv of [cutCv, waveCv]) {
  /** 図の幅に入るテープの長さ [サンプル] */
  const span = (): number => cause.span * FS,
    move = (ds: number): void => {
      look.drag(ds);
      redraw();
    };
  let x = 0;
  cv.addEventListener('pointerdown', (e) => {
    if (e.button || held || !canDrag()) return;
    held = true;
    x = e.clientX;
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!held || !cv.hasPointerCapture(e.pointerId)) return;
    move(((e.clientX - x) / cv.clientWidth) * span());
    x = e.clientX;
  });
  cv.addEventListener('lostpointercapture', () => {
    held = false;
  });
  cv.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d || e.altKey || e.ctrlKey || e.metaKey || !canDrag()) return;
    e.preventDefault();
    move((d * span()) / 20);
  });
}

/* ---------- 始める ---------- */
apply();
grabbable();
void use(storedOneOf(KEY, ids) ?? FIRST);
deck.init().then(
  () => {
    if (gl.lost) return;
    drawable = true;
    deck.aim(cause.place, Number.POSITIVE_INFINITY);
    $('#cas-prep').hidden = true;
    redraw();
  },
  (e: unknown) => gl.fail(e, glFailText(e, '立体図', 'ほかの図と音は使えます。')),
);
