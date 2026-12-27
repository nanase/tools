/** ネットワークトポロジーのページのエントリポイント。グラフと条件を持ち、図・情報・下部のパネルへ変更を伝える */
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, storeToggle } from '@lib/ui/store';
import { storedRecord } from '@lib/ui/stored';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { pct, split } from './charts';
import { palette, ttlGradient } from './colors';
import { inspectHtml, swap, watchPress } from './inspect';
import { type Axis, pack, Runner } from './jobs';
import { Live } from './live';
import { Lower, type Point } from './lower';
import type { Net, Pair, XY } from './net';
import { makePaint } from './paint';
import { PARAMS, type PKey } from './params';
import { isPreset, type PresetId, preset } from './presets';
import { type Cond, DEF, type Stats } from './sim';
import { dragScroll, drawThumb, markStrip } from './strip';
import { hitsLegend, type Pad, type Tool, View } from './view';

initToolPage();

/** 図の速さ。1 秒に進むホップの数 */
const SPEED = 1.25;
/** 開いた直後からパケットが流れているよう、先に進めておく時間 */
const WARM = 8;
const SEED = 3;
const PACKETS = 200_000;
const CALC_WAIT_MS = 60;
const INFO_MS = 250;
const UNDO_MAX = 50;
/** これより狭い図では、部品を図の下に並べる（style.css の @container と同じ） */
const SMALL = 730;
/** グラフを置く範囲の、縦と横の下限 */
const FIT_MIN = 180;

/** まとめての計算を始めるまでの待ち */
let calcTimer: ReturnType<typeof setTimeout> | undefined;

/* ---------- 条件 ---------- */
const c: Cond = { ...DEF };
const range = new Choice($('#p-k'), (v) => {
  c.k = Number(v);
  changed('k');
});
c.k = Number(range.value);
const params = new ParamGroup<PKey>(PARAMS, (v, k) => {
  c.ttl = v.ttl;
  c.rate = v.rate;
  c.pn = v.pn / 100;
  c.pe = v.pe / 100;
  if (k) changed(k);
});
const detectBtn = $('#nt-detect'),
  detect = new Toggle(detectBtn, {
    onChange(on) {
      c.detect = on;
      changed('detect');
    },
  });

function changed(k: keyof Cond): void {
  if (k === 'pn' || k === 'pe') live.faults();
  if (k === 'rate') live.rerate();
  setText('#nt-ttl', String(c.ttl));
  view.touch();
  inspect(true);
  lower.syncReset();
  if (k === 'rate') return;
  /* 前の条件の点は、取り消しで戻した後にも結ばない */
  lower.trail = [];
  for (const s of history) s.trail = [];
  calc();
}

/* ---------- グラフ ---------- */
/** 初めのグラフ */
const FIRST: PresetId = 'grid';
/** 元にしたグラフと、そこからエッジを編集したか、ノードを動かしたか */
let base: PresetId = FIRST,
  edited = false,
  moved = false,
  net: Net,
  mine: Stats | null = null;

/** 保存したグラフ。編集していればエッジの両端の並びを、動かしていればノードの座標も持つ */
interface Saved {
  base: PresetId;
  pairs?: Pair[];
  pos?: XY[];
}
/** 保存した座標の絶対値の上限。用意したグラフは ±1 に収まる */
const POS_MAX = 100;
function readSaved(): Saved | null {
  const s = storedRecord('graph') as Partial<Saved> | undefined;
  if (!s || !isPreset(s.base)) return null;
  const { n } = preset(s.base),
    ok = (v: unknown): boolean => Number.isInteger(v) && Number(v) >= 0 && Number(v) < n,
    pairs = Array.isArray(s.pairs) && s.pairs.every((p) => Array.isArray(p) && p.length === 2 && p.every(ok)),
    pos =
      Array.isArray(s.pos) &&
      s.pos.length === n &&
      s.pos.every(
        (p) => Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(x) && Math.abs(x) <= POS_MAX),
      );
  return { base: s.base, pairs: pairs ? s.pairs : undefined, pos: pos ? s.pos : undefined };
}
const saved = readSaved();
if (saved) base = saved.base;
net = preset(base);
if (saved?.pairs) {
  net.setEdges(saved.pairs);
  edited = true;
}
/** ノードを動かす */
function place(pos: readonly XY[]): void {
  pos.forEach(([x, y], i) => {
    net.pos[i] = [x, y];
  });
  net.bend();
}
if (saved?.pos) {
  place(saved.pos);
  moved = true;
}
const newLive = (): Live => {
  const l = new Live(net, c, SEED);
  l.step(WARM);
  return l;
};
let live = newLive();

