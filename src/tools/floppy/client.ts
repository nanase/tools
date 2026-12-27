/** フロッピーディスクのページの初期化: 入力 → 時間割 → 時計 → 立体図・拡大図・グラフ・計算結果 */
import { onContextLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { ContextLostError } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { comma, fixed } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { bindStepTransport, StepClock } from '@lib/ui/step-player';
import { forget, store, stored } from '@lib/ui/store';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import {
  fade,
  flatness,
  type Mode,
  narrow,
  nearest,
  SCALES,
  type Scale,
  type Size,
  scaleOf,
  topness,
  zoomRange,
} from './camera';
import { BITS, bitLength, radius, toAddress } from './disk-format';
import { CASES, type CaseId } from './files';
import { bindGestures } from './gestures';
import { drawGraph } from './graph';
import {
  headTrack,
  KINDS,
  nextData,
  SETTLE_MS,
  START_MS,
  STEP_MS,
  speedAt,
  stepAt,
  stepIndex,
  stopsOf,
  turns,
} from './plan';
import { SolidView } from './solid';
import { DriveSound } from './sound';
import { Tracks } from './track';
import { drawZoom, type SectorState } from './zoom';
import { headY, type ZoomView } from './zoom-pen';

initToolPage();

/* ---------- 状態 ---------- */
let kase = CASES.frag,
  used: ReadonlySet<number> = new Set(kase.sectors),
  /** 動作の中での時刻 [ms] */
  t = 0,
  /** 選んだ再生の速さ（1 が実際） */
  speed = 0.1,
  mode: Mode = 'drive';
/** 立体図を使えない理由。使えるなら空 */
let why = '';
/** 分解の度合い・ドライブに差し込んだ度合いと、分解の行き先 */
let apart = 0,
  inserted = 1,
  apartTo = 1;
const HOME: Readonly<Record<Mode, { yaw: number; pitch: number }>> = {
  drive: { yaw: -0.62, pitch: 0.72 },
  parts: { yaw: -0.5, pitch: 0.5 },
};
let { yaw, pitch } = HOME.drive;
/** 縮尺の対数と行き先。大きさが決まるまでは NaN。scale は選んだ見る大きさ（スライダで変えたら null） */
let z = NaN,
  zTo = NaN,
  scale: Scale | null = 'drive',
  center = radius(0, 0);
const size: Size = { w: 1, h: 1 };
const tracks = new Tracks();

const stage = $('#fd-stage'),
  bar = $('#fd-bar'),
  zoomCv = $<HTMLCanvasElement>('#fd-zoom'),
  graphCv = $<HTMLCanvasElement>('#fd-graph'),
  note = $('#fd-note'),
  busy = $('#fd-busy');
const now = () => stepAt(kase.plan, t);
const ended = (): boolean => t >= kase.plan.total;
const head = (): number => headTrack(kase.plan, t);
const measure = (): void => {
  size.w = Math.max(1, stage.clientWidth);
  size.h = Math.max(1, stage.clientHeight);
};
const zEnds = (): readonly [number, number] => {
  const [far, near] = zoomRange(size, mode);
  return [why ? scaleOf('track', size) : far, near];
};
/** 真上から見る度合い（分解の図では 0） */
const top = (): number => (mode === 'parts' ? 0 : topness(z, size));
const flat = (): number => (mode === 'parts' ? 0 : flatness(z, size));
/** 文字が読める近さまで拡大しているか */
const reads = (): boolean => mode === 'drive' && zTo > scaleOf('byte', size) - 1.2;

/* ---------- 再生の速さ ---------- */
/** 拡大するほど遅くし、図の幅の 1/5 を 1 秒で通る速さに近づける。離れて見る間は選んだ速さのまま */
function rate(): number {
  /* 拡大の途中は行き先の倍率で決める。離れて見る速さのままだと、着く前に読む所を通り過ぎる */
  const near = Math.max(z, zTo),
    k = mode === 'parts' ? 0 : fade(near, scaleOf('drive', size) + 0.25, scaleOf('track', size) - 0.1);
  if (!k) return speed;
  const s = now(),
    read = (size.w * 0.2) / ((2 * Math.PI * center * Math.exp(near) * 1000) / 200),
    /* 拡大中も、選んだ速さで少し速く・遅くする。読み取りのほかは、2 秒ほどで通り過ぎる */
    v = Math.max(read * (speed / 0.1) ** 0.4, s.kind === 'read' ? 0 : (s.t1 - s.t0) / 1800);
  return v >= speed ? speed : Math.exp(Math.log(speed) * (1 - k) + Math.log(v) * k);
}

/* ---------- 読み終えたセクタ ---------- */
const done = new Set<number>();
let doneAt = '',
  current = -1;
/** 今の時刻までに読み終えたセクタをそろえる。変わったら新しい key を返す */
function progress(): string {
  const i = stepIndex(kase.plan, t),
    at = `${kase.plan.total}/${i}/${ended()}`;
  if (at !== doneAt) {
    doneAt = at;
    const s = kase.plan.steps[i];
    current = s.kind === 'read' && !ended() ? s.sector : -1;
    done.clear();
    for (const q of kase.plan.steps.slice(0, ended() ? undefined : i))
      if (q.kind === 'read' && q.sector !== current) done.add(q.sector);
  }
  /* 隙間から中身へ移るだけのときは、色が変わらないので同じ key になる */
  return `${kase.plan.total}/${current}/${done.size}`;
}
const state = (n: number): SectorState =>
  !used.has(n) ? 'none' : n === current ? 'now' : done.has(n) ? 'done' : 'todo';

/* ---------- 図 ---------- */
const css = cssVars();
let solid: SolidView | null = null;
function showNote(): void {
  busy.hidden = !!why || !!solid?.usable || flat() >= 1;
  note.hidden = !why;
  setText(note, why);
}
/** 立体図を使えない間は、2D で描ける「トラック」から先だけを見せる */
function withoutSolid(text: string): void {
  why = text;
  solidOnly(false);
  if (mode === 'parts') {
    modes.set('drive');
    showMode('drive');
  }
  if (scale === 'drive' || zTo < zEnds()[0]) goTo('track');
}
/** 立体図が必要なボタンを押せるようにする・押せなくする */
function solidOnly(on: boolean): void {
  $<HTMLButtonElement>('#fd-scale [data-v="drive"]').disabled = !on;
  modes.disable('parts', !on);
}
async function prepare(s: SolidView): Promise<void> {
  try {
    await s.init();
    why = '';
    solidOnly(true);
  } catch (e) {
    if (e instanceof ContextLostError) return;
    withoutSolid('立体図を準備できませんでした。「トラック」から「ビット」までの図だけを表示しています。');
  }
}
async function openSolid(): Promise<void> {
  const cv = $<HTMLCanvasElement>('#fd-gl');
  try {
    const s = new SolidView(cv, $<HTMLCanvasElement>('#fd-over'));
    solid = s;
    onContextLoss(cv, {
      lost: () => {
        s.drop();
        withoutSolid('立体図の描画が止まりました。「トラック」から「ビット」までの図だけを表示しています。');
        clock.paint();
      },
      restored: () => void prepare(s).then(() => clock.paint()),
    });
    await prepare(s);
  } catch (e) {
    withoutSolid(
      `${isUnsupportedGL(e) ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。' : '立体図を準備できませんでした。'}「トラック」から「ビット」までの図だけを表示しています。`,
    );
  }
  clock.paint();
}

const barHeight = (): number => bar.offsetHeight + 24;
function zoomView(): ZoomView {
  return {
    size,
    bar: barHeight(),
    z,
    center,
    track: Math.round(head()),
    side: now().side,
    bit: (turns(kase.plan, t) % 1) * BITS,
    sans: css('--sans'),
    mono: css('--mono'),
  };
}
function drawFigure(): void {
  const v = zoomView(),
    a = flat(),
    s = now(),
    key = progress(),
    r = rate();
  stage.style.setProperty('--bar', `${v.bar}px`);
  stage.classList.toggle('fd-near', mode === 'drive' && z > scaleOf('sector', size) - 0.4);
  zoomCv.style.opacity = String(a);
  zoomCv.style.visibility = a ? 'visible' : 'hidden';
  if (a) drawZoom(zoomCv, v, tracks.get(v.track, v.side), state);
  if (a >= 1 || !solid?.usable) {
    solid?.clear(size);
    return;
  }
  const moving = mode === 'drive' && !ended();
  solid.draw({
    size,
    mode,
    z,
    yaw,
    pitch,
    apart,
    inserted,
    turn: turns(kase.plan, t),
    track: head(),
    center,
    /* 10 倍速では点滅になるので、明るくしない */
    reading: s.kind === 'read' && moving && r <= 0.1 ? s.side : null,
    side: s.side,
    lamp: moving && s.kind !== 'spin' && inserted > 0.99,
    blur: clock.playing ? Math.min(0.12, ((r * 1000) / 60 / 200) * 0.9) : 0,
    headY: headY(v),
    bar: v.bar,
    dark: css('--bg').startsWith('#1'),
    sans: v.sans,
    /* 分解の図では、部品に目が向くよう読む所を塗らない */
    key: mode === 'parts' ? mode : `${key}/${kase.kb}`,
    sectors: mode === 'parts' ? [] : kase.sectors,
    state,
  });
}

/* ---------- 図の動き ---------- */
let last = perfNow();
/** 分解・差し込み・倍率・トラックの途中の動きを進める。止まったら false */
function settle(): boolean {
  const at = perfNow(),
    dt = Math.min(0.05, (at - last) / 1000),
    still = RM.matches;
  last = at;
  const toward = (v: number, to: number, perSec: number): number =>
    still || Math.abs(to - v) < perSec * dt ? to : v + Math.sign(to - v) * perSec * dt;
  if (mode === 'parts') apart = toward(apart, apartTo, 1.4);
  else if (apart > 0) apart = toward(apart, 0, 1.8);
  else inserted = toward(inserted, 1, 0.75);
  measure();
  if (Number.isNaN(z)) z = zTo = scaleOf('drive', size);
  if (scale && !hands.held) zTo = scaleOf(scale, size, mode);
  const ends = zEnds();
  zTo = clamp(zTo, ...ends);
  /* 立体図がない間は、2D で描ける大きさより引かない */
  if (why) z = Math.max(z, ends[0]);
  const k = still ? 1 : 1 - Math.exp(-dt * 3.2),
    want = radius(head(), now().side);
  z = Math.abs(zTo - z) < 1e-3 ? zTo : z + (zTo - z) * k;
  center =
    flat() === 0 || Math.abs(want - center) * Math.exp(z) < 0.3 ? want : center + (want - center) * Math.min(1, k * 4);
  const rest = mode === 'parts' ? apart === apartTo : apart === 0 && inserted === 1;
  return !(rest && z === zTo && center === want);
}
function wake(): void {
  last = perfNow();
  clock.moving = true;
  clock.paint();
}

/* ---------- 時計 ---------- */
const sound = new DriveSound();
/** a〜b の間に動いたトラックの分だけ打撃を鳴らす */
function knocks(a: number, b: number, r: number): void {
  if (!sound.enabled || r < 0.01) return;
  for (const s of kase.plan.steps) {
    if (s.kind !== 'seek' || s.t1 < a || s.t0 > b) continue;
    for (let i = 0; i < Math.abs(s.to - s.from); i++) {
      const at = s.t0 + i * STEP_MS;
      if (at >= a && at < b) sound.step((at - a) / 1000 / r, i ? 0.55 : 0.8);
    }
  }
}
/** 円板の回る音。画面が隠れている間は図も止まるので、鳴らさない */
const hum = (): void => sound.spin(clock.playing && !document.hidden && rate() >= 0.5);
document.addEventListener('visibilitychange', () => hum());
let auto: ReturnType<typeof setTimeout> | undefined,
  seen = true;
const clock = new StepClock({
  maxDt: 0.05,
  frame(dt) {
    const from = t,
      r = rate();
    t = Math.min(kase.plan.total, t + dt * 1000 * r);
    knocks(from, t, r);
    if (ended()) clock.set(false);
    clock.dirty = true;
  },
  draw() {
    clock.moving = settle();
    hum();
    if (seen) drawFigure();
    drawGraph(graphCv, kase.plan, t);
    say();
    showZoom();
    showNote();
    player.sync();
  },
  onChange() {
    clearTimeout(auto);
    hum();
    clock.paint();
  },
});
const player = bindStepTransport(clock, {
  total: () => Math.round(kase.plan.total),
  pos: () => Math.round(t),
  rate: () => 1000,
  unit: 'ms',
  seek(v, back) {
    if (back) {
      /* 「前の動作」は、今の動作の始まりか、始まりにいれば 1 つ前の始まりへ戻る */
      t = stopsOf(kase.plan, reads()).findLast((q) => q < t - 0.5) ?? 0;
    } else {
      /* スライダの右端は端数を丸めた値なので、終わりに合わせる */
      t = v >= Math.round(kase.plan.total) ? kase.plan.total : Math.max(0, v);
    }
    clock.paint();
  },
  next() {
    clock.set(false);
    t = stopsOf(kase.plan, reads()).find((q) => q > t + 0.02) ?? kase.plan.total;
    clock.paint();
  },
  beforePlay() {
    if (!ended()) return;
    t = 0;
    if (reads()) toText('byte');
  },
});

/* ---------- 図の中の表示 ---------- */
const sayEl = $('#fd-say');
function saying(): string {
  if (mode === 'parts') return '';
  if (ended()) return '読み取り完了';
  const s = now(),
    a = toAddress(Math.max(0, s.sector));
  switch (s.kind) {
    case 'spin':
      return `回転の立ち上がり：${START_MS} ms`;
    case 'seek':
      return `ヘッドの移動：トラック ${s.from} → ${s.to}`;
    case 'settle':
      return `揺れが収まるまで：${SETTLE_MS} ms`;
    case 'wait':
      return `回転待ち：セクタ ${a.sector} が来るまで`;
    case 'read':
      return `読み取り：トラック ${a.track}・${a.side ? '上' : '下'}の面・セクタ ${a.sector}`;
  }
}
const say = (): void => setText(sayEl, saying());

const slider = $<HTMLInputElement>('#fd-z'),
  scaleBtns = $$<HTMLButtonElement>('#fd-scale button');
/** 再生の速さを言葉にする */
function pace(r: number): string {
  if (r > 1.5) return `実際の ${Math.round(r)} 倍の速さ`;
  if (r > 0.9) return '実際の速さ';
  const n = 1 / r;
  return `実際の 1/${comma(Number(n.toPrecision(n < 100 ? 2 : 1)))} の速さ`;
}
/** 倍率のボタンとスライダ、速さと記録の大きさを今の図に合わせる */
function showZoom(): void {
  const [far, near] = zEnds(),
    p = clamp((zTo - far) / (near - far), 0, 1).toFixed(3),
    s = now(),
    track = Math.round(head()),
    on = nearest(zTo, size);
  if (document.activeElement !== slider || scale) slider.value = p;
  slider.style.setProperty('--p', p);
  const names = Object.fromEntries(SCALES);
  slider.setAttribute('aria-valuetext', `${on ? `${names[on]}・` : ''}${pace(rate())}`);
  for (const b of scaleBtns) b.setAttribute('aria-pressed', String(b.dataset.v === on));
  setText('#fd-hint', top() > 0.5 ? 'ホイールで拡大・ドラッグで前後に移動' : 'ホイールで拡大・ドラッグで回転');
  const r = rate(),
    slow = r < speed * 0.95 && !narrow(size.w);
  setText('#fd-pace', mode === 'parts' ? '' : `${slow ? '拡大に合わせて減速：' : ''}${pace(r)}`);
  setText('#fd-len', `${fixed(bitLength(track, s.side) * 1000, 2)} µm`);
  setText('#fd-vel', `${fixed(speedAt(track, s.side), 2)} m/秒`);
}

/* ---------- 入力 ---------- */
/** ファイルの中身を読んでいない所で拡大したときは、次に読む中身の先頭へ進める */
function toText(k: Scale): void {
  const at = { sector: 200, byte: 3, bit: 0.6 }[k as string];
  if (at !== undefined) t = nextData(kase.plan, ended() ? kase.plan.total : t, at);
}
function goTo(k: Scale): void {
  scale = k;
  toText(k);
  wake();
}
function zoomTo(v: number): void {
  scale = null;
  zTo = clamp(v, ...zEnds());
  wake();
}
$('#fd-scale').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-v]');
  if (b) goTo(b.dataset.v as Scale);
});
slider.addEventListener('input', () => {
  const [far, near] = zEnds();
  zoomTo(far + Number(slider.value) * (near - far));
});

