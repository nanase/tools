/**
 * 元素の周期表の入口: 欄（状態の粒子と色分け）・形の切り替え・強調・温度と圧力・詳細（状態図と性質）・周期性の図・拡大と移動。
 * 盤は 1100×580 の座標で組み、表示領域の幅に合わせて縮める（fit）。拡大はその上に掛ける（VIEW.z）。
 * ホバーの説明と詳細は縮めずに、盤の外側の座標で置く。狭い画面では詳細を画面の下から出す
 */

import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { fx, POP_IN, RM } from '@lib/ui/motion';
import { forget, store, stored } from '@lib/ui/store';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import type { AnyElem, Elem, Ghost } from './data';
import { buildDiagram, type Diagram, type Palette } from './diagram';
import { ALL, cfgOf, REAL } from './elements';
import {
  addC,
  cfgHtml,
  fmtC,
  fmtHL,
  fmtHLs,
  fmtKC,
  fmtP,
  fmtPa,
  fmtT,
  P2pos,
  pos2P,
  pos2T,
  pSpeech,
  SHELLS,
  shellCounts,
  shellParts,
  shellText,
  snap,
  T2pos,
  tSpeech,
} from './format';
import { BASE, colX, EXT, H, LAYOUT_NAME, LAYOUTS, type LayoutKey, PERIOD_LEN, PY, STD, tsA, W } from './layouts';
import {
  CAT_NAME,
  CATS,
  catOf,
  dmText,
  isMode,
  isoName,
  MODE_NAME,
  type Mode,
  type ModeVal,
  modeText,
  modeVal,
  NA,
  NUM,
  numOf,
  ramp,
  ST_HEX,
  STAB,
  tickText,
  tNum,
  yearText,
} from './modes';
import { buildOverlays } from './overlay';
import { drawParticles, type Mover, motionOf, textBoxes } from './particles';
import { drawPer, VB, zAtX } from './periodicity';
import { estWord, isEst, LAMP, LAMT, phaseOf, ST_JA, STATES, type State, stateName, transitions } from './phase';
import { HELP, P_SNAP, P0, SCENES, sceneAt, T_SNAP, T0 } from './texts';

initToolPage();

/* ---------- 状態 ---------- */
const S = {
  layout: 'std' as LayoutKey,
  mode: 'state' as Mode,
  T: T0,
  P: P0,
  sel: null as number | null,
  hover: null as number | null,
  hi: '',
};
/** 元素の今の状態 */
const ST = new Map<number, State>();
const stOf = (e: Elem): State => ST.get(e.z) ?? 'unk';

const bw = $('#pt-bw'),
  stage = $('#pt-stage'),
  board = $('#pt-board'),
  lbl = $('#pt-lbl'),
  tip = $('#pt-tip'),
  pop = $('#pt-pop'),
  ctl = $('.pt-ctl');

/* ---------- 色: 明るい配色の値を、今の配色の地へ寄せる ---------- */
const vars = cssVars();
let MIX = 1,
  SURF = [250, 251, 248];
let PAL: Palette;
/** #rrggbb・rgb(r,g,b) → [r, g, b] */
function rgbOf(c: string): number[] {
  if (c.startsWith('#')) return [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  return (c.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number);
}
/** 明るい配色の色を今の配色の色に直す（style.css の color-mix と同じ混ぜ方） */
function tone(c: string): string {
  if (MIX >= 1) return c;
  const a = rgbOf(c);
  return `rgb(${a.map((v, i) => Math.round(v * MIX + SURF[i] * (1 - MIX))).join(',')})`;
}
/**
 * 周期性の図の色: 細いバーと点でも見分けられるよう、欄の色より濃くする。
 * 明度を 0.86 倍・彩度を 1.2 倍にする（どちらの配色でも同じ色）
 */
function deep(c: string): string {
  const [r, g, b] = rgbOf(c).map((v) => v / 255),
    mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    l0 = (mx + mn) / 2,
    d = mx - mn,
    s0 = d ? d / (1 - Math.abs(2 * l0 - 1)) : 0;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = ((h % 6) + 6) % 6;
  const l = l0 * 0.86,
    s1 = Math.min(1, s0 * 1.2),
    C = (1 - Math.abs(2 * l - 1)) * s1,
    X = C * (1 - Math.abs((h % 2) - 1)),
    m = l - C / 2,
    k = Math.floor(h),
    rgb = [
      [C, X, 0],
      [X, C, 0],
      [0, C, X],
      [0, X, C],
      [X, 0, C],
      [C, 0, X],
    ][k].map((v) => (v + m) * 255),
    w = MIX;
  return `rgb(${rgb.map((v, i) => Math.round(v * w + SURF[i] * (1 - w))).join(',')})`;
}
/** 配色に従う線と文字の色（電子殻の図） */
let THEME = { ink: '#15191c', ink3: '#687078', line2: '#abb2aa' };
function readColors(): void {
  MIX = (Number.parseFloat(vars('--pt-mix', '100')) || 100) / 100;
  SURF = rgbOf(vars('--surface', '#fafbf8'));
  THEME = { ink: vars('--ink', '#15191c'), ink3: vars('--ink-3', '#687078'), line2: vars('--line-2', '#abb2aa') };
  /* 状態図の中は明るい塗りなので、線と文字は明るい配色の値（style.css の --pt-ink など）。外枠と目盛りだけ配色に従う */
  const ink = vars('--pt-ink', '#15191c'),
    light = [250, 251, 248];
  PAL = {
    axis: THEME.line2,
    axisInk: THEME.ink3,
    ink,
    ink2: vars('--pt-ink2', '#48505a'),
    ink3: vars('--pt-ink3', '#687078'),
    line2: '#abb2aa',
    surface: `rgb(${light.join(',')})`,
    accent: vars('--accent', '#bf4308'),
    halo: `rgb(${light.join(' ')} / .88)`,
    label: `rgb(${rgbOf(ink).join(' ')} / .72)`,
    atm: `rgb(${rgbOf(ink).join(' ')} / .18)`,
    scLine: `rgb(${rgbOf(ink).join(' ')} / .4)`,
    st: Object.fromEntries(STATES.map((s) => [s, tone(ST_HEX[s])])) as Record<State, string>,
    font: getComputedStyle(document.body).fontFamily,
  };
}
readColors();
/** 粒子の色（明るい欄の上に描くので配色に依らない）と、電子殻の図の電子の色（配色に従う） */
let PC = vars('--pt-pc', '#20395b'),
  EC = vars('--pt-ec', '#20395b');

/* ---------- 欄 ---------- */
interface Cell {
  e: AnyElem;
  b: HTMLButtonElement;
  vl?: HTMLElement;
  mv?: Mover;
}
const CELLS = new Map<number, Cell>();
const cellOf = (z: number): Cell => CELLS.get(z) as Cell;
for (const e of ALL) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `pt-cell${e.ghost ? ' pt-ghost' : ''}`;
  b.innerHTML =
    `<span class="pt-in">${e.ghost ? '' : '<canvas width="116" height="116"></canvas>'}<span class="pt-z">${e.z}</span><span class="pt-sy">${e.s}</span>` +
    (e.ghost ? '' : `<span class="pt-nm"><span>${e.ja}</span></span><span class="pt-vl"><span></span></span>`) +
    '</span>';
  b.style.transitionDelay = `${e.z * 2.5}ms`;
  b.dataset.z = String(e.z);
  const c: Cell = { e, b };
  if (e.ghost) b.setAttribute('aria-label', `${e.z} ${e.ja} ${e.s} 未発見`);
  else {
    const cx = (b.querySelector('canvas') as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D;
    cx.scale(2, 2);
    c.vl = b.querySelector('.pt-vl') as HTMLElement;
    c.mv = { cx, st: 'unk', tt: Math.random() * 20, spd: 1, amp: 1 };
  }
  b.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (S.sel === e.z) closePop();
    else openPop(e.z);
  });
  b.addEventListener('mouseenter', () => setHover(e.z));
  b.addEventListener('mouseleave', () => setHover(null));
  b.addEventListener('focus', () => setHover(e.z));
  b.addEventListener('blur', () => setHover(null));
  board.appendChild(b);
  CELLS.set(e.z, c);
}

/* ---------- 粒子の動き ---------- */
const motionBtn = $('#pt-motion');
/** 凡例とポップアップの小さな描画面 */
const EXTRA: (Mover & { e?: Elem | null })[] = [];
let moving = false,
  inView = true,
  acc = 0;
