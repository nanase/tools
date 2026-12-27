/**
 * N 体問題のページのエントリポイント。図（天体・軌跡・星の面・重力場）、図の上の操作（置く・選ぶ・動かす・初速・道具・拡大）、
 * 場面のバー、数値の行、表示の設定と、計算の手順（少数はメインスレッド、多数は Worker）をつなぐ
 */
import { onContextLoss } from '@lib/gfx/context-loss';
import { mulberry32 } from '@lib/num/rng';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { handheld } from '@lib/ui/device';
import { $, $$ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { forget, store, stored } from '@lib/ui/store';
import { arrow, drawBody, edgeMark, FONT, PALRGB, palAt, SPAL } from './draw';
import { chooseMode, type EnergyJob, Engine, type Mode, P_MAX_ALL, type Payload, type Snap, snapOf } from './engine';
import { Field, type FieldMode } from './field';
import { cntLabel, fmt, fmtT, hexA, listStep, logPos, nearest125, niceStep } from './fmt';
import {
  bsInit,
  bsStep,
  energy,
  hInit,
  hStep,
  massIdx,
  mergePass,
  mkSys,
  pe2,
  removeAt,
  resizeState,
  type Sys,
} from './phys';
import {
  build,
  DEG,
  isMany,
  isScene,
  KINDS,
  type KindKey,
  type ManyKey,
  mkState,
  NAMES,
  NB,
  NDEF as NDEF_OF,
  NLIST,
  nextId,
  PAL,
  PRESETS,
  type PSys,
  pInit,
  pInterp,
  prepMany,
  pStep,
  type SceneKey,
  type StarCol,
  TAU,
  type Trail,
  type UnitKey,
  type ViewMode,
} from './scenes';
import { dseg, icon, labeled, listScrub, Scrub } from './scrub';
import { makeStarGL, type StarGL } from './stars-gl';
import { drawThumbs } from './thumbs';
import { SEGS } from './view';
import type { EnergyReply, ToWorker } from './worker';

initToolPage();

const ctx2d = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
  const g = c.getContext('2d');
  if (!g) throw new Error('2d');
  return g;
};

/* ---------- 部品 ---------- */
const stage = $('#nb-stage'),
  box = $('.nb-box', stage),
  fsBar = $('#nb-fsbar'),
  cv = $<HTMLCanvasElement>('#nb-cv'),
  fxc = $<HTMLCanvasElement>('#nb-fx'),
  ctx = ctx2d(cv),
  fctx = ctx2d(fxc),
  tray = $('#nb-tray'),
  ctxEl = $('#nb-ctx'),
  playBtn = $('#nb-play'),
  strip = $('#nb-strip'),
  places = $('.nb-places', strip),
  tgScene = $('#nb-tg-scene'),
  tgField = $('#nb-tg-field'),
  tgView = $('#nb-tg-view'),
  viewBox = $('#nb-view'),
  cntBox = $('#nb-cnt'),
  cntG = $('#nb-cnt-g'),
  cntT = $('#nb-cnt-t');
let glc = $<HTMLCanvasElement>('#nb-gl');

/* ---------- 状態 ---------- */
type Frame = { ox: number; oy: number; c: number; s: number };
type Drag =
  | { t: 'pan'; x: number; y: number }
  | { t: 'pinch'; d: number }
  | { t: 'move'; id: number; ox: number; oy: number; x0: number; y0: number; moved: boolean }
  | { t: 'vel'; i: number; first: boolean }
  | { t: 'tool-cloud'; lx: number; ly: number }
  | { t: 'tool-erase'; lx: number; ly: number; px: number; py: number; lt: number }
  | { t: 'tool-disk'; wx: number; wy: number; x0: number; y0: number; px: number; py: number };
type ToolKey = 'cloud' | 'disk' | 'erase';

let S: PSys = mkState('au', 0),
  /** 計算の方式（'' は決める前） */
  mode: Mode | '' = 'p',
  /** 動きを減らす設定のときは、開いたときに再生しない */
  playing = !RM.matches,
  speed = 1,
  /** 矢印の長さの基準の速さ（この速さが 64 px） */
  vRef = 1,
  kpx = 60,
  sel = -1,
  curPreset: SceneKey | null = null;
let CW = 0,
  CH = 0,
  DPR = 1,
  D = new Float64Array(0),
  tDisp = 0,
  lastF: Frame = { ox: 0, oy: 0, c: 1, s: 0 };
const view = { cx: 0, cy: 0, s: 100 };
let predDirty = true,
  layerDirty = true,
  hold = -1,
  drag: Drag | null = null,
  ghost: { k: string; x: number; y: number } | null = null,
  snapLbl: [number, number] | null = null,
  holdFx: number | null = null;
/** EDIT: 位置・質量などを手で変えるたびに増やす（重力場と星の面の描き直しの合図）。viewAuto: 拡大・移動を手でしていない間 true */
let EDIT = 0,
  viewAuto = true,
  lastFit: { k: 'R'; R: number } | { k: 'all' } = { k: 'R', R: 3 },
  stepTo = -Infinity;
let fieldOn = false,
  tool: ToolKey | null = null;
type R2D = { kind: '2d'; c: CanvasRenderingContext2D };
let R: StarGL | R2D | null = null;
const trails = new Map<number, { cap: number; b: Float32Array; h: number; c: number }>();
const layer = document.createElement('canvas'),
  lctx = ctx2d(layer);
const field = new Field();

/* ---------- 表示のパネル（図の右上に重ねたパネル）。区切りボタンは Choice が保存し、LED は nb:off に切った項目だけを持つ ---------- */
const opt = {
  view: 'fixed' as ViewMode,
  trail: 'long' as Trail,
  arrow: 'sel',
  pred: '1',
  com: '1',
  names: '1',
  scol: 'body' as StarCol,
  field: 'both' as FieldMode,
  grid: '1',
};
type OptKey = keyof typeof opt;
for (const [k] of SEGS) {
  const key = k as OptKey,
    c = new Choice($(`#nb-v-${k}`), (v) => setOpt(key, v));
  (opt as Record<OptKey, string>)[key] = c.value;
}
/* LED の項目は初めは入り。切ったときだけ要素の id から作ったキー（t:<id>）に false を書き、入れ直したら消す */
for (const b of $$<HTMLButtonElement>('#nb-view [data-o]')) {
  const k = b.dataset.o as OptKey,
    key = `t:${b.id}`;
  if (stored(key) === false) {
    b.setAttribute('aria-pressed', 'false');
    (opt as Record<OptKey, string>)[k] = '0';
  }
  b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    setOpt(k, on ? '1' : '0');
    if (on) forget(key);
    else store(key, false);
  });
}
function setOpt(k: OptKey, v: string): void {
  const was = opt[k];
  (opt as Record<OptKey, string>)[k] = v;
  if (k === 'view' && was !== v) {
    trails.clear();
    resetGlow();
    predDirty = true;
    view.cx = 0;
    view.cy = 0;
  } else if (k === 'scol') GS.colT = -1;
  else if (k === 'trail') {
    trails.clear();
    resetGlow();
  } else if (k === 'pred') predDirty = true;
  else if (k === 'field') field.dirty();
  layerDirty = true;
}

/* ---------- 時間の速さ（図の左上）。既定は場面ごとで、変えた値は場面ごとに覚える（nb:spd） ---------- */
const SPD_MIN = 1e-3,
  SPD_MAX = 1e3;
const spdMem: Record<string, number> = {};
/** 今の場面の既定の速さ（loadPreset で決める。すべて削除のあとは単位の既定） */
let spdDef = 0.25;
{
  const sv = stored('s:nb-spd');
  if (sv && typeof sv === 'object')
    for (const [k, v] of Object.entries(sv as Record<string, unknown>))
      if (isScene(k) && typeof v === 'number' && v >= SPD_MIN && v <= SPD_MAX) spdMem[k] = v;
}
/** 目盛りの行の縦の位置（px）。resize で決める */
let scaleY = 18,
  /** 全画面で図の下端に重ねる数値の行の高さ（px）。下の部品をこの分だけ上げる */
  fsB = 0;
const spdBox = $('#nb-spd'),
  spdScrub = new Scrub({
    label: '時間の速さ',
    unit: '年/秒',
    w: '3.6em',
    get: () => speed,
    set: (v) => {
      speed = Math.max(SPD_MIN, Math.min(SPD_MAX, v));
      if (curPreset) {
        if (Math.abs(speed - spdDef) <= 1e-12 * speed) delete spdMem[curPreset];
        else spdMem[curPreset] = speed;
        if (Object.keys(spdMem).length) store('s:nb-spd', { ...spdMem });
        else forget('s:nb-spd');
      }
    },
    fmt: (v) => fmt(v, 2),
    step: (v, k, big) => Math.max(SPD_MIN, Math.min(SPD_MAX, listStep(v, k, big, false))),
    pos: (v) => logPos(v, SPD_MIN, SPD_MAX),
    min: SPD_MIN,
    max: SPD_MAX,
    clamp: (v) => Math.max(SPD_MIN, Math.min(SPD_MAX, v)),
  });
spdBox.append(spdScrub.el);
let spdFlash: ReturnType<typeof setTimeout> | undefined;
/** 場面を替えたときの速さ。変わったら欄を少しのあいだ光らせる */
function setSceneSpeed(key: SceneKey | null, def: number, initial: boolean): void {
  spdDef = def;
  const v = (key && spdMem[key]) ?? def,
    changed = Math.abs(v - speed) > 1e-12 * v;
  speed = v;
  spdScrub.sync();
  if (changed && !initial) {
    clearTimeout(spdFlash);
    spdBox.classList.add('nb-flash');
    spdFlash = setTimeout(() => spdBox.classList.remove('nb-flash'), 1200);
  }
}

/* ---------- Worker（'T' と 'L'）。計算役が 1 つ、手伝いが NTH 個、エネルギーを数える役が 1 つ（'L' のときだけ使う） ---------- */
/** 手伝いの数: 芯の数から 1 引いた数（8 まで。指で触る端末では 3 まで） */
const NTH = Math.max(0, Math.min(handheld() ? 3 : 8, (navigator.hardwareConcurrency || 4) - 1));
interface WPort {
  postMessage(d: ToWorker, tr?: Transferable[]): void;
}
const WK = {
  w: null as WPort | null,
  ew: null as WPort | null,
  /** 手伝いの Worker（メインスレッドへ落とすときに止める） */
  hs: [] as Worker[],
  ok: typeof Worker !== 'undefined',
  gen: 0,
  busy: false,
  pend: false,
  pE0: undefined as number | undefined,
  pE0t: 0,
  ms: Number.NaN,
  T: 0,
  eGen: 0,
  eBusy: false,
  eLast: 0,
  eT: -1,
  rate: 0,
  lastArr: 0,
};
/** 計算役から届いた状態（時刻・位置・速度）を新しい順に 6 つまで持ち、その間を 3 次で補って描く */
type Ring = { t: number; x: Float64Array; v: Float64Array };
let ring: Ring[] = [];
const mkWorker = (): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
function wEnsure(): void {
  if (WK.w) return;
  if (WK.ok)
    try {
      const w = mkWorker();
      w.onmessage = wMsg;
      w.onerror = (e) => {
        console.error(e.message || e);
        wFallback();
      };
      const ports: MessagePort[] = [];
      for (let t = 0; t < NTH; t++) {
        const h = mkWorker(),
          c = new MessageChannel();
        h.postMessage({ k: 'helper', port: c.port2 } satisfies ToWorker, [c.port2]);
        WK.hs.push(h);
        ports.push(c.port1);
      }
      if (ports.length) w.postMessage({ k: 'ports', ports } satisfies ToWorker, ports);
      WK.w = w;
      const ew = mkWorker();
      ew.onmessage = wMsg;
      WK.ew = ew;
      return;
    } catch (e) {
      console.warn(e);
    }
  wFallback();
}
/** Worker が使えないとき: 同じ計算をメインスレッドで動かす */
function wFallback(): void {
  /* 動いていた Worker はすべて止める（古い計算役の応答が混ざらないように） */
  for (const w of [WK.w, WK.ew, ...WK.hs]) if (typeof Worker !== 'undefined' && w instanceof Worker) w.terminate();
  WK.hs = [];
  WK.eBusy = false;
  const E = new Engine();
  WK.ok = false;
  WK.busy = false;
  WK.pend = true;
  const reply = (d: unknown): void => wMsg({ data: d } as MessageEvent);
  WK.w = {
    postMessage(d) {
      void Promise.resolve().then(async () => {
        try {
          if (d.k === 'load') await E.load(d.mode, d.S, d.E0, d.E0t);
          else if (d.k === 'to') await E.to(d.t, Math.min(12, d.budget));
          else return;
          const msg = snapOf(E, d.gen);
          if (msg) reply(msg);
        } catch (err) {
          console.error(err);
          reply({ err: String(err), gen: WK.gen });
        }
      });
    },
  };
  WK.ew = {
    postMessage(d) {
      if (d.k !== 'E') return;
      setTimeout(() => {
        const s = mkSys(0, d.G);
        Object.assign(s, { n: d.n, x: d.x, v: d.v, m: d.m, fx: d.fx, sf: d.sf, eps2: d.eps2 });
        massIdx(s);
        reply({ k: 'E', tag: d.tag, gen: d.gen, t: d.t, E: energy(s).E } satisfies EnergyReply);
      }, 0);
    },
  };
  if (mode !== 'p' && mode !== '') trySend();
}
/** 天体の並びや値を変えたら、今の状態を計算役に送り直す（計算中なら、終わってから最後の状態だけ送る） */
function wLoad(E0?: number, E0t = 0): void {
  wEnsure();
  WK.gen++;
  WK.pend = true;
  WK.pE0 = E0;
  WK.pE0t = E0t;
  ring = [{ t: S.t, x: S.x.slice(), v: S.v.slice() }];
  WK.rate = 0;
  WK.lastArr = 0;
  if (mode === 'L') {
    if (E0 !== undefined && Number.isFinite(E0)) {
      WK.eGen++;
      S.E0 = E0;
      S.E0t = E0t;
      S.E = Number.NaN;
    } else eReq('base');
  } else {
    S.E = Number.NaN;
    S.E0 = Number.NaN;
  }
  trySend();
}
const payload = (): Payload => ({
  n: S.n,
  x: S.x.slice(),
  v: S.v.slice(),
  m: S.m.slice(),
  fx: S.fx.slice(),
  sf: S.sf.slice(),
  id: S.id.slice(),
  G: S.G,
  eps2: S.eps2,
  theta: S.theta,
  rcol: S.rcol,
  dtMax: S.dtMax,
  dtBase: S.dtBase,
  adapt: S.adapt,
  etaT: S.etaT,
  t: S.t,
  steps: S.steps,
});
function trySend(): void {
  if (WK.busy || !WK.pend || !WK.w || (mode !== 'T' && mode !== 'L')) return;
  WK.pend = false;
  WK.busy = true;
  WK.w.postMessage({ k: 'load', gen: WK.gen, mode, E0: WK.pE0, E0t: WK.pE0t, S: payload() });
  WK.pE0 = undefined;
}
function wTo(t: number): void {
  if (WK.busy || WK.pend || !WK.w) return;
  WK.busy = true;
  WK.w.postMessage({ k: 'to', gen: WK.gen, t, budget: 24 });
}
/** エネルギー（'L'）: 対の和を別の Worker で厳密に数える。base は編集した時点の基準、cur は今の値 */
function eReq(tag: 'base' | 'cur'): void {
  if (!WK.ew) return;
  if (tag === 'base') {
    WK.eGen++;
    S.E0 = Number.NaN;
    S.E = Number.NaN;
  } else if (WK.eBusy) return;
  const src = tag === 'base' ? { t: S.t, x: S.x, v: S.v } : ring[ring.length - 1];
  if (!src) return;
  WK.eBusy = true;
  WK.eLast = performance.now();
  WK.eT = src.t;
  const job: EnergyJob = {
    k: 'E',
    tag,
    gen: WK.eGen,
    t: src.t,
    n: S.n,
    x: src.x,
    v: src.v,
    m: S.m,
    fx: S.fx,
    sf: S.sf,
    G: S.G,
    eps2: S.eps2,
  };
  WK.ew.postMessage(job);
}
function wMsg(e: MessageEvent): void {
  const d = e.data as Snap | EnergyReply | { err: string; gen: number };
  if ('err' in d) {
    console.error(d.err);
    /* 計算役へ出す頼みはいつも 1 つなので、どの gen の失敗でも手が空く */
    WK.busy = false;
    trySend();
    return;
  }
  if ('k' in d) {
    WK.eBusy = false;
    if (d.gen !== WK.eGen || mode !== 'L') return;
    if (d.tag === 'base') {
      S.E0 = d.E;
      S.E0t = d.t;
    } else S.E = d.E;
    return;
  }
  WK.busy = false;
  if (d.gen !== WK.gen || mode === 'p') {
    trySend();
    return;
  }
  if (d.rm && d.ids && d.m) {
    /* 計算役の中で合体した: 残った天体だけにする */
    const pos = new Map<number, number>();
    for (let i = 0; i < S.n; i++) pos.set(S.id[i], i);
    const keep: number[] = [];
    for (const id of d.ids) {
      const i = pos.get(id);
      if (i !== undefined) keep.push(i);
    }
    resizeState(S, keep, 0);
    S.si = null;
    S.m.set(d.m);
    if (d.fx) S.fx.set(d.fx);
    for (const id of d.rm) trails.delete(id);
    S.merges += d.rm.length;
    ring = [];
    refreshMeta();
    if (idxOf(sel) < 0) {
      sel = -1;
      showCtx();
    }
    predDirty = true;
    EDIT++;
  }
  S.x = d.x;
  S.v = d.v;
  S.t = d.t;
  S.steps = d.steps;
  S.dt = d.dt;
  if (mode === 'T') {
    S.E = d.E;
    S.E0 = d.E0;
    S.E0t = d.E0t;
  } else if (d.rm) eReq('base');
  WK.ms = d.ms;
  WK.T = d.T;
  const now = performance.now(),
    last = ring[ring.length - 1];
  if (last && d.t > last.t && WK.lastArr) {
    const r = (d.t - last.t) / Math.max(1e-3, (now - WK.lastArr) / 1000);
    WK.rate = WK.rate ? WK.rate * 0.7 + r * 0.3 : r;
  }
  WK.lastArr = now;
  if (last && (d.t <= last.t || last.x.length !== d.x.length)) ring = [];
  ring.push({ t: d.t, x: d.x, v: d.v });
  if (ring.length > 6) ring.shift();
  trySend();
}
/** 時刻 t の位置（と速度）を、届いた状態の間の 3 次の補間で求める */
function interpRing(t: number, X: Float64Array, V: Float64Array | null): void {
  const n3 = X.length;
  if (!ring.length) return;
  let j = ring.length - 1;
  while (j > 0 && ring[j].t > t) j--;
  const a = ring[j],
    b = ring[j + 1];
  if (!b || !(b.t > a.t) || t <= a.t || a.x.length !== n3 || b.x.length !== n3) {
    const s = t < a.t ? ring[0] : b && t >= b.t ? b : a;
    if (s.x.length === n3) {
      X.set(s.x);
      V?.set(s.v);
    }
    return;
  }
  const h = b.t - a.t,
    s = Math.min(1, (t - a.t) / h),
    s2 = s * s,
    s3 = s2 * s,
    c0 = 2 * s3 - 3 * s2 + 1,
    c1 = (s3 - 2 * s2 + s) * h,
    c2 = -2 * s3 + 3 * s2,
    c3 = (s3 - s2) * h,
    { x: x0, v: v0 } = a,
    { x: x1, v: v1 } = b;
  for (let k = 0; k < n3; k++) X[k] = c0 * x0[k] + c1 * v0[k] + c2 * x1[k] + c3 * v1[k];
  if (V) {
    const d0 = (6 * s2 - 6 * s) / h,
      d1 = 3 * s2 - 4 * s + 1,
      d2 = (-6 * s2 + 6 * s) / h,
      d3 = 3 * s2 - 2 * s;
    for (let k = 0; k < n3; k++) V[k] = d0 * x0[k] + d1 * v0[k] + d2 * x1[k] + d3 * v1[k];
  }
}
/** 手で変える直前に、描いている時刻の状態（補間した位置と速度）を今の状態にする */
function editBegin(): void {
  if (mode === 'p' || mode === '' || !ring.length) return;
  if (WK.pend && S.syncT === tDisp) return;
  const X = new Float64Array(3 * S.n),
    V = new Float64Array(3 * S.n);
  interpRing(tDisp, X, V);
  S.x = X;
  S.v = V;
  S.t = tDisp;
  S.syncT = tDisp;
}

