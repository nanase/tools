/** オートフォーカス: 写真の好きな所で 2 つの像のずれを測り、レンズを動かしてピントを合わせる */
import { GL_LOST, watchGL } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { glNote } from '@lib/gfx/gl-art';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { ContrastAF, type Match, match, PhaseAF, type Sample } from './af';
import { Blur, IMG, type Layer, noiseOf } from './blur';
import { Director, type Pace } from './director';
import { drawScale, lensAt, posOf, scaleAt } from './draw';
import { AREA, drawRace, drawTwin, signed, swept } from './figures';
import { Inside } from './inside';
import { focusDist, imageAt, SENSOR } from './optic';
import { EV, FNUM } from './params';
import { layersOf, load, seen } from './photos';
import { distance, inFocus, isNight, nearest, reading, result, type State, stage, type Thing } from './say';
import { SCENES, type Spot } from './scenes';

initToolPage();
const photo = $('#af-photo'),
  pic = $<HTMLCanvasElement>('#af-pic'),
  box = $('#af-box'),
  say = $('#af-say'),
  spots = $('#af-spots'),
  scale = $<HTMLCanvasElement>('#af-scale'),
  twin = $<HTMLCanvasElement>('#af-twin'),
  race = $<HTMLCanvasElement>('#af-race');
const inside = new Inside($('#af-art'), $('#af-light'), $('#af-top'));

/* ---------- 状態 ---------- */
let scene = SCENES[0],
  spot: Spot | null = scene.spots[0],
  /** 合わせる場所 [mm] */
  x = scene.spots[0].x,
  y = scene.spots[0].y,
  ev = EV.v,
  N = FNUM.v;
/** 描画の用意（WebGL2）と、いまの場面の写真。済むまでは操作を受けても測らない */
let blur: Blur | null = null,
  images: { k: string; ims: HTMLImageElement[] } | null = null,
  layers: Layer[] = [],
  /** layers の場面と昼夜 */
  version = '';
interface Got {
  sample: Sample;
  match: Match;
  /** 測ったときのレンズの位置 */
  s: number;
}
let got: Got | null = null,
  /** 測れなかった理由を選ぶための値。測れなかったときに 1 度だけ調べる */
  cause: { dark: boolean; sharp: number } | null = null,
  things: Thing[] = [],
  /** 測り始めたレンズの位置 */
  from = imageAt(0.95),
  path: [number, number][] = [],
  other: { path: [number, number][]; time: number; s: number; ok: boolean } | null = null;

const probe = (s: number): Sample => {
  if (!blur) throw new Error('blur');
  drawn.lens = '';
  return blur.measure(layers, { s, N }, { x, y, ...AREA }, noiseOf(ev, N));
};
const read = (s: number): Sample => {
  const sample = probe(s);
  got = { sample, match: match(sample), s };
  return sample;
};
const af = new PhaseAF(from, read, () => N),
  dir = new Director(af);
const ready = (): boolean => blur !== null && images?.k === scene.k;

/** 場面か昼夜が替わっていれば、層を作り直す */
function relight(): void {
  if (!blur || images?.k !== scene.k) return;
  const light = isNight(ev) ? 'night' : 'day',
    v = `${scene.k} ${light}`;
  if (v === version) return;
  version = v;
  blur.release();
  layers = layersOf(scene.k, images.ims, light);
}
function look(): void {
  relight();
  things = seen(layers, x, y, AREA.w, AREA.h);
  /* 候補の場所では、層の名前ではなく候補の名前で呼ぶ */
  const it = things.find((t) => t.u === spot?.u);
  if (it && spot) it.name = spot.name;
}
/** レンズの位置 s から測り始める */
function begin(s = af.drive.s): void {
  if (!ready()) return;
  look();
  af.drive.put(s);
  from = af.drive.s;
  other = null;
  cause = null;
  path = [[0, from]];
  dir.start();
  loop.resume();
}
/** 手でレンズを動かす */
function manual(s: number): void {
  if (!ready()) return;
  look();
  dir.stop();
  af.drive.put(s);
  from = af.drive.s;
  other = null;
  path = [];
  read(from);
  loop.start();
}
/** ピントの合う位置で測り直し、測れない理由が暗さか、模様の少なさかを見分ける */
function diagnose(b: Blur): { dark: boolean; sharp: number } {
  const o = { dark: false, sharp: 0 };
  for (const { u } of things) {
    const at = (noise: number): Sample => b.measure(layers, { s: imageAt(u), N }, { x, y, ...AREA }, noise),
      clean = at(0);
    o.sharp = Math.max(o.sharp, clean.contrast);
    o.dark ||= match(clean).ok && !match(at(noiseOf(ev, N))).ok;
  }
  drawn.lens = '';
  return o;
}
/** 同じ所から始めて、コントラスト方式で合わせる */
function compare(): void {
  const k = new ContrastAF(from, probe, () => N);
  const p: [number, number][] = [[0, from]];
  k.start();
  while ((k.busy || !k.drive.idle) && k.time < 2) {
    k.step(1 / 480);
    p.push([k.time, k.drive.s]);
  }
  other = { path: p, time: k.time, s: k.drive.s, ok: k.phase === 'done' && !!inFocus(things, k.drive.s, N) };
}