let grab = { yaw, pitch, t };
/** 前後に動かし始めるまでのずれ [px]。2 本指で拡大するときに、先に触れた指で再生を止めない */
const SLACK = 4;
/** 図を横に dx [px] 引いた分の時間 [ms] */
const dragTime = (dx: number): number => dx / (speedAt(head(), now().side) * Math.exp(z));
const hands = bindGestures($('#fd-hand'), {
  start() {
    grab = { yaw, pitch, t };
  },
  drag(dx, dy, touch) {
    if (top() > 0.5) {
      if (clock.playing) {
        if (Math.abs(dx) < SLACK) return;
        clock.set(false);
        grab.t = t + dragTime(dx);
      }
      t = clamp(grab.t - dragTime(dx), 0, kase.plan.total);
    } else {
      yaw = grab.yaw - dx * 0.008;
      /* 指の縦の動きは、ページのスクロールに使う */
      if (!touch) pitch = clamp(grab.pitch + dy * 0.007, 0.12, 1.54);
    }
    clock.paint();
  },
  zoom(by) {
    const to = clamp(zTo + by, ...zEnds());
    if (Math.abs(to - zTo) < 1e-4) return false;
    zoomTo(to);
    return true;
  },
  arrow(dx, dy) {
    if (top() > 0.5) {
      if (!dx) return false;
      clock.set(false);
      t = clamp(t + dragTime(dx * size.w * 0.05), 0, kase.plan.total);
    } else {
      yaw += dx * 0.12;
      pitch = clamp(pitch - dy * 0.06, 0.12, 1.54);
    }
    clock.paint();
    return true;
  },
  home() {
    ({ yaw, pitch } = HOME[mode]);
    clock.paint();
  },
});

