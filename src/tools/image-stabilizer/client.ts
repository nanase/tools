/** 手ぶれ補正のページのエントリポイント: 条件 → 撮影の再生 → 立体図・写真・光の点の軌跡・ぶれの大きさ */

import { pixelRatio } from '@lib/gfx/canvas';
import { type GLWatch, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { cssVars } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { Turn } from '@lib/ui/turn';
import { Darkroom } from './darkroom';
import { CASES, F, TE } from './params';
import { Photo } from './photo';
import { type Method, PIXEL_UM, VISIBLE_UM } from './shake';
import { Shoot } from './shoot';
import { Slides } from './slides';
import { boost, HOME, LIMIT, Stage } from './stage';
import { SUBJECTS } from './subjects';
import { drawTrace } from './trace';

initToolPage();

const film = $('#is-film'),
  photoCv = $<HTMLCanvasElement>('#is-ph'),
  loupeCv = $<HTMLCanvasElement>('#is-lp'),
  traceCv = $<HTMLCanvasElement>('#is-tr'),
  sans = cssVars()('--sans');
const s = new Shoot();

/* ---------- 撮影の再生 ---------- */
/** 1 回の撮影を見せる時間と、撮れた写真を見せておく時間 [s] */
const SHOW = 6,
  HOLD = 1.8;
/** 再生の位置 0〜1 と、終わってからの時間 */
let pos = 1,
  held = 0,
  playing = !RM.matches,
  dirty = true;
const span = (): number => s.te + 2 * s.side,
  time = (): number => pos * span() - s.side;
const redraw = (): void => {
  dirty = true;
};

/* ---------- 図 ---------- */
const turn = new Turn(film, HOME, LIMIT, { prefix: 'is', perPx: -0.007, perKey: 0.08, changed: redraw });
let stage: Stage | null = null,
  photos: readonly [Photo, Photo] | null = null,
  swell = 1;
/** 立体図と写真の片方だけを使えなくても、もう片方は動かす */
function watch(canvas: HTMLCanvasElement, box: HTMLElement, kept: () => boolean, stop: () => void): GLWatch {
  const [msg, busy] = [$('.is-msg', box), $('.busy-mark', box)];
  return watchGLLoss(canvas, { msg, view: box, busy }, { kept, stop });
}
const reason = (e: unknown, text: string): string =>
  isUnsupportedGL(e) ? 'このブラウザでは WebGL2 を使えないため、カメラの図と写真を表示できません。' : text;
async function openStage(): Promise<void> {
  const cv = $<HTMLCanvasElement>('#is-gl'),
    box = $('#is-view');
  let made: Stage | null = null;
  const w = watch(
    cv,
    box,
    () => false,
    () => {
      made?.drop();
      stage = null;
    },
  );
  try {
    made = new Stage(cv, $('#is-ov'));
    await made.init();
    if (w.lost) return;
    stage = made;
    $('.busy-mark', box).hidden = true;
  } catch (e) {
    w.fail(e, reason(e, 'カメラの図を表示できませんでした。'));
  }
  redraw();
}
const unread = $('#is-load'),
  slides = new Slides(redraw);
async function openPhotos(): Promise<void> {
  const box = $('#is-photo');
  try {
    const lab = new Darkroom(),
      w = watch(
        lab.canvas,
        box,
        () => !!photos,
        () => {
          lab.drop();
          photos = null;
        },
      );
    try {
      await lab.init();
      if (w.lost) return;
      photos = [new Photo(lab, slides, photoCv), new Photo(lab, slides, loupeCv, 8)];
      $('.busy-mark', box).hidden = true;
    } catch (e) {
      w.fail(e, reason(e, '写真を表示できませんでした。'));
    }
  } catch (e) {
    box.classList.add('nogl');
    $('.busy-mark', box).hidden = true;
    const msg = $('.is-msg', box);
    msg.hidden = false;
    setText(msg, reason(e, '写真を表示できませんでした。'));
  }
  redraw();
}

const state = $('#is-now'),
  /* style.css の詰め替えと同じ幅 */
  narrowly = widthQuery('--max-760');
function draw(): void {
  const t = time(),
    d = pixelRatio(2),
    narrow = narrowly.matches;
  if (photos) {
    const done = [photoCv, loupeCv].map((cv, i) => {
      const w = Math.round(cv.clientWidth * d);
      return photos?.[i].draw(s, t, w, i ? w : Math.round((w * 2) / 3));
    });
    unread.hidden = !done.includes('lost');
    $('#is-busy2').hidden = !unread.hidden || !done.includes('waiting');
  }
  drawTrace(traceCv, s, t, sans);
  const view = $('#is-view'),
    [w, h] = [view.clientWidth, view.clientHeight];
  stage?.draw(s, t, swell, turn.pose, { w, h, cx: w * (narrow ? 0.5 : 0.3), right: narrow ? w : w * 0.595 }, sans);
  setText(state, t < 0 ? 'シャッターが開く前' : t < s.te ? '露光中' : '撮れた写真');
  state.classList.toggle('on', t >= 0 && t < s.te);
}

/* ---------- 操作 ---------- */
const playBtn = $('#is-pp'),
  track = $('#is-trk'),
  thumb = $('#is-th'),
  open = $('#is-open');
function play(on: boolean): void {
  playing = on;
  playBtn.classList.toggle('on', on);
  playBtn.setAttribute('aria-label', on ? '一時停止' : '再生');
}
function seek(p: number): void {
  play(false);
  pos = clamp(p, 0, 1);
  redraw();
}
playBtn.addEventListener('click', () => {
  if (!playing && pos >= 1) pos = held = 0;
  play(!playing);
});
const grab = (e: PointerEvent): void => {
  const r = track.getBoundingClientRect();
  seek((e.clientX - r.left) / r.width);
};
track.addEventListener('pointerdown', (e) => {
  track.setPointerCapture(e.pointerId);
  grab(e);
});
track.addEventListener('pointermove', (e) => {
  if (track.hasPointerCapture(e.pointerId)) grab(e);
});
const KEYS: Partial<Record<string, number>> = {
  ArrowRight: 0.02,
  ArrowUp: 0.02,
  ArrowLeft: -0.02,
  ArrowDown: -0.02,
  PageUp: 0.1,
  PageDown: -0.1,
  Home: -1,
  End: 1,
};
track.addEventListener('keydown', (e) => {
  const d = KEYS[e.key];
  if (d === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  seek(pos + d);
});
$('#is-again').addEventListener('click', () => change({ shot: s.shot + 1 }));

/** 像の動きの長さ [µm] を画素の数にする */
function pixels(um: number): string {
  const n = um / PIXEL_UM;
  return n < 9.95 ? n.toFixed(1) : String(Math.round(n));
}
const length = (um: number): string =>
  um < 9.95 ? `${um.toFixed(1)} µm` : um < 9950 ? `${Math.round(um)} µm` : `${(um / 1000).toFixed(1)} mm`;
/** 数値と、時刻のつまみの下の表示 */
function read(): void {
  const go = s.subject.speed ? (s.flow(s.te) - s.flow(0)) * 1000 : 0;
  for (const [id, um] of [
    ['on', s.blur(true)],
    ['off', s.blur(false)],
    ['go', Math.abs(go)],
  ] as const) {
    setText(`#is-b-${id}`, pixels(um));
    setText(`#is-m-${id}`, `画素（${length(um)}）`);
    $(`#is-r-${id}`).classList.toggle('is-bad', um > VISIBLE_UM);
  }
  $('#is-r-go').hidden = !go;
  open.style.left = `${(s.side / span()) * 100}%`;
  open.style.width = `${(s.te / span()) * 100}%`;
  setText('#is-rate', `${Math.round(SHOW / span())} 倍のスロー再生`);
  setText('#is-hint', `揺れと部品の動きは ${swell} 倍に誇張・ドラッグで回転`);
}
/** 条件を変える。動いているときは初めから、止めているときは撮り終えた写真を見せる */
function change(o: Parameters<Shoot['update']>[0]): void {
  s.update(o);
  slides.retry();
  swell = boost(s);
  if (playing) pos = held = 0;
  else pos = 1;
  read();
  redraw();
}

/** 選んだ値を保存し、ボタンに選んだ項目の名前を出すメニュー。初めの項目が既定値になる */
function menu<V extends string>(
  id: string,
  items: readonly { v: V; name: string }[],
  text: (name: string, first: boolean) => string,
  pick: (v: V) => void,
): void {
  const key = `m:${id}`,
    m = new PickMenu<V>($(`#${id}`), (v) => {
      if (v === items[0].v) forget(key);
      else store(key, v);
      show(v);
      pick(v);
    }),
    show = (v: V): void => {
      const i = items.findIndex((x) => x.v === v);
      m.set(v, i > 0);
      setText(m.btn, text(items[i].name, !i));
    },
    saved = storedOneOf(
      key,
      items.map((x) => x.v),
    );
  if (saved === undefined) return;
  show(saved);
  pick(saved);
}
const group = new ParamGroup([F, TE], ({ f, te }) => change({ f, te })),
  method = new Choice<Method>($('#p-mt'), (v) => change({ method: v })),
  fix = new Toggle($('#is-on'), { onChange: (on) => change({ on }) });
menu(
  'is-case',
  CASES,
  (name) => `揺れ方：${name}`,
  (kind) => change({ kind }),
);
menu(
  'is-subject',
  SUBJECTS.map(({ id, name }) => ({ v: id, name })),
  (name) => `被写体：${name}`,
  (subject) => change({ subject }),
);
change({ ...group.values(), method: method.value, on: fix.on });

/* ---------- 始める ---------- */
const loop = frameLoop(
  (dt) => {
    if (playing) {
      if (stage) stage.time = (stage.time + dt) % 60;
      if (pos < 1) pos = Math.min(1, pos + dt / SHOW);
      else {
        held += dt;
        if (held > HOLD) pos = held = 0;
      }
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    thumb.style.left = `${pos * 100}%`;
    track.setAttribute('aria-valuenow', String(Math.round(pos * 100)));
    draw();
    track.setAttribute('aria-valuetext', state.textContent ?? '');
  },
  { maxDt: 0.05 },
);
const resized = new ResizeObserver(redraw);
for (const e of $$('#is-film,#is-film canvas')) resized.observe(e);
play(playing);
loop.start();
void openStage();
void openPhotos();