/* ---------- 状態の入れ替え ---------- */
function idxOf(id: number): number {
  if (id < 0) return -1;
  const a = S.id;
  for (let i = 0; i < S.n; i++) if (a[i] === id) return i;
  return -1;
}
function refreshMeta(): void {
  massIdx(S);
  let a = -1,
    b = -1;
  for (let q = 0; q < S.nm; q++) {
    const k = S.mi[q];
    if (a < 0 || S.m[k] > S.m[a]) {
      b = a;
      a = k;
    } else if (b < 0 || S.m[k] > S.m[b]) b = k;
  }
  S.top2 = a >= 0 && b >= 0 ? [a, b] : null;
  if (D.length !== 3 * S.n) D = new Float64Array(3 * S.n);
  D.set(S.x);
}
/** 合体で消えた天体の後始末 */
function afterMerge(): void {
  for (const id of S.rm ?? []) trails.delete(id);
  S.rm = [];
  S.si = null;
  if (idxOf(sel) < 0 && sel >= 0) {
    sel = -1;
    showCtx();
  }
}
/** 天体の並びや値を変えたあと。方式は今の天体の構成から決め直し、エネルギーの基準もここから取り直す */
function restart(): void {
  S.si = null;
  if (S.n && chooseMode(S) !== 'L') {
    S.rm = [];
    if (mergePass(S)) afterMerge();
  }
  refreshMeta();
  const nm = chooseMode(S);
  if (nm !== mode) {
    mode = nm;
    trails.clear();
    resetGlow();
    PR = null;
    pred = null;
  }
  prepMany(S);
  if (mode === 'p') {
    pInit(S);
    S.E0 = energy(S).E;
    S.E0t = S.t;
    S.E = S.E0;
    ring = [];
  } else wLoad();
  tDisp = S.t;
  stepTo = -Infinity;
  predDirty = true;
  EDIT++;
}
function cancelDrag(): void {
  if (drag?.t === 'move') {
    const i = idxOf(drag.id);
    if (i >= 0 && holdFx !== null) S.fx[i] = holdFx;
  }
  if (drag?.t.startsWith('tool')) toolUp(true);
  holdFx = null;
  hold = -1;
  drag = null;
  snapLbl = null;
  ghost = null;
}

/* ---------- 場面 ---------- */
/** 星の数を選べる場面の星の数。指で触る端末の既定は少なめ */
const NDEF = NDEF_OF(handheld());
const NSEL: Record<ManyKey, number> = { ...NDEF };
{
  const sv = stored('c:nb-cnt') as Partial<Record<ManyKey, unknown>> | undefined;
  for (const k of Object.keys(NDEF) as ManyKey[]) {
    const v = sv?.[k];
    if (typeof v === 'number' && NLIST[k].includes(v)) NSEL[k] = v;
  }
}
function setUnitText(): void {
  spdScrub.setUnit(`${S.U.T}/秒`);
  spdScrub.sync();
}
/** 場面を開く。keep: 星の数だけ変えたとき（視点・倍率・表示の設定を保つ）。initial: ページを開いたとき */
function loadPreset(key: SceneKey, keep = false, initial = false): void {
  cancelDrag();
  if (tool) setTool(null);
  const sp = isMany(key) ? PRESETS[key](NSEL[key]) : PRESETS[key](),
    was = keep ? { view: { ...view }, auto: viewAuto } : null;
  S = build(sp);
  curPreset = key;
  if (!initial) store('c:nb-places', key);
  sel = -1;
  trails.clear();
  resetGlow();
  mode = '';
  if (!keep) setSceneSpeed(key, sp.speed, initial);
  setUnitText();
  restart();
  vRef = refSpeed();
  kpx = 64 / vRef;
  if (was && !was.auto) {
    Object.assign(view, was.view);
    viewAuto = false;
    layerDirty = true;
  } else setFit(sp.fitR);
  syncChips();
  showCtx();
}
/** すべて削除（場面の保存は変えない） */
function clearAll(): void {
  cancelDrag();
  const prevU = S.U;
  S = mkState('au', 0);
  /* 単位が変わったら、時間の速さも天文単位・年の既定（恒星と惑星と同じ）へ戻す */
  if (S.U !== prevU) setSceneSpeed(null, PRESETS['star-planet']().speed, false);
  S.fitR = 3;
  S.L0 = 3;
  setTool(null);
  curPreset = null;
  sel = -1;
  trails.clear();
  mode = '';
  setUnitText();
  restart();
  vRef = TAU;
  kpx = 64 / vRef;
  setFit(3);
  syncChips();
  showCtx();
}
function edited(): void {
  if (curPreset) {
    curPreset = null;
    syncChips();
  }
}
function resetGlow(): void {
  layerDirty = true;
  GS.n = -1;
  GS.mode = '';
  if (R?.kind === 'webgl2') R.clearTrails();
}
/** 矢印の長さの基準: いちばん速い天体（多数のときは上位 5 %）が 64 px */
function refSpeed(): number {
  const sp: number[] = [];
  for (let q = 0; q < S.nm; q++) {
    const b = 3 * S.mi[q],
      s = Math.hypot(S.v[b], S.v[b + 1]);
    if (s > 0) sp.push(s);
  }
  sp.sort((a, b) => a - b);
  if (sp.length) return sp[Math.round((sp.length - 1) * 0.95)];
  let M = 0,
    Rm = 0;
  for (let q = 0; q < S.nm; q++) {
    const k = S.mi[q];
    M += S.m[k];
    Rm = Math.max(Rm, Math.hypot(S.x[3 * k], S.x[3 * k + 1]));
  }
  return M > 0 && Rm > 0 ? Math.sqrt((S.G * M) / Rm) : TAU;
}

/* ---------- 視点: 固定・重心・回転（質量の大きい 2 体を結ぶ線を横に保つ） ---------- */
function frameOf(X: Float64Array): Frame {
  if (opt.view === 'fixed' || S.nm === 0) return { ox: 0, oy: 0, c: 1, s: 0 };
  let M = 0,
    ox = 0,
    oy = 0;
  for (let q = 0; q < S.nm; q++) {
    const k = S.mi[q],
      m = S.m[k];
    M += m;
    ox += m * X[3 * k];
    oy += m * X[3 * k + 1];
  }
  ox /= M;
  oy /= M;
  let c = 1,
    s = 0;
  if (opt.view === 'rot' && S.top2) {
    const [a, b] = S.top2,
      dx = X[3 * b] - X[3 * a],
      dy = X[3 * b + 1] - X[3 * a + 1],
      r = Math.hypot(dx, dy);
    if (r > 0) {
      c = dx / r;
      s = dy / r;
    }
  }
  return { ox, oy, c, s };
}
type P2 = [number, number];
const toF = (wx: number, wy: number, F: Frame): P2 => {
  const dx = wx - F.ox,
    dy = wy - F.oy;
  return [F.c * dx + F.s * dy, -F.s * dx + F.c * dy];
};
const f2s = (fx: number, fy: number): P2 => [CW / 2 + (fx - view.cx) * view.s, CH / 2 - (fy - view.cy) * view.s];
const w2s = (wx: number, wy: number, F: Frame): P2 => {
  const f = toF(wx, wy, F);
  return f2s(f[0], f[1]);
};
const s2f = (px: number, py: number): P2 => [(px - CW / 2) / view.s + view.cx, -(py - CH / 2) / view.s + view.cy];
const s2w = (px: number, py: number, F: Frame): P2 => {
  const [fx, fy] = s2f(px, py);
  return [F.ox + F.c * fx - F.s * fy, F.oy + F.s * fx + F.c * fy];
};
const v2s = (vx: number, vy: number, F: Frame): P2 => [(F.c * vx + F.s * vy) * kpx, -(-F.s * vx + F.c * vy) * kpx];
const s2v = (dx: number, dy: number, F: Frame): P2 => {
  const fx = dx / kpx,
    fy = -dy / kpx;
  return [F.c * fx - F.s * fy, F.s * fx + F.c * fy];
};
/** 図の下に重なる部品の高さ（トレイと、重ねて開いた場面のバー） */
function occ(): number {
  let h = 62 + fsB;
  if (!strip.hidden && getComputedStyle(strip).position === 'absolute') h += strip.offsetHeight + 8;
  return h;
}
/** 倍率の範囲: 全体が入る倍率の 1/1000 から 10⁶ 倍まで（深く拡大しても目盛りの計算が壊れない） */
function clampS(s: number): number {
  const base = Math.min(CW || 1100, CH || 660) / (2 * (S.L0 || 1));
  return Math.max(base * 1e-3, Math.min(base * 1e6, s));
}
function setFit(Rr: number): void {
  const o = occ();
  view.cx = 0;
  view.s = clampS(Math.max(1e-9, Math.min(CW || 1100, (CH || 660) - o) / (2 * Rr)));
  view.cy = -(o / 2 - 6) / view.s;
  layerDirty = true;
  viewAuto = true;
  lastFit = { k: 'R', R: Rr };
  ZA = null;
}
function fitAll(): void {
  if (S.n === 0) {
    setFit(3);
    return;
  }
  const F = frameOf(D),
    pts: P2[] = [];
  for (let i = 0; i < S.n; i++) {
    if (mode !== 'p' && S.m[i] === 0 && S.ps[i] && i % 4) continue;
    pts.push(toF(D[3 * i], D[3 * i + 1], F));
  }
  const o = occ();
  if (S.n > 60) {
    let cx = 0,
      cy = 0;
    for (const p of pts) {
      cx += p[0];
      cy += p[1];
    }
    cx /= pts.length;
    cy /= pts.length;
    const d = pts.map((p) => Math.max(Math.abs(p[0] - cx), Math.abs(p[1] - cy))).sort((a, b) => a - b),
      Rr = d[Math.floor(d.length * 0.97)] || 1;
    view.cx = cx;
    view.s = Math.min(CW, CH - o) / (2 * Rr * 1.1);
    view.cy = cy - (o / 2 - 6) / view.s;
  } else {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      y0 = Math.min(y0, p[1]);
      y1 = Math.max(y1, p[1]);
    }
    const hx = Math.max((x1 - x0) / 2, 1e-6),
      hy = Math.max((y1 - y0) / 2, 1e-6);
    view.cx = (x0 + x1) / 2;
    view.s = Math.min((CW * 0.8) / (2 * hx), ((CH - o - 24) * 0.8) / (2 * hy));
    view.cy = (y0 + y1) / 2 - (o / 2 - 6) / view.s;
    if (pts.length === 1) {
      view.s = Math.min(CW, CH) / 6;
      view.cx = pts[0][0];
      view.cy = pts[0][1];
    }
  }
  view.s = clampS(view.s);
  layerDirty = true;
  viewAuto = true;
  lastFit = { k: 'all' };
  ZA = null;
}
function refit(): void {
  if (lastFit.k === 'R') setFit(lastFit.R);
  else fitAll();
}
function zoomAt(px: number, py: number, k: number): void {
  const f = s2f(px, py);
  view.s = clampS(view.s * k);
  view.cx = f[0] - (px - CW / 2) / view.s;
  view.cy = f[1] + (py - CH / 2) / view.s;
  layerDirty = true;
  viewAuto = false;
}
/** なめらかな拡大: 指した点を動かさずに、倍率の対数を毎フレーム目標へ寄せる（1 秒あたり 10 の割合） */
let ZA: { fx: number; fy: number; px: number; py: number; tgt: number } | null = null;
function zoomBy(k: number, px: number, py: number): void {
  const f = s2f(px, py),
    from = ZA ? Math.exp(ZA.tgt) : view.s;
  ZA = { fx: f[0], fy: f[1], px, py, tgt: Math.log(clampS(from * k)) };
  viewAuto = false;
  /* 動きを減らす設定では一度に変える */
  if (RM.matches) zoomTick(Infinity);
}
function zoomTick(dt: number): void {
  if (!ZA) return;
  const c = Math.log(view.s),
    nz = c + (ZA.tgt - c) * Math.min(1, dt * 10),
    end = Math.abs(ZA.tgt - nz) < 1e-3;
  view.s = Math.exp(end ? ZA.tgt : nz);
  view.cx = ZA.fx - (ZA.px - CW / 2) / view.s;
  view.cy = ZA.fy + (ZA.py - CH / 2) / view.s;
  layerDirty = true;
  if (end) ZA = null;
}