/* ---------- 描画 ---------- */
const piece = document.createElement('canvas'),
  face = document.createElement('canvas');
/** 立体図の板に使う切り抜きの大きさ [mm] と画素 */
const PIECE = { w: 17, h: 14, px: 24 } as const;
const FACE = { w: 420, h: 280 } as const;
piece.width = PIECE.w * PIECE.px;
piece.height = PIECE.h * PIECE.px;
face.width = FACE.w;
face.height = FACE.h;
/** 描き終えたもの。同じなら描き直さない。lens は blur にいま入っている像で、測ると中身が変わるので空にする */
const drawn = { piece: '', lens: '', pic: '' };
let at: [number, number, number, number] = [0, 0, PIECE.w, PIECE.h];

/** 立体図の板に置く物。合わせ終えたら合った物、それまでは選んだ場所の物 */
const subject = (): Thing =>
  (af.phase === 'done' ? nearest(things, af.drive.s) : things.find((t) => t.u === spot?.u)) ??
  things[0] ?? { name: '', u: 5 };

function drawPhoto(b: Blur): void {
  const s = af.drive.s,
    { u } = subject(),
    cut = [version, x, y, u].join();
  if (cut !== drawn.piece) {
    drawn.piece = cut;
    drawn.lens = '';
    const inner = (v: number, full: number, size: number): number => clamp(v, (size - full) / 2, (full - size) / 2);
    at = [inner(x, SENSOR.w, PIECE.w), inner(y, SENSOR.h, PIECE.h), PIECE.w, PIECE.h];
    b.expose(layers, { s: imageAt(u), N: 8 });
    const crop = [
      (at[0] - PIECE.w / 2) / SENSOR.w + 0.5,
      (at[1] - PIECE.h / 2) / SENSOR.h + 0.5,
      PIECE.w / SENSOR.w,
      PIECE.h / SENSOR.h,
    ] as const;
    piece.getContext('2d')?.drawImage(b.show('photo', piece.width, piece.height, { crop }), 0, 0);
  }
  const lens = [version, s.toFixed(4), N].join();
  if (lens !== drawn.lens) {
    drawn.lens = lens;
    b.expose(layers, { s, N });
  }
  const w = Math.min(IMG.w, Math.round(photo.clientWidth * Math.min(2, devicePixelRatio))),
    h = Math.round((w * SENSOR.h) / SENSOR.w),
    now = [lens, w, ev].join(),
    grain = isNight(ev);
  /* ノイズが見える暗さでなければ、レンズが止まっている間は描き直さない */
  if (!w || (now === drawn.pic && !grain)) return;
  drawn.pic = now;
  if (pic.width !== w || pic.height !== h) {
    pic.width = w;
    pic.height = h;
  }
  const noise = Math.min(0.2, noiseOf(ev, N) * 1.6);
  pic.getContext('2d')?.drawImage(b.show('photo', w, h, { noise, seed: grain ? Math.random() : 0 }), 0, 0);
  face.getContext('2d')?.drawImage(b.show('tint', FACE.w, FACE.h, { gain: 1.1 }), 0, 0);
}
function drawBox(tone: string): void {
  box.className = `af-box ${tone && `af-${tone}`}`;
  box.style.left = `${(x / SENSOR.w + 0.5) * 100}%`;
  box.style.top = `${(0.5 - y / SENSOR.h) * 100}%`;
}
/** 測った値。読み取りの途中は出さない */
function drawValues(): void {
  const early = dir.hold !== null && !swept(dir.hold) && af.reads === 1,
    q = early || af.phase === 'idle' || af.phase === 'fail' || af.phase === 'scan' ? null : af.first;
  setText('#af-o-shift', q ? `${signed(q.shift)} mm` : '—');
  setText('#af-o-move', q ? `${signed(q.delta)} mm` : '—');
  setText('#af-o-reads', af.phase === 'idle' ? '—' : `${af.reads} 回`);
}
function draw(b: Blur): void {
  const s = af.drive.s,
    /* 測れずに端まで動かして探す間は、測るたびに止めて見せない */
    lost = af.phase === 'fail' || af.phase === 'scan',
    hold = lost ? null : dir.hold,
    settled = dir.hold === null && af.drive.idle;
  if (af.phase === 'fail') cause ??= diagnose(b);
  if (!other && settled && (af.phase === 'done' || af.phase === 'fail')) compare();
  drawPhoto(b);
  if (got)
    drawTwin(twin, b, {
      ...got,
      match: { ...got.match, ok: got.match.ok && !lost },
      x,
      y,
      hold,
      moving: hold === null && af.busy,
      noise: noiseOf(ev, N),
    });
  const state: State = {
    phase: af.phase,
    s,
    N,
    delta: af.delta,
    things,
    spot,
    ...cause,
    slip: !!af.first && Math.abs(af.first.delta - (s - from)) > 0.4,
    back: af.phase === 'fail' && !af.drive.idle,
    other: other?.ok ? other.s : undefined,
  };
  const mark = (at: number): string => {
    const t = inFocus(things, at, N);
    return t ? distance(t.u) : reading(at);
  };
  const ended = af.phase === 'done' || af.phase === 'fail';
  drawRace(
    race,
    { path, time: af.time, ok: ended ? result(state)[0] === 'ok' : undefined, end: mark(s) },
    other && { ...other, end: mark(other.s) },
    things.map((t) => t.u),
  );
  /* レンズの行き先。測った像を見せている間は、ずれが決まってから出す */
  const to = hold !== null ? (af.last?.ok && swept(hold) ? s + af.delta : s) : af.busy ? af.drive.target : s,
    t = subject();
  inside.draw({ u: t.u, name: `${t.name} ${distance(t.u)}`, x, y, s, N, to, piece, at, face, photo: version });
  drawScale(scale, s, to);
  scale.setAttribute('aria-valuenow', String(Math.round((1 - posOf(s)) * 100)));
  scale.setAttribute('aria-valuetext', distance(focusDist(s)));
  const [tone, text] = stage(state, hold !== null, af.reads);
  drawBox(tone);
  if (say.textContent !== text) say.textContent = text;
  drawValues();
}
const log = (): void => {
  if (af.phase !== 'idle') path.push([af.time, af.drive.s]);
};
const loop = frameLoop(
  (dt) => {
    if (!blur || !ready()) return false;
    if (RM.matches) dir.finish(log);
    else {
      const was = dir.active;
      dir.tick(dt);
      if (was) log();
    }
    draw(blur);
    return dir.active || !inside.settled;
  },
  { maxDt: 0.05 },
);