const runner = new Runner(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
const forced = () => ({ n: [...live.downN], e: [...live.downE].map((e) => e.i) });

/** グラフの形と配置を保存し、一覧とボタンの表示を合わせる */
function keep(): void {
  markStrip(strip, base, edited);
  origBtn.disabled = !edited && !moved;
  undoBtn.disabled = !history.length;
  if (base === FIRST && !edited && !moved) forget('graph');
  else
    store('graph', {
      base,
      pairs: edited ? net.pairs() : undefined,
      pos: moved ? net.pos.map((p) => p.map((x) => Math.round(x * 1e3) / 1e3)) : undefined,
    });
}
/** グラフか編集が変わった後の、表示・保存・計算 */
function graphChanged(): void {
  keep();
  syncForced();
  inspect(true);
  calc();
}
/** グラフを替える */
function open(id: PresetId, pairs?: readonly Pair[], pos?: readonly XY[]): void {
  base = id;
  edited = !!pairs;
  moved = !!pos;
  net = preset(id);
  if (pairs) net.setEdges(pairs);
  if (pos) place(pos);
  live = newLive();
  view.setNet(net, live, pads());
  lower.renew();
  graphChanged();
}
function load(id: PresetId): void {
  if (id === base && !edited && !moved) return;
  remember();
  open(id);
}

/* 1 手ずつ戻す。編集・ノードの移動・グラフの切り替えの前の形を残す */
interface Shot {
  base: PresetId;
  edited: boolean;
  moved: boolean;
  pairs: Pair[];
  pos: XY[];
  trail: Point[];
}
const undoBtn = $<HTMLButtonElement>('#nt-undo'),
  origBtn = $<HTMLButtonElement>('#nt-orig');
const shot = (): Shot => ({ base, edited, moved, pairs: net.pairs(), pos: [...net.pos], trail: [...lower.trail] });
const history: Shot[] = [];
function remember(s = shot()): void {
  history.push(s);
  if (history.length > UNDO_MAX) history.shift();
}
undoBtn.addEventListener('click', () => {
  const s = history.pop();
  if (!s) return;
  if (s.base === base) {
    edited = s.edited;
    moved = s.moved;
    net.setEdges(s.pairs);
    place(s.pos);
    live.edited();
    view.select(null);
    fitPads();
    graphChanged();
  } else open(s.base, s.edited ? s.pairs : undefined, s.moved ? s.pos : undefined);
  lower.trail = s.trail;
});
origBtn.addEventListener('click', () => load(base));

/* ---------- 図 ---------- */
const setBox = $('#nt-set'),
  info = $('#nt-info'),
  strip = $('#nt-strip');
/** 編集の前の形。編集は図の中で起きるので、先に保存しておく */
let before: Shot;
const view = new View($<HTMLCanvasElement>('#nt-fig'), net, live, {
  paint: makePaint(c),
  onSelect: () => inspect(true),
  onEdit() {
    remember(before);
    edited = true;
    graphChanged();
  },
  onMove() {
    remember(before);
    moved = true;
    keep();
  },
});
const lower = new Lower({
  c,
  runner,
  current: () => ({ net, id: edited ? null : base, forced: forced(), mine }),
  load,
  setCond(k: Axis, v) {
    if (k === 'k') {
      range.choose(String(v));
      c.k = v;
      changed('k');
    } else params.set(k, k === 'pn' ? Math.round(v * 100) : v);
  },
  resetCond() {
    range.reset();
    for (const d of PARAMS) if (params.get(d.k) !== d.v) params.set(d.k, d.v);
    if (detect.on !== DEF.detect) detectBtn.click();
  },
  showPair(cell) {
    view.pair = cell;
    view.touch();
  },
});
for (const t of ['pointerdown', 'keydown'] as const) view.cv.addEventListener(t, () => (before = shot()), true);

/** 図の上の部品をよけて、グラフの全体を置く範囲を決める */
function pads(): Pad {
  const left = setBox.classList.contains('nt-left') && !setBox.hidden,
    right = !info.hidden || (!setBox.hidden && !left);
  /* 右をふさぐとグラフが左へ寄るので、左上の消失率にも重ねない */
  let [t, r, b, l]: Pad =
    view.w < SMALL ? [146, 26, 78, 26] : [52, right ? 428 : 60, strip.hidden ? 84 : 222, left ? 396 : right ? 222 : 60];
  /* 低い画面や横向きのスマートフォンでは、よけるとグラフが小さくなりすぎるので、部品の下に重ねる */
  if (view.w - l - r < FIT_MIN) l = r = 60;
  if (view.h - t - b < FIT_MIN) b = 84;
  /* 右も左も開いていないときに左上の消失率か凡例とノードが重なるグラフは、消失率の右に置く */
  if (view.w >= SMALL && !left && !right && hitsLegend(net, view.w, view.h, [t, r, b, l])) l = 222;
  return [t, r, b, l];
}
/** resized は図の大きさが変わったとき */
const fitPads = (resized = false): void => view.fit(pads(), resized);
new ResizeObserver(() => {
  fitPads(true);
  markStrip(strip, base, edited);
}).observe(view.cv);

for (const [btn, box] of [
  [$('#nt-tg-strip'), strip],
  [$('#nt-tg-set'), setBox],
] as const) {
  new Toggle(btn, {
    onChange(on) {
      box.hidden = !on;
      fitPads();
    },
  });
  storeToggle(btn);
}
storeToggle(detectBtn);

for (const b of $$<HTMLButtonElement>('button[data-id]', strip)) {
  const id = b.dataset.id as PresetId;
  b.addEventListener('click', () => load(id));
}
/** 配色で変わる絵を描き直す */
function recolor(): void {
  const css = cssVars();
  for (const b of $$<HTMLButtonElement>('button[data-id]', strip))
    drawThumb($<HTMLCanvasElement>('canvas', b), preset(b.dataset.id as PresetId), css('--ink-3'), css('--ink'));
  $('#nt-ttlg').style.background = ttlGradient(palette());
  view.touch();
}
recolor();
onThemeChange(recolor);
dragScroll(strip);

for (const b of $$<HTMLButtonElement>('[data-z]'))
  b.addEventListener('click', () => {
    const z = Number(b.dataset.z);
    if (z) view.zoom(z);
    else {
      /* 動かしたノードの位置に合わせて、余白を決め直す */
      fitPads();
      view.showAll();
    }
  });
new Choice<Tool>($('#nt-tools'), (t) => view.setTool(t));

/* ---------- 選んだものの情報 ---------- */
watchPress();
function inspect(force = false): void {
  const s = view.sel;
  if (info.hidden === !!s) {
    info.hidden = !s;
    /* 条件は、情報を開いている間は左へ移す */
    setBox.classList.toggle('nt-left', !!s);
    fitPads();
  }
  if (s) swap(info, inspectHtml(net, live, c, s), force);
}
info.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button'),
    s = view.sel;
  if (!b || !s) return;
  if (b.dataset.n) view.select({ k: 'n', i: Number(b.dataset.n) });
  else if (b.dataset.a === 'close') view.select(null);
  else if (b.dataset.a === 'cut' && s.k === 'e') {
    before = shot();
    view.cut(s.e);
  } else if (b.dataset.a === 'fail') {
    if (s.k === 'n') live.toggleNode(s.i);
    else live.toggleEdge(s.e);
    forcedChanged();
  }
});
const recBtn = $('#nt-rec');
/** 手で故障させたものがある間だけ、まとめて復旧させるボタンを出す */
function syncForced(): void {
  recBtn.hidden = !live.forced;
}
function forcedChanged(): void {
  syncForced();
  view.touch();
  inspect(true);
  calc();
}
recBtn.addEventListener('click', () => {
  live.restore();
  forcedChanged();
});