/** 読み取りにかかる時間の計算結果 */
function result(): void {
  const { plan, kb } = kase,
    sec = (ms: number): string => `${fixed(ms / 1000, 2)} 秒`;
  setText('#fd-total', sec(plan.total));
  for (const k of KINDS) {
    setText(`#fd-${k.id}`, sec(plan.sum[k.id]));
    $(`#fd-share-${k.id}`).style.flexGrow = String(plan.sum[k.id]);
  }
  setText('#fd-rate', `${fixed(kb / (plan.total / 1000), 1)} KB/秒`);
}
const input = $<HTMLInputElement>('#fd-text'),
  TEXT = input.value,
  saved = stored('text');
if (typeof saved === 'string') input.value = saved.slice(0, input.maxLength);
const refill = (): void => tracks.set(input.value, used);
input.addEventListener('input', () => {
  if (input.value === TEXT) forget('text');
  else store('text', input.value);
  refill();
  clock.paint();
});
const pick = (id: CaseId): void => {
  kase = CASES[id];
  used = new Set(kase.sectors);
  t = 0;
  refill();
  result();
};
const cases = choice<CaseId>('case', (id) => {
  pick(id);
  if (reads()) toText('byte');
  if (mode === 'drive' && !RM.matches) clock.set(true);
  clock.paint();
});
const speeds = choice('speed', (v) => {
  speed = Number(v);
  hum();
  clock.paint();
});
speed = Number(speeds.value);
pick(cases.value);