function measureEx(): void {
  for (const c of CELLS.values()) if (c.mv) c.mv.ex = textBoxes(c.mv.cx.canvas, c.b);
  if (!moving) drawAll();
}
function drawAll(): void {
  for (const c of CELLS.values()) if (c.mv) drawParticles(c.mv, PC);
  for (const o of EXTRA) if (o.cx.canvas.isConnected) drawParticles(o, PC);
}
const loop = frameLoop(
  (dt) => {
    if (!moving || !inView) return false;
    acc += dt;
    if (acc < 0.06) return true;
    const d = Math.min(0.12, acc);
    acc = 0;
    for (const c of CELLS.values()) if (c.mv) c.mv.tt += d * c.mv.spd;
    for (const o of EXTRA) o.tt += d * o.spd;
    drawAll();
    return true;
  },
  { maxDt: 0.12 },
);
function setMotion(on: boolean): void {
  moving = on;
  motionBtn.setAttribute('aria-pressed', String(on));
  if (on) loop.resume();
  else drawAll();
}
/** 粒子の動きの既定: 動きを減らす設定では止める */
const motionDef = (): boolean => !RM.matches;
motionBtn.addEventListener('click', () => {
  const on = !moving;
  setMotion(on);
  if (on === motionDef()) forget('motion');
  else store('motion', on);
});
new IntersectionObserver((es) => {
  inView = es[es.length - 1].isIntersecting;
  if (inView && moving) loop.resume();
}).observe(bw);

function mkCanvas(st: State, w: number): [HTMLCanvasElement, Mover & { e?: Elem | null }] {
  const cv = document.createElement('canvas');
  cv.width = cv.height = w * 2;
  const cx = cv.getContext('2d') as CanvasRenderingContext2D;
  cx.scale((2 * w) / 58, (2 * w) / 58);
  const o = { cx, st, tt: Math.random() * 10, spd: 1, amp: 1.2 };
  EXTRA.push(o);
  if (EXTRA.length > 40) EXTRA.splice(0, EXTRA.length - 40);
  return [cv, o];
}

/* ---------- 形ごとの見出しと線 ---------- */
const OV = buildOverlays($<SVGSVGElement>('#pt-ov'), $<SVGSVGElement>('#pt-ov-top'));

/** 周期と族を選ぶ見出し（押せる範囲は 32 px 四方。族は下寄せ・周期は右寄せ） */
function buildLabels(): void {
  const k = S.layout,
    B = 32;
  let h = '';
  const btn = (x: number, y: number, t: number, val: string, title: string, cls: string) =>
    `<button type="button" class="pt-lb2 ${cls}" data-hi="${val}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px" title="${title}" aria-label="${title}" aria-pressed="${S.hi === val}"><span>${t}</span></button>`;
  if (k === 'std' || k === 'ext') {
    const L = k === 'std' ? STD : EXT,
      c = L.c,
      topP: Record<number, number> = { 1: 1, 2: 2, 13: 2, 14: 2, 15: 2, 16: 2, 17: 2, 18: 1 };
    for (let g = 1; g <= 18; g++) {
      const p = topP[g] ?? (g <= 12 ? 4 : 2);
      h += btn(colX(L, g) + (c - B) / 2, L.y0 + (p - 1) * c - B - 1, g, `g${g}`, `${g} 族`, 'pt-gb');
    }
    for (let p = 1; p <= (k === 'ext' ? 8 : 7); p++)
      h += btn(L.x0 - B - 2, L.y0 + (p - 0.5) * c - B / 2, p, `p${p}`, `第 ${p} 周期`, 'pt-pb');
  } else if (k === 'pyr') {
    for (let p = 1; p <= 7; p++) {
      const n = PERIOD_LEN[p - 1];
      h += btn(
        (W - n * PY.c) / 2 - B - 4,
        PY.y0 + (p - 1) * PY.pitch + PY.c / 2 - B / 2,
        p,
        `p${p}`,
        `第 ${p} 周期`,
        'pt-pb',
      );
    }
  }
  lbl.innerHTML = h;
  lbl.classList.remove('pt-on');
  void lbl.offsetWidth;
  lbl.classList.add('pt-on');
}
lbl.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('.pt-lb2');
  if (!b) return;
  ev.stopPropagation();
  setHi(S.hi === b.dataset.hi ? '' : (b.dataset.hi ?? ''));
});

function render(): void {
  const L = LAYOUTS[S.layout],
    sc = L.c / BASE;
  sizeClasses();
  for (const [k, g] of Object.entries(OV.groups)) g.classList.toggle('pt-on', k === S.layout);
  OV.tellTop.classList.toggle('pt-on', S.layout === 'tell');
  for (const { e, b } of CELLS.values()) {
    const pos = L.pos(e);
    if (pos) {
      b.style.transform = `translate(${pos[0].toFixed(1)}px,${pos[1].toFixed(1)}px) scale(${sc})`;
      b.classList.remove('pt-hid');
      b.tabIndex = 0;
      b.removeAttribute('aria-hidden');
    } else {
      b.classList.add('pt-hid');
      b.tabIndex = -1;
      b.setAttribute('aria-hidden', 'true');
      if (!b.style.transform) {
        const p = LAYOUTS.ext.pos(e) ?? [0, 0];
        b.style.transform = `translate(${p[0]}px,${p[1]}px) scale(${EXT.c / BASE})`;
      }
    }
  }
  buildLabels();
  setValues();
}

/* ---------- 盤の大きさ・拡大と移動 ---------- */
/** 盤を表示領域の幅に合わせる倍率 */
let fit = 1;
/** 拡大（fit に掛ける）と、表示領域の中の左上の位置（px） */
const VIEW = { z: 1, x: 0, y: 0 };
const ZMAX = () => Math.max(3, 3 / fit),
  ZSTEP = () => (fit < 0.7 ? 1.5 : 1.25);
/** 盤の座標 → 表示領域の中の座標 */
/** 盤の左右の余白（周期の見出しを盤の左に置く分） */
const OX = 24;
const toV = (x: number, y: number): [number, number] => [VIEW.x + fit * VIEW.z * (x + OX), VIEW.y + fit * VIEW.z * y];
const Wv = () => (W + 2 * OX) * fit,
  Hv = () => H * fit;
function cellBox(e: AnyElem): { x: number; y: number; c: number } | null {
  const L = LAYOUTS[S.layout],
    p = L.pos(e);
  if (!p) return null;
  const [x, y] = toV(p[0], p[1]);
  return { x, y, c: L.c * fit * VIEW.z };
}

/** 欄の書式は、拡大と縮小を含めた実際の大きさで切り替える */
let SZK: string | null = null;
function sizeClasses(): boolean {
  const c = LAYOUTS[S.layout].c * fit * VIEW.z,
    k = c >= 46 ? '' : c >= 28 ? 'mid' : 'small';
  board.classList.toggle('pt-mid', k === 'mid');
  board.classList.toggle('pt-small', k === 'small');
  board.style.setProperty('--pt-grow', k === '' ? '1.16' : k === 'mid' ? '1.22' : '1.3');
  const ch = k !== SZK;
  SZK = k;
  return ch;
}

const zInB = $<HTMLButtonElement>('#pt-zin'),
  zOutB = $<HTMLButtonElement>('#pt-zout'),
  zResetB = $<HTMLButtonElement>('#pt-zreset');
function applyView(noPan = false): void {
  stage.style.transform = `translate(${(VIEW.x + OX * fit * VIEW.z).toFixed(1)}px,${VIEW.y.toFixed(1)}px) scale(${(fit * VIEW.z).toFixed(4)})`;
  const zoomed = VIEW.z > 1.001;
  bw.classList.toggle('pt-zoomed', zoomed);
  zOutB.disabled = !zoomed;
  zResetB.disabled = !zoomed;
  zInB.disabled = VIEW.z >= ZMAX() - 1e-3;
  tip.classList.remove('pt-on');
  if (sizeClasses()) setValues();
  if (S.sel) placePop(cellOf(S.sel).e, noPan);
}
function clampView(): void {
  VIEW.x = Math.min(0, Math.max(Wv() - Wv() * VIEW.z, VIEW.x));
  VIEW.y = Math.min(0, Math.max(Hv() - Hv() * VIEW.z, VIEW.y));
}
function zoomTo(z: number, cx = Wv() / 2, cy = Hv() / 2): void {
  z = Math.min(ZMAX(), Math.max(1, z));
  const s0 = fit * VIEW.z,
    bx = (cx - VIEW.x) / s0,
    by = (cy - VIEW.y) / s0;
  VIEW.z = z;
  VIEW.x = cx - bx * fit * z;
  VIEW.y = cy - by * fit * z;
  clampView();
  applyView();
}
/** 拡大・移動の後、ポインターの下の欄を調べ直して説明を出し直す */
function rehover(cx: number, cy: number): void {
  const el = document.elementFromPoint(cx, cy),
    c = el?.closest<HTMLElement>('.pt-cell');
  const z = c && !c.classList.contains('pt-hid') && bw.contains(c) ? Number(c.dataset.z) : null;
  if (z && S.hover === z) showTip(z);
  else setHover(z);
}
function measureFit(): void {
  const nf = Math.min(1, bw.clientWidth / (W + 2 * OX)) || 1;
  if (Math.abs(nf - fit) < 1e-4) return;
  const k = nf / fit;
  fit = nf;
  VIEW.x *= k;
  VIEW.y *= k;
  VIEW.z = Math.min(VIEW.z, ZMAX());
  clampView();
  applyView();
}
zInB.addEventListener('click', () => zoomTo(VIEW.z * ZSTEP()));
zOutB.addEventListener('click', () => zoomTo(VIEW.z / ZSTEP()));
zResetB.addEventListener('click', () => zoomTo(1));
/*
 * 周期表の上のホイールは拡大・縮小にだけ使い、ページのスクロールには渡さない（限界の倍率でも、横向きでも）。
 * トラックパッドのピンチは Ctrl を押したホイールとして届く
 */
