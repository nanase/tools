/** 「音の位置」のグラフ: 録れる声の周波数ごとの大きさ。近いほど低音が強くなる */
import { plotHz, SOUND } from './mic-plots';
import { gainAt, type Pattern } from './pickup';

/** r は口からの距離 [m]、cos は正面となす角の余弦。hz は正弦波の周波数で、ほかの音なら null */
export function drawNear(
  cv: HTMLCanvasElement,
  sans: string,
  pat: Pattern,
  r: number,
  cos: number,
  hz: number | null,
): void {
  plotHz(
    cv,
    sans,
    {
      hz: [50, 20000],
      db: [-20, 25],
      left: 34,
      xs: [
        [100, '100 Hz'],
        [1000, '1k'],
        [10000, '10k'],
      ],
      ys: [
        [20, '+20'],
        [0, '0 dB'],
        [-20, '−20'],
      ],
    },
    ({ line, dot }) => {
      line((f) => gainAt(pat, r, cos, f), SOUND, 2.4);
      if (hz !== null) dot(hz, gainAt(pat, r, cos, hz));
    },
  );
}
