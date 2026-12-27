/** 水滴と泡。1 滴ごとの違いは、種を決めた乱数で付ける */
export interface Bubble {
  /** 水面に触れてから泡が離れるまで [s] */
  at: number;
  /** 半径 [m] */
  r: number;
  /** 周波数 [Hz] */
  f: number;
  /** 強さ */
  a: number;
}
export interface Drop {
  /** 次の滴が離れるまでの間 [s] に掛ける割合 */
  gap: number;
  bubbles: Bubble[];
}
/** 図に描くしずくの数の上限。水を流した直後の短い間隔では、深いかめの中に 10 滴ほど並ぶ */
export const BEADS = 12;
/** 重力加速度 [m/s²] */
export const G = 9.81;
/** 泡の周波数 [Hz]（ミナールトの式。水面の近くの、大気圧の水の中） */
export const minnaert = (r: number): number => Math.sqrt((3 * 1.4 * 101325) / 1000) / (2 * Math.PI * r);
/** 泡の音の弱まる速さ [1/s]（van den Doel 2005 のまとめた式） */
export const bubbleDecay = (r: number): number => 0.13 / r + 0.0072 * r ** -1.5;
/** 落ちる高さから決まる泡の半径 [m]。実験の 3 点（140・280・400 mm で 1.4・1.7・2.0 mm）を通る */
export function bubbleRadius(fall: number): number {
  const h = Math.min(0.75, Math.max(0.05, fall));
  return (
    1e-3 *
    (h < 0.28
      ? 1.4 + ((h - 0.14) / 0.14) * 0.3
      : 1.7 + ((h - 0.28) / 0.12) * 0.3 * Math.exp(-Math.max(0, h - 0.4) * 1.6))
  );
}
/** 高さ h [m] を落ちるのにかかる時間 [s] */
export const fallTime = (h: number): number => Math.sqrt((2 * h) / G);

/** 平均 0・ばらつき 1 の乱数 */
const norm = (q: () => number): number => Math.sqrt(-2 * Math.log(1 - q())) * Math.cos(2 * Math.PI * q());
const bub = (at: number, r: number, a: number): Bubble => ({ at, r, f: minnaert(r), a: (a * r) / 1.7e-3 });
/** q は [0, 1) の乱数、fall は落ちる高さ [m] */
export function makeDrop(q: () => number, fall: number): Drop {
  const r = bubbleRadius(fall),
    out: Bubble[] = [],
    /* 1 つ目の泡は、同じ条件ならほぼ同じ大きさになる。ときどき泡のできない滴もある */
    first = q() < 0.9;
  if (first)
    out.push(
      bub(
        (0.022 + 0.0012 * norm(q)) * Math.max(0.8, (fall / 0.12) ** 0.125),
        r * Math.exp(0.07 * norm(q)),
        0.75 + 0.35 * q(),
      ),
    );
  /* 2 つ目からの泡は、水柱のちぎれ方しだいで大きさがまちまちになる */
  let t = 0.05 + 0.03 * q();
  const more = first ? (q() < 0.62 ? 1 : 0) + (q() < 0.22 ? 1 : 0) : 1;
  for (let i = 0; i < more; i++) {
    out.push(bub(t, r * Math.exp(-0.18 + 0.36 * norm(q)), 0.25 + 0.65 * q()));
    t += 0.03 + 0.07 * q();
  }
  for (const b of out) b.at = Math.max(0.012, b.at);
  return { gap: Math.exp(0.11 * norm(q)) * (q() < 0.12 ? 0.62 : 1), bubbles: out };
}