bw.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    const dy = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1),
      pinch = ev.ctrlKey || ev.metaKey;
    if (!dy || (!pinch && Math.abs(ev.deltaX) > Math.abs(ev.deltaY))) return;
    if (dy > 0 ? VIEW.z <= 1 + 1e-3 : VIEW.z >= ZMAX() - 1e-3) return;
    const r = bw.getBoundingClientRect(),
      k = pinch ? 0.01 : 0.0022;
    zoomTo(VIEW.z * Math.exp(Math.max(-0.5, Math.min(0.5, -dy * k))), ev.clientX - r.left, ev.clientY - r.top);
    rehover(ev.clientX, ev.clientY);
  },
  { passive: false },
);
/**
 * 周期表に重なるパネル（詳細・表示・説明）の上のホイール: 周期表へ渡さず、パネルの中にはみ出しがあればそのパネルをスクロールし、
 * なければ何もしない（ページも動かさない）
 */
function trapWheel(el: HTMLElement): void {
  el.addEventListener(
    'wheel',
    (ev) => {
      ev.stopPropagation();
      if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        return;
      }
      const dy = ev.deltaY,
        dx = ev.deltaX;
      for (let n = ev.target as Element | null; n && n !== el.parentElement; n = n.parentElement) {
        if (!(n instanceof HTMLElement)) continue;
        const cs = getComputedStyle(n);
        if (
          dy &&
          /auto|scroll/.test(cs.overflowY) &&
          (dy > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0)
        )
          return;
        if (
          dx &&
          /auto|scroll/.test(cs.overflowX) &&
          (dx > 0 ? n.scrollLeft + n.clientWidth < n.scrollWidth - 1 : n.scrollLeft > 0)
        )
          return;
      }
      ev.preventDefault();
    },
    { passive: false },
  );
}
/* Safari のピンチ */
let gz = 1;
type GestureEv = Event & { scale: number; clientX: number; clientY: number };
bw.addEventListener('gesturestart', (ev) => {
  ev.preventDefault();
  gz = VIEW.z;
});
bw.addEventListener('gesturechange', (ev) => {
  ev.preventDefault();
  const g = ev as GestureEv,
    r = bw.getBoundingClientRect();
  zoomTo(gz * g.scale, g.clientX - r.left, g.clientY - r.top);
});
/*
 * 指とマウス: 拡大中は 1 本の指かマウスのドラッグで移動、2 本の指で拡大・縮小。
 * 4 px より動いたらドラッグとみなし、その直後のクリックだけ無視する。
 * 拡大していない間はタッチの縦の動きをページのスクロールに渡す（style.css の touch-action）
 */
const ptrs = new Map<number, { x: number; y: number }>();
let drag: { x: number; y: number; vx: number; vy: number; id: number; on: boolean } | null = null,
  pinch: { d: number; z: number } | null = null,
  dragged = false;