/* ---------- 円軌道の速度（いちばん強く引く天体のまわり。奥行きと軟化を含め、相手が固定ならその質量だけで決める） ---------- */
function attractor(i: number, wx: number, wy: number, wz: number): number {
  let best = -1,
    bf = 0;
  for (let q = 0; q < S.nm; q++) {
    const k = S.mi[q];
    if (k === i) continue;
    const dx = wx - D[3 * k],
      dy = wy - D[3 * k + 1],
      dz = wz - D[3 * k + 2],
      r2 = dx * dx + dy * dy + dz * dz;
    if (r2 === 0) continue;
    const f = S.m[k] / r2;
    if (f > bf) {
      bf = f;
      best = k;
    }
  }
  return best;
}
function circV(i: number, wx: number, wy: number, m: number, dir: number): { k: number; v: number[] } | null {
  const wz = i >= 0 ? D[3 * i + 2] : 0,
    k = attractor(i, wx, wy, wz);
  if (k < 0) return null;
  const dx = wx - D[3 * k],
    dy = wy - D[3 * k + 1],
    dz = wz - D[3 * k + 2],
    r2 = dx * dx + dy * dy + dz * dz,
    rp = Math.hypot(dx, dy);
  if (!(rp > 0)) return null;
  const e2 = pe2(S.eps2, i >= 0 ? S.sf[i] : 0, S.sf[k]),
    mu = S.G * (S.fx[k] ? S.m[k] : S.m[k] + m),
    vm = Math.sqrt((mu * r2) / (r2 + e2) ** 1.5);
  let d = dir;
  if (d === 0) {
    const rvx = S.v[3 * i] - S.v[3 * k],
      rvy = S.v[3 * i + 1] - S.v[3 * k + 1];
    d = dx * rvy - dy * rvx < 0 ? -1 : 1;
  }
  return { k, v: [S.v[3 * k] - (d * vm * dy) / rp, S.v[3 * k + 1] + (d * vm * dx) / rp, S.v[3 * k + 2]] };
}

/* ---------- 天体の追加・削除 ---------- */
interface NewBody {
  nm: string;
  c: number;
  m: number;
  p: number[];
  v: number[];
  ps?: boolean;
  sf?: number;
}
function nextName(base: string): string {
  let k = 1;
  const pre = `${base} `;
  for (const nm of S.name) {
    if (!nm.startsWith(pre)) continue;
    const t = nm.slice(pre.length);
    if (/^\d+$/.test(t)) k = Math.max(k, +t + 1);
  }
  return pre + k;
}
function addBody(o: NewBody): number {
  editBegin();
  const n = S.n;
  resizeState(
    S,
    Array.from({ length: n }, (_, i) => i),
    1,
  );
  S.x.set(o.p, 3 * n);
  S.v.set(o.v, 3 * n);
  S.m[n] = o.m;
  S.col[n] = o.c;
  S.fx[n] = 0;
  S.id[n] = nextId();
  S.name[n] = o.nm;
  const id = S.id[n];
  restart();
  return idxOf(id) >= 0 ? id : -1;
}
/** 重い天体の質量: いまの総質量の 3 割（天体がなければ単位の基準） */
function kindOf(k: string): { nm: string; m: number; c: number } {
  if (k !== 'heavy') return KINDS[k as KindKey];
  let M = 0;
  for (let q = 0; q < S.nm; q++) M += S.m[S.mi[q]];
  return { nm: '重い天体', m: M > 0 ? +(M * 0.3).toPrecision(2) : S.U.mref, c: 6 };
}
function kindBody(kind: string, wx: number, wy: number): NewBody {
  const K = kindOf(kind),
    c = circV(-1, wx, wy, K.m, 1);
  return { nm: nextName(K.nm), c: K.c, m: K.m, p: [wx, wy, 0], v: c ? c.v : [0, 0, 0] };
}
/** 空いた場所を選ぶ: 名前のある天体からの距離と、星の多いマスを避ける（星は 24 px のマスで数えるだけ） */
function autoPlace(): P2 {
  const F = lastF,
    cs = 24,
    gw = Math.ceil(CW / cs) + 1,
    gh = Math.ceil(CH / cs) + 1,
    occg = new Uint16Array(gw * gh),
    named: P2[] = [];
  for (let i = 0; i < S.n; i++) {
    const s = w2s(D[3 * i], D[3 * i + 1], F);
    if (S.ps[i]) {
      const gx = Math.floor(s[0] / cs),
        gy = Math.floor(s[1] / cs);
      if (gx >= 0 && gy >= 0 && gx < gw && gy < gh && occg[gy * gw + gx] < 65535) occg[gy * gw + gx]++;
    } else named.push(s);
  }
  let best: P2 = [CW / 2, (CH - 60) / 2],
    bd = -Infinity;
  for (let t = 0; t < 40; t++) {
    const px = CW * (0.18 + 0.64 * Math.random()),
      py = (CH - 60) * (0.15 + 0.7 * Math.random());
    let d = 1e9;
    for (const s of named) d = Math.min(d, Math.hypot(s[0] - px, s[1] - py));
    const c = occg[Math.floor(py / cs) * gw + Math.floor(px / cs)] || 0;
    if (c) d = Math.min(d, 40 / (1 + c));
    if (S.n === 0) d = -Math.hypot(px - CW / 2, py - CH / 2);
    if (d > bd) {
      bd = d;
      best = [px, py];
    }
  }
  return s2w(best[0], best[1], F);
}
function select(id: number): void {
  if (id >= 0 && tool) setTool(null);
  sel = id;
  showCtx();
}
function deleteSel(): void {
  const i = idxOf(sel);
  if (i < 0) return;
  editBegin();
  removeAt(S, i);
  trails.delete(sel);
  sel = -1;
  restart();
  edited();
  showCtx();
}
function dupSel(): void {
  const i = idxOf(sel);
  if (i < 0) return;
  const F = lastF,
    s = w2s(D[3 * i], D[3 * i + 1], F),
    w = s2w(s[0] + 26, s[1] + 20, F),
    base = (S.name[i] || '天体').replace(/ \d+$/, '');
  const id = addBody({
    nm: nextName(base),
    c: S.col[i],
    m: S.m[i],
    p: [w[0], w[1], S.x[3 * i + 2]],
    v: Array.from(S.v.subarray(3 * i, 3 * i + 3)),
  });
  edited();
  if (id >= 0) select(id);
}
/** 値だけを変えたとき（並びはそのまま）。重なったら合体させ、方式が変わるなら作り直す */
function changed(i: number): void {
  edited();
  EDIT++;
  if (i >= 0 && i < S.n && S.ps[i]) S.ed[i] = 1;
  if (mode !== 'L' && S.n) {
    S.rm = [];
    if (mergePass(S)) {
      afterMerge();
      restart();
      return;
    }
  }
  refreshMeta();
  if (chooseMode(S) !== mode) {
    restart();
    return;
  }
  if (mode === 'p') {
    pInit(S);
    S.E0 = energy(S).E;
    S.E0t = S.t;
    S.E = S.E0;
  } else {
    prepMany(S);
    wLoad();
  }
  predDirty = true;
  tDisp = S.t;
}

/* ---------- 再生ループ ---------- */
let statT = 0;
function frameStep(fdt: number, ts: number): void {
  resize();
  zoomTick(fdt);
  if (mode === 'p') {
    if (playing && S.n > 0) {
      const want = tDisp + speed * fdt,
        cap = speed / 40,
        t0 = performance.now();
      let k = 0,
        lag = false;
      while (S.t < want) {
        const n0 = S.n;
        if (pStep(S, cap)) {
          S.E0 = energy(S).E;
          S.E0t = S.t;
          if (S.n !== n0) onMerged();
        }
        if (++k >= 8000 || ((k & 15) === 0 && performance.now() - t0 > 10)) {
          lag = true;
          break;
        }
      }
      tDisp = lag ? S.t : want;
      S.E = energy(S).E;
    }
    if (D.length !== 3 * S.n) D = new Float64Array(3 * S.n);
    if (S.n) pInterp(S, tDisp, D);
  } else if (ring.length) {
    /* 時計は計算と別に進める。計算が先に進んでいる間は、その間を補って描く。追いつかないときは計算の速さに合わせて遅らせる */
    const last = ring[ring.length - 1],
      lead = Math.max(speed * 0.15, S.dt || 0);
    if (playing && S.n > 0) {
      let adv = speed * fdt;
      if (WK.rate > 0 && WK.rate < speed && last.t - tDisp < lead * 0.5) adv = Math.min(adv, WK.rate * fdt);
      tDisp = Math.min(last.t, tDisp + adv);
      if (last.t < tDisp + lead) wTo(Math.max(last.t, tDisp) + lead);
    } else if (stepTo > tDisp) {
      tDisp = Math.min(stepTo, last.t);
      if (last.t < stepTo) wTo(stepTo);
      predDirty = true;
    }
    if (D.length !== 3 * S.n) D = new Float64Array(3 * S.n);
    interpRing(tDisp, D, null);
    if (mode === 'L' && !WK.eBusy && Number.isFinite(S.E0) && performance.now() - WK.eLast > 1200 && last.t !== WK.eT)
      eReq('cur');
  }
  const hi = hold >= 0 ? idxOf(hold) : -1;
  if (hi >= 0) D.set(S.x.subarray(3 * hi, 3 * hi + 3), 3 * hi);
  if (!playing) {
    if (predDirty) computePred();
    if (PR && !PR.done) predStep(6);
  }
  render();
  stats();
  if (ts - statT > 120) {
    statT = ts;
    for (const f of ctxFields ?? []) f.sync();
  }
}
const loop = frameLoop(
  (dt, now) => {
    frameStep(dt, now);
  },
  { maxDt: 0.1 },
);

function onMerged(): void {
  afterMerge();
  refreshMeta();
  trails.clear();
  if (idxOf(sel) < 0) {
    sel = -1;
    showCtx();
  }
  predDirty = true;
  EDIT++;
}

/* ---------- 止めている間の予測線（質量のある天体と名前のある天体だけを、同じ積分法で先まで計算する）。
   1 コマで終わらなければ、続きを次のコマで計算する ---------- */
interface Pred {
  Q: Sys;
  stop: Float64Array;
  H: number;
  cap: number;
  pts: number[][];
  ids: number[];
  view: ViewMode;
  frm: () => Frame;
  k: number;
  done: boolean;
}
let PR: Pred | null = null,
  pred: Pred | null = null;
function computePred(): void {
  predDirty = false;
  pred = null;
  PR = null;
  if (mode === 'L' || opt.pred !== '1' || S.n === 0) return;
  const sub: number[] = [];
  for (let i = 0; i < S.n; i++) if (S.m[i] > 0 || !S.ps[i]) sub.push(i);
  if (!sub.length || sub.length > P_MAX_ALL) return;
  let X = S.x,
    V = S.v;
  if (mode === 'T' && ring.length) {
    X = new Float64Array(3 * S.n);
    V = new Float64Array(3 * S.n);
    interpRing(tDisp, X, V);
  }
  const n = sub.length,
    Q = mkSys(n, S.G, S.rcol, S.dtMax);
  Q.eps2 = S.eps2;
  Q.eta = S.eta;
  sub.forEach((i, q) => {
    for (let c = 0; c < 3; c++) {
      Q.x[3 * q + c] = X[3 * i + c];
      Q.v[3 * q + c] = V[3 * i + c];
    }
    Q.m[q] = S.m[i];
    Q.fx[q] = S.fx[i];
    Q.sf[q] = S.sf[i];
  });
  massIdx(Q);
  if (Q.nm >= 2) {
    Q.alg = 'bs';
    bsInit(Q);
  } else {
    Q.alg = 'h';
    hInit(Q);
  }
  /* 天体ごとに、引く相手のまわりの 1 周ぶんを目安にする */
  const stop = new Float64Array(n);
  let Hb = 0;
  for (let i = 0; i < n; i++) {
    let k = -1,
      bf = 0;
    for (let q = 0; q < Q.nm; q++) {
      const j = Q.mi[q];
      if (j === i) continue;
      const r2 =
        (Q.x[3 * j] - Q.x[3 * i]) ** 2 +
        (Q.x[3 * j + 1] - Q.x[3 * i + 1]) ** 2 +
        (Q.x[3 * j + 2] - Q.x[3 * i + 2]) ** 2;
      if (r2 > 0 && Q.m[j] / r2 > bf) {
        bf = Q.m[j] / r2;
        k = j;
      }
    }
    let Pi = 0;
    if (k >= 0) {
      const r = Math.hypot(Q.x[3 * i] - Q.x[3 * k], Q.x[3 * i + 1] - Q.x[3 * k + 1], Q.x[3 * i + 2] - Q.x[3 * k + 2]),
        dv = Math.hypot(Q.v[3 * i] - Q.v[3 * k], Q.v[3 * i + 1] - Q.v[3 * k + 1], Q.v[3 * i + 2] - Q.v[3 * k + 2]),
        mu = Q.G * (Q.m[k] + Q.m[i]),
        en = (dv * dv) / 2 - mu / r;
      if (en < 0) {
        const a = -mu / (2 * en);
        Pi = TAU * Math.sqrt((a * a * a) / mu);
      }
    }
    stop[i] = Pi;
    if (Pi > Hb) Hb = Pi;
  }
  const crossT = Math.min(CW, CH) / view.s / vRef;
  for (let i = 0; i < n; i++) stop[i] = Math.max(stop[i] > 0 ? stop[i] * 1.02 : Math.max(Hb, crossT), S.predT);
  /* 視点の座標の原点と向き（部分の配列で求める） */
  const qtop = S.top2 ? S.top2.map((i) => sub.indexOf(i)) : null,
    vm = opt.view;
  const frm = (): Frame => {
    if (vm === 'fixed' || Q.nm === 0) return { ox: 0, oy: 0, c: 1, s: 0 };
    let M = 0,
      ox = 0,
      oy = 0;
    for (let q = 0; q < Q.nm; q++) {
      const k = Q.mi[q];
      M += Q.m[k];
      ox += Q.m[k] * Q.x[3 * k];
      oy += Q.m[k] * Q.x[3 * k + 1];
    }
    ox /= M;
    oy /= M;
    let c = 1,
      s = 0;
    if (vm === 'rot' && qtop && qtop[0] >= 0 && qtop[1] >= 0) {
      const [a, b] = qtop,
        dx = Q.x[3 * b] - Q.x[3 * a],
        dy = Q.x[3 * b + 1] - Q.x[3 * a + 1],
        r = Math.hypot(dx, dy);
      if (r > 0) {
        c = dx / r;
        s = dy / r;
      }
    }
    return { ox, oy, c, s };
  };
  const H = Math.max(...stop);
  PR = {
    Q,
    stop,
    H,
    cap: H / 700,
    pts: sub.map(() => []),
    ids: sub.map((i) => S.id[i]),
    view: vm,
    frm,
    k: 0,
    done: false,
  };
  predRec(PR);
  pred = PR;
}
function predRec(P: Pred): void {
  const Q = P.Q,
    F = P.frm();
  for (let i = 0; i < Q.n; i++) {
    if (Q.t > P.stop[i] && P.pts[i].length) continue;
    const f = toF(Q.x[3 * i], Q.x[3 * i + 1], F),
      L = P.pts[i],
      l = L.length;
    if (l >= 2) {
      const dx = f[0] - L[l - 2],
        dy = f[1] - L[l - 1];
      if ((dx * dx + dy * dy) * view.s * view.s < 4 && Q.t <= P.stop[i]) continue;
    }
    L.push(f[0], f[1]);
  }
}
function predStep(ms: number): void {
  const P = PR;
  if (!P) return;
  const Q = P.Q,
    t0 = performance.now();
  while (Q.t < P.H) {
    const t1 = Q.t;
    let hit: boolean;
    if (Q.alg === 'bs') hit = bsStep(Q, P.cap * (Q.lastU || 1), 1e-9);
    else {
      Q.dt = Math.min(Q.dt, P.cap);
      hit = hStep(Q);
    }
    predRec(P);
    if (!(Q.t > t1)) {
      P.done = true;
      return;
    }
    if (hit) {
      /* ぶつかる所で止める */
      for (let i = 0; i < Q.n; i++)
        for (let j = i + 1; j < Q.n; j++) {
          if (Q.m[i] <= 0 && Q.m[j] <= 0) continue;
          const ri = Q.m[i] > 0 ? Q.rcol * Math.cbrt(Q.m[i]) : 0,
            rj = Q.m[j] > 0 ? Q.rcol * Math.cbrt(Q.m[j]) : 0;
          if (
            Math.hypot(Q.x[3 * i] - Q.x[3 * j], Q.x[3 * i + 1] - Q.x[3 * j + 1], Q.x[3 * i + 2] - Q.x[3 * j + 2]) <
            ri + rj
          ) {
            P.done = true;
            return;
          }
        }
    }
    if (++P.k >= 200000) {
      P.done = true;
      return;
    }
    if ((P.k & 15) === 0 && performance.now() - t0 > ms) return;
  }
  P.done = true;
}

