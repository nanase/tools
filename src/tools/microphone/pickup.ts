/** マイクに入る音の計算: 1 次の指向性・近接効果・部屋の響き */
import { ampDb } from '@lib/num/db';

export type PatId = 'omni' | 'card' | 'eight';
/** 感度 a + b cosθ の a と b。θ は正面となす角 */
export type Pattern = readonly [a: number, b: number];
export const PATS: Record<PatId, Pattern> = { omni: [1, 0], card: [0.5, 0.5], eight: [0, 1] };
export const PAT = [
  ['omni', '無指向性'],
  ['card', '単一指向性'],
  ['eight', '双指向性'],
] as const;

/** 音速 [m/s] */
const C = 343;
/** 部屋の容積 [m³] と残響時間 [s] */
export const ROOM = { v: 60, t: 0.25 };
/** 無指向性のマイクで、直接届く音と響きの大きさが等しくなる距離 [m] */
export const reach = 0.057 * Math.sqrt(ROOM.v / ROOM.t);
/** 近接効果で低音が際限なく上がらないようにする、下限の角周波数 [rad/s] */
export const W0 = 2 * Math.PI * 35;
/** 口や振動板には大きさがあるので、音の中心をこれだけ奥に置く [m] */
const DEEP = 0.015;

/** 音源の位置: マイクからの距離 r [m] と、正面となす角の余弦 */
export interface Place {
  r: number;
  cos: number;
}
/** 音源 1 つの、3 つの通り道の倍率。near は、角周波数 W0 の 1 次の低域通過を通した音に掛ける */
export interface Path {
  direct: number;
  near: number;
  far: number;
}
export interface Mix {
  voice: Path;
  noise: Path;
  /** 録れる音の大きさをそろえる倍率 */
  gain: number;
  /** 口から直接届く音を 0 dB とした、部屋の響きの大きさ */
  hall: number;
  /** 同じく、スピーカから直接届く音の大きさ。スピーカがなければ null */
  noiseDb: number | null;
}

export function path([a, b]: Pattern, { r, cos }: Place): Path {
  const R = r + DEEP,
    s = a + b * cos;
  return {
    /* 感度が 0 の向きでも、わずかに残す。値を −40 dB より下げても表示は変わらない */
    direct: (Math.sign(s || 1) * Math.max(0.02, Math.abs(s))) / R,
    near: ((b * cos) / R) * (C / R / W0),
    /* 響きはあらゆる向きから届くので、向きによる感度を二乗平均する */
    far: Math.hypot(a, b / Math.sqrt(3)) / reach,
  };
}
/** 大きさをそろえるときに平均する周波数 [Hz] */
const HEAR = [125, 250, 500, 1000];
/** 近接効果を含む、直接届く音の大きさ */
export function loud({ direct, near }: Path): number {
  const e = HEAR.map((f) => {
    /* near は 1 次の低域通過 1 / (1 + jx) を通る */
    const x = (2 * Math.PI * f) / W0,
      q = near / (1 + x * x);
    return (direct + q) ** 2 + (q * x) ** 2;
  });
  return Math.sqrt(e.reduce((a, b) => a + b) / HEAR.length);
}
/** 口 v とスピーカ n から録れる音。n がなければスピーカは鳴らさない */
export function mixOf(p: Pattern, v: Place, n: Place | null): Mix {
  const voice = path(p, v),
    noise = n ? path(p, n) : { direct: 0, near: 0, far: 0 },
    hall = Math.hypot(voice.far, noise.far),
    own = Math.abs(voice.direct);
  return {
    voice,
    noise,
    gain: 1 / Math.hypot(loud(voice), hall, loud(noise)),
    hall: ampDb(hall / own),
    noiseDb: n ? ampDb(Math.abs(noise.direct) / own) : null,
  };
}
/** 近接効果を含む周波数 f [Hz] の感度 [dB]。遠くの正面から来る音を 0 dB とする */
export function gainAt([a, b]: Pattern, r: number, cos: number, f: number): number {
  const w = 2 * Math.PI * f,
    k = (b * cos * C) / (r + DEEP) / (w * w + W0 * W0);
  return ampDb(Math.max(1e-3, Math.hypot(a + b * cos + k * W0, k * w)));
}
