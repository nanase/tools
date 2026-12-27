/**
 * 周期表の形: W×H の盤の上に、一辺 c の正方形の欄を置く。pos は欄の左上の座標を返し、その形に無い元素は null。
 * 形の名前と元にした資料は design/pages/periodic-table.md と Theory.astro にある
 */
import type { AnyElem } from './data';
import { REAL } from './elements';

/** 盤の大きさと、欄の基準の一辺（長周期型の欄） */
export const W = 1100,
  H = 580,
  BASE = 58;

export type LayoutKey = 'std' | 'long' | 'ext' | 'janet' | 'short' | 'pyr' | 'spiral' | 'tell';
export const LAYOUT_ORDER: readonly LayoutKey[] = ['std', 'long', 'ext', 'janet', 'short', 'pyr', 'spiral', 'tell'];
export const LAYOUT_NAME: Readonly<Record<LayoutKey, string>> = {
  std: '長周期型（18 列）',
  long: 'Long form（32 列）',
  ext: '拡張周期表',
  janet: 'Left-Step（Janet）',
  short: '短周期型',
  pyr: 'ピラミッド型',
  spiral: 'スパイラル周期表',
  tell: '地のらせん（vis tellurique）',
};

export interface Layout {
  /** 欄の一辺 */
  c: number;
  pos(e: AnyElem): [number, number] | null;
}

/* ---------- ベンフィーの渦巻き: 1 周で 1 周期。φ は真上から時計回りの角度（度） ---------- */
export const BF = {
  cx: 452,
  cy: 290,
  r0: 36,
  dr: 34,
  kx: 1.2,
  c: 26,
  s: 28.6,
  step: 1.15,
  ang: { 1: 0, 2: 28, 13: 150, 14: 186, 15: 222, 16: 258, 17: 294, 18: 330 } as Readonly<Record<number, number>>,
  f: { phi: 70, n: 7 },
  d: { phi: 112, n: 5 },
};
export const bfR = (p: number, phi: number): number => BF.r0 + BF.dr * (p - 1) + (BF.dr * phi) / 360;
/** 中心からの距離 r、角度 phi の向きに進み、直角に off ずらした点 */
export function bfXY(phi: number, r: number, off = 0): [number, number] {
  const a = (phi * Math.PI) / 180,
    ux = Math.sin(a),
    uy = -Math.cos(a),
    vx = Math.cos(a),
    vy = Math.sin(a);
  return [BF.cx + BF.kx * (ux * r + vx * off), BF.cy + uy * r + vy * off];
}
function bfCenter(e: AnyElem): [number, number] {
  if (e.z === 1) return [BF.cx, BF.cy];
  if (e.b === 's' || e.b === 'p' || e.z === 2) {
    const phi = BF.ang[e.g ?? 1];
    return bfXY(phi, bfR(e.p, phi));
  }
  /* 半島: 外へ出る脚と戻る脚。周期が一つ外になるごとに脚の間を広げ、内側の半島を囲む */
  const fb = e.b === 'f',
    P = fb ? BF.f : BF.d,
    k = fb ? (e.fi ?? 0) : (e.g ?? 3) - 3,
    depth = fb ? e.p - 6 : e.p - 4;
  const n = P.n,
    off = (0.6 + BF.step * depth) * BF.c,
    base = bfR(e.p, P.phi) + 0.55 * BF.s;
  if (k < n) return bfXY(P.phi, base + k * BF.s, -off);
  return bfXY(P.phi, base + (2 * n - 1 - k) * BF.s, off);
}

/* ---------- ド・シャンクルトワの地のらせん: 円筒の周を原子量 16 とし、切り開いて平らにした形 ---------- */
export const TS = { x0: 30, y0: 38, ux: 64, rowH: 27, c: 26, minGap: 0.45 };
/** 原子量（重なりを避けて右へずらした後） */
export const tsA: Readonly<Record<number, number>> = (() => {
  const a: Record<number, number> = {},
    arr = REAL.map((e) => ({ z: e.z, a: e.wn })).sort((p, q) => p.a - q.a || p.z - q.z);
  let prev = -1;
  for (const o of arr) {
    const v = Math.max(o.a, prev + TS.minGap);
    a[o.z] = v;
    prev = v;
  }
  return a;
})();
const tsCenter = (z: number): [number, number] => [TS.x0 + (tsA[z] % 16) * TS.ux, TS.y0 + (tsA[z] / 16) * TS.rowH];

/* ---------- メンデレーエフの短周期型: 0 族と 8 族を含む 9 列。I〜VII 族は A（左寄せ）と B（右寄せ） ---------- */
export const SH = { c: 36, x0: 262, y0: 52, colW: 58, gap: 4, pitch: 38 };
/** 列の左端（roman は I〜VII が 1〜7、VIII が 8、0 族が 9） */
export function shCol(roman: number): number {
  if (roman <= 7) return SH.x0 + (roman - 1) * (SH.colW + SH.gap);
  if (roman === 8) return SH.x0 + 7 * (SH.colW + SH.gap);
  return SH.x0 + 7 * (SH.colW + SH.gap) + 3 * (SH.c + 3) + 12;
}
export function shPos(e: AnyElem): [number, number] {
  const c = SH.c,
    pt = SH.pitch;
  let g = e.g ?? 0;
  if (e.b === 'f' && (e.fi ?? 0) > 0) return [SH.x0 + ((e.fi ?? 0) - 1) * (c + 2), SH.y0 + 11.3 * pt + (e.p - 6) * pt]; // Ce〜Yb・Th〜No
  if (g === 3 && e.p >= 6) return [SH.x0 + 13 * (c + 2), SH.y0 + 11.3 * pt + (e.p - 6) * pt]; // Lu・Lr
  if (e.b === 'f') g = 3; // La・Ac は III 族
  const series = e.p <= 3 ? e.p : 2 * e.p - 4 + (g <= 10 ? 0 : 1);
  let roman: number,
    sub: 'A' | 'B' | '' = '';
  if (e.z === 1) {
    roman = 1;
    sub = 'A';
  } else if (g === 18) roman = 0;
  else if (g <= 2) {
    roman = g;
    sub = 'A';
  } else if (g <= 7) {
    roman = g;
    sub = 'B';
  } else if (g <= 10) roman = 8;
  else if (g <= 12) {
    roman = g - 10;
    sub = 'B';
  } else {
    roman = g - 10;
    sub = 'A';
  }
  const y = SH.y0 + (series - 1) * pt;
  if (roman === 0) return [shCol(9), y];
  if (roman === 8) return [shCol(8) + (g - 8) * (c + 3), y];
  return [shCol(roman) + (sub === 'A' ? 0 : SH.colW - c), y];
}

