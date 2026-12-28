/** 天の川といて座A*のページのエントリポイント */

import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { onContextLoss, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { clamp } from '@lib/num/clamp';
import { nowDate, perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { Toggle } from '@lib/ui/toggle';
import { FIRST_YEAR, LAST_YEAR, PLACES, STOPS } from './controls';
import { angle, number, span, two, yearMonth } from './format';
import { SkyGL } from './gl';
import { mountHow } from './how';
import { type Band, credits, liveShare } from './layers';
import { NetworkError } from './net';
import { nextPeri, R0, S2, STARS, speed, starOf } from './orbit';
import { type Box, COVERED, Overlay, type Shown } from './overlay';
import type { Picture } from './picture';
import {
  DEPTH_MAX,
  fitView,
  fromPos,
  pictureWidth,
  ringStop,
  SEC,
  toPos,
  V_IR,
  V_LIVE,
  V_MAX,
  V_ORBIT,
  V_RADIO,
  type View,
  zoomBy,
} from './view';

initToolPage();
mountHow($('#mw-how'));

const fig = $('#mw-fig'),
  cv = $<HTMLCanvasElement>('#mw-gl'),
  top = $<HTMLCanvasElement>('#mw-cv'),
  busy = $('#mw-busy'),
  msg = $('#mw-msg');
const BASE = `${import.meta.env.BASE_URL}milky-way-center/`;
const notice = { msg, view: fig, busy };

/** 今日 [年] */
const today = ((d: Date) => {
  const y = d.getFullYear(),
    a = new Date(y, 0, 1).getTime();
  return y + (d.getTime() - a) / (new Date(y + 1, 0, 1).getTime() - a);
})(nowDate());

type BandChoice = Band | 'both';
const view: View = { v: V_MAX, cx: 0, cy: 0, w: 0, h: 0 };
let band: BandChoice = 'v';
/** 光の種類を自分で選んだか。選んだ後は、全体まで戻るまで縮尺で勝手に替えない */
let chosen = false;
/** 近赤外線の濃さ（0 は可視光、1 は近赤外線） */
let mix = 0;
let split = 0.5;
let year = today;
let playing = false;
let rate = 0.5;
let pick = S2.name;
/** 天体の名前の濃さと、最後に動かした時刻 [ms] */
let names = 0;
let moved = perfNow();
/** 近赤外線に替わったことを知らせる終わりの時刻 [ms] */
let noteEnd = 0;
/** 恒星の軌道に初めて着いたか。着いたら時間を進め始める */
let arrived = false;
let dirty = true;
let dpr = 1;
let sky: SkyGL | null = null;
/** 映像が画面の中にあるか */
let seen = true;

const shown: Shown & { time: boolean; info: boolean } = {
  size: false,
  name: true,
  mark: false,
  orbit: true,
  time: true,
  info: true,
};
const wake = (): void => {
  dirty = true;
};
const touch = (): void => {
  moved = perfNow();
  dirty = true;
};

/* ---------- 光の種類 ---------- */
const cut = $('#mw-cut');
const bandUI = new Choice<BandChoice>($('#mw-band'), (b) => {
  chosen = true;
  setBand(b);
});
function setBand(b: BandChoice): void {
  if (band === 'both') mix = b === 'i' ? 1 : 0;
  band = b;
  bandUI.set(b);
  cut.hidden = b !== 'both';
  touch();
}
function setSplit(x: number): void {
  split = clamp(x, 0.06, 0.94);
  fig.style.setProperty('--mw-cut', `${split * 100}%`);
  cut.setAttribute('aria-valuenow', String(Math.round(split * 100)));
  wake();
}
cut.addEventListener('pointerdown', (e) => cut.setPointerCapture(e.pointerId));
cut.addEventListener('pointermove', (e) => {
  if (cut.hasPointerCapture(e.pointerId)) setSplit((e.clientX - fig.getBoundingClientRect().left) / view.w);
});
cut.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key];
  if (!d) return;
  e.preventDefault();
  setSplit(split + d);
});

/* ---------- 縮尺 ---------- */
/** 近づく向きの速さ [縮尺の対数/秒]。＋ と − を押している間と、離した後のなめらかな止まり方に使う */
let vel = 0;
let hold = 0;
/** 自動で近づいている行き先の縮尺 [°] */
let goal = 0;