/* ---------- 操作 ---------- */
new ParamGroup<'ev' | 'N'>([EV, FNUM], (v, k) => {
  ev = v.ev;
  N = v.N;
  /* 条件を替えたら、前と同じ位置から測り直す。手で動かした後なら、その位置で測るだけにする */
  if (!k) return;
  if (af.phase === 'idle') manual(af.drive.s);
  else begin(from);
});
new Choice<Pace>($('#af-pace'), (v) => {
  dir.pace = v;
});
const pick = (p: Spot | null): void => {
  spot = p;
  if (p) ({ x, y } = p);
  for (const b of $$('.chip', spots)) b.setAttribute('aria-pressed', String(b.dataset.k === p?.k));
};
spots.addEventListener('click', (e) => {
  const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k,
    p = scene.spots.find((q) => q.k === k);
  if (!p) return;
  pick(p);
  begin();
});
photo.addEventListener('click', (e) => {
  const r = photo.getBoundingClientRect(),
    /** 四角が写真からはみ出さない範囲 */
    inner = (v: number, full: number, size: number): number => clamp(v, (size - full) / 2, (full - size) / 2);
  x = inner(((e.clientX - r.left) / r.width - 0.5) * SENSOR.w, SENSOR.w, AREA.w);
  y = inner((0.5 - (e.clientY - r.top) / r.height) * SENSOR.h, SENSOR.h, AREA.h);
  pick(null);
  begin();
});
$('#af-go').addEventListener('click', () => begin());

