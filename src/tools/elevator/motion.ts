/** 箱の動きにかかる時間と、朝の混雑の往復時間の式 */

/** 階の高さ [m]・加速度 [m/s²]・動き出しの遅れ（扉が閉まってから動くまでと、加速のなめらかさの分）[s] */
export const RISE = 4;
export const ACC = 1;
export const DELAY = 1.3;
/** 扉が開く・閉まる時間、最後の人が乗り降りしてから閉め始めるまで、1 人の乗り降り [s] */
export const OPEN = 1.8;
export const CLOSE = 2.9;
export const DWELL = 2;
export const MOVE = 1;
/** 1 回止まる時間（乗り降りを除く） */
export const STOP = OPEN + CLOSE + DWELL;

export interface Building {
  /** 1 階より上の階の数 */
  floors: number;
  cars: number;
  /** 1 台に乗れる人数 */
  room: number;
  /** 速さ [m/s] */
  speed: number;
}

/** 距離 d 階を、止まった所から止まる所まで動く時間 [s] */
export function flight(d: number, speed: number): number {
  const m = d * RISE;
  if (m <= 0) return 0;
  return DELAY + (m >= (speed * speed) / ACC ? m / speed + speed / ACC : 2 * Math.sqrt(m / ACC));
}
/** 走っている箱が、速さ v0 [m/s] から距離 d 階を進んで止まる時間 */
export function flightFrom(d: number, speed: number, v0: number): number {
  if (v0 < 0.01) return flight(d, speed);
  const m = d * RISE,
    top = Math.min(speed, Math.sqrt(ACC * m + (v0 * v0) / 2)),
    up = (top * top - v0 * v0) / 2 / ACC,
    down = (top * top) / 2 / ACC;
  return (top - v0) / ACC + top / ACC + Math.max(0, m - up - down) / top;
}

/** 朝の混雑の 1 周の時間 [s]（Barney・dos Santos の式）。n 階のうち上から m 階だけに止まる箱は skip = n − m */
export function roundTrip(
  b: { floors: number; speed: number },
  p: number,
  skip = 0,
): { rtt: number; h: number; s: number } {
  const n = b.floors - skip;
  let h = n;
  for (let j = 1; j < n; j++) h -= (j / n) ** p;
  const s = n * (1 - (1 - 1 / n) ** p),
    tv = RISE / b.speed,
    ts = flight(1, b.speed) - tv + STOP;
  return { rtt: 2 * (h + skip) * tv + (s + 1) * ts + 2 * p * MOVE, h: h + skip, s };
}
/** 5 分間に運べる人数。1 周ごとに p 人ずつ乗るとき */
export const capacity = (b: Building, p: number): number => (300 * p * b.cars) / roundTrip(b, p).rtt;
/** 低い階を受け持つ箱の数 */
export const lowCars = (cars: number): number => Math.floor(cars / 2) || 1;
/** 高い階と低い階の境（低い階の担当の、いちばん上の階）。両方の余裕が同じになる所 */
export function splitAt(b: Building): number {
  const low = lowCars(b.cars),
    high = Math.max(1, b.cars - low);
  let best = Math.floor(b.floors / 2),
    gap = Infinity;
  for (let k = 1; k < b.floors; k++) {
    const p = b.room * 0.8,
      l = (roundTrip({ floors: k, speed: b.speed }, p).rtt * k) / low,
      u = (roundTrip(b, p, k).rtt * (b.floors - k)) / high,
      m = Math.max(l, u);
    if (m < gap) {
      gap = m;
      best = k;
    }
  }
  return best;
}