/** 想像図の深さ。0 は撮影された画像、1 は想像図、2 はいちばん拡大した想像図 */
let depth = 0;
/** 深さ 1 を、縮尺の対数でどれだけの拡大とみなすか */
const DEPTH_LOG = 1.6;
/** 段階のボタンなどで順に進む道のり。deep は想像図の深さ、そうでなければ縮尺を変える */
interface Leg {
  deep: boolean;
  from: number;
  to: number;
  start: number;
  ms: number;
}
let legs: Leg[] = [];
/** 想像図から撮影された画像へ戻ってきたか。戻った後のボタンは、さらに手前へ戻る */
let returned = false;
/** 手で近づいてブラックホールの画像に着いた時刻 [ms]。続けて回したホイールで、想像図まで行き過ぎないようにする */
let landed = 0;
const LAND = 350;

const ring = (): number => ringStop(view.w, view.h);
const atRing = (): boolean => view.v <= ring() * 1.001;
const atOrbit = (): boolean => view.v <= V_ORBIT * 1.001;

/** k 倍に近づく。ブラックホールの画像より先は、想像図の深さを変える */
function zoom(k: number): void {
  const d = Math.log(k),
    before = view.v;
  if (d < 0 && depth > 0) {
    const used = Math.min(-d, depth * DEPTH_LOG);
    setDepth(depth - used / DEPTH_LOG);
    if (-d - used > 1e-6) zoomSky(Math.exp(d + used));
    return;
  }
  zoomSky(k);
  const rest = d - Math.log(before / view.v);
  if (rest > 1e-6 && atRing()) setDepth(depth + rest / DEPTH_LOG);
}
function zoomSky(k: number): void {
  const before = view.v;
  zoomBy(view, k);
  const v = view.v;
  if (!chosen && before > V_IR && v <= V_IR && band === 'v') {
    setBand('i');
    noteEnd = perfNow() + 6000;
    setTimeout(wake, 6100);
  }
  if (!chosen && before <= V_IR && v > V_IR && band === 'i') setBand('v');
  if (before <= 200 && v > 200) chosen = false;
  if (!atRing()) {
    returned = false;
    pictureLost = '';
  }
  if (v < V_ORBIT * 5 && !arrived) {
    arrived = true;
    if (!RM.matches) setPlaying(true);
  }
  touch();
}
/** 自分で動かしたとき。自動の動きを止めてから縮尺を変える */
function zoomByHand(k: number): void {
  stop();
  const now = perfNow(),
    near = atRing();
  if (k > 1 && landed) {
    const rush = now - landed < LAND;
    landed = rush ? now : 0;
    if (rush) return;
  }
  if (k > 1 && !near) {
    zoomSky(k);
    if (atRing()) landed = now;
  } else zoom(k);
}
function stop(): void {
  if (goal) vel = 0;
  goal = 0;
  legs = [];
  wake();
}
/** 縮尺 v と想像図の深さ d まで、なめらかに移る。動きを減らす設定では、すぐに切り替える */
function fly(v: number, d = 0): void {
  stop();
  const far = Math.abs(Math.log(v / view.v)),
    calm = RM.matches,
    leg = (deep: boolean, from: number, to: number, ms: number): void => {
      legs.push({ deep, from, to, start: 0, ms: calm ? 0 : ms });
    };
  const away = far >= 0.01,
    mid = away ? 0 : depth;
  if (away && depth > 0) leg(true, depth, 0, 1600 * depth);
  if (away) leg(false, view.v, v, clamp(far * 420, 700, 5200));
  if (d !== mid) leg(true, mid, d, Math.abs(d - mid) * (d > mid ? 5000 : 2200));
}

/* ---------- 想像図 ---------- */
const hole = $<HTMLCanvasElement>('#mw-hole'),
  wait = $('#mw-wait');
let picture: Picture | null = null;
/** 想像図の用意。fail は通信の失敗などで、もう一度試せる。dead は描けないと分かった状態 */
let opened: 'none' | 'wait' | 'on' | 'fail' | 'dead' = 'none';
/** 想像図を出せない理由の文と、映像の上に出している文 */
let why = '',
  pictureLost = '';
