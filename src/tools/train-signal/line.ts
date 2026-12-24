/** 列車の性能と信号。位置は線路の上の m、速さは m/s */
export const kmh = (v: number): number => v / 3.6;
/** 列車の長さ・加速度・減速度・最高の速さ */
export const TRAIN = 200;
export const ACC = kmh(3.3);
export const DEC = kmh(2.5);
export const VMAX = kmh(80);
/** 信号の手前に残す距離・ブレーキを掛け始めるまでの空走 [s] */
export const MARGIN = 50;
export const IDLE = 3;
/** 前の列車が区間を出てから、後ろの運転士が動かすまで（信号の切り替え 1 秒 + 確認 3 秒） */
export const LAG = 4;
export const SIGNAL_LAG = 1;
/** 運転士が信号を読める距離 */
export const SIGHT = 600;
/** 渡り線と待避線に入る速さ */
export const TURNOUT = kmh(45);

/** 駅の停止位置。西浜行きの前頭で、東山行きは最後尾がここに来る */
export const STOPS = [800, 2150, 3000, 4300] as const;
export const STATIONS = ['東山', '川原', '中町', '西浜'] as const;
export const LENGTH = 5000;

export type Aspect = 0 | 1 | 2 | 3 | 4;
export const LIMIT: readonly number[] = [0, kmh(25), kmh(45), kmh(65), VMAX];
export const brake = (v: number, u = 0): number => Math.max(0, v * v - u * u) / (2 * DEC);

/** 信号の位置の並びから、「j 番目の区間に入れないとき、信号 s が何を示すか」を表にする。shown[j][j - s] */
export function chain(at: readonly number[]): Aspect[][] {
  return at.map((_, j) => {
    const out: Aspect[] = [0];
    for (let s = j - 1; s >= 0; s--) {
      const len = at[s + 1] - at[s],
        next = LIMIT[out[out.length - 1]];
      let a: Aspect = 0;
      /* 停止の手前は注意か警戒、警戒の手前は減速まで（技術基準の解釈基準 第 103 条関係の、減速・注意の意味） */
      for (let k = [2, 3, 4, 4, 4][out[out.length - 1]]; k > 0; k--)
        if (LIMIT[k] * IDLE + brake(LIMIT[k], next) + (next ? 0 : MARGIN) <= len) {
          a = k as Aspect;
          break;
        }
      out.push(a);
      if (a === 4) break;
    }
    return out;
  });
}