/* ---------- まとめての計算 ---------- */
function calc(): void {
  clearTimeout(calcTimer);
  runner.stop('mine');
  lower.halt();
  calcTimer = setTimeout(() => {
    runner.run('mine', { job: 'stats', nets: [pack(net)], c: { ...c }, packets: PACKETS, forced: forced() }, (r) => {
      if (r.job !== 'stats') return;
      mine = r.stats;
      showStats(mine);
      lower.update();
    });
  }, CALC_WAIT_MS);
}
const fixed1 = (x: number): string => (Number.isFinite(x) ? x.toFixed(1) : '—');
function showStats(s: Stats): void {
  const [lt, lf, ld] = split(s.loss, [s.lt, s.lf, s.ld]);
  setText('#nt-loss', pct(s.loss));
  setText('#nt-lt', lt.toFixed(1));
  setText('#nt-lf', lf.toFixed(1));
  setText('#nt-ld', ld.toFixed(1));
  setHtml('#nt-s-m', `エッジ <b>${s.m}</b> 本`);
  setHtml('#nt-s-k', `1 ノードが経路を知っている宛先 <b>${fixed1(s.know)}</b> 個`);
  setHtml('#nt-s-p', `受領 1 個あたりの転送 <b>${fixed1(s.per)}</b> 回`);
  setHtml('#nt-s-h', `受領までの平均 <b>${fixed1(s.hops)}</b> ホップ`);
  setHtml('#nt-s-c', `中継が最も多いノード 平均の <b>${fixed1(s.peak)}</b> 倍`);
}

/* ---------- 再生 ---------- */
const playBtn = $('#nt-play'),
  play = new Toggle(playBtn);
play.set(!RM.matches);
initFullscreen({
  root: $('#nt-stage'),
  btn: $<HTMLButtonElement>('#nt-fs'),
  move: () => [[playBtn, $('#nt-hud')]],
});
let seen = true,
  told = 0;
new IntersectionObserver((es) => {
  seen = es[es.length - 1].isIntersecting;
}).observe($('#nt-stage'));
frameLoop(
  (dt, now) => {
    if (!seen) return;
    if (play.on) live.step(dt * SPEED);
    view.draw(play.on, dt);
    if (now - told > INFO_MS) {
      told = now;
      inspect();
    }
  },
  { maxDt: 0.05 },
).start();

setText('#nt-ttl', String(c.ttl));
fitPads();
keep();
lower.syncReset();
calc();
