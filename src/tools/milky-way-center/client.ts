/** 天の川といて座A*のページのエントリポイント */

import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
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
import { nextPeri, R0, S2, STARS, speed, starOf } from './orbit';
import { type Box, Overlay, type Shown } from './overlay';
import {
  fitView,
  fromPos,
  ringStop,
  SEC,
  toPos,
  V_IR,
  V_LIVE,
  V_MAX,
  V_MIN,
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
let flight: { from: number; to: number; start: number; ms: number } | null = null;

const ring = (): number => ringStop(view.w, view.h);
const atRing = (): boolean => view.v <= ring() * 1.001;
const atOrbit = (): boolean => view.v <= V_ORBIT * 1.001;

function zoom(k: number): void {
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
  if (v < V_ORBIT * 5 && !arrived) {
    arrived = true;
    if (!RM.matches) setPlaying(true);
  }
  touch();
}
/** 自分で動かしたとき。自動の動きを止めてから縮尺を変える */
function zoomByHand(k: number): void {
  stop();
  zoom(k);
}
function stop(): void {
  if (goal) vel = 0;
  goal = 0;
  flight = null;
  wake();
}
/** 縮尺 v までなめらかに移る */
function fly(v: number): void {
  stop();
  const far = Math.abs(Math.log(v / view.v));
  if (far < 0.01) return;
  if (RM.matches) zoom(view.v / v);
  else flight = { from: view.v, to: v, start: perfNow(), ms: clamp(far * 420, 700, 5200) };
}
const goBtn = $('#mw-go');
goBtn.addEventListener('click', () => {
  if (goal) return stop();
  if (atRing()) return fly(V_ORBIT);
  const next = atOrbit() ? ring() : V_ORBIT;
  if (RM.matches) return zoomByHand(view.v / next);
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
pos.addEventListener('input', () => zoomByHand(view.v / fromPos(Number(pos.value) / 1000)));
$('#mw-stops').addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('button')?.dataset.go,
    s = STOPS.find((q) => q.id === id);
  if (s) fly(s.id === 'ring' ? ring() : s.v);
});

/* ---------- 映像の上の操作 ---------- */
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
  if (fingers.size !== 2) return;
  pinch = apart();
  press = null;
});
top.addEventListener('pointermove', (e) => {
  const p = fingers.get(e.pointerId);
  if (!p) return;
  if (fingers.size === 1) {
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
  if (liveShare(view.v) < 1 || band === 'v') return;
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
top.addEventListener('keydown', (e) => {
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
const orbitBtn = $<HTMLButtonElement>('#mw-o-orbit'),
  timeBtn = $<HTMLButtonElement>('#mw-o-time'),
  ringMark = $('#mw-stops span:last-child');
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
  const { size, name, mark, orbit, time, info } = shown;
  fig.classList.toggle('mw-bare', !(size || name || mark || info || (!away && (orbit || time))));

  setText('#mw-place', PLACES.find((p) => v >= p[0])?.[1] ?? '');
  setText('#mw-width', angle(v / SEC));
  setText('#mw-span', span(v));
  $('#mw-at').hidden = !span(v);
  setText(
    '#mw-src',
    radio ? '電波で撮影された画像' : v < V_LIVE * 0.7 && band !== 'v' ? '観測から求めた軌道で描いた図' : '',
  );
  setText(
    '#mw-note',
    band === 'v' && v < 1.2
      ? '中心は塵に隠れて見えません'
      : band === 'i' && v > V_LIVE && perfNow() < noteEnd
        ? '塵に隠れるため近赤外線に切り替えました'
        : '',
  );
  $('#mw-info').hidden = !info;
  setText('#mw-credit', credits(view, band === 'both' ? ['v', 'i'] : [band]).join(' / '));

  setText(
    '#mw-go-t',
    goal ? '止める' : atRing() ? '恒星の軌道へ戻る' : atOrbit() ? 'ブラックホールまで進む' : '中心まで進む',
  );
  goBtn.toggleAttribute('data-on', goal > 0);
  goBtn.toggleAttribute('data-back', !goal && atRing());
  $<HTMLButtonElement>('#mw-in').disabled = v <= V_MIN * 1.0001;
  $<HTMLButtonElement>('#mw-out').disabled = v >= V_MAX * 0.9999;
  const p = toPos(v);
  if (sliding !== pos) pos.value = String(p * 1000);
  pos.style.setProperty('--p', String(p));

  const clock = deep && !radio && time;
  $('#mw-time').hidden = !clock || goal > 0;
  $('#mw-zoom').classList.toggle('mw-up', clock);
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
    zoom(Math.min(Math.exp(vel * dt), view.v / goal));
    if (view.v <= goal * 1.0001) {
      goal = 0;
      vel = 0;
    }
  } else if (flight) {
    const k = clamp((now - flight.start) / flight.ms, 0, 1),
      e = k * k * (3 - 2 * k);
    zoom((view.v / flight.from) * (flight.from / flight.to) ** e);
    if (k === 1) flight = null;
  } else if (hold) {
    vel += (hold * 1.05 - vel) * Math.min(1, dt * 6);
    zoom(Math.exp(vel * dt));
    if (hold > 0 ? view.v <= V_MIN : view.v >= V_MAX) hold = vel = 0;
  } else if (Math.abs(vel) > 0.01) {
    vel *= Math.exp(-dt * 9);
    zoom(Math.exp(vel * dt));
  } else vel = 0;
}
function step(dt: number, now: number): void {
  if (!sky || !seen) return;
  travel(dt, now);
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
  if (!dirty) return;
  dirty = false;
  render();
}
function render(): void {
  if (!sky) return;
  if (view.v < V_LIVE) sky.move(year);
  sky.draw(view, dpr, mix * mix * (3 - 2 * mix), band === 'both' ? split : null);
  sync();
  const f = fig.getBoundingClientRect();
  const boxes = keep
    .filter((e) => e.offsetParent && e.textContent + (e.getAttribute('aria-label') ?? ''))
    .map((e): Box => {
      const b = e.getBoundingClientRect(),
        x = e === cut ? CUT_TEXT : 4;
      return [b.left - f.left - x, b.top - f.top - 4, b.right - f.left + x, b.bottom - f.top + 4];
    });
  over.draw({ ...view, dpr, band, split, t: year, names, pick, playing, shown, keep: boxes });
  const main = band === 'i' ? 'i' : 'v',
    lost = view.v > V_LIVE && sky.failed(main, view.v);
  setText(msg, lost ? FAIL : '');
  msg.hidden = !lost;
  if (!busy.hidden && (lost || sky.ready(main, view))) busy.hidden = true;
}
const FAIL = '画像を読み込めませんでした。通信の状態を確認して、ページを再読み込みしてください。';

const over = new Overlay(top, `${import.meta.env.BASE_URL}milky-way-center/`, wake);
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