const mid = () => {
  const a = [...ptrs.values()],
    r = bw.getBoundingClientRect();
  return {
    x: (a[0].x + a[1].x) / 2 - r.left,
    y: (a[0].y + a[1].y) / 2 - r.top,
    d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y),
  };
};
bw.addEventListener('pointerdown', (ev) => {
  if (pop.contains(ev.target as Node) || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (ptrs.size === 2 && ev.pointerType === 'touch') {
    pinch = { d: mid().d || 1, z: VIEW.z };
    drag = null;
    setHover(null);
    return;
  }
  if (ptrs.size === 1 && VIEW.z > 1.001)
    drag = { x: ev.clientX, y: ev.clientY, vx: VIEW.x, vy: VIEW.y, id: ev.pointerId, on: false };
  dragged = false;
});
bw.addEventListener('pointermove', (ev) => {
  if (!ptrs.has(ev.pointerId)) return;
  ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (pinch && ptrs.size >= 2) {
    const m = mid();
    zoomTo((pinch.z * m.d) / pinch.d, m.x, m.y);
    dragged = true;
    return;
  }
  if (!drag || ev.pointerId !== drag.id) return;
  const dx = ev.clientX - drag.x,
    dy = ev.clientY - drag.y;
  if (!drag.on) {
    if (Math.hypot(dx, dy) < 4) return;
    drag.on = true;
    bw.classList.add('pt-drag');
    try {
      bw.setPointerCapture(drag.id);
    } catch {
      /* 指がもう離れている */
    }
    setHover(null);
  }
  VIEW.x = drag.vx + dx;
  VIEW.y = drag.vy + dy;
  clampView();
  applyView(true);
});
function endPtr(ev: PointerEvent): void {
  if (!ptrs.delete(ev.pointerId)) return;
  if (pinch) {
    if (ptrs.size < 2) pinch = null;
    if (S.sel) placePop(cellOf(S.sel).e);
    return;
  }
  if (!drag || ev.pointerId !== drag.id) return;
  if (drag.on && ev.type === 'pointerup') {
    dragged = true;
    setTimeout(() => {
      dragged = false;
    }, 0);
    if (S.sel) placePop(cellOf(S.sel).e);
    if (ev.pointerType === 'mouse') rehover(ev.clientX, ev.clientY);
  }
  bw.classList.remove('pt-drag');
  drag = null;
}
bw.addEventListener('pointerup', endPtr);
bw.addEventListener('pointercancel', endPtr);
bw.addEventListener(
  'click',
  (ev) => {
    if (dragged) {
      dragged = false;
      ev.stopPropagation();
      ev.preventDefault();
    }
  },
  true,
);
new ResizeObserver(() => measureFit()).observe(bw);

/* ---------- 欄を塗る ---------- */
const COUNT = {} as Record<State, number>,
  ESTC = {} as Record<State, number>;
const isNumMode = () => S.mode !== 'state' && !catOf(S.mode);
function paint(): void {
  for (const k of STATES) {
    COUNT[k] = 0;
    ESTC[k] = 0;
  }
  board.classList.toggle('pt-vm', isNumMode());
  for (const e of REAL) {
    const c = cellOf(e.z),
      st = phaseOf(e, S.T, S.P),
      est = isEst(e, st);
    ST.set(e.z, st);
    COUNT[st]++;
    if (est) ESTC[st]++;
    if (c.mv) {
      c.mv.st = st;
      motionOf(c.mv, e.ph, S.T, S.P);
    }
    const r = modeVal(e, S.mode, st);
    c.b.style.setProperty('--cb', r.bg);
    /* 破線は表示中の性質が推定・予想のとき */
    c.b.classList.toggle('pt-est', S.mode === 'state' ? est : !!r.est);
    c.b.classList.toggle('pt-cur', S.sel === e.z);
    c.b.setAttribute(
      'aria-label',
      `${e.z} ${e.ja} ${e.s} ${stateName(e, st, S.T, S.P)}${est ? `（${estWord(e.z)}）` : ''}` +
        (S.mode !== 'state' ? `、${MODE_NAME[S.mode]} ${modeText(e, S.mode, st)}` : ''),
    );
  }
  for (const o of EXTRA)
    if (o.e) {
      o.st = stOf(o.e);
      motionOf(o, o.e.ph, S.T, S.P);
    }
  if (!moving) drawAll();
  legend();
  if (S.sel) updatePop();
  if (S.hover) showTip(S.hover);
  perDraw();
}
/** 色分けを変えたときと書式が変わったとき: 欄の値の文字 */
function setValues(): void {
  board.classList.toggle('pt-vm', isNumMode());
  const sm = board.classList.contains('pt-small');
  for (const e of REAL) {
    const c = cellOf(e.z);
    if (!c.vl) continue;
    const r = modeVal(e, S.mode, stOf(e));
    (c.vl.firstElementChild as HTMLElement).textContent =
      sm && S.mode === 'hl' && r.v != null && e.hl != null ? (r.est ? '≈' : '') + fmtHLs(e.hl) : (r.txt ?? '');
    c.vl.classList.toggle('pt-na', !!r.na);
  }
  fitText();
  measureEx();
}
/** 名前と値が欄に入らなければ横に縮める */
function fitText(): void {
  for (const e of REAL)
    for (const sel of ['.pt-nm', '.pt-vl']) {
      const box = cellOf(e.z).b.querySelector(sel) as HTMLElement,
        s = box.firstElementChild as HTMLElement;
      s.style.transform = '';
      const avail = box.clientWidth,
        w = s.offsetWidth;
      if (avail && w > avail) s.style.transform = `scaleX(${(avail / w).toFixed(3)})`;
    }
}

/* ---------- 凡例 ---------- */
const lgd = $('#pt-lgd'),
  scnSel = $<HTMLSelectElement>('#pt-scn');
const sw = (bg: string, cls = '') => `<i class="pt-swc${cls}" style="--cb:${bg}"></i>`;
const cnt = (n: number) => `<b>${n}</b>`;
const EST_KEY =
  '<span class="pt-it"><span class="pt-sw pt-dash"></span><span class="pt-itx pt-kw">推定・予測の値で<wbr>判定</span></span>';
function legend(): void {
  let h = '';
  const C = catOf(S.mode),
    sp = numOf(S.mode);
  if (S.mode === 'state') {
    /* 数は温度と圧力で変わるので、項目の幅と 2 行の高さを固定し、「うち推定・予測」の行は 0 のときも場所を残す */
    h = `<span class="pt-lgi pt-lst">${(['sol', 'liq', 'sf', 'gas', 'sc', 'unk'] as const)
      .map(
        (s) =>
          `<span class="pt-it"><span class="pt-sw" data-st="${s}" style="--cb:${ST_HEX[s]}"></span><span class="pt-itx"><span>${ST_JA[s]}${cnt(COUNT[s])}</span><span class="pt-sub">${
            ESTC[s] ? `うち推定・予測 ${ESTC[s]}` : ''
          }</span></span></span>`,
      )
      .join('')}${EST_KEY}</span>`;
  } else if (C) {
    const n = new Map<string, number>();
    let na = 0,
      est = 0;
    for (const e of REAL) {
      const v = C.get(e);
      if (v == null) na++;
      else {
        n.set(v, (n.get(v) ?? 0) + 1);
        if (C.est?.(e)) est++;
      }
    }
    h =
      '<span class="pt-lgi">' +
      C.items
        .filter(([c]) => n.get(c))
        .map(([c, nm, col]) => `<span class="pt-ck">${sw(col)}${nm}${cnt(n.get(c) ?? 0)}</span>`)
        .join('') +
      (na ? `<span class="pt-ck">${sw(NA)}不明${cnt(na)}</span>` : '') +
      (est ? `<span class="pt-ck"><span class="pt-sw pt-dash pt-sm"></span>予測${cnt(est)}</span>` : '') +
      (C.cond ? `<span class="pt-cond">基準: ${C.cond}。温度・圧力のつまみとは連動しません</span>` : '') +
      '</span>';
  } else if (sp) {
    const stops = [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map((t) => tone(ramp(t))).join(',');
    const tk = sp.tk
      .map((v, i) => `<span style="left:${(tNum(sp, v) * 100).toFixed(1)}%">${tickText(sp, v, i)}</span>`)
      .join('');
    const rs: ModeVal[] = REAL.map((e) => modeVal(e, S.mode, stOf(e))),
      stab = rs.filter((r) => r.stab).length,
      na = rs.filter((r) => r.na && !r.sub && !r.none).length,
      sub = rs.filter((r) => r.sub).length,
      none = rs.filter((r) => r.none).length,
      est = rs.filter((r) => r.est).length;
    h =
      `<span class="pt-lgi"><span class="pt-cl"><span>${sp.name}</span><span><span class="pt-bar" style="background:linear-gradient(90deg,${stops})"></span><span class="pt-tks">${tk}</span></span><span>${sp.unit}${sp.sc === 'log' ? '・対数' : ''}</span></span>` +
      (sp.year ? `<span class="pt-ck">${sw(ramp(0))}古代</span>` : '') +
      (stab ? `<span class="pt-ck">${sw(STAB)}安定${cnt(stab)}</span>` : '') +
      (sub ? `<span class="pt-ck">${sw(NA)}昇華${cnt(sub)}</span>` : '') +
      (none ? `<span class="pt-ck">${sw(NA)}なし${cnt(none)}</span>` : '') +
      (na ? `<span class="pt-ck">${sw(NA)}不明${cnt(na)}</span>` : '') +
      (est ? `<span class="pt-ck"><span class="pt-sw pt-dash pt-sm"></span>≈ 推定・予測${cnt(est)}</span>` : '') +
      (sp.cond ? `<span class="pt-cond">基準: ${sp.cond}。温度・圧力のつまみとは連動しません</span>` : '') +
      '</span>';
  }
  /* 場面の注記の行は、注記のない場面でも空けておく（場面を選ぶたびに下の行が動かないように） */
  const sc = SCENES[Number(scnSel.value)];
  h += `<span class="pt-note">${scnSel.value !== '' && sc?.note ? sc.note : ''}</span>`;
  lgd.innerHTML = h;
  EXTRA.length = 0;
  if (S.sel && popTile) EXTRA.push(popTile);
  for (const s of lgd.querySelectorAll<HTMLElement>('.pt-sw[data-st]')) {
    const [cv, o] = mkCanvas(s.dataset.st as State, 30);
    motionOf(o, null, S.T, S.P);
    s.appendChild(cv);
  }
  if (!moving) drawAll();
}

/* ---------- ホバーの説明 ---------- */
function showTip(z: number): void {
  const c = CELLS.get(z);
  if (!c || S.sel === z) {
    tip.classList.remove('pt-on');
    return;
  }
  const e = c.e,
    r = cellBox(e);
  if (!r || r.x + r.c < 0 || r.x > Wv() || r.y + r.c < 0 || r.y > Hv()) {
    tip.classList.remove('pt-on');
    return;
  }
  const head = `<div class="pt-t1"><span class="pt-zz">${e.z}</span><b>${e.ja}</b><span class="pt-ss">${e.s}</span></div>`;
  let h: string;
  if (e.ghost) h = `${head}<div>未発見・第 8 周期・${e.b} ブロック（予想の位置）</div>`;
  else {
    const st = stOf(e),
      pos = [CAT_NAME[e.cat] ?? '', e.g ? `${e.g} 族` : '', `第 ${e.p} 周期`].filter(Boolean).join('・');
    h =
      `${head}<div>${pos}</div>` +
      `<div class="pt-st"><i style="--cb:${ST_HEX[st]}"></i>${fmtT(S.T)} K・${fmtP(S.P)} で${stateName(e, st, S.T, S.P)}${isEst(e, st) ? `（${estWord(e.z)}）` : ''}</div>`;
    if (S.mode !== 'state') h += `<div>${MODE_NAME[S.mode]} <span class="pt-v">${modeText(e, S.mode, st)}</span></div>`;
    if (S.layout === 'tell' && tsA[e.z] - e.wn >= 0.01) h += `<div>原子量 ${e.w}・重なりを避けて右へずらした位置</div>`;
  }
  tip.innerHTML = h;
  const tw = tip.offsetWidth,
    th = tip.offsetHeight,
    cc = r.c,
    gr = cc * 0.16;
  const x = Math.max(2, Math.min(Wv() - tw - 2, r.x + cc / 2 - tw / 2));
  let y = r.y - gr - th - 6;
  if (y < 2) y = r.y + cc + gr + 6;
  if (y + th > Hv() - 2) y = Math.max(2, r.y - gr - th - 6);
  tip.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
  tip.classList.add('pt-on');
}
function setHover(z: number | null): void {
  if (S.hover === z) return;
  if (S.hover) cellOf(S.hover).b.classList.remove('pt-hl');
  S.hover = z;
  if (z) {
    cellOf(z).b.classList.add('pt-hl');
    showTip(z);
  } else tip.classList.remove('pt-on');
  perDraw();
}

/* ---------- 強調 ---------- */
const hiSel = $<HTMLSelectElement>('#pt-hi');
/** 第 8 周期は未発見の元素を並べる形（拡張周期表・Left-Step）だけ、g ブロックは拡張周期表だけ */
function buildHiSel(): void {
  const k = S.layout,
    p8 = k === 'ext' || k === 'janet',
    gb = k === 'ext';
  hiSel.innerHTML =
    '<option value="">なし</option>' +
    `<optgroup label="周期">${[1, 2, 3, 4, 5, 6, 7, ...(p8 ? [8] : [])].map((p) => `<option value="p${p}">第 ${p} 周期</option>`).join('')}</optgroup>` +
    `<optgroup label="現行の族">${Array.from({ length: 18 }, (_, i) => `<option value="g${i + 1}">${i + 1} 族</option>`).join('')}</optgroup>` +
    `<optgroup label="ブロック">${['s', 'p', 'd', 'f', ...(gb ? ['g'] : [])].map((b) => `<option value="b${b}">${b} ブロック</option>`).join('')}</optgroup>` +
    `<optgroup label="分類">${CATS.cat.items.map(([c, n]) => `<option value="c${c}">${n}</option>`).join('')}</optgroup>`;
  if (S.hi && ![...hiSel.options].some((o) => o.value === S.hi)) S.hi = '';
  hiSel.value = S.hi;
}
function hiMatch(e: AnyElem): boolean {
  const h = S.hi;
  if (!h) return true;
  const t = h[0],
    v = h.slice(1);
  if (t === 'p') return e.p === Number(v);
  if (t === 'g') return e.g === Number(v);
  if (t === 'b') return e.b === v;
  if (t === 'c') return !e.ghost && e.cat === v;
  return true;
}
const hiName = (): string => (S.hi ? (hiSel.selectedOptions[0]?.textContent ?? '') : '');
function setHi(v: string): void {
  S.hi = v;
  hiSel.value = v;
  if (v) store('hi', v);
  else forget('hi');
  for (const { e, b } of CELLS.values()) b.classList.toggle('pt-dim', !!v && !hiMatch(e));
  for (const b of lbl.querySelectorAll<HTMLElement>('.pt-lb2'))
    b.setAttribute('aria-pressed', String(b.dataset.hi === v));
  perDraw();
  nowView();
}
hiSel.addEventListener('change', () => setHi(hiSel.value));

/* ---------- 温度と圧力 ---------- */
const tIn = $<HTMLInputElement>('#pt-t'),
  pIn = $<HTMLInputElement>('#pt-p');
function showTP(): void {
  $('#pt-t-rd').innerHTML = `${fmtT(S.T)}<small>K</small>`;
  $('#pt-t-rd2').textContent = fmtC(S.T);
  $('#pt-p-rd').innerHTML = `${fmtP(S.P).replace(' atm', '')}<small>atm</small>`;
  $('#pt-p-rd2').textContent = fmtPa(S.P);
  tIn.setAttribute('aria-valuetext', tSpeech(S.T));
  pIn.setAttribute('aria-valuetext', pSpeech(S.P));
  tIn.style.setProperty('--p', (Number(tIn.value) / 1000).toFixed(4));
  pIn.style.setProperty('--p', (Number(pIn.value) / 1000).toFixed(4));
  const i = sceneAt(S.T, S.P);
  scnSel.value = i < 0 ? '' : String(i);
}
function setTP(T: number | null, P: number | null, fromSlider = false): void {
  if (T != null) S.T = T;
  if (P != null) S.P = P;
  if (!fromSlider) {
    tIn.value = String(Math.round(T2pos(S.T)));
    pIn.value = String(Math.round(P2pos(S.P)));
  }
  if (S.T === T0) forget('T');
  else store('T', S.T);
  if (S.P === P0) forget('P');
  else store('P', S.P);
  showTP();
  paint();
}
tIn.addEventListener('input', () => {
  const p = Number(tIn.value);
  setTP(snap(pos2T(p), T_SNAP, T2pos, p), null, true);
});
pIn.addEventListener('input', () => {
  const p = Number(pIn.value);
  setTP(null, snap(pos2P(p), P_SNAP, P2pos, p), true);
});
scnSel.addEventListener('change', () => {
  if (scnSel.value === '') return;
  const s = SCENES[Number(scnSel.value)];
  setTP(s.T, s.P);
});
/* ダブルクリック・Enter で 298.15 K と 1 atm に戻す */
for (const [el, reset] of [
  [tIn, () => setTP(T0, null)],
  [pIn, () => setTP(null, P0)],
] as const) {
  el.addEventListener('dblclick', reset);
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      reset();
    }
  });
}