/** 想像図の描画が止まったか。準備の途中でも起きる */
let gone = false;
onContextLoss(hole, {
  lost: () => {
    gone = true;
    opened = 'dead';
    why = '想像図の描画が止まりました。ページを再読み込みしてください。';
    picture?.hide();
    picture = null;
    if (depth > 0 || legs[0]?.deep) dropPicture();
  },
});
/** 想像図の計算と画像を用意する。ブラックホールの画像に近づくまでは読み込まない */
async function openPicture(): Promise<void> {
  if (opened === 'dead') dropPicture();
  if (opened === 'wait' || opened === 'on' || opened === 'dead') return;
  opened = 'wait';
  pictureLost = '';
  try {
    const { Picture } = await import('./picture');
    const p = await Picture.open(hole, fig, BASE, wake, RM.matches);
    if (gone) return;
    picture = p;
    opened = 'on';
  } catch (e) {
    if (gone) return;
    const lost = e instanceof NetworkError || e instanceof TypeError;
    opened = lost ? 'fail' : 'dead';
    why = lost
      ? '想像図を読み込めませんでした。通信の状態を確認して、もう一度お試しください。'
      : 'このブラウザでは想像図を表示できません。';
    if (legs[0]?.deep) dropPicture();
  }
  wake();
}
/** 想像図を出せないときは、撮影された画像に戻す */
function dropPicture(): void {
  legs = [];
  if (depth > 0 || atRing()) pictureLost = why;
  depth = 0;
  wake();
}
function setDepth(x: number): void {
  let d = clamp(x, 0, DEPTH_MAX);
  if (d > 0 && !picture) {
    /* 用意ができたら進めるよう、行き先を残して待つ。少しずつの拡大では、行き先を想像図にする */
    const to = sliding === pos ? Math.min(d, 1) : 1;
    if (!legs.length) legs = [{ deep: true, from: 0, to, start: 0, ms: RM.matches ? 0 : 5000 * to }];
    void openPicture();
    d = 0;
  }
  if (d > 0) {
    /* 想像図は画面の中心に描くので、ずらした分を移り始めに戻す */
    const left = clamp((COVERED - d) / Math.max(1e-6, COVERED - depth), 0, 1);
    if (d > depth) {
      view.cx *= left;
      view.cy *= left;
    }
  }
  if (d !== depth) returned = d === 0;
  depth = d;
  touch();
}
const goBtn = $('#mw-go');
goBtn.addEventListener('click', () => {
  if (goal || legs[0]?.deep) return stop();
  if (depth > 0.995) return fly(ring());
  if (atRing()) return depth === 0 && returned ? fly(V_ORBIT) : fly(ring(), 1);
  const next = atOrbit() ? ring() : V_ORBIT;
  if (RM.matches) return fly(next);
  stop();
  vel = 0;
  goal = next;
});
for (const [id, d] of [
  ['#mw-in', 1],
  ['#mw-out', -1],
] as const) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    b.setPointerCapture(e.pointerId);
    stop();
    hold = d;
    vel = d * 0.5;
  });
  /* キーボードと読み上げの操作では、押すごとに 1 段ずつ変える */
  b.addEventListener('click', (e) => {
    if (e.detail === 0) zoomByHand(1.4 ** d);
  });
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
/* 端まで進むとボタンが無効になり、ボタンにはイベントが届かないことがある */
for (const t of ['pointerup', 'pointercancel', 'blur'])
  window.addEventListener(t, () => {
    hold = 0;
  });
const pos = $<HTMLInputElement>('#mw-pos'),
  yearIn = $<HTMLInputElement>('#mw-year');
/** 動かしているスライダー。その間は、値を書き換えない */
let sliding: HTMLInputElement | null = null;
for (const el of [pos, yearIn]) {
  el.addEventListener('pointerdown', () => {
    sliding = el;
  });
  for (const t of ['pointerup', 'pointercancel', 'change'])
    el.addEventListener(t, () => {
      sliding = null;
      wake();
    });
}
pos.addEventListener('input', () => {
  const [v, d] = fromPos(Number(pos.value) / 1000, ring());
  stop();
  if (d === 0 && depth > 0) setDepth(0);
  zoomSky(view.v / v);
  if (d > 0) setDepth(d);
});
$('#mw-stops').addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('button')?.dataset.go,
    s = STOPS.find((q) => q.id === id);
  if (s) fly(Math.max(s.v, ring()), s.depth);
});

