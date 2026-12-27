/**
 * 部屋の残響（reverb.ts）を、畳み込みに使うインパルス応答にしたもの。AudioWorklet で音を作らないページで使う。
 * 直接音は含まず、残響音の大きさは 1 にそろえる（聴く位置が変わっても作り直さず、音量で合わせられるように）
 */
import { Reverb, type ReverbSpec } from './reverb';

/** 一度に進めるサンプルの数。1 回が数ミリ秒で終わる */
const CHUNK = 4096;
/** 応答の長さの上限 [s] */
const LONGEST = 6;

type Mono = Float32Array<ArrayBuffer>;

/** 同じ応答になる部屋か */
export const tailKey = (s: ReverbSpec): string => (s.off ? 'off' : [s.t60, s.t60Hi, s.pre, s.mfpT].join());

/** 応答（左右）を少しずつ作る。画面を止めないように、呼ぶ側で next() の間を空ける */
export function* roomTail(fs: number, spec: ReverbSpec): Generator<void, [Mono, Mono]> {
  const n = Math.round(Math.min(LONGEST, spec.t60 + spec.pre + 0.05) * fs),
    L = new Float32Array(n),
    R = new Float32Array(n),
    rv = new Reverb(fs);
  rv.set({ ...spec, wet: 1, norm: 1 });
  L[0] = R[0] = 1;
  for (let i = 0; i < n; i += CHUNK) {
    rv.process(L, R, i, Math.min(CHUNK, n - i));
    /* 直接音。残響音は、初期反射までの時間だけ後から始まる */
    if (!i) L[0] = R[0] = 0;
    yield;
  }
  return [L, R];
}