const drag = (e: PointerEvent): void => {
  const r = scale.getBoundingClientRect();
  manual(scaleAt(e.clientX - r.left, r.width));
};
scale.addEventListener('pointerdown', (e) => {
  scale.setPointerCapture(e.pointerId);
  drag(e);
});
scale.addEventListener('pointermove', (e) => {
  if (scale.hasPointerCapture(e.pointerId)) drag(e);
});
/** キーごとの、目盛りの端から端までに対する動く量。右ほど遠い */
const KEYS: Record<string, number> = {
  ArrowLeft: 0.02,
  ArrowDown: 0.02,
  ArrowRight: -0.02,
  ArrowUp: -0.02,
  PageDown: 0.1,
  PageUp: -0.1,
  Home: 1,
  End: -1,
};
scale.addEventListener('keydown', (e) => {
  const d = KEYS[e.key];
  if (d === undefined) return;
  e.preventDefault();
  manual(lensAt(posOf(af.drive.s) + d));
});

/* 立体図のレンズをドラッグで動かす */
let grab: { x: number; s: number } | null = null;
const { top } = inside;
const over = (e: PointerEvent): boolean => {
  const r = top.getBoundingClientRect();
  return inside.hit(e.clientX - r.left, e.clientY - r.top);
};
top.addEventListener('pointerdown', (e) => {
  if (!over(e)) return;
  grab = { x: e.clientX, s: af.drive.s };
  top.setPointerCapture(e.pointerId);
});
top.addEventListener('pointermove', (e) => {
  top.style.cursor = grab ? 'grabbing' : over(e) ? 'grab' : '';
  if (grab) manual(grab.s + inside.pull(e.clientX - grab.x));
});
for (const t of ['pointerup', 'pointercancel'])
  top.addEventListener(t, () => {
    grab = null;
  });

/* ---------- 読み込み ---------- */
/** 選んだ場面の写真を読み込んでから測り始める */
async function open(): Promise<void> {
  const { k } = scene;
  dir.stop();
  photo.setAttribute('aria-busy', 'true');
  drawBox('');
  say.textContent = '写真を読み込んでいます。';
  let ims: HTMLImageElement[];
  try {
    ims = await load(k);
  } catch {
    if (k === scene.k) say.textContent = '写真を読み込めませんでした。ページを再読み込みしてください。';
    return;
  }
  if (k !== scene.k) return;
  images = { k, ims };
  got = null;
  photo.removeAttribute('aria-busy');
  begin();
}
new Choice($('#af-scene'), (v) => {
  const next = SCENES.find((q) => q.k === v);
  if (!next || next === scene) return;
  scene = next;
  for (const b of $$('.chip', spots)) b.hidden = b.dataset.s !== scene.k;
  pick(scene.spots[0]);
  if (blur) void open();
});

/** 写真の代わりにメッセージを出す */
const instead = (text: string): void => {
  const m = $('#af-msg');
  say.textContent = '';
  m.textContent = text;
  m.hidden = false;
  glNote(m);
  photo.classList.add('nogl');
};
const cv = document.createElement('canvas');
const gl = watchGL(
  cv,
  {
    /* 写真が残っていれば、写真の下の行へ出す */
    lost: (kept) => {
      if (kept) say.textContent = GL_LOST;
      else instead(GL_LOST);
    },
    text: (t) => instead(t),
  },
  {
    kept: () => drawn.pic !== '',
    stop: () => {
      dir.stop();
      blur = null;
      loop.cancel();
    },
  },
);
Blur.create(cv).then(
  (b) => {
    if (gl.lost) return;
    blur = b;
    void open();
  },
  (e: unknown) =>
    gl.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、写真を表示できません。'
        : '写真を準備できませんでした。ページを再読み込みしてください。',
    ),
);
new ResizeObserver(() => loop.start()).observe(photo);
