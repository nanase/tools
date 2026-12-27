/** CD のページのエントリポイント: 入力 → プレーヤーの状態 → 図・読み取り結果・音 */

import { autoPause } from '@lib/music/auto-pause';
import { fixed } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { TRACKS, type TrackId } from '@lib/radio/tracks';
import { Choice, choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { Drive } from './drive';
import { Film, type Shown } from './film';
import { drawLightPath } from './light-path';
import { PARAMS, type PKey, START, VOL } from './params';
import { Sound } from './sound';
import { drawSpeed } from './speed-plot';
import { drawTape } from './tape';
import { BIT } from './tracks';

initToolPage();

/* ---------- 状態 ---------- */
const drive = new Drive({
  minute: START.when,
  steady: true,
  warp: START.warp,
  servo: true,
  aim: START.aim,
  depth: START.depth / 1000,
  off: START.off,
});
const { set, reader } = drive;
/** 回転を見せる速さ（実際を 1 とする） */
const SLOW = 1 / 20;
let running = !RM.matches,
  spin = SLOW,
  cut = true,
  db = VOL.v;
/** 条件が変わり、結果を求め直すか。図だけを描き直すか */
let stale = true,
  redraw = true,
  /** 開いたときは、保存した再生位置に初めから置く */
  placed = false;
const shown: Shown = { depth: set.depth, off: set.off, focus: 0 };
/** 図の値が条件に近づく速さ [1/s] */
const EASE = 12;

/* ---------- 図 ---------- */
const lightCv = $<HTMLCanvasElement>('#cd-light'),
  tapeCv = $<HTMLCanvasElement>('#cd-tape'),
  speedCv = $<HTMLCanvasElement>('#cd-speed');
const film = new Film(
  drive,
  () => {
    redraw = true;
  },
  (minute) => params.set('when', minute),
);
function draw(): void {
  film.draw(cut, shown);
  drawLightPath(lightCv, { gap: drive.gapAt(drive.angle), lift: drive.lift, err: drive.err });
  drawTape(tapeCv, reader, { at: drive.at / BIT, off: shown.off, focus: shown.focus });
}

/* ---------- 読み取り結果と音 ---------- */
const sound = new Sound(TRACKS[0].id, (e) => {
  snd.set(false);
  setText($('#snd-msg'), e === 'audio' ? '音を出せませんでした。' : '音源を読み込めませんでした。');
});
/** 速さの差がこれより小さければ、元のままとみなす */
const SAME = 0.003;
function heardText(): string {
  if (!running) return '停止中';
  if (!reader.ready) return '—';
  if (!reader.audible) return '出ない';
  const k = drive.pace;
  return Math.abs(k - 1) < SAME ? '元のまま' : `高さと速さが ${fixed(k, 2)} 倍`;
}
function tune(): void {
  sound.tune({ speed: running ? drive.pace : 0, db: running && reader.audible ? db : null });
}
function show(): void {
  const { rate, ready } = reader;
  setText($('#cd-rate'), !ready ? '—' : rate >= 0.9995 ? '100' : fixed(rate * 100, 1));
  setText($('#cd-contrast'), ready ? `${Math.round(reader.contrast * 100)} %` : '—');
  setText($('#cd-rpm'), `${Math.round(drive.rpm)} 回/分`);
  setText($('#cd-heard'), heardText());
  drawSpeed(speedCv, set.minute, set.steady);
  tune();
}

/* ---------- 時間を進める ---------- */
/** 図に出している値を条件に近づける。動いたら true */
function settle(dt: number): boolean {
  const k = RM.matches ? 1 : 1 - Math.exp(-dt * EASE),
    to: Shown = { depth: set.depth, off: set.off, focus: drive.blur };
  let moved = false;
  for (const key of ['depth', 'off', 'focus'] as const) {
    const d = to[key] - shown[key];
    if (!d) continue;
    shown[key] = Math.abs(d) < 1e-4 ? to[key] : shown[key] + d * k;
    moved = true;
  }
  return moved;
}
const frames = frameLoop(
  (dt, now) => {
    film.pace.tick(now);
    if (drive.seek(dt, RM.matches || !placed)) stale = true;
    placed = true;
    if (running) drive.turn(dt, spin);
    if (stale) {
      stale = false;
      redraw = true;
      drive.review();
      if (!running) drive.reread();
      show();
    }
    /* 読み取りの計算は重いので、1 コマに 1 つずつ進める */
    const first = !reader.ready;
    if (reader.work()) {
      stale = true;
      film.pace.skip();
      if (first && reader.ready) drive.reread();
    }
    if (settle(dt) || running || redraw) {
      redraw = false;
      draw();
    }
  },
  { maxDt: 0.05 },
);
/** 画面に見えている図・条件・結果。どれも見えない間は止める */
const seen = new Set<Element>();
const watcher = new IntersectionObserver((es) => {
  for (const e of es)
    if (e.isIntersecting) seen.add(e.target);
    else seen.delete(e.target);
  if (!seen.size) frames.cancel();
  else if (frames.resume()) film.pace.skip();
});
for (const el of [$('#cd-film'), tapeCv, $('#cd-low')]) watcher.observe(el);

/* ---------- 入力 ---------- */
const params = new ParamGroup<PKey>(PARAMS, (v) => {
  set.minute = v.when;
  set.warp = v.warp;
  set.aim = v.aim;
  set.off = v.off;
  set.depth = v.depth / 1000;
  db = v.vol;
  stale = true;
});
choice<TrackId>('song', (v) => {
  setText($('#snd-msg'), '');
  sound.select(v);
});
choice('rot', (v) => {
  set.steady = v === 'clv';
  stale = true;
});
choice('servo', (v) => {
  set.servo = v === '1';
  stale = true;
});
new Choice($('#cd-spin'), (v) => {
  spin = v === 'slow' ? SLOW : 1;
});
new Choice($('#cd-cut'), (v) => {
  cut = v === 'cut';
  redraw = true;
});
const run = new Toggle($('#cd-run'), {
  onChange: (on) => {
    running = on;
    show();
  },
});
run.set(running);
const snd = new Toggle($('#cd-snd'), {
  onChange: (on) => {
    setText($('#snd-msg'), '');
    if (on) sound.start();
    else sound.stop();
  },
});
/* スマートフォンで画面を隠したときと、ブラウザや OS が音を止めたときは、音を切る */
autoPause(sound, {
  pause: () => {
    snd.set(false);
    sound.stop();
  },
  hidden: () => undefined,
});
const resized = new ResizeObserver(() => {
  redraw = true;
  drawSpeed(speedCv, set.minute, set.steady);
});
for (const el of [$('#cd-film'), tapeCv, lightCv, speedCv]) resized.observe(el);
onThemeChange(() => {
  redraw = true;
  drawSpeed(speedCv, set.minute, set.steady);
});