/* ---------- 映像の上の操作 ---------- */
/** 見る向きを変えられる所まで、想像図へ進んだか */
const inPicture = (): boolean => depth >= 0.9;
const fingers = new Map<number, [x: number, y: number]>();
let pinch = 0;
let press: { x: number; y: number; at: number } | null = null;
const apart = (): number => {
  const [a, b] = [...fingers.values()];
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};
top.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  top.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
  press = { x: e.offsetX, y: e.offsetY, at: perfNow() };
  stop();
  picture?.grab();
  if (fingers.size !== 2) return;
  pinch = apart();
  press = null;
});
top.addEventListener('pointermove', (e) => {
  const p = fingers.get(e.pointerId);
  if (!p) return;
  if (fingers.size === 1 && inPicture()) {
    const k = 2.6 / Math.min(view.w, view.h);
    picture?.look((p[0] - e.offsetX) * k, (p[1] - e.offsetY) * k, true);
    touch();
  } else if (fingers.size === 1 && depth === 0) {
    view.cx -= ((e.offsetX - p[0]) * view.v) / view.w;
    view.cy += ((e.offsetY - p[1]) * view.v) / view.w;
    fitView(view);
    touch();
  }
  fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (fingers.size !== 2) return;
  const d = apart();
  if (pinch > 0 && d > 0) zoomByHand(d / pinch);
  pinch = d;
});
top.addEventListener('pointerup', (e) => {
  if (press && fingers.size === 1 && Math.hypot(e.offsetX - press.x, e.offsetY - press.y) < 6) {
    if (perfNow() - press.at < 400) choose(e.offsetX, e.offsetY);
  }
  release(e);
});
const release = (e: PointerEvent): void => {
  fingers.delete(e.pointerId);
  pinch = 0;
  touch();
};
top.addEventListener('pointercancel', release);
/** 押した位置に近い恒星を選ぶ */
function choose(x: number, y: number): void {
  if (liveShare(view.v) < 1 || band === 'v' || depth > 0) return;
  const k = (view.w * SEC) / view.v;
  let best = 26;
  for (const s of STARS) {
    if (!s.path.length) continue;
    const [px, py] = s.at(year),
      d = Math.hypot(
        view.w / 2 - (view.cx * view.w) / view.v + px * k - x,
        view.h / 2 + (view.cy * view.w) / view.v - py * k - y,
      );
    if (d >= best) continue;
    best = d;
    pick = s.name;
  }
  wake();
}
top.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    vel = 0;
    const d = clamp(-e.deltaY * (e.deltaMode ? 30 : 1), -160, 160);
    zoomByHand(Math.exp(d * (e.ctrlKey ? 0.012 : 0.0022)));
  },
  { passive: false },
);
/** 矢印キーで見る向きを変える量 [rad] */
const TURNS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-0.1, 0],
  ArrowRight: [0.1, 0],
  ArrowUp: [0, -0.1],
  ArrowDown: [0, 0.1],
};
top.addEventListener('keydown', (e) => {
  const turn = inPicture() && !(e.altKey || e.ctrlKey || e.metaKey) && TURNS[e.key];
  if (turn) {
    e.preventDefault();
    picture?.look(...turn);
    touch();
    return;
  }
  const k = { '+': 1.25, ';': 1.25, '=': 1.25, ArrowUp: 1.25, '-': 0.8, ArrowDown: 0.8 }[e.key];
  if (!k || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  zoomByHand(k);
});

/* ---------- 時間 ---------- */
const playBtn = $('#mw-play'),
  rateSel = $<HTMLSelectElement>('#mw-rate');
function setPlaying(on: boolean): void {
  playing = on;
  playBtn.toggleAttribute('data-on', on);
  playBtn.setAttribute('aria-label', on ? '一時停止' : '再生');
  wake();
}
playBtn.addEventListener('click', () => {
  if (year >= LAST_YEAR) year = FIRST_YEAR;
  setPlaying(!playing);
});
yearIn.addEventListener('input', () => {
  setPlaying(false);
  year = Number(yearIn.value);
});
rateSel.addEventListener('change', () => {
  rate = Number(rateSel.value);
});
$('#mw-peri').addEventListener('click', () => {
  pick = S2.name;
  const t = nextPeri(S2, year + 0.6);
  year = (t > LAST_YEAR ? S2.tp : t) - 0.75;
  rate = 0.25;
  rateSel.value = '0.25';
  setPlaying(true);
});
fig.style.setProperty('--mw-now', String((today - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR)));

/* ---------- 表示するもの ---------- */
const keep = [...$$('[data-keep]', fig), $('#mw-fs'), cut];
/** 境目のつまみの左右に付く「可視光」「近赤外線」の幅 [px] */
const CUT_TEXT = 84;
/** 映像の上の操作を消してよいまでの時計 */
let idle = 0;
/** 操作している間は、映像の上のボタンを出す */
function stir(): void {
  fig.classList.add('mw-act');
  clearTimeout(idle);
  idle = window.setTimeout(() => fig.classList.remove('mw-act'), 2500);
}
for (const k of ['size', 'name', 'mark', 'orbit', 'time', 'info'] as const)
  new Toggle($(`#mw-o-${k}`), {
    onChange: (on) => {
      shown[k] = on;
      stir();
      wake();
    },
  });
for (const t of ['pointermove', 'pointerdown', 'keydown', 'focusin']) fig.addEventListener(t, stir);
initFullscreen({ root: fig, btn: $<HTMLButtonElement>('#mw-fs') });

/* ---------- 文字とボタンの状態 ---------- */
const bandBtns = $$<HTMLButtonElement>('#mw-band button');
/** 光の種類のボタンに反映した状態 */
let bandState = '';
const sizeBtn = $<HTMLButtonElement>('#mw-o-size'),
  markBtn = $<HTMLButtonElement>('#mw-o-mark'),
  ctl = $('#mw-ctl');
const orbitBtn = $<HTMLButtonElement>('#mw-o-orbit'),
  timeBtn = $<HTMLButtonElement>('#mw-o-time'),
  ringMark = $('#mw-stops span:nth-last-child(2)');
function sync(): void {
  const { v } = view,
    radio = v < V_RADIO,
    deep = liveShare(v) >= 1;
  /* 恒星の動きとブラックホールの画像は近赤外線と電波だけで見えるので、光の種類を選べなくする */
  if (deep && band !== 'i') setBand('i');
  const state = radio ? 'radio' : deep ? 'deep' : band;
  if (state !== bandState) {
    bandState = state;
    for (const b of bandBtns) {
      b.disabled = deep;
      /* ブラックホールの画像は電波なので、どの光も選ばれていない見た目にする */
      b.setAttribute('aria-pressed', String(!radio && b.dataset.v === band));
    }
  }
  const away = v > V_LIVE || radio;
  orbitBtn.disabled = timeBtn.disabled = away;
  /* 想像図には、比べる大きさも中心のマークも重ねない */
  const drawn = depth >= 0.2;
  sizeBtn.disabled = markBtn.disabled = drawn;
  const { size, name, mark, orbit, time, info } = shown;
  fig.classList.toggle('mw-bare', !(name || info || (!drawn && (size || mark)) || (!away && (orbit || time))));

  const tilt = picture?.tilt ?? 0;
  setText('#mw-place', drawn ? 'いて座A*の想像図' : (PLACES.find((p) => v >= p[0])?.[1] ?? ''));
  setText('#mw-width', drawn ? span(pictureWidth(v, depth)) : angle(v / SEC));
  setText('#mw-span', span(v));
  $('#mw-at').hidden = drawn || !span(v);
  setText(
    '#mw-src',
    drawn
      ? depth < 0.62
        ? '撮影と同じ細かさにぼかした想像図'
        : `計算で描いた図・真${picture?.below ? '下' : '上'}から ${tilt}°`
      : radio
        ? '電波で撮影された画像'
        : v < V_LIVE * 0.7 && band !== 'v'
          ? '観測から求めた軌道で描いた図'
          : '',
  );
  setText(
    '#mw-note',
    depth >= 0.97 && tilt > 50
      ? '観測から考えられる角度の外'
      : band === 'v' && v < 1.2
        ? '中心は塵に隠れて見えません'
        : band === 'i' && v > V_LIVE && perfNow() < noteEnd
          ? '塵に隠れるため近赤外線に切り替えました'
          : '',
  );
  $('#mw-info').hidden = !info;
  setText('#mw-credit', credits(view, band === 'both' ? ['v', 'i'] : [band], depth).join(' / '));
  top.setAttribute('aria-label', inPicture() ? LABEL_PICTURE : LABEL);

  const going = goal > 0 || !!legs[0]?.deep,
    deepest = depth > 0.995,
    back = deepest || (depth === 0 && atRing() && returned);
  setText(
    '#mw-go-t',
    going
      ? '止める'
      : deepest
        ? view.w < 600
          ? '戻る'
          : '撮影された画像へ戻る'
        : back
          ? '恒星の軌道へ戻る'
          : atRing()
            ? '想像図へ進む'
            : atOrbit()
              ? 'ブラックホールまで進む'
              : '中心まで進む',
  );
  goBtn.toggleAttribute('data-on', going);
  goBtn.toggleAttribute('data-back', !going && back);
  $<HTMLButtonElement>('#mw-in').disabled = depth >= DEPTH_MAX;
  $<HTMLButtonElement>('#mw-out').disabled = v >= V_MAX * 0.9999;
  const p = toPos(v, depth);
  if (sliding !== pos) pos.value = String(p * 1000);
  pos.style.setProperty('--p', String(p));

  const clock = deep && !radio && time;
  $('#mw-time').hidden = !clock || goal > 0;
  ctl.hidden = depth < 0.97;
  $('#mw-zoom').classList.toggle('mw-up', clock || !ctl.hidden);
  wait.hidden = !(opened === 'wait' && legs[0]?.deep);
  if (!clock) return;
  setText('#mw-date', yearMonth(year));
  $('#mw-future').hidden = year <= today + 0.05;
  if (sliding !== yearIn) yearIn.value = String(year);
  const o = starOf(pick),
    r = o.at(year)[2],
    kms = Math.round(speed(o, r) / 10) * 10;
  setText('#mw-star', pick);
  setText('#mw-speed', `秒速 ${kms >= 1e4 ? number(kms) : kms.toLocaleString('ja-JP')} km`);
  setText('#mw-dist', `いて座A*まで ${two(r * R0).toLocaleString('ja-JP')} 天文単位`);
}

/* ---------- 動き ---------- */
/** 縮尺を 1 コマ進める */
function travel(dt: number, now: number): void {
  if (goal) {
    /* 軌道からブラックホールまでは映る物が少ないので、速く進む */
    const far = goal < V_ORBIT * 0.9,
      max = far ? 2.3 : 0.46,
      slow = far ? 1.5 : 1,
      left = Math.log(view.v / goal);
    vel += (max - vel) * Math.min(1, dt * (far ? 2.6 : 1.6));
    if (left < slow) vel = Math.min(vel, max * (0.2 + 0.8 * Math.max(0, left / slow)));
    zoomSky(Math.min(Math.exp(vel * dt), view.v / goal));
    if (view.v <= goal * 1.0001) {
      goal = 0;
      vel = 0;
    }
  } else if (legs.length) follow(legs[0], now);
  else if (hold) {
    vel += (hold * 1.05 - vel) * Math.min(1, dt * 6);
    /* 撮影された画像と想像図の境目で一度止める。もう一度押すと先へ進む */
    const sky = depth === 0 && !(hold > 0 && atRing());
    if (sky) zoomSky(Math.exp(vel * dt));
    else setDepth(depth + (vel * dt) / DEPTH_LOG);
    const end = sky ? (hold > 0 ? atRing() : view.v >= V_MAX) : depth === 0 || depth === DEPTH_MAX;
    if (end) hold = vel = 0;
  } else if (Math.abs(vel) > 0.01) {
    vel *= Math.exp(-dt * 9);
    if (depth > 0) setDepth(depth + (vel * dt) / DEPTH_LOG);
    else zoomSky(Math.exp(vel * dt));
  } else vel = 0;
}
/** 段階のボタンなどで決めた道のりを進む */
function follow(l: Leg, now: number): void {
  /* 想像図の用意ができるまでは、撮影された画像のまま待つ */
  if (l.deep && l.to > 0 && !picture) {
    setDepth(l.to);
    return;
  }
  l.start ||= now;
  const k = l.ms ? clamp((now - l.start) / l.ms, 0, 1) : 1;
  if (l.deep) setDepth(l.from + (l.to - l.from) * k);
  else zoomSky(view.v / (l.from * (l.to / l.from) ** (k * k * (3 - 2 * k))));
  if (k === 1) legs.shift();
}
/** 前のフレームの時刻 [ms] */
let before = 0;
function step(dt: number, now: number): void {
  const raw = now - before;
  before = now;
  if (!sky || !seen) return;
  travel(dt, now);
  if (opened === 'none' && view.v < V_RADIO * 2) void openPicture();
  if (playing && view.v < V_LIVE && view.v > V_RADIO) {
    year += rate * dt;
    if (year >= LAST_YEAR) {
      year = LAST_YEAR;
      setPlaying(false);
    }
    wake();
  }
  /* 近赤外線の画像が届くまでは、可視光のままにする */
  const want = band === 'i' ? 1 : 0;
  if (band !== 'both' && mix !== want) {
    if (want === 0 || mix > 0 || sky.ready('i', view)) {
      mix = RM.matches ? want : clamp(mix + Math.sign(want - mix) * dt * 0.45, 0, 1);
      wake();
    } else sky.want('i', view);
  }
  /* 天体の名前は、動きが止まったら出す */
  const still = perfNow() - moved > 260 && !fingers.size,
    next = clamp(names + (still ? dt * 4 : -dt * 8), 0, 1);
  if (next !== names) {
    names = next;
    wake();
  }
  if (depth >= COVERED && picture && (dirty || turning)) {
    turning = picture.step(dt, raw, {
      w: view.w,
      h: view.h,
      ring: view.v,
      depth,
      names: shown.name && !legs.length ? names : 0,
      calm: RM.matches,
      held: fingers.size > 0,
    });
    if (picture.tilt !== tilted) wake();
    tilted = picture.tilt;
  }
  if (!dirty) return;
  dirty = false;
  render();
}
/** 想像図がまだ動いているか */
let turning = true;
let tilted = 0;
function render(): void {
  if (!sky) return;
  if (view.v < V_LIVE) sky.move(year);
  if (depth < COVERED && !hole.hidden) picture?.hide();
  hole.hidden = depth < COVERED;
  if (hole.hidden) sky.draw(view, dpr, mix * mix * (3 - 2 * mix), band === 'both' ? split : null);
  sync();
  const main = band === 'i' ? 'i' : 'v',
    lost = view.v > V_LIVE && sky.failed(main, view.v);
  /* 名前がよけられるように、文は名前より先に出す */
  const text = lost ? FAIL : pictureLost;
  setText(msg, text);
  msg.hidden = !text;
  const f = fig.getBoundingClientRect();
  const boxes = keep
    .filter((e) => e.offsetParent && e.textContent + (e.getAttribute('aria-label') ?? ''))
    .map((e): Box => {
      const b = e.getBoundingClientRect(),
        x = e === cut ? CUT_TEXT : 4;
      return [b.left - f.left - x, b.top - f.top - 4, b.right - f.left + x, b.bottom - f.top + 4];
    });
  over.draw({ ...view, dpr, band, split, t: year, names, pick, playing, shown, depth, keep: boxes });
  if (!busy.hidden && (lost || sky.ready(main, view))) busy.hidden = true;
}
const FAIL = '画像を読み込めませんでした。通信の状態を確認して、ページを再読み込みしてください。';

const LABEL = top.getAttribute('aria-label') ?? '',
  LABEL_PICTURE = 'いて座A*の想像図。ドラッグか矢印キーで見る向きを変更、ホイールかピンチで拡大と縮小';

const over = new Overlay(top, BASE, wake);
const loop = frameLoop(step, { maxDt: 0.05 });

function resize(): void {
  const r = fig.getBoundingClientRect();
  if (!r.width || !r.height) return;
  /* ブラックホールに着いているときは、画面の形が変わっても画像の光の全体を映す */
  const stay = view.w > 0 && Math.abs(view.v / ring() - 1) < 0.001;
  view.w = r.width;
  view.h = r.height;
  if (stay) view.v = ring();
  dpr = pixelRatio(2);
  resizeCanvas(cv, view.w, view.h, dpr);
  fitView(view);
  ringMark.style.setProperty('--at', String(toPos(ring())));
  wake();
  if (sky) render();
}

const watch = watchGLLoss(cv, notice, {
  stop: () => {
    sky = null;
    loop.cancel();
  },
  kept: () => false,
});
try {
  const s = new SkyGL(cv, wake);
  new ResizeObserver(resize).observe(fig);
  new IntersectionObserver((list) => {
    seen = list[list.length - 1].isIntersecting;
  }).observe(fig);
  resize();
  s.load().then(
    () => {
      if (watch.lost) return;
      sky = s;
      resize();
      loop.start();
    },
    (e: unknown) => watch.fail(e, FAIL),
  );
} catch (e) {
  watch.fail(e, isUnsupportedGL(e) ? 'このブラウザでは WebGL2 を使えないため、映像を表示できません。' : FAIL);
}
