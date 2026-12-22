/**
 * リスト・キュー・スタックの図。
 * 単独では入力と出力を上の段に小さく置き、下の段にデータ構造を幅いっぱいに描く。
 * 比較では「入力 → データ構造 → 出力」の 1 行を、データ構造の数だけ重ねる
 */
import { clearedFigure } from '@lib/algo/fig-canvas';
import { pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { type Frame, outSlot, type Trace, VM } from './model';

export interface Cell {
  trace: Trace;
  pos: Map<number, Bar>;
}
interface P {
  x: number;
  y: number;
  a: number;
}
interface Bar extends P {
  w: number;
  h: number;
  /** 今いる所（c はデータ構造の中、o は出力） */
  z?: 'c' | 'o';
  /** 先に通る入口・出口 */
  via?: P | null;
}
interface Target extends Bar {
  hl: '' | 'w' | 'r';
  z: 'c' | 'o';
}
interface Geo {
  /** 単独（大きく描く） */
  one: boolean;
  narrow: boolean;
  top: number;
  h: number;
  pad: number;
  /** 入力と出力の欄 */
  ix: number;
  iw: number;
  ox: number;
  ow: number;
  sy: number;
  sh: number;
  /** データ構造の欄 */
  cx: number;
  cw: number;
  y0: number;
  y1: number;
  H: number;
}

const C = {
  ink: '',
  ink2: '',
  ink3: '',
  ch1: '',
  ch2: '',
  accent: '',
  grid: '',
  grid2: '',
  scr: '',
  sans: '',
  mono: '',
};
export function readColors(): void {
  const v = cssVars();
  C.ink = v('--ink');
  C.ink2 = v('--ink-2');
  C.ink3 = v('--ink-3');
  C.ch1 = v('--ch1');
  C.ch2 = v('--ch2');
  C.accent = v('--accent');
  C.grid = v('--grid');
  C.grid2 = v('--grid-2');
  C.scr = v('--screen-ink');
  C.sans = v('--sans');
  C.mono = v('--mono');
}
type G2 = CanvasRenderingContext2D;
const HP = Math.PI / 2;

function arrow(g: G2, x: number, y: number, dx: number, dy = 0, s = 5): void {
  g.beginPath();
  g.moveTo(x + dx * s, y + dy * s);
  g.lineTo(x - dx * s - dy * s, y - dy * s + dx * s);
  g.lineTo(x - dx * s + dy * s, y - dy * s - dx * s);
  g.closePath();
  g.fill();
}
function note(g: G2, t: string, x: number, y: number, al: CanvasTextAlign = 'center', px = 11.5): void {
  g.font = `500 ${px}px ${C.sans}`;
  g.textAlign = al;
  g.fillStyle = C.ink2;
  g.fillText(t, x, y);
}
/** 曲がった矢印（終点に三角） */
function curve(g: G2, x0: number, y0: number, qx: number, qy: number, x1: number, y1: number): void {
  const d = Math.hypot(x1 - qx, y1 - qy) || 1,
    ux = (x1 - qx) / d,
    uy = (y1 - qy) / d;
  g.strokeStyle = C.scr;
  g.fillStyle = C.scr;
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(qx, qy, x1 - ux * 5, y1 - uy * 5);
  g.stroke();
  arrow(g, x1 - ux * 4, y1 - uy * 4, ux, uy, 4.5);
}

function geoOf(i: number, count: number, W: number, cmp: boolean): Geo {
  const narrow = W < 620,
    pad = narrow ? 10 : 14,
    h = !cmp ? (narrow ? 262 : 308) : narrow ? 124 : Math.max(96, Math.min(140, 420 / count)),
    top = 6 + i * (h + (cmp ? 8 : 0)),
    base = { one: !cmp, narrow, top, h, pad };
  if (!cmp) {
    const w = W - pad * 2,
      z = Math.min(w * (narrow ? 0.44 : 0.32), 360),
      sh = narrow ? 50 : 64,
      sy = top + 20 + sh,
      y0 = sy + (narrow ? 38 : 42),
      y1 = top + h - 26;
    return { ...base, ix: pad, iw: z, ox: W - pad - z, ow: z, sy, sh, cx: pad, cw: w, y0, y1, H: y1 - y0 };
  }
  const lab = narrow ? 0 : 96,
    x = pad + lab,
    w = W - pad * 2 - lab,
    zone = w * (narrow ? 0.27 : 0.17),
    zg = narrow ? 20 : 32,
    zc = w - zone * 2 - zg * 2,
    y0 = top + (narrow ? 16 : 0) + 18,
    y1 = top + h - 14;
  return {
    ...base,
    ix: x,
    iw: zone,
    ox: x + zone + zg * 2 + zc,
    ow: zone,
    sy: y1,
    sh: y1 - y0 - 2,
    cx: x + zone + zg,
    cw: zc,
    y0,
    y1,
    H: y1 - y0,
  };
}
/** 図全体の高さ */
export const figHeight = (count: number, W: number, cmp: boolean): number => {
  const g = geoOf(count - 1, count, W, cmp);
  return g.top + g.h + 6;
};
/** y にある行の番号（比較で音を聞く行を選ぶ） */
export function rowAt(y: number, count: number, W: number, cmp: boolean): number {
  for (let i = 0; i < count; i++) {
    const g = geoOf(i, count, W, cmp);
    if (y >= g.top && y < g.top + g.h) return i;
  }
  return -1;
}

const pileW = (G: Geo): number => (G.one ? Math.min(G.cw * 0.56, 330) : Math.min(G.cw * 0.66, G.H * 1.5));
const slotsOf = (t: Trace): number => (t.def.shape === 'slots' ? t.slots : t.cap);
/** 1 つの場所の幅と、並びの左端 */
const pitch = (G: Geo, t: Trace): number => Math.min(G.cw / slotsOf(t), G.one ? 44 : 99);
const left = (G: Geo, t: Trace): number => (G.one ? G.cx + (G.cw - pitch(G, t) * slotsOf(t)) / 2 : G.cx);

/** リングバッファの長円 */
interface Ring {
  /** s 番目の場所。r は線から外側への距離 */
  at(s: number, r?: number): P;
  /** バーの幅 */
  w: number;
  /** いちばん高いバーの高さ */
  hb: number;
  /** 1 つの場所の長さ */
  px: number;
}
function ringOf(G: Geo, cap: number): Ring {
  const mx = G.cx + G.cw / 2,
    my = (G.y0 + G.y1) / 2,
    rr = G.one ? (G.narrow ? 32 : 42) : Math.max(12, G.H * 0.16),
    hb = G.H / 2 - rr + (G.one ? 14 : 4),
    maxL = G.cw - 2 * (rr + hb) - 8,
    L = Math.max(20, Math.min(maxL, (34 * cap - 2 * Math.PI * rr) / 2)),
    per = 2 * L + 2 * Math.PI * rr,
    x0 = mx - L / 2,
    x1 = mx + L / 2;
  return {
    at(s, r = 0) {
      let d = ((((s + 0.5) % cap) + cap) % cap) * (per / cap);
      if (d < L) return { x: x0 + d, y: my - rr - r, a: 0 };
      d -= L;
      if (d < Math.PI * rr) {
        const a = d / rr;
        return { x: x1 + (rr + r) * Math.sin(a), y: my - (rr + r) * Math.cos(a), a };
      }
      d -= Math.PI * rr;
      if (d < L) return { x: x1 - d, y: my + rr + r, a: Math.PI };
      const a = Math.PI + (d - L) / rr;
      return { x: x0 + (rr + r) * Math.sin(a), y: my - (rr + r) * Math.cos(a), a };
    },
    w: Math.min((per / cap) * 0.7, 22),
    hb,
    px: per / cap,
  };
}
const norm = (a: number): number => (a > Math.PI + 1e-6 ? a - 2 * Math.PI : a);

/** リストのバーの下にあける高さ（ポインタの欄） */
const chainUp = (G: Geo): number => (G.one ? 18 : 11);

/** バーの根元の座標を中央の座標に直す。回転しても大きく振れない */
function toMid(b: Bar): Bar {
  b.x += (Math.sin(b.a) * b.h) / 2;
  b.y -= (Math.cos(b.a) * b.h) / 2;
  return b;
}
/** バーの行き先 */
function targets(t: Trace, f: Frame, G: Geo, n: number): Map<number, Target> {
  const m = new Map<number, Target>(),
    vH = G.H - 10,
    v = (id: number) => t.vals[id] / VM,
    lit = (id: number): Target['hl'] => (f.w.includes(id) ? 'w' : f.r.includes(id) ? 'r' : ''),
    bo = G.ow / n,
    bc = pitch(G, t),
    x0 = left(G, t),
    put = (id: number, x: number, y: number, w: number, h = v(id) * vH, a = 0) =>
      m.set(id, { x, y, w: Math.min(w, 28), h, a, hl: lit(id), z: 'c' });
  for (let r = Math.max(0, f.outN - n); r < f.outN; r++) {
    const id = t.outs[r];
    m.set(id, {
      x: G.ox + G.ow - (outSlot(r, f.outN, n) + 0.5) * bo,
      y: G.sy,
      w: Math.min(bo * 0.84, 22),
      h: v(id) * G.sh,
      a: 0,
      hl: lit(id),
      z: 'o',
    });
  }
  const it = f.items,
    shape = t.def.shape;
  if (shape === 'pile') {
    const pw = pileW(G),
      ph = Math.min(G.one ? 14 : 11, (G.H - 10) / t.cap),
      cx = G.cx + G.cw / 2;
    it.forEach((id, i) => {
      if (id == null) return;
      const len = v(id) * (pw - 12);
      m.set(id, { x: cx - len / 2, y: G.y1 - 3 - (i + 0.5) * ph, w: ph * 0.8, h: len, a: HP, hl: lit(id), z: 'c' });
    });
  } else if (shape === 'tube') {
    it.forEach((id, i) => {
      if (id != null)
        put(id, x0 + bc * slotsOf(t) - 6 - (it.length - i - 0.5) * bc, G.y1 - 1, bc * 0.76, v(id) * (vH - 4));
    });
  } else if (shape === 'tube2') {
    const st = G.cx + G.cw / 2 - (it.length * bc) / 2;
    it.forEach((id, i) => {
      if (id != null) put(id, st + (i + 0.5) * bc, G.y1 - 1, bc * 0.76, v(id) * (vH - 4));
    });
  } else if (shape === 'slots') {
    it.forEach((id, i) => {
      if (id != null) put(id, x0 + (i + 0.5) * bc, G.y1, bc * 0.64);
    });
  } else if (shape === 'chain' || shape === 'chain2') {
    const up = chainUp(G);
    it.forEach((id, i) => {
      if (id != null) put(id, x0 + (i + 0.5) * bc, G.y1 - up, bc * 0.46, v(id) * (vH - up));
    });
  } else {
    const R = ringOf(G, t.cap);
    it.forEach((id, i) => {
      if (id == null) return;
      const p = R.at((f.hd + i) % t.cap);
      put(id, p.x, p.y, R.w, v(id) * R.hb, norm(p.a));
    });
  }
  for (const b of m.values()) toMid(b);
  return m;
}

/** 壁のある形で、バーが通る入口・出口。通らない形は null */
function gate(t: Trace, G: Geo, tg: Map<number, Target>, to: Target, x: number): P | null {
  const s = t.def.shape,
    out = to.z === 'o',
    x0 = left(G, t),
    x1 = x0 + pitch(G, t) * slotsOf(t);
  if (s === 'pile') {
    const cx = G.cx + G.cw / 2;
    return { x: out ? cx + pileW(G) * 0.2 : cx, y: G.y0 - 4, a: HP };
  }
  if (!G.one) return null;
  if (s === 'tube') return { x: out ? x1 + 16 : x0 - 16, y: G.y1 - 1 - to.h / 2, a: 0 };
  if (s === 'tube2') {
    /* 残りのバーより右にあれば右端、左にあれば左端を通る */
    const rest = [...tg.values()].filter((b) => b.z === 'c' && b !== to),
      mid = rest.length ? rest.reduce((a, b) => a + b.x, 0) / rest.length : (x0 + x1) / 2;
    return { x: (out ? x : to.x) > mid ? x1 + 16 : x0 - 16, y: G.y1 - 1 - to.h / 2, a: 0 };
  }
  /* 配列とリストは、ほかの要素を横切らないように上のすき間を通る */
  if (s === 'slots' || s === 'chain' || s === 'chain2') return { x: out ? x : to.x, y: (G.sy + G.y0) / 2, a: 0 };
  return null;
}

function rrect(g: G2, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** バーの後ろに描くデータ構造 */
function drawBox(g: G2, t: Trace, f: Frame, G: Geo, pos: Map<number, Bar>): void {
  const shape = t.def.shape,
    bc = pitch(G, t),
    x0 = left(G, t),
    x1 = x0 + bc * slotsOf(t),
    y0 = G.y0 - 2,
    y1 = G.y1 + 1,
    my = (y0 + y1) / 2,
    /* 狭い画面では 1 字に詰める */
    inL = G.narrow ? '入' : '入口',
    outL = G.narrow ? '出' : '出口';
  g.strokeStyle = C.scr;
  g.fillStyle = C.scr;
  if (shape === 'pile') {
    const pw = pileW(G),
      cx = G.cx + G.cw / 2,
      L = cx - pw / 2,
      R = cx + pw / 2,
      top = y0 + 4,
      k = G.narrow ? 12 : 24;
    g.lineWidth = 2.4;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(L, top);
    g.lineTo(L, y1 + 1);
    g.lineTo(R, y1 + 1);
    g.lineTo(R, top);
    g.stroke();
    curve(g, L - k, top + 8, L - k * 0.6, top - 12, L + k * 0.7, top + 4);
    curve(g, R - k * 0.7, top + 4, R + k * 0.6, top - 12, R + k, top + 8);
    note(g, inL, L - k, top + 18);
    note(g, outL, R + k, top + 18);
  } else if (shape === 'tube' || shape === 'tube2') {
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y0);
    g.moveTo(x0, y1);
    g.lineTo(x1, y1);
    g.stroke();
    if (G.one) {
      /* ベルトのローラー */
      g.lineWidth = 1.2;
      g.strokeStyle = C.grid2;
      const k = Math.round((x1 - x0) / 34);
      for (let i = 0; i <= k; i++) {
        g.beginPath();
        g.arc(x0 + 6 + ((x1 - x0 - 12) * i) / k, y1 + 8, 5, 0, 7);
        g.stroke();
      }
    }
    const e = G.one ? -9 : 9;
    g.fillStyle = C.scr;
    if (shape === 'tube') {
      arrow(g, x0 - e, my, 1);
      arrow(g, x1 + e, my, 1);
      note(g, inL, G.one ? x0 + 4 : x0 - (G.narrow ? 9 : 14), my - 15, G.one ? 'left' : 'center');
      note(g, outL, G.one ? x1 - 4 : x1 + (G.narrow ? 9 : 14), my - 15, G.one ? 'right' : 'center');
    } else {
      const o = 9,
        s = G.one ? 1 : -1;
      arrow(g, x0 + s * o, my - 11, 1);
      arrow(g, x0 + s * o, my + 11, -1);
      arrow(g, x1 - s * o, my - 11, -1);
      arrow(g, x1 - s * o, my + 11, 1);
    }
  } else if (shape === 'slots') {
    /* 確保した場所を箱で並べ、番号を付ける。破線の箱は予備の領域。場所が細かいときは仕切りを省く */
    const fine = bc < 9,
      every = [1, 2, 4, 8, 16, 32].find((k) => k * bc >= 17) ?? 32;
    g.lineWidth = 1;
    if (fine) {
      g.strokeStyle = C.grid2;
      g.setLineDash([3, 3]);
      g.strokeRect(x0 + 0.5, y0 + 0.5, f.size * bc, y1 - y0);
      g.setLineDash([]);
      g.strokeStyle = C.scr;
      if (f.items.length) g.strokeRect(x0 + 0.5, y0 + 0.5, f.items.length * bc, y1 - y0);
    }
    for (let i = 0; i < f.size; i++) {
      const used = f.items[i] != null;
      if (!fine) {
        g.strokeStyle = used ? C.scr : C.grid2;
        g.setLineDash(used ? [] : [3, 3]);
        g.strokeRect(x0 + i * bc + 0.5, y0 + 0.5, bc, y1 - y0);
        g.setLineDash([]);
      }
      if (G.one && i % every === 0) {
        g.font = `500 10.5px ${C.mono}`;
        g.textAlign = 'center';
        g.fillStyle = used ? C.ink2 : C.ink3;
        g.fillText(String(i), x0 + (i + 0.5) * bc, y1 + 12);
      }
    }
    if (G.one) note(g, '先頭', x0 + 2, G.y0 - 11, 'left');
  } else if (shape === 'chain' || shape === 'chain2') {
    const it = f.items,
      two = shape === 'chain2',
      bw = bc * 0.72,
      yb = G.y1 + (G.one ? 6 : 3),
      cellH = G.one ? 20 : 12,
      ya = yb - cellH / 2,
      /* 狭い図では矢印と丸を小さくして、つながりを見分けられるようにする */
      as = Math.max(1.4, Math.min(3, bc * 0.2)),
      gapY = G.one ? 8 : 5;
    for (const id of it) {
      const p = id == null ? undefined : pos.get(id);
      if (!p || Math.abs(p.y + p.h / 2 - (G.y1 - chainUp(G))) > 30) continue;
      g.strokeStyle = C.scr;
      g.lineWidth = 1.2;
      rrect(g, p.x - bw / 2, y0, bw, yb - y0, 3);
      g.stroke();
      g.beginPath();
      g.moveTo(p.x - bw / 2, yb - cellH);
      g.lineTo(p.x + bw / 2, yb - cellH);
      g.stroke();
    }
    for (let i = 0; i < it.length - 1; i++) {
      const on = f.lk.includes(it[i] as number),
        pa = pos.get(it[i] as number),
        pb = pos.get(it[i + 1] as number),
        a = pa ? pa.x : x0 + (i + 0.5) * bc,
        b = pb ? pb.x : x0 + (i + 1.5) * bc,
        e = bw / 2,
        yy = two ? ya - gapY / 2 : ya;
      g.strokeStyle = on ? C.ch1 : C.scr;
      g.fillStyle = g.strokeStyle;
      g.lineWidth = on ? 2.4 : 1.3;
      g.beginPath();
      g.arc(a, yy, Math.min(2.2, bc * 0.12), 0, 7);
      g.fill();
      g.beginPath();
      g.moveTo(a, yy);
      g.lineTo(b - e - 4, yy);
      g.stroke();
      arrow(g, b - e - as, yy, 1, 0, as);
      if (two) {
        const y2 = yy + gapY;
        g.beginPath();
        g.moveTo(b, y2);
        g.lineTo(a + e + 4, y2);
        g.stroke();
        arrow(g, a + e + as, y2, -1, 0, as);
      }
    }
    if (f.wk != null) {
      const i = it.indexOf(f.wk);
      if (i >= 0) {
        g.fillStyle = C.accent;
        arrow(g, x0 + (i + 0.5) * bc, yb + 8, 0, -1, 5);
      }
    }
    if (G.one) note(g, '先頭', x0 + 2, G.y0 - 11, 'left');
  } else {
    const cap = t.cap,
      R = ringOf(G, cap);
    g.lineWidth = 1.2;
    g.strokeStyle = C.grid2;
    for (const r of [0, -8]) {
      g.beginPath();
      for (let i = 0; i <= cap * 4; i++) {
        const p = R.at(i / 4 - 0.5, r);
        if (i) g.lineTo(p.x, p.y);
        else g.moveTo(p.x, p.y);
      }
      g.stroke();
    }
    for (let i = 0; i < cap; i++) {
      const a = R.at(i + 0.5, -8),
        b = R.at(i + 0.5, 0);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    const tail = (f.hd + f.items.length) % cap,
      gap = Math.min((tail - f.hd + cap) % cap, (f.hd - tail + cap) % cap),
      /* 入口と出口が近いときは、字が重ならないようにずらす */
      sh = f.items.length > 0 && gap * R.px < 34 ? 18 / R.px : 0,
      mark = (s: number, tx: string, ds: number) => {
        const tip = R.at(s, -11),
          c = R.at(s, -16);
        g.fillStyle = C.accent;
        arrow(g, c.x, c.y, (tip.x - c.x) / 5, (tip.y - c.y) / 5, 4.5);
        if (!G.one) return;
        const p = R.at(s + ds, -29);
        note(g, tx, p.x, p.y, 'center', 11);
      };
    mark(tail, inL, sh);
    if (f.items.length) mark(f.hd, outL, -sh);
  }
}

export interface DrawOpt {
  cmp: boolean;
  /** 入口・出口を通す（速いときは直進する） */
  via: boolean;
  /** 音を聞く行（比較） */
  hear: number;
  n: number;
  step: number;
  /** 動かさずに行き先へ置く */
  snap: boolean;
  /** 1 回に近づく割合 */
  k: number;
}

export function drawFig(cv: HTMLCanvasElement, cells: Cell[], o: DrawOpt): boolean {
  const box = cv.parentElement as HTMLElement,
    W = box.clientWidth || 700,
    H = figHeight(cells.length, W, o.cmp),
    g = clearedFigure(cv, W, H, pixelRatio(Infinity));
  if (!g) return false;
  let moving = false;
  cells.forEach((cell, ci) => {
    const G = geoOf(ci, cells.length, W, o.cmp),
      t = cell.trace,
      f = t.frames[Math.min(o.step, t.frames.length - 1)],
      bi = G.iw / o.n;
    if (o.cmp) {
      if (ci) {
        g.strokeStyle = C.grid;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(G.pad, G.top - 3.5);
        g.lineTo(W - G.pad, G.top - 3.5);
        g.stroke();
      }
      const ly = G.narrow ? G.top + 8 : (G.y0 + G.y1) / 2;
      g.fillStyle = o.hear === ci ? C.accent : C.grid2;
      g.beginPath();
      g.arc(G.pad + 3, ly, 3.2, 0, 7);
      g.fill();
      g.font = `700 12.5px ${C.sans}`;
      g.fillStyle = C.ink;
      g.textAlign = 'left';
      g.fillText(t.def.name, G.pad + 11, ly);
    }
    if (ci === 0 || G.narrow) {
      const y = G.one ? G.top + 8 : G.y0 - 10;
      note(g, '入力', G.ix, y, 'left');
      note(g, '出力', G.ox + G.ow, y, 'right');
    }
    for (let id = 0; id < o.n; id++) {
      const x = G.ix + (o.n - 1 - id) * bi,
        h = (t.vals[id] / VM) * G.sh,
        used = id < f.next;
      g.fillStyle = used ? C.grid2 : C.scr;
      g.globalAlpha = used ? 0.28 : 1;
      g.fillRect(x + bi * 0.08, G.sy - h, bi * 0.84, h);
      g.globalAlpha = 1;
    }
    if (f.next < o.n) {
      g.fillStyle = C.accent;
      arrow(g, G.ix + (o.n - 1 - f.next) * bi + bi / 2, G.sy + 7, 0, -1, 4);
    }
    g.strokeStyle = C.grid2;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(G.ox, G.sy + 0.5);
    g.lineTo(G.ox + G.ow, G.sy + 0.5);
    g.stroke();
    const tg = targets(t, f, G, o.n);
    for (const [id, to] of tg) {
      let p = cell.pos.get(id);
      if (o.snap) {
        p = { x: to.x, y: to.y, w: to.w, h: to.h, a: to.a, z: to.z, via: null };
        cell.pos.set(id, p);
        continue;
      }
      if (!p) {
        p = {
          x: id < o.n ? G.ix + (o.n - 1 - id) * bi + bi / 2 : G.ix + G.iw,
          y: G.sy,
          w: bi * 0.84,
          h: (t.vals[id] / VM) * G.sh,
          a: 0,
        };
        toMid(p);
        cell.pos.set(id, p);
        moving = true;
      }
      if (p.z !== to.z) {
        p.via = o.via ? gate(t, G, tg, to, p.x) : null;
        p.z = to.z;
      }
      const d = p.via ?? to,
        k = p.via ? 1 - (1 - o.k) ** 1.6 : o.k;
      p.x += (d.x - p.x) * k;
      p.y += (d.y - p.y) * k;
      p.a += (d.a - p.a) * k;
      p.w += (to.w - p.w) * (to.z === 'o' ? k : o.k);
      p.h += (to.h - p.h) * (to.z === 'o' ? k : o.k);
      if (p.via && Math.hypot(d.x - p.x, d.y - p.y) < (G.one ? 16 : 9)) p.via = null;
      if (
        Math.abs(d.x - p.x) + Math.abs(d.y - p.y) + Math.abs(to.h - p.h) + Math.abs(to.w - p.w) > 0.4 ||
        Math.abs(d.a - p.a) > 0.01 ||
        p.via
      )
        moving = true;
      else Object.assign(p, { x: to.x, y: to.y, w: to.w, h: to.h, a: to.a });
    }
    for (const id of cell.pos.keys()) if (!tg.has(id)) cell.pos.delete(id);
    drawBox(g, t, f, G, cell.pos);
    for (const [id, to] of tg) {
      const p = cell.pos.get(id) as Bar;
      g.save();
      g.translate(p.x, p.y);
      if (p.a) g.rotate(p.a);
      g.fillStyle = to.hl === 'w' ? C.ch1 : to.hl === 'r' ? C.ch2 : C.scr;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
  });
  return moving;
}
