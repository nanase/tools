/** 水琴窟のページの初期化。条件・かめの形・しずくの進行・音・断面図をつなぐ */
import { GL_LOST, watchGL } from '@lib/gfx/context-loss';
import { glNote } from '@lib/gfx/gl-art';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, storeToggle } from '@lib/ui/store';
import { storedNumbers, storedOneOf } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { type Cam, type Frame, POUR_AT, POUR_S, pouring, toPlane, toScreen, viewOf } from './camera';
import { Closeup } from './closeup';
import { depthOf, Editor, Outline, THIN, WIDTHS } from './edit';
import { Engine, SIG_N } from './engine';
import { JarGL } from './jar-gl';
import { Labels } from './labels';
import { Pace } from './pace';
import { DIA, GAP, HGT, type JarKey, VOL, WAT } from './params';
import { CEIL, type Jar, radiusAt, SHAPES, type ShapeId } from './shapes';
import { Sound } from './sound';
import { PICK_AMP, ToneView } from './tone-view';

initToolPage();

const NO_SOUND = '音を出せませんでした。';
const NO_GL = 'このブラウザでは WebGL2 を使えないため、断面図を表示できません。';
/** 初めの形 */
const FIRST: ShapeId = 'kame';
/** 1 コマで進める時間の上限 [s] */
const FRAME_S = 0.05;
/** 画素の細かさの上限 */
const DPR_MAX = 1.75;
/** 空気の圧力を色にする倍率。弱まっていく揺れも見えるように、強さの差を縮める */
const AMP = 60,
  AMP_MAX = 2500;

const stage = $('#sk-stage'),
  cv = $<HTMLCanvasElement>('#sk-gl'),
  photoBox = $('#sk-photo'),
  tones = $('#sk-ring'),
  lead = $('#sk-lead'),
  dim = $('#sk-dim'),
  tip = $('#sk-tipp'),
  msg = $('#sk-msg'),
  editBtn = $('#sk-shape'),
  undo = $<HTMLButtonElement>('#sk-undo'),
  small = widthQuery('--max-760');

/* ---------- かめと音 ---------- */
const shape = new Outline(
  { a: [DIA.min / 2, DIA.max / 2], h: [HGT.min, HGT.max], w: [WAT.min, WAT.max] },
  storedOneOf(
    'shape',
    SHAPES.map((s) => s.id),
  ) ?? FIRST,
  DIA.v / 2,
  HGT.v,
  WAT.v,
);
{
  const pts = storedNumbers('points', WIDTHS);
  if (pts?.every((r) => r >= THIN && r <= shape.lim.a[1]) && Math.max(...pts) >= shape.lim.a[0]) {
    shape.r = pts;
    shape.preset = null;
  }
}
const sound = new Sound(),
  en = new Engine(shape.jar(), sound);
/* 動きを減らす設定では、操作するまでしずくを落とさない */
en.auto = !RM.matches;

/** 縮尺を固定している大きさ（点をドラッグしている間だけ） */
let hold: Partial<Frame> = {};
const samples = new Choice<ShapeId>($('#sk-pre'), (id) => {
  shape.use(id);
  reshape(true);
});

/** 初めのかめと同じか */
const asFirst = (): boolean =>
  shape.preset === FIRST && Math.round(shape.a * 2) === DIA.v && Math.round(shape.h) === HGT.v && shape.w === WAT.v;

/** かめを変えたので、図・響き・保存・ボタンを合わせる。done は、点を動かし終えたか */
function reshape(done: boolean): void {
  const jar = shape.jar();
  en.set(jar);
  samples.set(shape.preset ?? ('' as ShapeId));
  undo.disabled = asFirst();
  if (!done) {
    tip.hidden = true;
    hold = { a: hold.a ?? jar.a, h: hold.h ?? (editor.tall ? undefined : jar.h) };
    return;
  }
  hold = {};
  if (shape.preset === null) {
    store('points', shape.r);
    forget('shape');
  } else {
    forget('points');
    if (shape.preset === FIRST) forget('shape');
    else store('shape', shape.preset);
  }
  rows.set('dia', Math.round(shape.a * 2), { silent: true });
  rows.set('hgt', Math.round(shape.h), { silent: true });
  rows.set('wat', depthOf(shape.w), { silent: true });
  /* 変えた形の音を、すぐに聴けるようにする */
  en.drip();
}