/* ---------- 色分けと形 ---------- */
const colorSel = $<HTMLSelectElement>('#pt-mode'),
  shapeSel = $<HTMLSelectElement>('#pt-shape');
function setMode(m: Mode): void {
  S.mode = m;
  colorSel.value = m;
  if (m === 'state') forget('mode');
  else store('mode', m);
  setValues();
  paint();
  if (S.sel && !cellOf(S.sel).e.ghost) fillKv(cellOf(S.sel).e as Elem);
  nowView();
}
colorSel.addEventListener('change', () => {
  if (isMode(colorSel.value)) setMode(colorSel.value);
});
function setLayout(k: LayoutKey): void {
  S.layout = k;
  shapeSel.value = k;
  if (k === 'std') forget('layout');
  else store('layout', k);
  closePop();
  setHover(null);
  buildHiSel();
  zoomTo(1);
  render();
  setHi(S.hi);
  fillHelp();
  nowView();
}
shapeSel.addEventListener('change', () => {
  if (shapeSel.value in LAYOUTS) setLayout(shapeSel.value as LayoutKey);
});

/* ---------- 詳細 ---------- */
let popCache: Diagram | null = null,
  popTile: (Mover & { e?: Elem | null }) | null = null;
/** 狭い画面では画面の下から出す */
const sheetQ = widthQuery('--not-pc');
const SHEET_IN: Keyframe[] = [
  { opacity: 0, transform: 'translateY(8px)' },
  { opacity: 1, transform: 'none' },
];
function openPop(z: number): void {
  S.sel = z;
  const e = cellOf(z).e;
  for (const c of CELLS.values()) c.b.classList.toggle('pt-cur', c.e.z === z);
  pop.classList.toggle('pt-sheet', sheetQ.matches);
  if (e.ghost) openGhost(e);
  else openReal(e);
  tip.classList.remove('pt-on');
  ($('.pt-x', pop) as HTMLElement).addEventListener('click', (ev) => {
    ev.stopPropagation();
    closePop();
    cellOf(z).b.focus();
  });
  const wasHidden = pop.hidden;
  pop.hidden = false;
  drawShells(e);
  wireShells(e);
  placePop(e);
  pop.querySelector('.pt-srcd')?.addEventListener('toggle', () => placePop(e));
  /* 開く動き: 欄の横の詳細は少し下りて現れ、画面の下の詳細は少し持ち上がって現れる（どちらも最終の位置で起きる） */
  if (wasHidden) fx(pop, pop.classList.contains('pt-sheet') ? SHEET_IN : POP_IN, 160);
  if (pop.classList.contains('pt-sheet')) {
    /* 画面の下から出した詳細に欄が隠れるなら、欄が詳細の上に見えるまでページをスクロールする */
    const r = cellOf(z).b.getBoundingClientRect(),
      d = r.bottom + 8 - (innerHeight - pop.offsetHeight);
    if (d > 0) scrollBy({ top: d, behavior: RM.matches ? 'auto' : 'smooth' });
  } else if (wasHidden) {
    /* 欄の横に出した詳細が、上部バーの下か、画面の下に張り付いたつまみの行の下に隠れるなら、ページをスクロールして見せる */
    const p = pop.getBoundingClientRect(),
      top = document.querySelector('.rail')?.getBoundingClientRect().bottom ?? 0,
      ct = ctl.getBoundingClientRect().top,
      bot = Math.min(innerHeight, ct > p.top ? ct : innerHeight),
      d = p.top < top + 4 ? p.top - top - 4 : p.bottom > bot - 4 ? Math.min(p.bottom - bot + 4, p.top - top - 4) : 0;
    if (Math.abs(d) > 1) scrollBy({ top: d, behavior: RM.matches ? 'auto' : 'smooth' });
  }
  perDraw();
}
function openReal(e: Elem): void {
  const wiki = `https://ja.wikipedia.org/wiki/${encodeURIComponent(e.ja)}`;
  const posTxt = `${CAT_NAME[e.cat] ? `${CAT_NAME[e.cat]}・` : ''}${e.g ? `${e.g} 族・` : ''}第 ${e.p} 周期・${e.b} ブロック`;
  pop.innerHTML = `<div class="pt-hd"><div class="pt-tile" id="pt-tile"><span class="pt-z">${e.z}</span><span class="pt-sy">${e.s}</span></div>
    <div class="pt-hn"><div class="pt-nmj" id="pt-pop-name">${e.ja}<small>${e.en}</small></div><div class="pt-pos">${posTxt}</div></div><span class="pt-sp"></span>${shellCanvas(e)}
    <a class="pt-wk" href="${wiki}" target="_blank" rel="noopener noreferrer" aria-label="日本語版 Wikipedia" title="日本語版 Wikipedia">W</a><button type="button" class="pt-x" aria-label="閉じる">×</button></div>
    <div class="pt-bd"><div class="pt-left"><div class="pt-pnow" id="pt-pnow"></div><div class="pt-tr" id="pt-tr"></div><div id="pt-fig"></div><div class="pt-dl" id="pt-dl"></div></div>
    <div><dl class="pt-kv" id="pt-kv"></dl></div><details class="pt-srcd"><summary>出典と注記</summary><div class="pt-src" id="pt-src"></div></details></div>`;
  const [cv, o] = mkCanvas(stOf(e), 52);
  o.e = e;
  popTile = o;
  const t = $('#pt-tile');
  t.prepend(cv);
  motionOf(o, e.ph, S.T, S.P);
  requestAnimationFrame(() => {
    o.ex = textBoxes(cv, t);
  });
  buildFig(e);
  fillKv(e);
  fillSrc(e);
  updatePop();
}
/** 状態図を作り直す（開いたときと配色が変わったとき） */
function buildFig(e: Elem): void {
  popCache = buildDiagram(e, PAL, devicePixelRatio || 1);
  const fig = $('#pt-fig');
  fig.textContent = '';
  if (popCache) {
    fig.appendChild(popCache.cv);
    $('#pt-dl').innerHTML = popCache.legend;
  } else
    fig.innerHTML = `<div class="pt-nodata"><span>${e.ph.notes.join('') || '状態図のデータがありません。'}</span></div>`;
}
function closePop(): void {
  if (!S.sel) return;
  S.sel = null;
  popTile = null;
  popCache = null;
  pop.hidden = true;
  for (const c of CELLS.values()) c.b.classList.remove('pt-cur');
  perDraw();
}
/** 未発見の元素: 仮の名前・予想の位置・予想の電子配置・分かっている予想の性質 */
function openGhost(e: Ghost): void {
  const pos = `未発見・第 8 周期・${e.b} ブロック（この表での予想の位置）`;
  pop.innerHTML = `<div class="pt-hd"><div class="pt-tile pt-gh" id="pt-tile"><span class="pt-z">${e.z}</span><span class="pt-sy">${e.s}</span></div>
    <div class="pt-hn"><div class="pt-nmj" id="pt-pop-name">${e.ja}<small>${e.en}</small></div><div class="pt-pos">${pos}</div></div><span class="pt-sp"></span>
    <a class="pt-wk" href="${encodeURI(e.wiki)}" target="_blank" rel="noopener noreferrer" aria-label="${e.wl}" title="${e.wl}">W</a><button type="button" class="pt-x" aria-label="閉じる">×</button></div>
    <div class="pt-bd pt-gh"><div>${shellHtml(e)}</div><div><dl class="pt-kv" id="pt-kv"></dl></div><details class="pt-srcd" open><summary>出典と注記</summary><div class="pt-src" id="pt-src"></div></details></div>`;
  popTile = null;
  popCache = null;
  const P = e.pred ?? {},
    rows: [string, string][] = [
      ['仮の記号', e.s],
      ['仮の名前', `${e.ja}（${e.en}）`],
      ['予測の電子配置', cfgHtml(e.c)],
    ];
  if (P.m) rows.push(['融点', `≈${addC(P.m)}`]);
  if (P.bp) rows.push(['沸点', `≈${addC(P.bp)}`]);
  if (P.d) rows.push(['密度', `≈${P.d}`]);
  if (P.ie != null) rows.push(['第一イオン化エネルギー', `≈${P.ie.toFixed(2)} eV`]);
  if (P.x != null) rows.push(['電気陰性度', `≈${P.x.toFixed(2)}`]);
  if (P.ra != null) rows.push(['原子半径', `≈${P.ra} pm`]);
  $('#pt-kv').innerHTML = kvHtml(rows);
  const src = [
    '仮の名前と記号: IUPAC の系統名（日本語の表記は日本語版 Wikipedia）',
    '予測の電子配置: 英語版 Wikipedia「Extended periodic table」の表（計算による予測の一例）',
  ];
  if (e.pred) src.push(`予測の性質: 英語版 Wikipedia「${e.en}」の情報欄の予測値`);
  $('#pt-src').innerHTML =
    `${src.map((x) => `<p>${x}</p>`).join('')}<p class="pt-nt">≈ は計算による予測値を示します。</p>`;
}
const shellsOf = (e: AnyElem) => shellCounts(e.c, cfgOf);
const predicted = (e: AnyElem): boolean => e.ghost || !!e.cfge;
function shellAria(e: AnyElem): string {
  return `電子殻の図 ${shellsOf(e)
    .map((n, i) => `${SHELLS[i]} 殻 ${n}`)
    .join('、')}${predicted(e) ? '（予測）' : ''}`;
}
/* 電子殻の図はボタンにし、乗せる・焦点・押すで殻ごとの内訳の説明を出す。乗せた殻は図でも強める */
const shellBtn = (e: AnyElem, cls: string): string =>
  `<button type="button" class="pt-shb${cls}" id="pt-shb" aria-label="${shellAria(e)}" aria-describedby="pt-shtip" aria-expanded="false"><canvas id="pt-shell" aria-hidden="true"></canvas></button>`;
