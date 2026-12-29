/** 「しくみ」の図に描く道と車の線。曲がり具合を積分して求めるので、線の向きとハンドルの向きが食い違わない（DOM に依存しない） */

export type XY = readonly [number, number];
/** 線の上の点。a は進む向き [rad]（図の右が 0、右へ曲がると増える） */
export interface Spot {
  p: XY;
  a: number;
}
export interface Way {
  at: (s: number) => Spot;
  pts: (from: number, to: number) => XY[];
}
/** start から angle の向きに進み、曲率 k(s) で曲がる線。長さは図の px */
export function way(start: XY, angle: number, len: number, k: (s: number) => number): Way {
  const spots: Spot[] = [];
  let [x, y] = start,
    a = angle;
  for (let s = 0; s <= len; s++) {
    spots.push({ p: [x, y], a });
    const turn = k(s + 0.5);
    x += Math.cos(a + turn / 2);
    y += Math.sin(a + turn / 2);
    a += turn;
  }
  return {
    at: (s) => spots[Math.max(0, Math.min(len, Math.round(s)))],
    pts: (from, to) => spots.slice(Math.max(0, from), to + 1).map((q) => q.p),
  };
}

/** 03 の図: カーブの入口・ハンドルを切り終えるまでに進む長さ・線の長さ */
export const LATE = { turn: 58, ramp: 38, len: 200 } as const;
/** 道の曲率と、切り終えたハンドルの曲率。外へずれた分を戻すので、道よりきつく切る */
const ROAD = 1 / 80,
  FULL = 1.35 * ROAD;
/** 切ったハンドルの割合 0〜1。入口で切り始め、右へ増えるだけで戻さない */
export const steer = (s: number): number => {
  const t = Math.max(0, Math.min(1, (s - LATE.turn) / LATE.ramp));
  return t * t * (3 - 2 * t);
};
const from: XY = [-4, 30];
export const lateRoad = way(from, 0, LATE.len, (s) => (s < LATE.turn ? 0 : ROAD));
export const lateCar = way(from, 0, LATE.len, (s) => FULL * steer(s));
