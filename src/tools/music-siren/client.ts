/** サイレンのページの初期化: 操作 → 機械の状態 → 音・機械の図・断面・波・曲の図 */
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import type { Kind } from './core';
import { AHEAD, Machine } from './machine';
import { DIST, HOLE, NEAR, RATE, STROKE, VOL } from './params';
import { Roll } from './roll';
import { Slice } from './slice';
import { SONGS } from './songs';
import { Sound } from './sound';
import { HOLES, RPS, TONES } from './spec';
import { Stage } from './stage';
import { strip } from './strip';
import { Turn } from './turn';

initToolPage();

/* ---------- 部品 ---------- */
/** 保存の名前: 変えた回転数と穴の数・曲 */
const SET = 'set',
  SONG = 'song';
const sound = new Sound(VOL.v),
  c = new Machine(sound),
  turn = new Turn(),
  pp = $('#msr-pp'),
  crank = $('#msr-crank'),
  song = $<HTMLSelectElement>('#song'),
  wave = $<HTMLCanvasElement>('#msr-wave');
sound.busy = () => c.busy;
c.unpack(stored(SET));

/* ---------- 1 つの音 ---------- */
/** 押している音。−1 ならなし */
let held = -1;
function press(i: number): void {
  release();
  pick(i);
  held = i;
  void wake().then((ok) => {
    if (ok && held === i) c.press(i, true);
  });
}
function release(): void {
  if (held >= 0) c.press(held, false);
  held = -1;
}
function pick(i: number): void {
  if (c.pick === i && c.view === i) return;
  c.pick = c.view = i;
  sync();
}
async function wake(): Promise<boolean> {
  const ok = await sound.ready();
  setText($('#snd-msg'), ok ? '' : 'このブラウザでは音を鳴らせません。');
  return ok;
}

/* ---------- 演奏 ---------- */
/** 演奏を頼んだ回。準備を待つ間に止めたり替えたりしたら、始めない */
let ask = 0;
function play(on: boolean): void {
  const n = ++ask;
  if (!on) {
    c.stop();
    return;
  }
  void wake().then((ok) => {
    if (ok && n === ask && !c.playing) c.start();
  });
}
pp.addEventListener('click', () => play(!c.playing));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && c.playing) play(false);
});
/** ハンドルを押しているか */
let turning = false;
function turnBy(on: boolean): void {
  turning = on;
  if (!on) {
    c.crank = false;
    return;
  }
  /* 音の準備の前に回すと、ふたを開ける指示が届かない */
  void wake().then(() => {
    if (turning && c.kind === 'hand') c.crank = true;
  });
}
crank.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  crank.setPointerCapture(e.pointerId);
  turnBy(true);
});
crank.addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) turnBy(true);
});
for (const t of ['pointerup', 'pointercancel', 'keyup', 'blur']) crank.addEventListener(t, () => turnBy(false));

function setSong(id: string): void {
  const s = SONGS.find((v) => v.id === id) ?? SONGS[0];
  song.value = s.id;
  c.setSong(s);
}
const was = stored(SONG);
if (typeof was === 'string') setSong(was);
song.addEventListener('change', () => {
  setSong(song.value);
  if (c.song === SONGS[0]) forget(SONG);
  else store(SONG, c.song.id);
  play(true);
});

/* ---------- 図 ---------- */
const stage = new Stage(c, turn, press, release),
  slice = new Slice(c),
  roll = new Roll($<HTMLCanvasElement>('#msr-roll'), c, {
    press,
    release,
    pick,
    seek: (b, on) => {
      c.seek(b);
      if (on && !c.playing) play(true);
    },
  });

/* ---------- 数値 ---------- */
new ParamGroup([DIST, VOL], (v) => {
  sound.vol(v.vol);
  sound.far(v.dist > NEAR ? v.dist : 0);
});
/** 回転数と穴の数は機械と音ごとに持つので、行の値はそのつど入れ替える */
const dials = new ParamGroup<'rps' | 'stroke' | 'hole'>(
  [RATE, STROKE, HOLE],
  (v, k) => {
    if (!k) return;
    if (k === 'hole') {
      c.setHoles(v.hole);
      reshape();
    } else c.rate[c.kind] = v[k];
    const p = c.pack();
    if (p) store(SET, p);
    else forget(SET);
  },
  null,
  { save: false },
);
function dial(k: 'rps' | 'stroke' | 'hole', std: number, v: number): void {
  dials.update(k, { v: std });
  dials.set(k, v, { silent: true });
}