const shellCanvas = (e: AnyElem): string => shellBtn(e, ' pt-shc');
const shellHtml = (e: AnyElem): string =>
  `<div class="pt-shl">${shellBtn(e, '')}` +
  `<div><div class="pt-t">電子殻${predicted(e) ? '（予測）' : ''}</div><div class="pt-v">${shellsOf(e)
    .map((n, i) => `<span class="pt-nw">${SHELLS[i]} ${n}</span>`)
    .join('・<wbr>')}</div></div></div>`;
/** 殻ごとの内訳の説明（K 殻 2（1s²）…） */
function shellTipHtml(e: AnyElem): string {
  const sh = shellsOf(e),
    parts = shellParts(e.c, cfgOf);
  return (
    `<div class="pt-sht">電子殻${predicted(e) ? '（予測の電子配置から）' : ''}</div><ol>` +
    sh
      .map(
        (n, i) =>
          `<li data-i="${i}"><b>${SHELLS[i]} 殻</b><span class="pt-shn">${n}</span><span class="pt-shp">${(
            parts[i] ?? []
          )
            .map(cfgHtml)
            .join(' ')}</span></li>`,
      )
      .join('') +
    '</ol>'
  );
}
/** 図の上の位置 → 殻の番号（中心からの距離で決める。殻の外なら -1） */
function shellAt(e: AnyElem, cv: HTMLCanvasElement, x: number, y: number): number {
  const n = shellsOf(e).length,
    W0 = cv.clientWidth,
    m = W0 / 2,
    r0 = Math.max(3, W0 * 0.06),
    step = (m - 2 - r0 - 1) / n,
    r = Math.hypot(x - m, y - m),
    i = Math.round((r - r0) / step) - 1;
  return r < r0 + step * 0.5 || r > m || i < 0 || i >= n ? -1 : i;
}
let shPin = false,
  shAbort: AbortController | null = null;