const apartIn = $<HTMLInputElement>('#fd-apart');
apartIn.addEventListener('input', () => {
  apartIn.style.setProperty('--p', apartIn.value);
  apart = apartTo = Number(apartIn.value);
  clock.paint();
});
/** 差し込む動きが終わってから読み始めるまでの時間 [ms] */
const INSERT_MS = 1900;
function showMode(v: Mode): void {
  clearTimeout(auto);
  clock.set(false);
  mode = v;
  scale = 'drive';
  stage.dataset.mode = v;
  ({ yaw, pitch } = HOME[v]);
  if (v === 'parts') {
    apart = Math.min(apart, 0.02);
    apartTo = Number(apartIn.value);
  } else {
    inserted = RM.matches ? 1 : 0;
    t = 0;
    if (!RM.matches) auto = setTimeout(() => clock.set(true), INSERT_MS);
  }
  wake();
}
const modes = new Choice<Mode>($('#fd-mode'), showMode);

const soundBtn = new Toggle($('#fd-snd'), {
  onChange(on) {
    setText('#fd-sndmsg', '');
    if (!on) {
      sound.disable();
      return;
    }
    void sound.enable().then((ok) => {
      if (ok) hum();
      else {
        soundBtn.set(false);
        setText('#fd-sndmsg', '音を鳴らせませんでした。もう一度押してください。');
      }
    });
  },
});

/* ---------- 始める ---------- */
new IntersectionObserver((es) => {
  seen = es.at(-1)?.isIntersecting ?? true;
  if (seen) clock.paint();
}).observe(stage);
const resized = new ResizeObserver(() => clock.paint());
resized.observe(stage);
resized.observe(graphCv);
onThemeChange(() => clock.paint());
measure();
z = zTo = scaleOf('drive', size);
clock.set(!RM.matches);
clock.paint();
void openSolid();