/* ---------- トムセン・ボーアのピラミッド型: 周期ごとの行を中央にそろえ、同じ族を線で結ぶ ---------- */
export const PY = { c: 31, y0: 44, pitch: 76 };
export const PERIOD_LEN = [2, 8, 8, 18, 18, 32, 32];
function pyPos(e: AnyElem): [number, number] {
  const n = PERIOD_LEN[e.p - 1],
    x0 = (W - n * PY.c) / 2;
  return [x0 + e.idx * PY.c, PY.y0 + (e.p - 1) * PY.pitch];
}

/* ---------- 長周期型と拡張周期表: 2 族と 3 族のあいだに幅 SL の欄（f ブロックが入る位置の目印）を空ける ---------- */
export const SL = 30;
export const STD = { c: 58, x0: (W - 18 * 58 - SL) / 2, y0: 24 },
  EXT = { c: 42, x0: (W - 20 * 42 - SL) / 2, y0: 20 };
/** 族 g の列の左端 */
export const colX = (L: { c: number; x0: number }, g: number): number => L.x0 + (g - 1) * L.c + (g >= 3 ? SL : 0);
/** Long form と Left-Step の欄の一辺と左上 */
export const LONG = { c: 34, x0: (W - 32 * 34) / 2, y0: Math.round((H - 7 * 34) / 2) + 16 },
  JANET = { c: 34, x0: (W - 32 * 34) / 2, y0: Math.round((H - 8 * 34) / 2) + 16 };

export const LAYOUTS: Readonly<Record<LayoutKey, Layout>> = {
  std: {
    c: STD.c,
    pos(e) {
      const { c, x0, y0 } = STD;
      if (e.ghost) return null;
      if (e.b === 'f') return [x0 + 2 * c + SL + (e.fi ?? 0) * c, y0 + (7.35 + (e.p - 6)) * c];
      return [colX(STD, e.g ?? 1), y0 + (e.p - 1) * c];
    },
  },
  long: {
    c: LONG.c,
    pos(e) {
      const { c, x0, y0 } = LONG;
      if (e.ghost) return null;
      const g = e.g ?? 0;
      const col = e.b === 'f' ? 2 + (e.fi ?? 0) : g <= 2 ? g - 1 : g <= 12 ? 16 + g - 3 : 26 + g - 13;
      return [x0 + col * c, y0 + (e.p - 1) * c];
    },
  },
  ext: {
    c: EXT.c,
    pos(e) {
      const { c, x0, y0 } = EXT;
      if (e.b === 'g') return [x0 + 2 * c + SL + (e.gi ?? 0) * c, y0 + 11.55 * c];
      if (e.b === 'f') return [x0 + 2 * c + SL + (e.fi ?? 0) * c, y0 + (8.3 + (e.p - 6)) * c];
      return [colX(EXT, e.g ?? 1), y0 + (e.p - 1) * c];
    },
  },
  janet: {
    c: JANET.c,
    pos(e) {
      const { c, x0, y0 } = JANET;
      if (e.ghost && e.z > 120) return null;
      const g = e.g ?? 0;
      let col: number, row: number;
      if (e.z === 2) {
        col = 31;
        row = 1;
      } else if (e.b === 's') {
        col = 30 + g - 1;
        row = e.p;
      } else if (e.b === 'f') {
        col = e.fi ?? 0;
        row = e.p + 1;
      } else if (e.b === 'd') {
        col = 14 + g - 3;
        row = e.p + 1;
      } else {
        col = 24 + g - 13;
        row = e.p + 1;
      }
      return [x0 + col * c, y0 + (row - 1) * c];
    },
  },
  short: { c: SH.c, pos: (e) => (e.ghost ? null : shPos(e)) },
  pyr: { c: PY.c, pos: (e) => (e.ghost ? null : pyPos(e)) },
  spiral: {
    c: BF.c,
    pos(e) {
      if (e.ghost) return null;
      const [x, y] = bfCenter(e);
      return [x - BF.c / 2, y - BF.c / 2];
    },
  },
  tell: {
    c: TS.c,
    pos(e) {
      if (e.ghost) return null;
      const [x, y] = tsCenter(e.z);
      return [x - TS.c / 2, y - TS.c / 2];
    },
  },
};

/** 欄の中心 */
export function center(k: LayoutKey, e: AnyElem): [number, number] {
  const L = LAYOUTS[k],
    p = L.pos(e) ?? [0, 0];
  return [p[0] + L.c / 2, p[1] + L.c / 2];
}