function wireShells(e: AnyElem): void {
  shAbort?.abort();
  shAbort = null;
  const b = pop.querySelector<HTMLButtonElement>('#pt-shb'),
    cv = pop.querySelector<HTMLCanvasElement>('#pt-shell');
  if (!b || !cv) return;
  shPin = false;
  shAbort = new AbortController();
  const t = document.createElement('div');
  t.className = 'pt-shtip';
  t.id = 'pt-shtip';
  t.setAttribute('role', 'tooltip');
  t.hidden = true;
  t.innerHTML = shellTipHtml(e);
  pop.appendChild(t);
  let hi = -1;
  const mark = (i: number) => {
    if (i === hi) return;
    hi = i;
    drawShells(e, i);
    for (const li of t.querySelectorAll<HTMLElement>('li')) li.classList.toggle('pt-on', Number(li.dataset.i) === i);
  };
  const show = () => {
    if (!t.hidden) return;
    t.hidden = false;
    b.setAttribute('aria-expanded', 'true');
    /* 図の下に、図の右端とそろえて出す（詳細のパネルの中に収める） */
    const P = pop.getBoundingClientRect(),
      B = b.getBoundingClientRect(),
      x = Math.max(4, Math.min(pop.clientWidth - t.offsetWidth - 4, B.right - P.left - t.offsetWidth + 8));
    t.style.left = `${x}px`;
    t.style.top = `${B.bottom - P.top + pop.scrollTop + 4}px`;
  };
  const hide = () => {
    if (t.hidden) return;
    t.hidden = true;
    shPin = false;
    b.setAttribute('aria-expanded', 'false');
    mark(-1);
  };
  b.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType === 'mouse') show();
  });
  b.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    const r = cv.getBoundingClientRect();
    mark(shellAt(e, cv, ev.clientX - r.left, ev.clientY - r.top));
  });
  b.addEventListener('pointerleave', (ev) => {
    if (ev.pointerType === 'mouse' && !shPin && document.activeElement !== b) hide();
    else mark(-1);
  });
  b.addEventListener('focus', show);
  b.addEventListener('blur', () => {
    if (!b.matches(':hover')) hide();
  });
  b.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (t.hidden) {
      show();
      shPin = true;
    } else if (shPin) hide();
    else shPin = true;
    if (ev.pointerType !== 'mouse' && !t.hidden) {
      const r = cv.getBoundingClientRect();
      mark(shellAt(e, cv, ev.clientX - r.left, ev.clientY - r.top));
    }
  });
  b.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !t.hidden) {
      ev.stopPropagation();
      hide();
    }
  });
  /* 押して出した説明は、詳細のほかの所を押すと閉じる */
  pop.addEventListener(
    'pointerdown',
    (ev) => {
      if (!b.contains(ev.target as Node)) hide();
    },
    { signal: shAbort.signal },
  );
}
function drawShells(e: AnyElem, hi = -1): void {
  const cv = document.getElementById('pt-shell') as HTMLCanvasElement | null;
  if (!cv) return;
  const sh = shellsOf(e),
    pr = predicted(e),
    W0 = cv.clientWidth || 76,
    DPR = Math.max(2, devicePixelRatio || 1);
  cv.width = cv.height = W0 * DPR;
  const c = cv.getContext('2d') as CanvasRenderingContext2D;
  c.scale(DPR, DPR);
  const m = W0 / 2,
    r0 = Math.max(3, W0 * 0.06),
    step = (m - 2 - r0 - 1) / sh.length;
  c.fillStyle = THEME.ink3;
  c.beginPath();
  c.arc(m, m, r0, 0, Math.PI * 2);
  c.fill();
  sh.forEach((n, i) => {
    const r = r0 + step * (i + 1),
      on = i === hi;
    c.globalAlpha = hi < 0 || on ? 1 : 0.3;
    c.strokeStyle = on ? THEME.ink : THEME.line2;
    c.lineWidth = on ? 1.8 : 0.9;
    c.setLineDash(pr ? [2.5, 2] : []);
    c.beginPath();
    c.arc(m, m, r, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    const dr = Math.min(W0 * 0.02 + 0.6, step * 0.36, ((Math.PI * r) / n) * 0.42) * (on ? 1.3 : 1);
    c.fillStyle = EC;
    c.beginPath();
    for (let j = 0; j < n; j++) {
      const a = -Math.PI / 2 + i * 0.35 + (j * 2 * Math.PI) / n,
        x = m + r * Math.cos(a),
        y = m + r * Math.sin(a);
      c.moveTo(x + dr, y);
      c.arc(x, y, dr, 0, Math.PI * 2);
    }
    c.fill();
  });
  c.globalAlpha = 1;
}
/** 数と単位は離さない。「・」の後だけで折り返す */
const tidy = (v: string): string =>
  v
    .replace(
      /(\d) (K|atm|eV|pm|g\/cm³|年|日|時間|分|秒|ミリ秒|個|kJ\/mol|J\/\(g·K\)|W\/\(m·K\)|µΩ·cm|mg\/kg)/g,
      '$1 $2',
    )
    .replace(/・/g, '・<wbr>')
    .replace(/（/g, '<wbr>（');
function kvHtml(rows: readonly (readonly [string, string, boolean?])[], mk?: (k: string) => boolean): string {
  return rows
    .map(([k, v, n]) => {
      const c = n || mk?.(k) ? ' class="pt-mk"' : '';
      return `<dt${c}>${k.replace(/^(第一イオン化|同位体の|昇華点|最も半減期の|予測の)/, '$1<wbr>')}</dt><dd${c}>${tidy(v)}</dd>`;
    })
    .join('');
}
function placePop(e: AnyElem, noPan = false): void {
  if (pop.hidden) return;
  if (pop.classList.contains('pt-sheet')) {
    pop.style.left = pop.style.top = pop.style.maxHeight = '';
    return;
  }
  const r = cellBox(e);
  if (!r) return;
  const W1 = Wv(),
    H1 = Hv();
  pop.style.maxHeight = `${Math.round(H1 - 4)}px`;
  const p = [r.x, r.y],
    c = r.c,
    PW = pop.offsetWidth,
    PH = pop.offsetHeight,
    gap = 10;
  /* 拡大中に欄の左右どちらにも入らないとき・欄が表示領域の外のときは、表を横（と縦）に動かして場所を空ける */
  if (!noPan && VIEW.z > 1.001) {
    const fits = (x: number) => x + c + gap + PW <= W1 - 2 || x - gap - PW >= 2;
    const xlo = W1 - W1 * VIEW.z - VIEW.x,
      xhi = -VIEW.x,
      ylo = H1 - H1 * VIEW.z - VIEW.y,
      yhi = -VIEW.y;
    let dx = 0,
      dy = 0;
    if (!fits(p[0])) {
      const cand = [W1 - 2 - PW - gap - c - p[0], 2 + PW + gap - p[0]]
        .map((d) => Math.min(xhi, Math.max(xlo, d)))
        .filter((d) => fits(p[0] + d))
        .sort((a, b) => Math.abs(a) - Math.abs(b));
      if (cand.length) dx = cand[0];
    } else if (p[0] < 0 || p[0] + c > W1) dx = Math.min(xhi, Math.max(xlo, p[0] < 0 ? 4 - p[0] : W1 - 4 - c - p[0]));
    if (p[1] < 0 || p[1] + c > H1) dy = Math.min(yhi, Math.max(ylo, p[1] < 0 ? 4 - p[1] : H1 - 4 - c - p[1]));
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
      VIEW.x += dx;
      VIEW.y += dy;
      applyView(); // applyView から置き直す
      return;
    }
  }
  let x: number;
  if (p[0] + c + gap + PW <= W1 - 2) x = p[0] + c + gap;
  else if (p[0] - gap - PW >= 2) x = p[0] - gap - PW;
  else x = Math.max(2, Math.min(W1 - PW - 2, p[0] + c + gap));
  const y = Math.max(2, Math.min(H1 - PH - 2, p[1] + c / 2 - PH / 2));
  pop.style.left = `${x}px`;
  pop.style.top = `${y}px`;
}
sheetQ.addEventListener('change', () => {
  if (!S.sel) return;
  pop.classList.toggle('pt-sheet', sheetQ.matches);
  placePop(cellOf(S.sel).e);
});
function updatePop(): void {
  if (!S.sel) return;
  const e = cellOf(S.sel).e;
  if (e.ghost) return;
  const st = stOf(e);
  $('#pt-tile').style.setProperty('--cb', modeVal(e, S.mode, st).bg);
  if (popTile) {
    popTile.st = st;
    motionOf(popTile, e.ph, S.T, S.P);
    if (!moving) drawAll();
  }
  $('#pt-pnow').innerHTML =
    `<span class="pt-chip" style="--cb:${ST_HEX[st]}"></span><span class="pt-t">現在の状態</span><b>${stateName(e, st, S.T, S.P)}${isEst(e, st) ? `（${estWord(e.z)}）` : ''}</b>`;
  const tr = transitions(e, S.P);
  $('#pt-tr').innerHTML = tr?.parts.length
    ? `現在の圧力での${tr.parts.map((t) => `<span class="pt-nw">${t}</span>`).join('・<wbr>')}`
    : '';
  if (popCache) {
    const out = popCache.draw(S.T, S.P),
      l = pop.querySelector('.pt-curL');
    if (l) l.textContent = out ? '現在の条件（図の範囲外）' : '現在の条件';
  }
}
/** 詳細の基本の項目（色分けがこれらのときは、色分けの行を足さずに太字にする） */
const BASEK = new Set<Mode>(['m', 'bp', 'd', 'x', 'ie', 'rc', 'dy', 'state', 'hl', 'ns']);
const KEY_NAME: Partial<Record<Mode, string>> = {
  m: '融点',
  bp: '沸点',
  d: '密度',
  x: '電気陰性度',
  ie: '第一イオン化エネルギー',
  rc: '共有結合半径',
  dy: '発見年',
  ns: '安定同位体',
};
function fillKv(e: Elem): void {
  const ph = e.ph,
    rows: [string, string, boolean?][] = [],
    br = e.w.startsWith('[');
  rows.push([br ? '同位体の質量数' : '原子量', br ? e.w.replace(/[[\]]/g, '') : e.w || '—']);
  rows.push(['電子配置', cfgHtml(e.c) + (e.cfge ? '（予測）' : '')]);
  rows.push([`電子殻${e.cfge ? '（予測）' : ''}`, shellText(shellsOf(e))]);
  const est = ph.mpe || ph.curve_est;
  if (e.z === 2) {
    rows.push(['融点', '1 atm では固化しない']);
    rows.push(['固化の圧力', '低温の極限で約 25 atm']);
    rows.push(['沸点', fmtKC(ph.tb)]);
  } else if (e.sb) rows.push(['昇華点（1 atm）', fmtKC(e.sb, e.sbe)]);
  else {
    rows.push(['融点', fmtKC(e.m, e.me)]);
    rows.push(['沸点', fmtKC(e.bp, e.be)]);
  }
  if (ph.kind === 'std' && !ph.tpcalc && ph.tt) rows.push(['三重点', `${fmtKC(ph.tt, est)}・${fmtP(ph.pt ?? 0)}`]);
  else if (ph.kind === 'he') rows.push(['λ点', `${fmtKC(LAMT, false, 4)}・${fmtP(LAMP)}`]);
  else if (ph.kind === 'std' && ph.tt) rows.push(['三重点（計算）', `${fmtKC(ph.tt, est)}・${fmtP(ph.pt ?? 0)}`]);
  if (ph.tc != null && ph.pc != null) rows.push(['臨界点', `${fmtKC(ph.tc, ph.tce)}・${fmtP(ph.pc)}`]);
  else if (ph.tcx) rows.push(['臨界点', `${fmtKC(ph.tcx, true)}・圧力は不明`]);
  else if (ph.kind !== 'none') rows.push(['臨界点', '不明']);
  rows.push(['密度', e.d != null ? `${e.de ? '≈' : ''}${NUM.d.fmt(e.d)} g/cm³` : '不明']);
  rows.push(['電気陰性度', e.x != null ? e.x.toFixed(2) : '不明']);
  rows.push(['第一イオン化エネルギー', e.ie != null ? `${e.iee ? '≈' : ''}${e.ie.toFixed(3)} eV` : '不明']);
  rows.push(['共有結合半径', e.rc != null ? `${e.rce ? '≈' : ''}${e.rc} pm` : '不明']);
  rows.push(['発見年', yearText(e)]);
  if (e.ns > 0) rows.push(['安定同位体', `${e.ns} 個`]);
  else if (e.hl != null) {
    rows.push(['最も半減期の長い同位体', `${isoName(e)}・半減期 ${e.hle ? '≈' : ''}${fmtHL(e.hl)}（安定同位体なし）`]);
    rows.push(['主な崩壊形式', dmText(e)]);
  }
  if (!BASEK.has(S.mode)) rows.splice(2, 0, [MODE_NAME[S.mode], modeText(e, S.mode, stOf(e)), true]);
  const nowName = KEY_NAME[S.mode],
    m = S.mode;
  const mk = (k: string) =>
    k === nowName ||
    (k === '昇華点（1 atm）' && (m === 'm' || m === 'bp')) ||
    ((m === 'hl' || m === 'ns') && (k === '最も半減期の長い同位体' || (e.ns > 0 && k === '安定同位体')));
  $('#pt-kv').innerHTML = kvHtml(rows, mk);
}
function fillSrc(e: Elem): void {
  const ph = e.ph;
  const s = `${ph.src.map((x) => `<p>${x}</p>`).join('')}<p>同位体: NUBASE2020</p>`;
  const nts = ph.kind !== 'none' ? [...ph.notes] : [];
  if (e.sbr) nts.push(`1 atm の昇華点は${e.sbr}`);
  if (e.w.startsWith('[')) nts.push('質量数は代表の同位体（多くは半減期が最も長いもの）の値・標準原子量ではない');
  if (e.hle) nts.push('半減期の ≈ は不確かさが 2 割を超える値');
  if (e.cfge) nts.push('電子配置は計算による予測');
  if (e.mOrig != null || e.bpOrig != null)
    nts.push(
      `融点・沸点は状態の判定と同じ曲線の 1 atm の値（物性の一覧の値は${[
        e.mOrig != null ? ` 融点 ${e.mOrig} K` : '',
        e.bpOrig != null ? ` 沸点 ${e.bpOrig} K` : '',
      ]
        .filter(Boolean)
        .join('・')}）`,
    );
  if (e.z === 54)
    nts.push(
      'Xe-124 は XENON1T（Nature 568, 532 (2019)）で二重電子捕獲が観測された（半減期 約 1.8×10²² 年）。NUBASE2020 の記載に従い安定同位体に数える',
    );
  if (e.z === 15) nts.push('状態図と状態の判定は白リン');
  $('#pt-src').innerHTML = s + nts.map((x) => `<p class="pt-nt">${x}</p>`).join('');
}

