/**
 * 電波の届き方。距離と壁で弱まる強さ [dBm] から、聞こえる相手・送る速さ・ぶつかる条件を決める。値の出どころは SOURCES.md
 */
import type { World } from './mac';

export interface Wall {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 通り抜けるときの弱まり [dB] */
  db: number;
}
export interface Pos {
  x: number;
  y: number;
}
/** 送信の強さ [dBm] */
export const TX = 15;
/** 1 m 離れた所での弱まり [dB]（2.44 GHz、20 log10 f − 28）と、距離が 10 倍になるごとの弱まり [dB] */
const LOSS_1M = 39.7,
  LOSS_DEC = 28;
/** これより弱い電波には気付かない（同じチャンネル） */
export const HEAR = -82;
/** 重なるだけのチャンネルでは、これより強くないと気付かない */
export const HEAR_ANY = -62;
/** 雑音と、受信機の余裕を足した強さ */
const NOISE = -88;
/** 速さ [Mbps] と、受けるのに要る強さ [dBm] */
export const RATES: readonly (readonly [number, number])[] = [
  [54, -65],
  [48, -66],
  [36, -70],
  [24, -74],
  [18, -77],
  [12, -79],
  [9, -81],
  [6, -82],
];
export const rateOf = (dbm: number): number => RATES.find(([, s]) => dbm >= s)?.[0] ?? 0;
const need = (rate: number): number => (RATES.find(([r]) => r === rate)?.[1] ?? 0) - NOISE;

/** 線分 a–b が壁を通り抜けるか */
const cross = (a: Pos, b: Pos, w: Wall): boolean => {
  const d = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number =>
    (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return (
    d(a.x, a.y, b.x, b.y, w.x0, w.y0) * d(a.x, a.y, b.x, b.y, w.x1, w.y1) < 0 &&
    d(w.x0, w.y0, w.x1, w.y1, a.x, a.y) * d(w.x0, w.y0, w.x1, w.y1, b.x, b.y) < 0
  );
};
/** a から出した電波を b で受けた強さ [dBm] */
export const rss = (a: Pos, b: Pos, walls: readonly Wall[]): number =>
  TX -
  LOSS_1M -
  LOSS_DEC * Math.log10(Math.max(0.5, Math.hypot(a.x - b.x, a.y - b.y))) -
  walls.reduce((s, w) => s + (cross(a, b, w) ? w.db : 0), 0);

/** 送信の電波の広がり方（20 MHz の OFDM のマスク）。中心からのずれ [MHz] → [dB] */
const MASK: readonly (readonly [number, number])[] = [
  [0, 0],
  [9, 0],
  [11, -20],
  [20, -28],
  [30, -40],
  [60, -40],
];
export function mask(f: number): number {
  const x = Math.abs(f);
  for (let i = 1; i < MASK.length; i++) {
    const [f0, d0] = MASK[i - 1],
      [f1, d1] = MASK[i];
    if (x <= f1) return d0 + ((d1 - d0) * (x - f0)) / (f1 - f0);
  }
  return -40;
}
/** チャンネルが n 番ずれた電波が、受ける側の幅に入り込む強さ [dB] */
export function leak(n: number): number {
  if (!n) return 0;
  let a = 0,
    b = 0;
  for (let f = -8.3; f <= 8.3; f += 0.1) {
    a += 10 ** (mask(f - 5 * Math.abs(n)) / 10);
    b += 10 ** (mask(f) / 10);
  }
  return 10 * Math.log10(a / b);
}

export interface Node extends Pos {
  /** つながる親機の番号 */
  ap: number;
}
export interface Ap extends Pos {
  /** チャンネルの番号 */
  ch: number;
}
/** 端末と親機の場所から、計算の条件を作る。dbm は、親機から見た端末の電波の強さ */
export function world(sta: readonly Node[], aps: readonly Ap[], walls: readonly Wall[]): World & { dbm: number[] } {
  const L = Array.from({ length: 14 }, (_, n) => leak(n)),
    gap = (a: number, b: number): number => Math.abs(aps[a].ch - aps[b].ch),
    audible = (d: number, p: number): boolean => (d ? p + L[d] >= HEAR_ANY : p >= HEAR),
    dbm = sta.map((s) => rss(s, aps[s.ap], walls)),
    at = aps.map((a) => sta.map((s) => rss(s, a, walls)));
  /* 重なるだけのチャンネルに強い相手がいれば、雑音の中でも読める速さまで落とす */
  const rate = dbm.map((p, i) => {
    const mine = sta[i].ap,
      noise = Math.max(NOISE, ...sta.map((o, j) => (gap(mine, o.ap) ? at[mine][j] + L[gap(mine, o.ap)] : NOISE))),
      full = rateOf(p);
    return full && Math.min(full, RATES.find(([r]) => p - noise >= need(r))?.[0] ?? 6);
  });
  return {
    dbm,
    rate,
    ap: sta.map((s) => s.ap),
    hear: sta.map((s) => sta.map((o) => audible(gap(s.ap, o.ap), rss(s, o, walls)))),
    hearAp: sta.map((s) => aps.map((a, k) => audible(gap(s.ap, k), rss(s, a, walls)))),
    hit: aps.map((_, a) =>
      sta.map((o, j) => (from: number) => {
        const d = gap(a, o.ap),
          p = at[a][j] + L[d];
        /* 同じチャンネルは、聞こえる強さで重なれば壊れる。ずれたチャンネルは、雑音として強すぎれば壊れる */
        return d ? at[a][from] - p < need(rate[from]) : p >= HEAR;
      }),
    ),
  };
}
/** 電波が届く範囲の形。a から 3° ごとに、弱まって HEAR を切る所までの点 */
export function reach(a: Pos, walls: readonly Wall[]): Pos[] {
  return Array.from({ length: 120 }, (_, i) => {
    const c = Math.cos((i * Math.PI) / 60),
      s = Math.sin((i * Math.PI) / 60),
      on = (r: number): Pos => ({ x: a.x + c * r, y: a.y + s * r });
    /* 遠いほど弱いので、境目を二分して探す */
    let lo = 0.3,
      hi = 60;
    for (let k = 0; k < 12; k++) {
      const m = (lo + hi) / 2;
      if (rss(a, on(m), walls) >= HEAR) lo = m;
      else hi = m;
    }
    return on(lo);
  });
}