const rows = new ParamGroup<JarKey>([DIA, HGT, WAT, GAP], (v, k) => {
  if (k === undefined || k === 'gap') en.setGap(v.gap);
  if (k === 'gap') return;
  shape.widen(v.dia / 2);
  shape.size(v.hgt, v.wat);
  en.set(shape.jar());
  undo.disabled = asFirst();
  if (k !== undefined && shape.w !== v.wat) {
    rows.set('wat', shape.w, { silent: true });
    rows.note('wat', `水面の上に空気が必要なので ${shape.w} cm までです。`, 'er');
  }
});
new ParamGroup([VOL], (v) => sound.vol(v.vol));
samples.set(shape.preset ?? ('' as ShapeId));

undo.addEventListener('click', () => {
  shape.use(FIRST, DIA.v / 2);
  shape.size(HGT.v, WAT.v);
  reshape(true);
});

/* ---------- 音 ---------- */
const soundBtn = $('#sk-snd');
async function play(on: boolean): Promise<void> {
  if (!on) sound.stop();
  const ok = !on || (await sound.start());
  setText('#snd-msg', ok ? '' : NO_SOUND);
  soundBtn.setAttribute('aria-pressed', String(sound.on));
  setText($('span', soundBtn), sound.on ? '音を止める' : '音を鳴らす');
}
soundBtn.addEventListener('click', () => {
  if (!sound.on) en.auto = true;
  void play(!sound.on);
});
$('#sk-one').addEventListener('click', () => en.drip());
/** 柄杓で注ぎ始めてからの時間 [s]。注いでいなければ −1 */
let pour = -1;
$('#sk-pour').addEventListener('click', () => {
  if (pour < 0) pour = 0;
});

/* ---------- 図 ---------- */
let editing = false,
  air = false,
  /** 0 で庭まで入る全体、1 でかめに寄る */
  near = 0,
  shown = true,
  field: Float32Array | null = null,
  placed = '';
const pace = new Pace(Math.min(DPR_MAX, devicePixelRatio));
const camera = (jar: Jar = en.jar): Cam =>
  viewOf(jar, hold, near, cv.clientWidth / Math.max(1, cv.clientHeight), small.matches);
const editor = new Editor($<SVGSVGElement>('#sk-hs'), shape, camera, reshape),
  labels = new Labels(stage),
  tone = new ToneView($<HTMLCanvasElement>('#sk-sp'), en, async () => {
    if (!sound.on) await play(true);
  }),
  sig = new Float32Array(SIG_N);

function edit(on: boolean): void {
  editing = on;
  for (const id of ['#sk-pts', '#sk-ed', '#sk-dim']) $(id).hidden = !on;
  editBtn.setAttribute('aria-pressed', String(on));
  setText($('span', editBtn), on ? '全体を表示' : 'かめの形を変える');
}
editBtn.addEventListener('click', () => edit(!editing));
/** 図の上の点がかめの中か */
function inJar(e: MouseEvent): boolean {
  const [x, y] = toPlane(camera(), e.offsetX, e.offsetY, cv.clientWidth, cv.clientHeight),
    { curve, a, h } = en.jar,
    up = (y - CEIL + h) / h;
  return up > 0 && up < 1 && Math.abs(x) < radiusAt(curve, up) * a + 1;
}
cv.addEventListener('pointermove', (e) => {
  cv.style.cursor = !editing && inJar(e) ? 'pointer' : '';
});
cv.addEventListener('click', (e) => {
  if (!editing && inJar(e)) edit(true);
});

for (const [id, fn] of [
  [
    '#sk-air',
    (on: boolean) => {
      air = on;
    },
  ],
  [
    '#sk-vph',
    (on: boolean) => {
      photoBox.hidden = !on;
    },
  ],
  [
    '#sk-vsp',
    (on: boolean) => {
      tones.hidden = !on;
    },
  ],
] as const) {
  const b = $(id);
  new Toggle(b, { onChange: fn });
  storeToggle(b);
}

let gl: JarGL | null = null,
  closeup: Closeup | null = null;
en.onModes = (m) => {
  gl?.setMesh(m.mesh);
  tone.reset();
};
en.onHit = (h) => closeup?.land(h, en.t);