/* ---------- 軌跡（視点の座標で持つ） ---------- */
function trailCap(): number {
  let nb = 0;
  for (let i = 0; i < S.n; i++) if (!S.ps[i]) nb++;
  const n = Math.max(1, nb);
  return opt.trail === 'long'
    ? Math.min(2400, Math.max(120, 60000 / n) | 0)
    : Math.min(160, Math.max(40, 8000 / n) | 0);
}
function sampleTrails(F: Frame): void {
  if (opt.trail === 'none') return;
  const cap = trailCap();
  for (let i = 0; i < S.n; i++) {
    if (S.ps[i]) continue;
    const id = S.id[i];
    let t = trails.get(id);
    if (!t || t.cap !== cap) {
      t = { cap, b: new Float32Array(2 * cap), h: 0, c: 0 };
      trails.set(id, t);
    }
    const f = toF(D[3 * i], D[3 * i + 1], F);
    if (t.c) {
      const j = (t.h - 1 + cap) % cap,
        dx = f[0] - t.b[2 * j],
        dy = f[1] - t.b[2 * j + 1];
      if ((dx * dx + dy * dy) * view.s * view.s < 2.25) continue;
    }
    t.b[2 * t.h] = f[0];
    t.b[2 * t.h + 1] = f[1];
    t.h = (t.h + 1) % cap;
    if (t.c < cap) t.c++;
  }
}

/* ---------- 描画 ---------- */
/** 図の高さ: 幅 720 px 未満（style.css の狭い形と同じ境目）は幅の 1.08 倍、ほかは 0.6 倍 */
function resize(): void {
  const w = stage.clientWidth;
  if (!w) return;
  /* 全画面では図の領域（.nb-box）の高さいっぱいに描く */
  const fs = stage.classList.contains('fs-on'),
    h = fs ? box.clientHeight : Math.round(w < 720 ? w * 1.08 : w * 0.6),
    dpr = Math.min(2, window.devicePixelRatio || 1),
    fb = fs ? fsBar.offsetHeight : 0;
  if (fb !== fsB) {
    fsB = fb;
    stage.style.setProperty('--nb-fsb', `${fb}px`);
  }
  if (!h || (w === CW && h === CH && dpr === DPR)) return;
  const first = !CW,
    k = CW ? Math.min(w, h - 56) / Math.min(CW, CH - 56) : 1;
  CW = w;
  CH = h;
  DPR = dpr;
  /* 全画面では CSS で領域いっぱいに広げるので、高さは書かない */
  cv.style.height = fs ? '' : `${h}px`;
  for (const c of [cv, fxc, glc]) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  layer.width = w;
  layer.height = h;
  layerDirty = true;
  // 狭い幅では上の行を図の右上のボタンが占めるので、目盛りの行を時間の速さの下へ回す
  scaleY = spdBox.offsetTop > 36 ? spdBox.offsetTop + spdBox.offsetHeight + 14 : 18;
  if (R?.kind === 'webgl2') R.resize(glc.width, glc.height);
  if (first) setFit(S.fitR || 3);
  else if (viewAuto) refit();
  else view.s *= k;
  fadeCtx();
}
/** 天体の半径（px）。単位ごとの基準の質量から決める */
const rad = (m: number): number => (m <= 0 ? 2.2 : Math.max(3, Math.min(14, 4 + 2 * (Math.log10(m / S.U.mref) + 3))));
/** 目盛りの間隔: 図の幅の 1/4（110 px まで）を超えない切りのよい長さ */
function gridStep(): number {
  const x = Math.min(110, CW * 0.24) / view.s,
    e = Math.floor(Math.log10(x)),
    b = x / 10 ** e;
  return (b >= 5 ? 5 : b >= 2 ? 2 : 1) * 10 ** e;
}
let frameNo = 0,
  trailT = Number.NaN;
