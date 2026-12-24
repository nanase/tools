/** 音が出ているかを確かめる小さなオシロスコープの線（DOM に依存しない）。チューナーとリコーダーが使う */
import { findTrig } from '@lib/audio-input/trigger';

/** トリガを探し、縦の倍率を決める範囲 [s]。横軸の全体に、最も低い音（26 Hz）の 1 周期を足しても余る長さ */
const LOOK = 0.08;
/** 縦の倍率の上限を決める振幅。これより小さい音は拡大せず、無音の雑音を大きく見せない */
const FLOOR = 0.01;

/**
 * 波形の線（viewBox は幅 w・高さ 100、横軸の全体が span [s]）。x の末尾から、0 を上向きに横切る最も新しい点を
 * 左端にして描く。横切る点がなければ末尾をそのまま描く。音の有無を見るための表示なので、縦は振れ幅に合わせて拡大する
 */
export function oscTrace(x: Float32Array | Float64Array, fs: number, span = 0.01, w = 100): string {
  const v = x.subarray(-Math.round(LOOK * fs)),
    n = Math.round(span * fs),
    end = v.length - n - 1;
  let pk = 0;
  for (const q of v) pk = Math.max(pk, Math.abs(q));
  const t = findTrig(v, 0, 'up', 0.3 * pk, 0, end),
    c = t < 0 ? end : t,
    k = 42 / Math.max(pk, FLOOR),
    i0 = Math.floor(c);
  let d = '';
  for (let i = i0; i <= i0 + n + 1; i++)
    d += `${d ? 'L' : 'M'}${((w * (i - c)) / n).toFixed(2)} ${(50 - k * v[Math.min(i, v.length - 1)]).toFixed(1)}`;
  return d;
}
