/**
 * 4 気筒のエンジンの音の表。エンジンのページの 1 気筒のモデルを乗用車の寸法で回し、点火の順にずらして 4 つ重ねる。
 * 回転数ごとに 16 周期分を作り、終わりと始まりをつないで繰り返す。寸法は 1.5 L ほどの乗用車を想定した仮の値
 */
import { EngineSim } from '@lib/acoustics/engine/engine';
import { type EngineSpec, JA65 } from '@lib/acoustics/engine/spec';

const CAR: EngineSpec = {
  ...JA65,
  id: 'car',
  bore: 0.0745,
  stroke: 0.0857,
  rod: 0.14,
  cr: 10.5,
  inValve: { d: 0.04, lift: 0.0085, open: -15, dur: 250, shape: 2 },
  exValve: { d: 0.034, lift: 0.008, open: 480, dur: 250, shape: 2 },
  throttleD: 0.03,
  intake: [{ len: 0.35, d: 0.036, heat: 0 }],
  exhaust: [
    { len: 0.6, d: 0.036, heat: 0.8 },
    { len: 0.12, d: 0.08, heat: 0.75, resist: 1e5 },
    { len: 1.6, d: 0.045, heat: 0.6 },
    { len: 0.4, d: 0.12, heat: 0.5 },
    { len: 0.35, d: 0.036, heat: 0.45 },
  ],
  tone: undefined,
  J: 0.05,
  mRec: 0.5,
  idle: 800,
  cut: 6500,
};
/** 表を作る回転数 [rpm] と、1 つの表の周期の数（1 周期は 2 回転） */
export const NODES = [750, 1050, 1470, 2060, 2880, 4030] as const;
export const CYCLES = 16;
/** 気筒ごとの大きさの差と、同じ波形に聞こえないようにずらす周期 */
const CYLINDERS = [
  [1, 0],
  [0.9, 5],
  [1.08, 11],
  [0.96, 7],
] as const;
/** 回転が落ち着くまで捨てる周期 */
const WARM = 10;

export interface Bank {
  fs: number;
  /** アクセルを踏んでいるとき・放しているときの表 */
  on: Float32Array[];
  off: Float32Array[];
  /** 1 周期のサンプルの数 */
  span: number[];
}
/** 1 周期のサンプルの数。4 気筒で割り切れるようにする */
const spanOf = (rpm: number, fs: number): number => 4 * Math.round((fs * 30) / rpm);
export const bank = (fs: number, on: Float32Array[], off: Float32Array[]): Bank => ({
  fs,
  on,
  off,
  span: NODES.map((rpm) => spanOf(rpm, fs)),
});

/** 1 気筒の音を、1 周期が m 個のサンプルになるように取り直す */
function oneCylinder(rpm: number, power: boolean, fs: number, m: number): Float32Array {
  const e = new EngineSim(CAR, fs, rpm),
    cycle = 120 / rpm,
    raw = new Float32Array(Math.ceil((WARM + CYCLES + 1.2) * cycle * fs)),
    out = new Float32Array((CYCLES + 1) * m);
  e.mode = 'hold';
  e.throttle = power ? 0.09 + (0.07 * (rpm - 750)) / 3280 : 0;
  e.mix = { ex: 1, in: 0.5, mech: 0.12 };
  for (let i = 0; i < raw.length; i++) raw[i] = e.step();
  for (let i = 0; i < out.length; i++) {
    const p = (WARM + i / m) * cycle * fs,
      a = Math.floor(p);
    out[i] = raw[a] + (raw[a + 1] - raw[a]) * (p - a);
  }
  return out;
}
/** 回転数 rpm の表を作る。power はアクセルを踏んでいるか */
export function render(rpm: number, power: boolean, fs: number): Float32Array {
  const m = spanOf(rpm, fs),
    len = CYCLES * m,
    one = oneCylinder(rpm, power, fs, m),
    out = new Float32Array(len);
  /* 余分の 1 周期を先頭へ重ね、継ぎ目をなくす */
  for (let i = 0; i < m; i++) one[i] = one[i] * (i / m) + one[len + i] * (1 - i / m);
  CYLINDERS.forEach(([amp, late], k) => {
    const shift = (k * m) / 4 + late * m;
    for (let i = 0; i < len; i++) out[i] += amp * one[(i - shift + len * 2) % len];
  });
  return level(out, (power ? 1 : 0.62) * (rpm / 1900) ** 0.55, fs);
}
/** 低い音ばかりが残らないよう、高いほど大きくする 1 次のフィルタ（500 Hz）を掛け、実効値を rms にそろえる */
function level(x: Float32Array, rms: number, fs: number): Float32Array {
  const dc = x.reduce((a, v) => a + v, 0) / x.length,
    c = Math.exp((-2 * Math.PI * 500) / fs),
    out = new Float32Array(x.length);
  let px = 0,
    y = 0,
    sum = 0;
  /* 1 周目はフィルタを落ち着かせるだけで、2 周目を使う */
  for (let turn = 0; turn < 2; turn++)
    for (let i = 0; i < x.length; i++) {
      y = c * (y + x[i] - dc - px);
      px = x[i] - dc;
      out[i] = y;
      if (turn) sum += y * y;
    }
  const gain = rms / Math.sqrt(sum / x.length);
  return out.map((v) => v * gain);
}