function render(): void {
  frameNo++;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, CW, CH);
  fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  fctx.clearRect(0, 0, CW, CH);
  const F = frameOf(D);
  lastF = F;
  if (opt.grid === '1') drawGrid();
  if (fieldOn)
    field.draw(fctx, {
      S,
      D,
      w2s: (x, y) => w2s(x, y, F),
      s: view.s,
      W: CW,
      H: CH,
      mode: opt.field,
      key: `${tDisp}|${view.cx}|${view.cy}|${view.s}|${CW}|${CH}|${S.n}|${opt.view}|${opt.field}|${EDIT}`,
      frame: frameNo,
    });
  drawStars(F);
  if (tDisp !== trailT) {
    sampleTrails(F);
    trailT = tDisp;
  }
  if (opt.trail !== 'none') drawTrails();
  if (!playing && pred) drawPred(pred);
  if (opt.com === '1' && S.nm > 0) {
    const c = comXY(),
      f = toF(c[0], c[1], F),
      s = f2s(f[0], f[1]);
    ctx.strokeStyle = 'rgba(230,232,228,.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(s[0], s[1], 4.5, 0, TAU);
    ctx.moveTo(s[0] - 8, s[1]);
    ctx.lineTo(s[0] + 8, s[1]);
    ctx.moveTo(s[0], s[1] - 8);
    ctx.lineTo(s[0], s[1] + 8);
    ctx.stroke();
  }
  const si = idxOf(sel);
  /* 天体（星団・円盤・雲の星は星の面に描くので除く） */
  for (let i = 0; i < S.n; i++) {
    if (S.ps[i]) continue;
    const s = w2s(D[3 * i], D[3 * i + 1], F);
    if (s[0] < -60 || s[0] > CW + 60 || s[1] < -60 || s[1] > CH + 60) continue;
    drawBody(ctx, fctx, s[0], s[1], rad(S.m[i]), PAL[S.col[i]], S.m[i] >= 0.08 * S.U.mref, !!S.fx[i]);
  }
  /* 速度の矢印 */
  if (opt.arrow === 'all') {
    ctx.lineWidth = 1.4;
    for (let i = 0; i < S.n; i++) {
      if (i === si || S.ps[i]) continue;
      const s = w2s(D[3 * i], D[3 * i + 1], F),
        d = v2s(S.v[3 * i], S.v[3 * i + 1], F);
      arrow(ctx, s[0], s[1], d[0], d[1], hexA(PAL[S.col[i]], 0.75), rad(S.m[i]));
    }
  }
  /* 選んだ天体: 輪と初速のつまみ。矢印は速度そのものの長さだけ描き、速度 0 ならつまみだけ */
  if (si >= 0) {
    const s = w2s(D[3 * si], D[3 * si + 1], F),
      r = S.ps[si] ? 4 : rad(S.m[si]);
    ctx.strokeStyle = '#ff8a4c';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(s[0], s[1], r + 5, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!S.fx[si]) {
      const k = knobPos(si, F);
      if (opt.arrow !== 'none' || drag?.t === 'vel') {
        const d = v2s(S.v[3 * si], S.v[3 * si + 1], F);
        if (Math.hypot(d[0], d[1]) > r + 2) arrow(ctx, s[0], s[1], d[0], d[1], '#ff8a4c', r);
      }
      if (drag?.t === 'vel') drawSnaps(si, F);
      ctx.fillStyle = '#ff8a4c';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(k[0], k[1], 6, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
  /* 名前: 重い天体から置き、先に置いた名前と重なる名前は出さない（選んだ天体は必ず出す） */
  if (opt.names === '1') {
    ctx.font = FONT;
    ctx.textBaseline = 'bottom';
    const placed: number[][] = [],
      order: number[] = [];
    for (let i = 0; i < S.n; i++) if (i === si || (!S.ps[i] && S.m[i] > 0)) order.push(i);
    order.sort((a, b) => Number(b === si) - Number(a === si) || S.m[b] - S.m[a]);
    for (const i of order) {
      const s = w2s(D[3 * i], D[3 * i + 1], F);
      if (s[0] < 0 || s[0] > CW || s[1] < 0 || s[1] > CH) continue;
      const r = S.ps[i] ? 3 : rad(S.m[i]),
        nm = S.name[i] || '',
        tw = ctx.measureText(nm).width,
        bx = s[0] + r * 0.7 + 4,
        by = s[1] - r * 0.7 - 14;
      if (
        i !== si &&
        (placed.some((p) => bx < p[2] && bx + tw > p[0] && by < p[3] && by + 13 > p[1]) ||
          placed.some((p) => Math.hypot(p[4] - s[0], p[5] - s[1]) < 9))
      )
        continue;
      placed.push([bx, by, bx + tw, by + 13, s[0], s[1]]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.strokeText(nm, bx, s[1] - r * 0.7 - 2);
      ctx.fillStyle = i === si ? '#ffb48a' : 'rgba(214,217,220,.88)';
      ctx.fillText(nm, bx, s[1] - r * 0.7 - 2);
    }
  }
  /* 図の外の天体は縁にマーク（全画面では下端の数値の行の上を縁とする） */
  const HV = CH - fsB;
  for (let i = 0; i < S.n; i++) {
    if (S.ps[i] || (S.m[i] === 0 && S.n > 40)) continue;
    const s = w2s(D[3 * i], D[3 * i + 1], F);
    if (s[0] >= 0 && s[0] <= CW && s[1] >= 0 && s[1] <= HV) continue;
    edgeMark(ctx, CW, HV, s, PAL[S.col[i]]);
  }
  if (ghost) drawGhost(F, ghost);
  drawToolMarks();
  drawScale();
}
function comXY(): P2 {
  let M = 0,
    x = 0,
    y = 0;
  for (let q = 0; q < S.nm; q++) {
    const k = S.mi[q],
      m = S.m[k];
    M += m;
    x += m * D[3 * k];
    y += m * D[3 * k + 1];
  }
  return M > 0 ? [x / M, y / M] : [0, 0];
}
/** 目盛りの線（光の面に薄く）。線の数は整数で数えて、深く拡大しても有限回で終わらせる */
function drawGrid(): void {
  const st = gridStep(),
    [fx0, fy1] = s2f(0, 0),
    [fx1, fy0] = s2f(CW, CH);
  fctx.strokeStyle = '#1c2428';
  fctx.lineWidth = 1;
  fctx.beginPath();
  const i0 = Math.ceil(fx0 / st),
    i1 = Math.floor(fx1 / st),
    j0 = Math.ceil(fy0 / st),
    j1 = Math.floor(fy1 / st);
  if (i1 - i0 < 400)
    for (let i = i0; i <= i1; i++) {
      const x = Math.round(f2s(i * st, 0)[0]) + 0.5;
      fctx.moveTo(x, 0);
      fctx.lineTo(x, CH);
    }
  if (j1 - j0 < 400)
    for (let j = j0; j <= j1; j++) {
      const y = Math.round(f2s(0, j * st)[1]) + 0.5;
      fctx.moveTo(0, y);
      fctx.lineTo(CW, y);
    }
  fctx.stroke();
}
/** 目盛りの長さ（左上）。目盛りを隠しても長さの見当は残す */
function drawScale(): void {
  const st = gridStep(),
    px = st * view.s,
    x0 = 14,
    y0 = scaleY;
  ctx.strokeStyle = '#aab3b8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x0, y0 - 4);
  ctx.lineTo(x0, y0);
  ctx.lineTo(x0 + px, y0);
  ctx.lineTo(x0 + px, y0 - 4);
  ctx.stroke();
  ctx.font = FONT;
  ctx.fillStyle = '#aab3b8';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${fmt(st, 2)} ${S.U.L}`, x0 + px + 7, y0 - 1);
}
/** 初速のつまみ: 矢印の先。短い・0 のときは、速度の向き（0 なら右）に少し離して置く */
function knobPos(i: number, F: Frame): P2 {
  const s = w2s(D[3 * i], D[3 * i + 1], F),
    d = v2s(S.v[3 * i], S.v[3 * i + 1], F),
    r = S.ps[i] ? 4 : rad(S.m[i]),
    L = Math.hypot(d[0], d[1]);
  if (L >= r + 12) return [s[0] + d[0], s[1] + d[1]];
  const ux = L > 0 ? d[0] / L : 1,
    uy = L > 0 ? d[1] / L : 0;
  return [s[0] + ux * (r + 14), s[1] + uy * (r + 14)];
}
function snapTargets(i: number, F: Frame): { v: number[]; x: number; y: number }[] {
  const out: { v: number[]; x: number; y: number }[] = [];
  for (const dir of [1, -1]) {
    const c = circV(i, D[3 * i], D[3 * i + 1], S.m[i], dir);
    if (!c) return out;
    const s = w2s(D[3 * i], D[3 * i + 1], F),
      d = v2s(c.v[0], c.v[1], F);
    out.push({ v: c.v, x: s[0] + d[0], y: s[1] + d[1] });
  }
  return out;
}
function drawSnaps(i: number, F: Frame): void {
  for (const t of snapTargets(i, F)) {
    ctx.strokeStyle = 'rgba(230,232,228,.75)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y - 5);
    ctx.lineTo(t.x + 5, t.y);
    ctx.lineTo(t.x, t.y + 5);
    ctx.lineTo(t.x - 5, t.y);
    ctx.closePath();
    ctx.stroke();
  }
  if (snapLbl) {
    ctx.font = FONT;
    ctx.fillStyle = '#e6e8e4';
    ctx.textBaseline = 'bottom';
    ctx.fillText(mode === 'L' ? '円軌道の目安' : '円軌道', snapLbl[0] + 9, snapLbl[1] - 7);
  }
}
/** 軌跡: 古いほど薄く細く（光の面に足す） */
function drawTrails(): void {
  fctx.lineCap = 'round';
  fctx.lineJoin = 'round';
  for (let i = 0; i < S.n; i++) {
    if (S.ps[i]) continue;
    const t = trails.get(S.id[i]);
    if (!t || t.c < 2) continue;
    const col = PAL[S.col[i]],
      cap = t.cap,
      start = (t.h - t.c + cap) % cap,
      seg = 12,
      per = Math.ceil(t.c / seg),
      w = S.m[i] === 0 ? 1 : rad(S.m[i]) >= 6 ? 1.9 : 1.4;
    for (let g = 0; g < seg; g++) {
      const a = g * per,
        b = Math.min(t.c - 1, (g + 1) * per);
      if (b <= a) continue;
      const f = (g + 1) / seg;
      fctx.strokeStyle = hexA(col, 0.03 + 0.9 * f ** 1.7);
      fctx.lineWidth = w * (0.55 + 0.45 * f);
      fctx.beginPath();
      for (let q = a; q <= b; q++) {
        const j = (start + q) % cap,
          s = f2s(t.b[2 * j], t.b[2 * j + 1]);
        if (q === a) fctx.moveTo(s[0], s[1]);
        else fctx.lineTo(s[0], s[1]);
      }
      fctx.stroke();
    }
  }
  fctx.lineCap = 'butt';
}
function drawPred(p: Pred): void {
  if (p.view !== opt.view) {
    predDirty = true;
    return;
  }
  fctx.setLineDash([4, 4]);
  fctx.lineWidth = 1.2;
  const si = idxOf(sel);
  for (let i = 0; i < p.pts.length; i++) {
    const L = p.pts[i],
      n = L.length / 2;
    if (n < 2) continue;
    const j = idxOf(p.ids[i]);
    if (j < 0) continue;
    fctx.strokeStyle = hexA(PAL[S.col[j]], j === si ? 0.9 : 0.55);
    fctx.beginPath();
    for (let q = 0; q < n; q++) {
      const s = f2s(L[2 * q], L[2 * q + 1]);
      if (q) fctx.lineTo(s[0], s[1]);
      else fctx.moveTo(s[0], s[1]);
    }
    fctx.stroke();
  }
  fctx.setLineDash([]);
}
function drawGhost(F: Frame, g: { k: string; x: number; y: number }): void {
  const K = kindOf(g.k),
    w = s2w(g.x, g.y, F),
    c = circV(-1, w[0], w[1], K.m, 1);
  ctx.globalAlpha = 0.6;
  drawBody(ctx, fctx, g.x, g.y, rad(K.m), PAL[K.c], K.m >= 0.08 * S.U.mref, false);
  if (c) {
    const d = v2s(c.v[0], c.v[1], F);
    ctx.lineWidth = 1.4;
    arrow(ctx, g.x, g.y, d[0], d[1], '#ff8a4c', rad(K.m));
  }
  ctx.globalAlpha = 1;
}

/* ---------- 多数の星: WebGL2（stars-gl.ts）。使えないときは 2D の面に足し込む ---------- */
interface GSState {
  n: number;
  cur: Float32Array;
  prev: Float32Array;
  col: Float32Array;
  sk: Float32Array;
  ix: Int32Array | null;
  t: number;
  colT: number;
  up: number;
  mode: '' | 'none' | 'on';
  view: string;
  edit: number;
  grid: Float32Array | null;
  grid2: Float32Array | null;
}
const F32 = new Float32Array(0);
const GS: GSState = {
  n: -1,
  cur: F32,
  prev: F32,
  col: F32,
  sk: F32,
  ix: null,
  t: Number.NaN,
  colT: -1,
  up: -2,
  mode: '',
  view: '',
  edit: -1,
  grid: null,
  grid2: null,
};
function starIdx(): Int32Array {
  if (S.si) return S.si;
  const a: number[] = [];
  for (let i = 0; i < S.n; i++) if (S.ps[i]) a.push(i);
  S.si = Int32Array.from(a);
  GS.n = -1;
  return S.si;
}
/** 色: 天体ごと・速さ（星の平均の速度から見た速さ）・密度（視点の面の格子で数えた濃さ）・質量 */
function starColors(ix: Int32Array): void {
  const n = ix.length,
    col = GS.col,
    { m, v } = S,
    sc = opt.scol;
  if (sc === 'body') {
    for (let q = 0; q < n; q++) {
      const c = PALRGB[S.col[ix[q]]];
      col[3 * q] = c[0];
      col[3 * q + 1] = c[1];
      col[3 * q + 2] = c[2];
    }
    return;
  }
  if (sc === 'speed') {
    let mx = 0,
      my = 0,
      mz = 0;
    for (const i of ix) {
      mx += v[3 * i];
      my += v[3 * i + 1];
      mz += v[3 * i + 2];
    }
    mx /= n;
    my /= n;
    mz /= n;
    let s2 = 0;
    for (const i of ix) {
      const dx = v[3 * i] - mx,
        dy = v[3 * i + 1] - my,
        dz = v[3 * i + 2] - mz;
      s2 += dx * dx + dy * dy + dz * dz;
    }
    const ref = Math.sqrt(s2 / n) || 1;
    for (let q = 0; q < n; q++) {
      const i = ix[q],
        sp = Math.hypot(v[3 * i] - mx, v[3 * i + 1] - my, v[3 * i + 2] - mz) / ref;
      palAt(SPAL.speed, 0.55 + Math.log2(sp + 1e-9) / 3, col, 3 * q);
    }
    return;
  }
  if (sc === 'mass') {
    let lo = Infinity,
      hi = -Infinity;
    for (const i of ix) {
      if (m[i] <= 0) continue;
      const l = Math.log(m[i]);
      if (l < lo) lo = l;
      if (l > hi) hi = l;
    }
    const w = hi - lo;
    for (let q = 0; q < n; q++) {
      const i = ix[q];
      palAt(SPAL.mass, m[i] <= 0 ? 0.15 : w > 1e-9 ? (Math.log(m[i]) - lo) / w : 0.5, col, 3 * q);
    }
    return;
  }
  /* 密度: 視点の座標で 1 辺 L0/40 の格子に数え、3×3 でならして対数をとる */
  const G = 192,
    cell = (S.L0 || 1) / 40;
  GS.grid ??= new Float32Array(G * G);
  GS.grid2 ??= new Float32Array(G * G);
  const cnt = GS.grid,
    sm = GS.grid2;
  cnt.fill(0);
  const cur = GS.cur,
    ox = view.cx - (G / 2) * cell,
    oy = view.cy - (G / 2) * cell,
    cellOf = (q: number): number => {
      const gx = Math.floor((cur[2 * q] - ox) / cell),
        gy = Math.floor((cur[2 * q + 1] - oy) / cell);
      return gx < 0 || gy < 0 || gx >= G || gy >= G ? -1 : gy * G + gx;
    };
  for (let q = 0; q < n; q++) {
    const c = cellOf(q);
    if (c >= 0) cnt[c]++;
  }
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= G) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= G) continue;
          s += cnt[yy * G + xx];
        }
      }
      sm[y * G + x] = s / 9;
    }
  let mu = 0;
  const d = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    const c = cellOf(q);
    d[q] = c >= 0 ? Math.log(sm[c] + 0.1) : Math.log(0.1);
    mu += d[q];
  }
  mu /= n || 1;
  for (let q = 0; q < n; q++) palAt(SPAL.dens, 0.5 + (d[q] - mu) / 3, col, 3 * q);
}
/** 星の面の配列を今の時刻・視点に合わせる。手で動かしたとき（EDIT）は筋を引かずに位置だけ替える */
function starsUpdate(F: Frame, ix: Int32Array): { adv: boolean; struct: boolean; streak: boolean } {
  const n = ix.length;
  let struct = false;
  if (GS.n !== n || GS.ix !== ix) {
    GS.n = n;
    GS.ix = ix;
    GS.cur = new Float32Array(2 * n);
    GS.prev = new Float32Array(2 * n);
    GS.col = new Float32Array(3 * n);
    GS.sk = new Float32Array(2 * n);
    struct = true;
    let mm = 0,
      k = 0;
    for (const i of ix)
      if (S.m[i] > 0) {
        mm += S.m[i];
        k++;
      }
    mm = k ? mm / k : 1;
    for (let q = 0; q < n; q++) {
      const m = S.m[ix[q]];
      GS.sk[2 * q] = m > 0 ? Math.max(0.9, Math.min(2.4, 1.15 + 0.55 * Math.log2(m / mm + 0.35))) : 1.1;
      GS.sk[2 * q + 1] = 0;
    }
    GS.t = Number.NaN;
    GS.colT = -1;
  }
  const tm = GS.t !== tDisp,
    ed = GS.edit !== EDIT,
    vw = GS.view !== opt.view,
    adv = tm || struct || vw || ed;
  if (adv) {
    if (!struct && !vw) GS.prev.set(GS.cur);
    const cur = GS.cur;
    for (let q = 0; q < n; q++) {
      const i = ix[q],
        f = toF(D[3 * i], D[3 * i + 1], F);
      cur[2 * q] = f[0];
      cur[2 * q + 1] = f[1];
    }
    if (struct || vw || (ed && !tm)) GS.prev.set(cur);
    GS.view = opt.view;
    GS.edit = EDIT;
    if (struct || ed || GS.colT < 0 || (opt.scol !== 'body' && frameNo - GS.colT >= (opt.scol === 'dens' ? 6 : 3))) {
      starColors(ix);
      GS.colT = frameNo;
    }
    GS.t = tDisp;
  } else if (GS.colT < 0) {
    starColors(ix);
    GS.colT = frameNo;
  }
  return { adv, struct, streak: adv && !struct && tm };
}
function drawStars(F: Frame): void {
  if (!R) return;
  const ix = starIdx(),
    n = ix.length;
  if (!n) {
    if (GS.mode !== 'none') {
      GS.mode = 'none';
      GS.n = -1;
      if (R.kind === 'webgl2') {
        R.clearTrails();
        R.blank();
      } else {
        const g = R.c;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = '#000';
        g.fillRect(0, 0, glc.width, glc.height);
      }
    }
    return;
  }
  if (GS.mode !== 'on') {
    GS.mode = 'on';
    if (R.kind === 'webgl2') R.clearTrails();
    layerDirty = true;
  }
  const u = starsUpdate(F, ix);
  if (R.kind !== 'webgl2') {
    drawLayer2D(R.c, u);
    return;
  }
  if (u.adv || GS.up !== GS.colT) {
    R.upload(GS, u.struct);
    GS.up = GS.colT;
  }
  /* 明るさ: 星の数と、図の上での広がり（倍率）で自動で合わせる */
  const gain =
    Math.min(2.2, Math.sqrt(20000 / Math.max(1, n))) *
    (S.u === 'kpc' ? 0.4 : 1.1) *
    Math.max(0.25, Math.min(2, ((view.s * (S.L0 || 1)) / 300) ** 1.4));
  R.frame({ cx: view.cx, cy: view.cy, s: view.s, trail: opt.trail, advance: u.streak, gain });
}
/** WebGL2 が使えないとき: 浮動小数の明るさの面に足し込み、軌跡はその面を毎コマ減衰させて描く。色は WebGL と同じ */
const ACC = {
  w: 0,
  h: 0,
  f: F32,
  img: null as ImageData | null,
  lut: null as Uint8Array | null,
  colT: -1,
};
function drawLayer2D(g: CanvasRenderingContext2D, u: { adv: boolean; streak: boolean }): void {
  const w = CW,
    h = CH;
  if (ACC.w !== w || ACC.h !== h || !ACC.img) {
    ACC.w = w;
    ACC.h = h;
    ACC.f = new Float32Array(w * h * 3);
    ACC.img = lctx.createImageData(w, h);
    const u8 = ACC.img.data;
    for (let i = 3; i < u8.length; i += 4) u8[i] = 255;
    layerDirty = true;
  }
  if (!ACC.lut) {
    ACC.lut = new Uint8Array(1024);
    for (let i = 0; i < 1024; i++) ACC.lut[i] = Math.round(255 * (1 - Math.exp(-i / 128)));
  }
  if (layerDirty || u.adv || ACC.colT !== GS.colT) {
    const A = ACC.f,
      k = opt.trail === 'long' ? 0.9 : opt.trail === 'short' ? 0.6 : 0;
    if (layerDirty || k === 0 || !u.streak) A.fill(0);
    else for (let i = 0; i < A.length; i++) A[i] *= k;
    layerDirty = false;
    const n = GS.n,
      gain = (k ? 0.75 : 1.2) * Math.min(2, Math.sqrt(8000 / Math.max(1, n))) * (S.u === 'kpc' ? 0.6 : 1),
      { cur, col } = GS;
    for (let q = 0; q < n; q++) {
      const s = f2s(cur[2 * q], cur[2 * q + 1]),
        x = s[0] | 0,
        y = s[1] | 0;
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const o = 3 * (y * w + x),
        wt = (GS.sk[2 * q] > 1.1 ? 1.3 : 0.8) * gain;
      A[o] += col[3 * q] * wt;
      A[o + 1] += col[3 * q + 1] * wt;
      A[o + 2] += col[3 * q + 2] * wt;
    }
    const uu = ACC.img.data,
      L = ACC.lut;
    for (let p = 0, o = 0; p < A.length; p += 3, o += 4) {
      const r = A[p],
        gg = A[p + 1],
        b = A[p + 2],
        mx = r > gg ? (r > b ? r : b) : gg > b ? gg : b;
      if (mx < 0.004) {
        uu[o] = uu[o + 1] = uu[o + 2] = 0;
        continue;
      }
      const sc = L[Math.min(1023, (mx * 128) | 0)] / mx;
      uu[o] = r * sc;
      uu[o + 1] = gg * sc;
      uu[o + 2] = b * sc;
    }
    lctx.putImageData(ACC.img, 0, 0);
    ACC.colT = GS.colT;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, glc.width, glc.height);
  g.drawImage(layer, 0, 0, glc.width, glc.height);
}

/* ---------- 数値の行 ---------- */
const st = {
  n: $('#nb-st-n'),
  m: $('#nb-st-m'),
  t: $('#nb-st-t'),
  e: $('#nb-st-e'),
  et: $('#nb-st-et'),
  dt: $('#nb-st-dt'),
  mth: $('#nb-st-mth'),
};
const shown = new WeakMap<HTMLElement, string>();
function setH(el: HTMLElement, h: string): void {
  if (shown.get(el) === h) return;
  shown.set(el, h);
  el.innerHTML = h;
}
/** 'L' で軟化のない天体が 2〜64 個なら、その接近で刻みを縮める（計算役の dtL と同じ条件） */
function namedVar(): boolean {
  let c = 0;
  for (let q = 0; q < S.nm; q++) if (!(S.sf[S.mi[q]] > 0) && ++c > 64) return false;
  return c > 1;
}
function stats(): void {
  let M = 0;
  for (let q = 0; q < S.nm; q++) M += S.m[S.mi[q]];
  const U = S.U;
  setH(st.n, `天体 <b>${S.n.toLocaleString('en-US')}</b> 個`);
  setH(st.m, `総質量 <b>${fmt(M)}</b> ${U.M}`);
  setH(st.t, `経過 <b>${fmtT(tDisp)}</b> ${U.T}`);
  const e =
    S.nm >= 2 && Number.isFinite(S.E) && Number.isFinite(S.E0) && S.E0 !== 0
      ? Math.abs((S.E - S.E0) / S.E0)
      : Number.NaN;
  setH(st.e, `エネルギー誤差 <b>${Number.isFinite(e) ? (e < 1e-15 ? '&lt; 10⁻¹⁵' : fmt(e, 2)) : '—'}</b>`);
  /* 対象は質量のある天体だけ（質量 0 の星は数えない）。基準は最後に手で変えた・合体した時刻。
     ないときも幅は取ったまま隠す（行の折り返しを変えない） */
  const tag: string[] = [];
  if (S.nm < S.n && S.nm > 0) tag.push(`質量のある ${S.nm.toLocaleString('en-US')} 体`);
  if (Number.isFinite(S.E0) && S.E0t > 0) tag.push(`基準 ${fmtT(S.E0t)} ${U.T}`);
  setH(st.et, tag.join('・'));
  st.et.classList.toggle('nb-off', !tag.length);
  setH(st.dt, `刻み <b>${S.n ? fmt(mode === 'L' ? S.dt || S.dtBase : S.dt, 3) : '—'}</b> ${U.T}`);
  const th =
    WK.T && ((mode === 'L' && S.n >= 2500 && S.nm > 1000) || (mode === 'T' && S.n - S.nm >= 3000))
      ? `・${WK.T} スレッド`
      : '';
  setH(
    st.mth,
    mode === 'p'
      ? S.alg === 'bs'
        ? 'Bulirsch–Stoer・時間変換'
        : 'Hermite 4 次・刻み可変'
      : mode === 'T'
        ? `Bulirsch–Stoer・試験粒子 Leapfrog${th}`
        : `${S.nm > 1000 ? `Leapfrog・Barnes–Hut θ ${S.theta}` : 'Leapfrog・直接計算'}${S.adapt || namedVar() ? '・刻み可変' : ''}${th}`,
  );
}

/* ---------- 選んだ天体の設定のバー ---------- */
let ctxFields: Scrub[] | null = null,
  lastAng = 90;
function showCtx(): void {
  if (tool) return;
  delete ctxEl.dataset.tool;
  const i = idxOf(sel);
  if (i < 0) {
    sel = -1;
    ctxEl.hidden = true;
    tray.hidden = false;
    ctxFields = null;
    return;
  }
  ctxEl.replaceChildren();
  const head = document.createElement('span');
  head.className = 'nb-ch';
  head.innerHTML = `<button type="button" class="nb-ib" data-a="back" aria-label="天体の追加" title="天体の追加">${icon('back')}</button><span class="nb-dot"></span><b></b>`;
  const dot = head.querySelector('.nb-dot') as HTMLElement;
  dot.style.background = PAL[S.col[i]];
  (head.querySelector('b') as HTMLElement).textContent = S.name[i] || '';
  const body = document.createElement('span');
  body.className = 'nb-cb';
  const id = sel,
    I = () => idxOf(id),
    mMax = S.u === 'kpc' ? 1e13 : 1000,
    U = S.U;
  const fm = new Scrub({
    label: '質量',
    unit: U.M,
    w: '5.2em',
    get: () => {
      const k = I();
      return k < 0 ? undefined : S.m[k];
    },
    set: (v) => {
      const k = I();
      if (k < 0) return;
      editBegin();
      S.m[k] = Math.max(0, Math.min(mMax, v));
      changed(k);
    },
    fmt: (v) => fmt(v, 3),
    step: (v, k, b) => listStep(v, k, b, true),
    pos: (v) => logPos(v, 1e-7, mMax),
    min: 0,
    max: mMax,
    clamp: (v) => Math.max(0, Math.min(mMax, v)),
  });
  const vmax = vRef * 8,
    vstep = niceStep(vRef / 60);
  /* 速さは 3 次元の速さ。変えるときは向きを保って 3 成分とも伸び縮みさせる（0 なら静止） */
  const speedOf = (k: number): number => Math.hypot(S.v[3 * k], S.v[3 * k + 1], S.v[3 * k + 2]);
  const fv = new Scrub({
    label: '速さ',
    unit: `${U.L}/${U.T}`,
    w: '5.4em',
    get: () => {
      const k = I();
      return k < 0 ? undefined : speedOf(k);
    },
    set: (v0) => {
      const k = I();
      if (k < 0 || S.fx[k]) return;
      editBegin();
      const v = Math.max(0, v0),
        s = speedOf(k);
      if (s > 0) {
        const f = v / s;
        S.v[3 * k] *= f;
        S.v[3 * k + 1] *= f;
        S.v[3 * k + 2] *= f;
      } else {
        S.v[3 * k] = v * Math.cos(lastAng * DEG);
        S.v[3 * k + 1] = v * Math.sin(lastAng * DEG);
        S.v[3 * k + 2] = 0;
      }
      changed(k);
    },
    fmt: (v) => fmt(v, 3),
    step: (v, k, b) => Math.max(0, Math.min(vmax, Math.round(v / vstep) * vstep + k * vstep * (b ? 10 : 1))),
    pos: (v) => v / vmax,
    min: 0,
    max: vmax,
    clamp: (v) => Math.max(0, v),
  });
  /* 向きは図の面の中の向き。奥行きの成分は変えない */
  const fa = new Scrub({
    label: '向き',
    unit: '°',
    w: '2.6em',
    get: () => {
      const k = I();
      if (k < 0) return undefined;
      if (Math.hypot(S.v[3 * k], S.v[3 * k + 1]) > 0)
        lastAng = Math.round(Math.atan2(S.v[3 * k + 1], S.v[3 * k]) / DEG);
      return lastAng;
    },
    set: (v) => {
      const k = I();
      if (k < 0 || S.fx[k]) return;
      const a = ((((v + 180) % 360) + 360) % 360) - 180;
      lastAng = a;
      const sp = Math.hypot(S.v[3 * k], S.v[3 * k + 1]);
      if (!(sp > 0)) return;
      editBegin();
      S.v[3 * k] = sp * Math.cos(a * DEG);
      S.v[3 * k + 1] = sp * Math.sin(a * DEG);
      changed(k);
    },
    fmt: (v) => (v < 0 ? '−' : '') + Math.abs(Math.round(v)),
    step: (v, k, b) => Math.round(v) + k * (b ? 15 : 1),
    pos: (v) => (v + 180) / 360,
  });
  body.append(fm.el, fv.el, fa.el);
  const cs = document.createElement('span');
  cs.className = 'nb-cf';
  cs.innerHTML = `<span class="nb-cl" id="nb-cl-col">色</span><span class="nb-sw" role="group" aria-labelledby="nb-cl-col">${PAL.map((c, k) => `<button type="button" data-c="${k}" style="background:${c}" aria-label="色 ${k + 1}" aria-pressed="${S.col[i] === k}"></button>`).join('')}</span>`;
  cs.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-c]'),
      k = I();
    if (!b || k < 0) return;
    S.col[k] = Number(b.dataset.c);
    if (S.ps[k]) S.ed[k] = 1;
    EDIT++;
    layerDirty = true;
    for (const x of cs.querySelectorAll('[data-c]')) x.setAttribute('aria-pressed', String(x === b));
    dot.style.background = PAL[S.col[k]];
  });
  const fxb = document.createElement('button');
  fxb.type = 'button';
  fxb.className = 'nb-tb';
  fxb.setAttribute('aria-pressed', String(!!S.fx[i]));
  fxb.innerHTML = '<span class="led" aria-hidden="true"></span>固定';
  fxb.addEventListener('click', () => {
    const k = I();
    if (k < 0) return;
    editBegin();
    S.fx[k] = S.fx[k] ? 0 : 1;
    if (S.fx[k]) S.v.fill(0, 3 * k, 3 * k + 3);
    fxb.setAttribute('aria-pressed', String(!!S.fx[k]));
    changed(k);
  });
  const cb = document.createElement('button');
  cb.type = 'button';
  cb.className = 'nb-tb';
  cb.textContent = mode === 'L' ? '円軌道の目安' : '円軌道';
  cb.addEventListener('click', () => {
    const k = I();
    if (k < 0) return;
    const c = circV(k, D[3 * k], D[3 * k + 1], S.m[k], 0);
    if (!c) return;
    editBegin();
    S.fx[k] = 0;
    fxb.setAttribute('aria-pressed', 'false');
    S.v.set(c.v, 3 * k);
    changed(k);
  });
  body.append(cs, fxb, cb);
  const acts = document.createElement('span');
  acts.className = 'nb-ca';
  acts.innerHTML = `<button type="button" class="nb-ib" data-a="dup" aria-label="複製" title="複製">${icon('dup')}</button><button type="button" class="nb-ib nb-del" data-a="del" aria-label="削除" title="削除（Delete）">${icon('del')}</button>`;
  ctxEl.append(head, body, acts);
  for (const b of $$('[data-a]', ctxEl))
    b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'back') select(-1);
      else if (a === 'dup') dupSel();
      else deleteSel();
    });
  ctxFields = [fm, fv, fa];
  ctxEl.hidden = false;
  tray.hidden = true;
  ctxEl.scrollLeft = 0;
  fadeCtx();
}
function fadeCtx(): void {
  for (const el of [ctxEl, tray]) el.classList.toggle('nb-over', el.scrollWidth - el.scrollLeft > el.clientWidth + 2);
  placeView();
}
for (const el of [ctxEl, tray]) {
  new ResizeObserver(fadeCtx).observe(el);
  el.addEventListener('scroll', fadeCtx, { passive: true });
  /* 縦のホイールで横に送る（はみ出しているとき） */
  el.addEventListener(
    'wheel',
    (e) => {
      if (el.scrollWidth > el.clientWidth + 2 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    },
    { passive: false },
  );
}

/* ---------- 道具: 星の雲・円盤・消しゴム。トレイで選ぶとバーがその道具の設定に替わり、図の上の操作がその道具になる。
   設定は単位（au・pc・kpc）ごとに持つ（ほかの場面の質量を持ち込まない） ---------- */
const TNAME: Record<ToolKey, string> = { cloud: '星の雲', disk: '円盤', erase: '消しゴム' };
const DISK_MC: Record<UnitKey, number> = { au: 1, pc: 1000, kpc: 1e11 };
interface ToolParams {
  cloud: { m: number; w: number; orbit: number };
  disk: { mc: number; n: number; R: number; dir: number };
  erase: { w: number };
}
const TPU: Partial<Record<UnitKey, ToolParams>> = {};
function TP(): ToolParams {
  const u = S.u;
  TPU[u] ??= {
    cloud: { m: 0, w: 40, orbit: 1 },
    disk: { mc: DISK_MC[u], n: 2000, R: 0, dir: 1 },
    erase: { w: 40 },
  };
  return TPU[u];
}
let hoverPt: P2 | null = null,
  pend: NewBody[] = [],
  pendT = 0,
  diskNo = 0;
function setTool(t: ToolKey | null): void {
  tool = t;
  for (const b of $$('.nb-tool[data-t]', tray)) b.setAttribute('aria-pressed', String(b.dataset.t === t));
  cv.dataset.cur = t ? 'cross' : '';
  if (t) {
    sel = -1;
    showToolBand(t);
  } else {
    flushPend();
    if (ctxEl.dataset.tool) {
      delete ctxEl.dataset.tool;
      ctxEl.hidden = true;
      tray.hidden = false;
    }
    showCtx();
  }
}
function showToolBand(t: ToolKey): void {
  const U = S.U,
    P = TP();
  ctxEl.replaceChildren();
  ctxEl.dataset.tool = t;
  const head = document.createElement('span');
  head.className = 'nb-ch';
  const ic = tray.querySelector(`.nb-tool[data-t="${t}"] svg`)?.cloneNode(true);
  head.innerHTML = `<button type="button" class="nb-ib" aria-label="天体の追加" title="天体の追加">${icon('back')}</button><span class="nb-ti"></span><b>${TNAME[t]}</b>`;
  const ti = head.querySelector('.nb-ti') as HTMLElement;
  ti.style.color = getComputedStyle(tray.querySelector(`.nb-tool[data-t="${t}"]`) as Element).getPropertyValue('--c');
  if (ic) ti.append(ic);
  head.querySelector('button')?.addEventListener('click', () => setTool(null));
  const body = document.createElement('span');
  body.className = 'nb-cb';
  const fields: Scrub[] = [];
  const width = (p: { w: number }) =>
    listScrub({
      label: '太さ',
      unit: 'px',
      list: [10, 20, 40, 80, 160],
      get: () => p.w,
      set: (v) => {
        p.w = v;
      },
      w: '2.2em',
    });
  if (t === 'cloud') {
    const p = P.cloud,
      mMax = U.mref * 1e3;
    fields.push(
      new Scrub({
        label: '1 粒の質量',
        unit: U.M,
        w: '5.2em',
        get: () => p.m,
        set: (v) => {
          p.m = Math.max(0, Math.min(mMax, v));
        },
        fmt: (v) => fmt(v, 2),
        step: (v, k, b) => listStep(v, k, b, true),
        pos: (v) => logPos(v, U.mref * 1e-7, mMax),
        min: 0,
        max: mMax,
        clamp: (v) => Math.max(0, Math.min(mMax, v)),
      }),
      width(p),
    );
    body.append(
      ...fields.map((f) => f.el),
      labeled(
        '初速',
        dseg(
          [
            [1, '公転'],
            [0, '静止'],
          ],
          () => p.orbit,
          (v) => {
            p.orbit = v;
          },
        ),
      ),
    );
  } else if (t === 'disk') {
    const p = P.disk;
    if (!p.R) p.R = nearest125(CW / view.s / 8);
    fields.push(
      new Scrub({
        label: '中心の質量',
        unit: U.M,
        w: '5.2em',
        get: () => p.mc,
        set: (v) => {
          p.mc = Math.max(1e-6, v);
        },
        fmt: (v) => fmt(v, 2),
        step: (v, k, b) => listStep(v, k, b, false),
        pos: (v) => logPos(v, U.mref * 1e-4, U.mref * 1e4),
        clamp: (v) => Math.max(1e-6, v),
      }),
      listScrub({
        label: '星の数',
        unit: '個',
        list: [200, 500, 1000, 2000, 5000, 10000, 20000],
        get: () => p.n,
        set: (v) => {
          p.n = Math.round(v);
        },
      }),
      new Scrub({
        label: '半径',
        unit: U.L,
        w: '4.6em',
        get: () => p.R,
        set: (v) => {
          p.R = Math.max(1e-6, v);
        },
        fmt: (v) => fmt(v, 2),
        step: (v, k, b) => listStep(v, k, b, false),
        pos: (v) => logPos(v, 1e-3, 1e4),
        clamp: (v) => Math.max(1e-6, v),
      }),
    );
    body.append(
      ...fields.map((f) => f.el),
      labeled(
        '回転',
        dseg(
          [
            [1, '左回り'],
            [-1, '右回り'],
          ],
          () => p.dir,
          (v) => {
            p.dir = v;
          },
        ),
      ),
    );
  } else {
    fields.push(width(P.erase));
    body.append(...fields.map((f) => f.el));
  }
  ctxEl.append(head, body);
  ctxFields = fields;
  ctxEl.hidden = false;
  tray.hidden = true;
  ctxEl.scrollLeft = 0;
  fadeCtx();
}
/** 点のまわりを回る速度: 重い天体が全体の 3 割を超えればそのまわり、ほかは重心のまわり。向心の加速度は今の配置から求める。
   重心と、力を数える相手（多いときは間引く）は、天体が変わるまで使い回す */
let OVC: { key: string; M: number; cx: number; cy: number; cvx: number; cvy: number; src: Float64Array } | null = null;
function orbitV(wx: number, wy: number, dir: number): number[] {
  const key = `${EDIT}|${tDisp}|${S.n}`;
  if (!OVC || OVC.key !== key) {
    massIdx(S);
    let M = 0,
      hv = -1,
      cx = 0,
      cy = 0,
      cvx = 0,
      cvy = 0;
    for (let q = 0; q < S.nm; q++) {
      const k = S.mi[q];
      M += S.m[k];
      if (hv < 0 || S.m[k] > S.m[hv]) hv = k;
    }
    if (M > 0) {
      if (S.m[hv] > 0.3 * M) {
        cx = D[3 * hv];
        cy = D[3 * hv + 1];
        cvx = S.v[3 * hv];
        cvy = S.v[3 * hv + 1];
      } else {
        for (let q = 0; q < S.nm; q++) {
          const k = S.mi[q],
            m = S.m[k];
          cx += m * D[3 * k];
          cy += m * D[3 * k + 1];
          cvx += m * S.v[3 * k];
          cvy += m * S.v[3 * k + 1];
        }
        cx /= M;
        cy /= M;
        cvx /= M;
        cvy /= M;
      }
    }
    const stp = Math.max(1, Math.floor(S.nm / 3000)),
      src: number[] = [];
    for (let q = 0; q < S.nm; q += stp) {
      const k = S.mi[q];
      src.push(D[3 * k], D[3 * k + 1], D[3 * k + 2], S.m[k] * stp);
    }
    OVC = { key, M, cx, cy, cvx, cvy, src: Float64Array.from(src) };
  }
  const C = OVC;
  if (!(C.M > 0)) return [0, 0, 0];
  const e2 = S.eps2,
    src = C.src;
  let ax = 0,
    ay = 0;
  for (let q = 0; q < src.length; q += 4) {
    const dx = src[q] - wx,
      dy = src[q + 1] - wy,
      dz = src[q + 2],
      r2 = dx * dx + dy * dy + dz * dz + e2;
    if (r2 === 0) continue;
    const f = src[q + 3] / (r2 * Math.sqrt(r2));
    ax += f * dx;
    ay += f * dy;
  }
  ax *= S.G;
  ay *= S.G;
  const rx = wx - C.cx,
    ry = wy - C.cy,
    r = Math.hypot(rx, ry);
  if (!(r > 0)) return [C.cvx, C.cvy, 0];
  const ar = -(ax * rx + ay * ry) / r;
  if (ar <= 0) return [C.cvx, C.cvy, 0];
  const v = Math.sqrt(ar * r);
  return [C.cvx - (dir * v * ry) / r, C.cvy + (dir * v * rx) / r, 0];
}
/** まとめて足す（星の雲・円盤） */
function addMany(items: NewBody[]): void {
  if (!items.length) return;
  editBegin();
  const n = S.n;
  resizeState(
    S,
    Array.from({ length: n }, (_, i) => i),
    items.length,
  );
  items.forEach((o, q) => {
    const k = n + q;
    S.x.set(o.p, 3 * k);
    S.v.set(o.v, 3 * k);
    S.m[k] = o.m;
    S.col[k] = o.c;
    S.ps[k] = o.ps ? 1 : 0;
    S.sf[k] = o.sf ?? 0;
    S.fx[k] = 0;
    S.id[k] = nextId();
    S.name[k] = o.nm;
  });
  restart();
  edited();
}
function flushPend(): void {
  if (pend.length) {
    const a = pend;
    pend = [];
    addMany(a);
  }
  pendT = performance.now();
}
/** 星の雲: 前の点から今の点までの線に沿って、太さの円の中にまく。粒の軟化は太さの 5 % */
function sprayCloud(x0: number, y0: number, x1: number, y1: number, k: number): void {
  const p = TP().cloud,
    F = lastF,
    sf = (p.w / view.s) * 0.05;
  for (let q = 0; q < k; q++) {
    const u = Math.random(),
      a = TAU * Math.random(),
      r = (p.w / 2) * Math.sqrt(Math.random()),
      w = s2w(x0 + (x1 - x0) * u + r * Math.cos(a), y0 + (y1 - y0) * u + r * Math.sin(a), F),
      v = p.orbit ? orbitV(w[0], w[1], 1) : [0, 0, 0];
    pend.push({ nm: '星', c: 4, m: p.m, p: [w[0], w[1], 0], v, ps: true, sf });
  }
  if (performance.now() - pendT > 90) flushPend();
}
/** 円盤: 中心の天体と、指数関数の面密度の星（質量は中心の 2 割を星の数で割る）。星は円軌道の速さに 4 % のばらつき。
   星の軟化は半径の 3 %（中心との間にも適用する。中心どうし・ほかの天体どうしには適用しない） */
function addDisk(wx: number, wy: number, vx: number, vy: number): void {
  const p = TP().disk,
    r = mulberry32((Math.random() * 1e9) | 0),
    Rin = 0.18 * p.R,
    Rd = 0.28 * p.R,
    Md = 0.2 * p.mc,
    mp = Md / p.n,
    cols = [6, 7, 5, 2, 4, 3],
    c = cols[diskNo++ % cols.length],
    eps = 0.03 * p.R,
    G = S.G;
  const enc = (s: number) => 1 - (1 + s / Rd) * Math.exp(-s / Rd),
    e0 = enc(Rin),
    e1 = enc(p.R);
  const items: NewBody[] = [{ nm: nextName('円盤の中心'), c, m: p.mc, p: [wx, wy, 0], v: [vx, vy, 0] }];
  const gauss = (): number => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r());
  };
  for (let k = 0; k < p.n; k++) {
    let s: number;
    do s = -Rd * Math.log(r() * r() + 1e-300);
    while (s < Rin || s > p.R);
    const a = TAU * r(),
      ca = Math.cos(a),
      sa = Math.sin(a),
      Menc = (Md * (enc(s) - e0)) / (e1 - e0),
      aC = (G * p.mc * s) / (s * s + eps * eps) ** 1.5 + (G * Menc) / (s * s + eps * eps),
      v = Math.sqrt(aC * s),
      dv = 0.04 * v;
    items.push({
      nm: '星',
      c,
      m: mp,
      p: [wx + s * ca, wy + s * sa, 0],
      v: [vx - p.dir * v * sa + dv * gauss(), vy + p.dir * v * ca + dv * gauss(), 0],
      ps: true,
      sf: eps,
    });
  }
  addMany(items);
}
/** 消しゴム: 前の点から今の点までの線の太さの中にある天体を消す */
function eraseSeg(x0: number, y0: number, x1: number, y1: number): void {
  const r = TP().erase.w / 2,
    F = lastF,
    keep: number[] = [],
    dx = x1 - x0,
    dy = y1 - y0,
    L2 = dx * dx + dy * dy;
  let hitAny = false;
  for (let i = 0; i < S.n; i++) {
    const s = w2s(D[3 * i], D[3 * i + 1], F);
    let u = L2 > 0 ? ((s[0] - x0) * dx + (s[1] - y0) * dy) / L2 : 0;
    u = Math.max(0, Math.min(1, u));
    const ex = x0 + u * dx - s[0],
      ey = y0 + u * dy - s[1];
    if (ex * ex + ey * ey < r * r) {
      hitAny = true;
      trails.delete(S.id[i]);
    } else keep.push(i);
  }
  if (!hitAny) return;
  editBegin();
  resizeState(S, keep, 0);
  if (idxOf(sel) < 0) sel = -1;
  restart();
  edited();
}
function toolDown(px: number, py: number): void {
  if (tool === 'cloud') {
    drag = { t: 'tool-cloud', lx: px, ly: py };
    sprayCloud(px, py, px, py, 12);
  } else if (tool === 'erase') {
    drag = { t: 'tool-erase', lx: px, ly: py, px, py, lt: performance.now() };
    eraseSeg(px, py, px, py);
  } else if (tool === 'disk') {
    const w = s2w(px, py, lastF);
    drag = { t: 'tool-disk', wx: w[0], wy: w[1], x0: px, y0: py, px, py };
  }
}
function toolMove(px: number, py: number): void {
  hoverPt = [px, py];
  const d = drag;
  if (!d) return;
  if (d.t === 'tool-cloud') {
    const L = Math.hypot(px - d.lx, py - d.ly);
    if (L >= 4) {
      sprayCloud(d.lx, d.ly, px, py, Math.min(80, Math.ceil(L / 4) * Math.max(2, Math.round(TP().cloud.w / 12))));
      d.lx = px;
      d.ly = py;
    }
  } else if (d.t === 'tool-erase') {
    d.px = px;
    d.py = py;
    const t = performance.now();
    if (t - d.lt > 16) {
      d.lt = t;
      eraseSeg(d.lx, d.ly, px, py);
      d.lx = px;
      d.ly = py;
    }
  } else if (d.t === 'tool-disk') {
    d.px = px;
    d.py = py;
  }
}
function toolUp(cancel: boolean): void {
  const d = drag;
  if (!d) return;
  if (d.t === 'tool-cloud') flushPend();
  else if (d.t === 'tool-erase' && !cancel) eraseSeg(d.lx, d.ly, d.px, d.py);
  else if (d.t === 'tool-disk' && !cancel) {
    const dx = d.px - d.x0,
      dy = d.py - d.y0;
    let v: P2 = [0, 0];
    if (Math.hypot(dx, dy) > 4) v = s2v(dx, dy, lastF);
    const bv: P2 = [0, 0];
    if (S.nm > 0 && Math.hypot(dx, dy) <= 4) {
      /* 動かさずに離したときは、まわりと一緒に動くように重心の速度を足す */
      let M = 0;
      for (let q = 0; q < S.nm; q++) {
        const k = S.mi[q];
        M += S.m[k];
        bv[0] += S.m[k] * S.v[3 * k];
        bv[1] += S.m[k] * S.v[3 * k + 1];
      }
      if (M > 0) {
        bv[0] /= M;
        bv[1] /= M;
      }
    }
    addDisk(d.wx, d.wy, v[0] + bv[0], v[1] + bv[1]);
  }
}
function drawToolMarks(): void {
  if (!tool) return;
  const h = hoverPt;
  if ((tool === 'cloud' || tool === 'erase') && h) {
    ctx.strokeStyle = tool === 'erase' ? 'rgba(255,143,143,.85)' : 'rgba(230,232,228,.6)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(h[0], h[1], TP()[tool].w / 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (tool === 'disk') {
    const Rd = TP().disk.R * view.s;
    if (drag?.t === 'tool-disk') {
      ctx.strokeStyle = 'rgba(255,138,76,.9)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(drag.x0, drag.y0, Rd, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1.6;
      arrow(ctx, drag.x0, drag.y0, drag.px - drag.x0, drag.py - drag.y0, '#ff8a4c', 3);
      ctx.fillStyle = '#ff8a4c';
      ctx.beginPath();
      ctx.arc(drag.x0, drag.y0, 3.5, 0, TAU);
      ctx.fill();
    } else if (h) {
      ctx.strokeStyle = 'rgba(230,232,228,.45)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(h[0], h[1], Rd, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}
for (const b of $$('.nb-tool[data-t]', tray))
  b.addEventListener('click', () => {
    const t = b.dataset.t as ToolKey;
    setTool(tool === t ? null : t);
  });

/* ---------- 図の上の操作 ---------- */
const ptrs = new Map<number, P2>();
/** 当たり: 名前のある天体を先に、次に質量のある星と、手で変えた星（6 px 以内） */
function hit(px: number, py: number): number {
  const F = lastF;
  let best = -1,
    bd = Infinity;
  for (let i = 0; i < S.n; i++) {
    if (S.ps[i]) continue;
    const s = w2s(D[3 * i], D[3 * i + 1], F),
      d = Math.hypot(s[0] - px, s[1] - py),
      lim = Math.max(rad(S.m[i]) + 5, 11);
    if (d < lim && d < bd) {
      bd = d;
      best = i;
    }
  }
  if (best >= 0) return best;
  for (let i = 0; i < S.n; i++) {
    if (!S.ps[i] || (S.m[i] <= 0 && !S.ed[i])) continue;
    const s = w2s(D[3 * i], D[3 * i + 1], F),
      d = Math.hypot(s[0] - px, s[1] - py);
    if (d < 6 && d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}
function cvPos(e: { clientX: number; clientY: number }): P2 {
  const r = cv.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
cv.addEventListener('pointerdown', (e) => {
  const [px, py] = cvPos(e);
  ptrs.set(e.pointerId, [px, py]);
  try {
    cv.setPointerCapture(e.pointerId);
  } catch {
    /* 取れなくても続ける */
  }
  if (ptrs.size === 2) {
    /* 2 本指: 進めていた操作を元に戻してから、つまんで拡大 */
    const keep = drag?.t === 'move' && drag.moved ? drag.id : -1;
    cancelDrag();
    if (keep >= 0) changed(idxOf(keep));
    const [a, b] = [...ptrs.values()];
    drag = { t: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
    ZA = null;
    return;
  }
  if (tool) {
    toolDown(px, py);
    return;
  }
  const si = idxOf(sel);
  if (si >= 0 && !S.fx[si]) {
    const k = knobPos(si, lastF);
    if (Math.hypot(k[0] - px, k[1] - py) < 12) {
      drag = { t: 'vel', i: sel, first: true };
      return;
    }
  }
  const h = hit(px, py);
  if (h >= 0) {
    const id = S.id[h];
    if (sel !== id) select(id);
    const w = s2w(px, py, lastF);
    drag = { t: 'move', id, ox: D[3 * h] - w[0], oy: D[3 * h + 1] - w[1], x0: px, y0: py, moved: false };
    return;
  }
  if (sel >= 0) select(-1);
  drag = { t: 'pan', x: px, y: py };
  ZA = null;
  cv.dataset.cur = 'grabbing';
});
cv.addEventListener('pointermove', (e) => {
  const [px, py] = cvPos(e);
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [px, py]);
  hoverPt = [px, py];
  if (tool && drag?.t !== 'pinch') {
    cv.dataset.cur = 'cross';
    toolMove(px, py);
    return;
  }
  if (!drag) {
    const si = idxOf(sel);
    let c = '';
    if (si >= 0 && !S.fx[si]) {
      const k = knobPos(si, lastF);
      if (Math.hypot(k[0] - px, k[1] - py) < 12) c = 'cross';
    }
    if (!c && hit(px, py) >= 0) c = 'hand';
    cv.dataset.cur = c || 'grab';
    return;
  }
  const d = drag;
  if (d.t === 'pinch') {
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()],
        L = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d.d > 0) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L / d.d);
      d.d = L;
    }
    return;
  }
  if (d.t === 'pan') {
    view.cx -= (px - d.x) / view.s;
    view.cy += (py - d.y) / view.s;
    d.x = px;
    d.y = py;
    layerDirty = true;
    viewAuto = false;
    return;
  }
  if (d.t === 'move') {
    if (!d.moved && Math.hypot(px - d.x0, py - d.y0) < 3) return;
    if (!d.moved) editBegin();
    d.moved = true;
    const i = idxOf(d.id);
    if (i < 0) return;
    hold = d.id;
    const w = s2w(px, py, lastF);
    S.x[3 * i] = w[0] + d.ox;
    S.x[3 * i + 1] = w[1] + d.oy;
    /* つかんでいる間は止めて置く（どの方式でも重力で流さない）。離したら元に戻す */
    if (holdFx === null) holdFx = S.fx[i];
    S.fx[i] = 1;
    if (mode === 'p') {
      pInit(S);
      EDIT++;
      if (S.ps[i]) S.ed[i] = 1;
    } else changed(i);
    D[3 * i] = S.x[3 * i];
    D[3 * i + 1] = S.x[3 * i + 1];
    edited();
    predDirty = true;
    return;
  }
  if (d.t === 'vel') {
    const i = idxOf(d.i);
    if (i < 0) return;
    if (d.first) {
      editBegin();
      d.first = false;
    }
    const s = w2s(D[3 * i], D[3 * i + 1], lastF);
    snapLbl = null;
    let v: number[] = s2v(px - s[0], py - s[1], lastF);
    for (const t of snapTargets(i, lastF))
      if (Math.hypot(t.x - px, t.y - py) < 12) {
        v = t.v;
        snapLbl = [t.x, t.y];
        break;
      }
    if (Math.hypot(px - s[0], py - s[1]) < rad(S.m[i]) + 6) v = [0, 0, 0];
    S.v[3 * i] = v[0];
    S.v[3 * i + 1] = v[1];
    S.v[3 * i + 2] = v[2] ?? 0;
    changed(i);
  }
});
function endDrag(e: PointerEvent): void {
  ptrs.delete(e.pointerId);
  const d = drag;
  if (!d) return;
  if (d.t.startsWith('tool')) {
    toolUp(e.type === 'pointercancel');
    drag = null;
    return;
  }
  if (d.t === 'pinch') {
    if (!ptrs.size) drag = null;
    return;
  }
  if (d.t === 'move' && d.moved) {
    const i = idxOf(d.id);
    hold = -1;
    if (i >= 0) {
      if (holdFx !== null) {
        S.fx[i] = holdFx;
        holdFx = null;
      }
      changed(i);
    }
  }
  if (d.t === 'vel') snapLbl = null;
  hold = -1;
  holdFx = null;
  drag = null;
  cv.dataset.cur = '';
}
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('pointerleave', () => {
  hoverPt = null;
});
cv.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const [px, py] = cvPos(e);
    zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), px, py);
  },
  { passive: false },
);
/* ダブルクリックで 4 倍、Shift を押しながらなら 1/4（天体の上と道具を使っている間は除く） */
cv.addEventListener('dblclick', (e) => {
  if (tool) return;
  const [px, py] = cvPos(e);
  if (hit(px, py) >= 0) return;
  zoomBy(e.shiftKey ? 0.25 : 4, px, py);
});
cv.addEventListener('keydown', (e) => {
  const i = idxOf(sel);
  /* Esc は道具・選択を先に外す。preventDefault で、同じ Esc で全画面まで閉じないようにする */
  if (e.key === ' ') setPlay(!playing);
  else if (e.key === 'Escape' && tool) {
    setTool(null);
    e.preventDefault();
  } else if (e.key === 'Escape' && i >= 0) {
    select(-1);
    e.preventDefault();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && i >= 0) deleteSel();
  else if (i >= 0 && e.key.startsWith('Arrow')) {
    editBegin();
    const d = (e.shiftKey ? 10 : 2) / view.s,
      F = lastF;
    let fx = 0,
      fy = 0;
    if (e.key === 'ArrowLeft') fx = -d;
    if (e.key === 'ArrowRight') fx = d;
    if (e.key === 'ArrowUp') fy = d;
    if (e.key === 'ArrowDown') fy = -d;
    S.x[3 * i] += F.c * fx - F.s * fy;
    S.x[3 * i + 1] += F.s * fx + F.c * fy;
    changed(i);
  } else return;
  e.preventDefault();
});
for (const b of $$('.nb-zb'))
  b.addEventListener('click', () => {
    const z = b.dataset.z;
    if (z === 'fit') fitAll();
    else zoomBy(z === 'in' ? 2 : 0.5, CW / 2, (CH - occ()) / 2);
  });

/* ---------- トレイ: 押すと図の中ほどに、図へ引き出すとその位置に置く。横に動かしたときはトレイを送る ---------- */
function addKind(k: string, w: P2): void {
  const id = addBody(kindBody(k, w[0], w[1]));
  edited();
  if (id >= 0) select(id);
}
for (const b of $$('.nb-tool[data-k]', tray)) {
  const k = b.dataset.k ?? 'star';
  b.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    if (e.pointerType === 'mouse') e.preventDefault();
    try {
      b.setPointerCapture(e.pointerId);
    } catch {
      /* 取れなくても続ける */
    }
    const x0 = e.clientX,
      y0 = e.clientY,
      sl0 = tray.scrollLeft;
    /* 0: まだ動いていない、1: 図へ引き出す、2: トレイを横に送る */
    let mv0 = 0;
    const mv = (ev: PointerEvent): void => {
      const dx = ev.clientX - x0,
        dy = ev.clientY - y0;
      if (!mv0 && Math.hypot(dx, dy) > 6) mv0 = Math.abs(dy) >= Math.abs(dx) ? 1 : 2;
      if (mv0 === 2) {
        tray.scrollLeft = sl0 - dx;
        return;
      }
      if (mv0 !== 1) return;
      const [px, py] = cvPos(ev);
      ghost = px >= 0 && px <= CW && py >= 0 && py <= CH - 50 ? { k, x: px, y: py } : null;
    };
    const up = (ev: PointerEvent): void => {
      b.removeEventListener('pointermove', mv);
      b.removeEventListener('pointerup', up);
      b.removeEventListener('pointercancel', up);
      let w: P2 | null = null;
      if (mv0 === 1) {
        if (ghost && ev.type === 'pointerup') w = s2w(ghost.x, ghost.y, lastF);
      } else if (!mv0 && ev.type === 'pointerup') w = autoPlace();
      ghost = null;
      if (w) addKind(k, w);
    };
    b.addEventListener('pointermove', mv);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  });
  b.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    addKind(k, autoPlace());
  });
}
/* コマ送り: 押すたびに「時間の速さ × 0.1 秒」ぶん進める（多数の計算では、届くまで続きを頼む。続けて押した分は足す） */
$('#nb-step').addEventListener('click', () => {
  if (S.n === 0) return;
  if (playing) setPlay(false);
  const amt = speed * 0.1;
  if (mode === 'p') {
    tDisp = Math.min(tDisp, S.t);
    const tgt = S.t + amt;
    let k = 0;
    while (S.t < tgt && k < 20000) {
      const n0 = S.n;
      if (pStep(S, speed / 40)) {
        S.E0 = energy(S).E;
        S.E0t = S.t;
        if (S.n !== n0) onMerged();
      }
      k++;
    }
    S.E = energy(S).E;
    tDisp = S.t;
  } else stepTo = Math.max(stepTo, tDisp) + amt;
  predDirty = true;
});

/* ---------- 再生・場面のバー・重力場 ---------- */
function setPlay(on: boolean): void {
  playing = on;
  playBtn.setAttribute('aria-pressed', String(on));
  if (!on) {
    predDirty = true;
    if (mode === 'p') {
      tDisp = S.t;
      S.pt = S.t;
    }
  } else {
    pred = null;
    PR = null;
    stepTo = -Infinity;
  }
}
playBtn.addEventListener('click', () => setPlay(!playing));
let lastMany: ManyKey = 'cluster';
/** 星の数を選べる場面の、星のほかの天体の数 */
const EXTRA: Record<ManyKey, number> = { flyby: 3, cluster: 0, collapse: 0, galaxies: 2 };
function syncChips(): void {
  if (isMany(curPreset)) lastMany = curPreset;
  for (const c of $$('.nb-place', strip)) {
    const k = c.dataset.s as SceneKey,
      n = NB[k] ?? (isMany(k) ? NSEL[k] + EXTRA[k] : 0);
    c.setAttribute('aria-pressed', String(k === curPreset));
    (c.querySelector('small') as HTMLElement).textContent = `天体 ${n.toLocaleString('en-US')} 個`;
  }
  /* 星の数: 星の多い場面を開いている間だけ押せる。選べる数は場面ごと */
  const k = isMany(curPreset) ? curPreset : null,
    show = k ?? lastMany,
    list = NLIST[show];
  cntT.textContent = k ? NAMES[k] : '星の多い場面';
  cntBox.classList.toggle('nb-off', !k);
  if (cntG.dataset.k !== show) {
    cntG.dataset.k = show;
    cntG.replaceChildren(
      ...list.map((n) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.n = String(n);
        b.textContent = cntLabel(n);
        return b;
      }),
    );
  }
  for (const b of $$<HTMLButtonElement>('button', cntG)) {
    b.disabled = !k;
    b.setAttribute('aria-pressed', String(!!k && NSEL[show] === Number(b.dataset.n)));
  }
  revealPlace();
}
cntG.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button'),
    k = curPreset;
  if (!b || b.disabled || !isMany(k)) return;
  NSEL[k] = Number(b.dataset.n);
  if ((Object.keys(NDEF) as ManyKey[]).every((q) => NSEL[q] === NDEF[q])) forget('c:nb-cnt');
  else store('c:nb-cnt', { ...NSEL });
  const was = playing;
  loadPreset(k, true);
  setPlay(was);
});
/** 選んだ場面のサムネイルがバーの横のスクロールで隠れていたら、バーの中だけを動かして見せる（ページは動かさない） */
function revealPlace(): void {
  if (strip.hidden) return;
  const c = places.querySelector<HTMLElement>('.nb-place[aria-pressed="true"]');
  if (!c) return;
  const pr = places.getBoundingClientRect(),
    cr = c.getBoundingClientRect(),
    l = cr.left - pr.left + places.scrollLeft - 24,
    r = cr.right - pr.left + places.scrollLeft + 24;
  if (l < places.scrollLeft) places.scrollLeft = l;
  else if (r > places.scrollLeft + places.clientWidth) places.scrollLeft = r - places.clientWidth;
  placeEdges();
}
/** 送れる側の端を薄くする */
function placeEdges(): void {
  const sl = places.scrollLeft,
    max = places.scrollWidth - places.clientWidth;
  places.classList.toggle('nb-fl', sl > 1);
  places.classList.toggle('nb-fr', sl < max - 1);
}
places.addEventListener('scroll', placeEdges, { passive: true });
/* 縦のホイールでも横に送る（横の動きはそのまま使う）。端に着いたらページのスクロールに任せる */
places.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const max = places.scrollWidth - places.clientWidth,
      d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? places.clientWidth : 1);
    if ((d < 0 && places.scrollLeft <= 0) || (d > 0 && places.scrollLeft >= max - 0.5)) return;
    e.preventDefault();
    stopGlide();
    places.scrollLeft += d;
  },
  { passive: false },
);
/* マウスでつかんで送る。離したら少し流す。数 px 動かしたら場面を選ばない。指はブラウザのスクロールに任せる */
const PLACE_SLOP = 5;
let placeDragged = false,
  glide = 0;
function stopGlide(): void {
  cancelAnimationFrame(glide);
  glide = 0;
}
places.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button !== 0) return;
  stopGlide();
  placeDragged = false;
  const x0 = e.clientX,
    sl0 = places.scrollLeft,
    hist: [number, number][] = [[performance.now(), e.clientX]];
  let captured = false;
  const mv = (ev: PointerEvent): void => {
    if (ev.pointerId !== e.pointerId) return;
    const dx = ev.clientX - x0;
    if (!placeDragged && Math.abs(dx) < PLACE_SLOP) return;
    if (!placeDragged) {
      placeDragged = true;
      places.classList.add('nb-drag');
      try {
        places.setPointerCapture(ev.pointerId);
        captured = true;
      } catch {
        /* 取れなくても続ける */
      }
    }
    places.scrollLeft = sl0 - dx;
    hist.push([performance.now(), ev.clientX]);
    if (hist.length > 6) hist.shift();
  };
  /* 終わりは window で受ける（つかめなかったとき・バーの外で離したとき・取り消されたときもマークを消す） */
  const up = (ev: PointerEvent): void => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', mv);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    places.removeEventListener('lostpointercapture', up);
    places.classList.remove('nb-drag');
    if (captured)
      try {
        places.releasePointerCapture(ev.pointerId);
      } catch {
        /* 外れていてもよい */
      }
    /* 離した直後のクリックだけを止める（クリックが来なくても次の操作に残さない） */
    if (placeDragged) setTimeout(() => (placeDragged = false), 0);
    if (!placeDragged || ev.type !== 'pointerup' || RM.matches) return;
    /* 直近 100 ms の速さで流し、1 秒あたり 95% ずつ弱める */
    const now = performance.now(),
      h0 = hist.find(([t]) => now - t <= 100) ?? hist[0],
      dt = now - h0[0];
    let v = dt > 0 ? -(ev.clientX - h0[1]) / dt : 0,
      last = now;
    if (Math.abs(v) < 0.05) return;
    const tick = (t: number): void => {
      const d = Math.min(50, t - last);
      last = t;
      const before = places.scrollLeft;
      places.scrollLeft += v * d;
      v *= 0.05 ** (d / 1000);
      if (Math.abs(v) < 0.02 || places.scrollLeft === before) {
        glide = 0;
        return;
      }
      glide = requestAnimationFrame(tick);
    };
    glide = requestAnimationFrame(tick);
  };
  addEventListener('pointermove', mv);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  places.addEventListener('lostpointercapture', up);
});
/* ドラッグのあとのクリックは場面を選ばない */
places.addEventListener(
  'click',
  (e) => {
    if (!placeDragged) return;
    placeDragged = false;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);
let thumbsDone = false;
function setStrip(on: boolean, save: boolean): void {
  const was = !strip.hidden;
  strip.hidden = !on;
  tgScene.setAttribute('aria-pressed', String(on));
  if (save) {
    if (on) store('t:nb-tg-scene', true);
    else forget('t:nb-tg-scene');
  }
  if (on && !thumbsDone) {
    thumbsDone = true;
    drawThumbs((k) => strip.querySelector<HTMLCanvasElement>(`.nb-place[data-s="${k}"] canvas`));
  }
  revealPlace();
  fadeCtx();
  placeView();
  /* 全体を自動で合わせている間は、バーの開閉に合わせて表示範囲を合わせ直す */
  if (save && was !== on && viewAuto && CW) refit();
}
tgScene.addEventListener('click', () => setStrip(strip.hidden === true, true));
for (const c of $$('.nb-place', strip)) c.addEventListener('click', () => loadPreset(c.dataset.s as SceneKey));
$('#nb-clear').addEventListener('click', clearAll);
function setField(on: boolean, save: boolean): void {
  fieldOn = on;
  tgField.setAttribute('aria-pressed', String(on));
  field.dirty();
  if (save) {
    if (on) store('t:nb-tg-field', true);
    else forget('t:nb-tg-field');
  }
}
tgField.addEventListener('click', () => setField(!fieldOn, true));
/* 表示のパネル（図の右上。狭い図では図の下）。開閉は nb:view に保存し、初めは閉じる */
function setView(on: boolean, save: boolean): void {
  viewBox.hidden = !on;
  tgView.setAttribute('aria-pressed', String(on));
  if (save) {
    if (on) store('t:nb-tg-view', true);
    else forget('t:nb-tg-view');
  }
  placeView();
}
/** 表示のパネルの高さの上限: 図に重ねているときは、下のバー（場面のバー・トレイ）に届かないようにする */
function placeView(): void {
  if (viewBox.hidden) return;
  const st = stage.getBoundingClientRect(),
    vb = viewBox.getBoundingClientRect();
  if (getComputedStyle(viewBox).position !== 'absolute') {
    viewBox.style.maxHeight = '';
    return;
  }
  let bottom = st.bottom - 8;
  for (const el of [strip, tray, ctxEl])
    if (!el.hidden && getComputedStyle(el).position === 'absolute') {
      const r = el.getBoundingClientRect();
      if (r.right > vb.left && r.top < bottom) bottom = r.top - 8;
    }
  viewBox.style.maxHeight = `${Math.max(80, bottom - vb.top)}px`;
}
tgView.addEventListener('click', () => setView(viewBox.hidden === true, true));

/* 表示のパネルの補足（data-tip）はサイトの吹き出し（.desc）で出す。マウスは指している間、タッチは項目名を押すたびに開閉する */
const tipBox = document.createElement('div');
tipBox.className = 'desc nb-desc';
tipBox.id = 'nb-desc';
tipBox.setAttribute('role', 'tooltip');
tipBox.hidden = true;
stage.append(tipBox);
let tipFor: HTMLElement | null = null,
  tipTimer: ReturnType<typeof setTimeout> | undefined;
function setTipFor(a: HTMLElement | null): void {
  clearTimeout(tipTimer);
  tipFor?.removeAttribute('aria-describedby');
  tipFor = a;
  tipBox.hidden = !a;
  if (!a) return;
  tipBox.textContent = a.dataset.tip ?? '';
  a.setAttribute('aria-describedby', tipBox.id);
  const r = stage.getBoundingClientRect(),
    b = a.getBoundingClientRect(),
    cx = b.left + b.width / 2 - r.left,
    bx = Math.max(8, Math.min(cx - 24, r.width - tipBox.offsetWidth - 8));
  tipBox.style.setProperty('--bx', `${bx}px`);
  tipBox.style.setProperty('--ax', `${cx - bx}px`);
  tipBox.style.top = `${b.bottom - r.top + stage.scrollTop + 10}px`;
}
for (const a of $$<HTMLElement>('[data-tip]', viewBox)) {
  a.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => setTipFor(a), 200);
  });
  a.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && tipFor === a) setTipFor(null);
    clearTimeout(tipTimer);
  });
  /* 項目名はタッチで押すたびに開閉する（LED は押すとオン・オフが切り替わるので、吹き出しはマウスだけ） */
  if (!a.matches('button'))
    a.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') setTipFor(tipFor === a ? null : a);
    });
}
document.addEventListener('pointerdown', (e) => {
  if (tipFor && !tipFor.contains(e.target as Node)) setTipFor(null);
});
viewBox.addEventListener('scroll', () => setTipFor(null), { passive: true });

/* ---------- 開始 ---------- */
/** 星の面: WebGL2 が使えない・準備に失敗した・文脈を失ったときは、新しい canvas に替えて 2D で描く */
function use2D(): void {
  let c2 = glc.getContext('2d');
  if (!c2) {
    const n = document.createElement('canvas');
    n.id = 'nb-gl';
    n.setAttribute('aria-hidden', 'true');
    n.width = glc.width;
    n.height = glc.height;
    glc.replaceWith(n);
    glc = n;
    c2 = ctx2d(n);
  }
  R = { kind: '2d', c: c2 };
  layerDirty = true;
  GS.mode = '';
}
function initGL(): void {
  try {
    const gl = makeStarGL(glc, () => DPR);
    gl.resize(glc.width, glc.height);
    R = gl;
    onContextLoss(glc, { lost: use2D });
  } catch (e) {
    console.warn(e);
    use2D();
  }
}
/* 全画面（マンデルブロ集合と同じ形）。数値の行は図の下端へ移して重ね、見出し行の「早送り」は右上の並びの左端へ移す */
initFullscreen({
  root: stage,
  btn: $<HTMLButtonElement>('#nb-fs'),
  focus: cv,
  move: () => [
    [$('#nb-stats'), fsBar],
    [playBtn, $('.nb-hud', stage)],
  ],
  change: () => {
    resize();
    fadeCtx();
  },
});
resize();
initGL();
setStrip(stored('t:nb-tg-scene') === true, false);
setField(stored('t:nb-tg-field') === true, false);
setView(stored('t:nb-tg-view') === true, false);
{
  const sk = stored('c:nb-places');
  loadPreset(isScene(sk) ? sk : 'star-planet', false, true);
}
setPlay(playing);
loop.start();