/* ---------- 機械の切り替え ---------- */
/** 今出している形。変わったときだけ作り直す */
const shown = { kind: '', stage: '', slice: '' };
function reshape(): void {
  const { kind } = c,
    all = `${kind} ${kind === 'music' ? c.holes : c.n()}`,
    one = `${kind} ${c.n()}`;
  if (kind !== shown.kind) stage.aim();
  if (all !== shown.stage) stage.shape();
  if (one !== shown.slice) {
    slice.shape();
    if (RM.matches) slice.still();
  }
  Object.assign(shown, { kind, stage: all, slice: one });
}
/** 画面を今の機械と音に合わせる */
function sync(): void {
  const { kind } = c,
    piston = kind === 'piston',
    music = kind === 'music';
  dial(piston ? 'stroke' : 'rps', RPS[kind], c.rate[kind]);
  dial('hole', music ? TONES[c.pick].n : HOLES[kind], c.n(c.pick));
  for (const [q, on] of [
    ['#msr-fogs', c.fog],
    ['#p-song', music],
    ['#p-cut', music],
    ['#p-rps', !piston],
    ['#msr-strokes', piston],
    ['#p-hole', !piston],
    ['#msr-crank', kind === 'hand'],
  ] as const)
    $(q).hidden = !on;
  setText($('#n-hole'), music ? `「${TONES[c.pick].name}」の穴` : '穴の数');
  reshape();
}
let fog: 'rotor' | 'piston' = 'rotor';
function setKind(k: Kind): void {
  release();
  ask++;
  c.setKind(k);
  sync();
}
const kind = new Choice<'music' | 'hand' | 'fog'>($('#msr-kind'), (k) => setKind(k === 'fog' ? fog : k));
choice<'rotor' | 'piston'>('fog', (k) => {
  fog = k;
  if (kind.value === 'fog') setKind(k);
});
/** 曲の間、鳴っている筒を断面に映すか */
let follow = false;
choice('cut', (v) => {
  follow = v === 'song';
});
const pace = new Choice<string>($('#msr-slow'), (v) => {
  slice.pace = Number(v);
});
sync();

/* ---------- 毎フレーム ---------- */
let visible = true,
  moved = false;
function draw(dt: number): void {
  c.tick(dt);
  let view = c.pick;
  if (follow && c.playing && c.kind === 'music') {
    const i = c.open.findLastIndex((v) => v > 0.6);
    view = i < 0 ? c.view : i;
  }
  if (view !== c.view) {
    c.view = view;
    reshape();
  }
  pp.classList.toggle('on', c.playing);
  pp.setAttribute('aria-label', c.playing ? '停止' : '再生');
  if (!visible) return;
  /* 動きを減らす設定では、鳴らしている間だけ動かす */
  const move = !RM.matches || c.busy;
  if (moved && !move) slice.still();
  moved = move;
  slice.pace = move ? Number(pace.value) : 0;
  if (move) turn.step(c.rps, c.kind === 'piston', dt);
  stage.draw(dt);
  slice.draw(dt);
  strip(wave, c, slice.pass);
  roll.draw(dt);
}
const frames = frameLoop(draw, { maxDt: 0.1 });
frames.start();
/* 図が画面の外にある間は描かない。曲の送りと音は続ける */
new IntersectionObserver((es) => {
  visible = es.at(-1)?.isIntersecting ?? true;
}).observe($('#hd-fig').closest('section') ?? $('#msr-stage'));
/* 画面が隠れたら、スマートフォンでは止める。PC では、間引かれるタイマで先まで送って曲を続ける */
let ticker: ReturnType<typeof setInterval> | undefined;
document.addEventListener('visibilitychange', () => {
  clearInterval(ticker);
  c.ahead = AHEAD;
  if (asleep()) {
    release();
    play(false);
    sound.rest();
  } else if (document.hidden && c.busy) {
    c.ahead = 2.5;
    c.tick(0);
    ticker = setInterval(() => c.tick(0.5), 500);
  }
});