/* キーボードと外側のクリック */
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (S.sel) {
    const z = S.sel;
    closePop();
    cellOf(z).b.focus();
  }
});
bw.addEventListener('click', (ev) => {
  const t = ev.target as Element;
  if (!pop.contains(t) && !t.closest('.pt-cell')) closePop();
});
/* 画面の下から出した詳細の外を押したら閉じる */
document.addEventListener('click', (ev) => {
  const t = ev.target as Element;
  if (S.sel && pop.classList.contains('pt-sheet') && !pop.contains(t) && !t.closest('.pt-cell') && !bw.contains(t))
    closePop();
});

/* ---------- 周期性 ---------- */
const perSvg = $<SVGSVGElement>('#pt-per'),
  perG = $<SVGGElement>('#pt-per-g'),
  perHr = $('#pt-per-hr'),
  perKey = $('#pt-per-key');
let perQueued = false;
/** 周期性の図を描く（同じフレームの中の呼び出しはまとめる） */
function perDraw(): void {
  if (perQueued) return;
  perQueued = true;
  requestAnimationFrame(() => {
    perQueued = false;
    const r = drawPer({
      mode: S.mode,
      T: S.T,
      P: S.P,
      hi: S.hi,
      hiName: hiName(),
      hover: S.hover,
      sel: S.sel,
      stOf,
      hiMatch,
      tone: deep,
    });
    perG.innerHTML = r.svg;
    perKey.innerHTML = r.key;
    perHr.innerHTML = r.head;
  });
}
function zAt(ev: MouseEvent): number | null {
  const r = perSvg.getBoundingClientRect();
  return zAtX(((ev.clientX - r.left) / r.width) * VB[0]);
}
perSvg.addEventListener('mousemove', (ev) => setHover(zAt(ev)));
perSvg.addEventListener('mouseleave', () => setHover(null));
perSvg.addEventListener('click', (ev) => {
  const z = zAt(ev);
  if (!z) return;
  ev.stopPropagation();
  openPop(z);
  bw.scrollIntoView({ block: 'nearest', behavior: RM.matches ? 'auto' : 'smooth' });
});

/* ---------- 見出し行: 現在の表示・「表示」と「?」のポップアップ ---------- */
function nowView(): void {
  $('#pt-nowv').textContent = `${LAYOUT_NAME[S.layout]}・${MODE_NAME[S.mode]}${S.hi ? `・強調 ${hiName()}` : ''}`;
  $('#pt-per-name').textContent = MODE_NAME[S.mode];
}
const helpPop = $('#pt-help'),
  helpBtn = $('#pt-help-btn'),
  viewPop = $('#pt-view'),
  viewBtn = $('#pt-view-btn');
for (const el of [pop, helpPop, viewPop]) trapWheel(el);
function fillHelp(): void {
  const h = HELP[S.layout];
  helpPop.innerHTML = `<h3 id="pt-help-t">${h.t}</h3><ul>${h.l.map((x) => `<li>${typeof x === 'function' ? x(OV.nShift) : x}</li>`).join('')}</ul><p class="pt-hsrc">${h.s}</p>`;
}
/** ポップアップを見出し行のすぐ下に表示する */
function setPopup(btn: HTMLElement, el: HTMLElement, on: boolean): void {
  if (on === !el.hidden) return;
  btn.setAttribute('aria-expanded', String(on));
  if (on) {
    const ph = btn.closest('.ph') as HTMLElement;
    el.style.top = `${ph.offsetTop + ph.offsetHeight + 6}px`;
    el.hidden = false;
    fx(el, POP_IN, 160);
  } else el.hidden = true;
}
helpBtn.addEventListener('click', (ev) => {
  ev.stopPropagation();
  setPopup(viewBtn, viewPop, false);
  setPopup(helpBtn, helpPop, helpPop.hidden !== false);
});
viewBtn.addEventListener('click', (ev) => {
  ev.stopPropagation();
  setPopup(helpBtn, helpPop, false);
  setPopup(viewBtn, viewPop, viewPop.hidden !== false);
});
document.addEventListener('click', (ev) => {
  const t = ev.target as Node;
  if (!viewPop.contains(t) && !viewBtn.contains(t)) setPopup(viewBtn, viewPop, false);
  if (!helpPop.contains(t) && !helpBtn.contains(t)) setPopup(helpBtn, helpPop, false);
});
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (!viewPop.hidden) {
    setPopup(viewBtn, viewPop, false);
    viewBtn.focus();
  }
  if (!helpPop.hidden) {
    setPopup(helpBtn, helpPop, false);
    helpBtn.focus();
  }
});

/* ---------- 配色の切り替え ---------- */
onThemeChange(() => {
  readColors();
  PC = vars('--pt-pc', '#20395b');
  EC = vars('--pt-ec', '#20395b');
  drawAll();
  legend();
  perDraw();
  if (S.sel) {
    const e = cellOf(S.sel).e;
    if (!e.ghost) {
      buildFig(e);
      updatePop();
    }
    drawShells(e);
  }
});

/* ---------- 初めの表示: 保存した設定を戻す ---------- */
{
  const l = stored('layout'),
    m = stored('mode'),
    h = stored('hi'),
    T = stored('T'),
    P = stored('P'),
    mo = stored('motion');
  if (typeof l === 'string' && l in LAYOUTS) S.layout = l as LayoutKey;
  if (typeof m === 'string' && isMode(m)) S.mode = m;
  if (typeof h === 'string') S.hi = h;
  if (typeof T === 'number' && T >= 0 && T <= 1e4) S.T = T;
  if (typeof P === 'number' && P >= 1e-15 && P <= 1e3) S.P = P;
  colorSel.value = S.mode;
  shapeSel.value = S.layout;
  buildHiSel();
  measureFit();
  render();
  setTP(S.T, S.P);
  setHi(S.hi);
  fillHelp();
  nowView();
  applyView();
  setMotion(typeof mo === 'boolean' ? mo : motionDef());
  RM.addEventListener('change', () => {
    if (stored('motion') === undefined) setMotion(motionDef());
  });
  document.fonts?.ready.then(() => {
    fitText();
    measureEx();
  });
}