const say = (text: string): void => {
  setText(msg, text);
  msg.hidden = false;
  glNote(msg);
  stage.classList.add('sk-nogl');
};
const watch = watchGL(
  cv,
  { lost: () => say(GL_LOST), text: say },
  {
    kept: () => false,
    stop: () => {
      gl = null;
    },
  },
);
async function openFigure(): Promise<void> {
  const g = new JarGL(cv);
  await g.init();
  if (watch.lost) return;
  gl = g;
  if (en.modes) g.setMesh(en.modes.mesh);
}
openFigure().catch((e: unknown) => watch.fail(e, NO_GL));
/* 拡大図を描けない環境では、拡大図だけを出さない */
async function openCloseup(): Promise<void> {
  const c = new Closeup($<HTMLCanvasElement>('#sk-ph'));
  await c.init();
  closeup = c;
}
openCloseup().catch(() => stage.classList.add('sk-noph'));

/** 図の縮尺か部品が変わったときだけ、名前・点・引き出し線を置き直す */
function place(c: Cam, w: number, h: number): void {
  const { jar } = en,
    key = JSON.stringify([
      c,
      w,
      h,
      jar.h,
      jar.w,
      jar.a,
      shape.r,
      pour >= 0,
      air,
      photoBox.hidden,
      closeup === null,
      tones.hidden,
      editing,
    ]);
  if (key === placed) return;
  placed = key;
  labels.place(c, jar, w, h, { small: small.matches, near: near > 0.5, editing, air, pouring: pour >= 0 }, [
    photoBox,
    tones,
  ]);
  editor.place(c, w, h);
  const cm = (v: number): string => (small.matches ? v.toFixed(0) : `${v.toFixed(0)} cm`),
    depth = small.matches ? '水' : '水の深さ';
  setText(dim, `最大内径 ${cm(jar.a * 2)}・高さ ${cm(jar.h)}・${depth} ${depthOf(jar.w)} cm`);
  if (!closeup || photoBox.hidden || small.matches || editing) lead.setAttribute('d', '');
  else {
    const [x, y] = toScreen(c, -2.5, CEIL - jar.h + jar.w, w, h),
      r = photoBox.getBoundingClientRect(),
      s = stage.getBoundingClientRect();
    lead.setAttribute('d', `M${r.right - s.left} ${r.bottom - s.top - 40}L${x} ${y}`);
  }
}

frameLoop(
  (dt) => {
    en.step(dt);
    if (pour >= 0) {
      const was = pour;
      pour += dt;
      if (was < POUR_AT && pour >= POUR_AT) {
        /* 止めていたしずくも、注いだ水が届いてから落とし始める */
        en.auto = true;
        en.pour();
      }
      if (pour > POUR_S) pour = -1;
    }
    const goal = editing ? 1 : 0;
    near = RM.matches || Math.abs(goal - near) < 0.002 ? goal : near + (goal - near) * (1 - Math.exp(-dt * 5));
    if (!shown) return;
    pace.tick(dt * 1000);
    const c = camera(),
      w = cv.clientWidth,
      h = cv.clientHeight,
      m = en.modes,
      now = m && en.now(m),
      one = m && tone.step(dt, m);
    let amp = 0;
    if (m && now && air) {
      /* 音を選んでいる間は、その音だけの揺れの形を見せる */
      field = en.field(m, one ?? now.x, field);
      const loud = one ? PICK_AMP : Math.hypot(...now.e);
      if (loud > 1e-6) amp = Math.min(AMP_MAX, AMP * (loud / PICK_AMP) ** -0.55);
      en.radiate(m, sig);
    }
    gl?.draw(
      {
        cam: c,
        jar: en.jar,
        time: en.t,
        hits: en.hits.map((q) => [en.t - q.t, 1] as const),
        drops: en.beads(),
        field: air && !en.waiting ? field : null,
        amp,
        ladle: pour >= 0 ? pouring(pour) : null,
        sig: air ? sig : null,
        sigK: amp * 1.5,
      },
      w,
      h,
      pace.dpr,
    );
    place(c, w, h);
    if (!photoBox.hidden) closeup?.draw(en.t, en.fall, pace.dpr);
    if (m && now && !tones.hidden) tone.draw(m, now.e, Math.min(2, devicePixelRatio));
  },
  { maxDt: FRAME_S },
).start();

/* 図が画面の外にある間は描かない。しずくと音は進める */
new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
}).observe(stage);

initFullscreen({ root: stage, btn: $<HTMLButtonElement>('#sk-fs') });
