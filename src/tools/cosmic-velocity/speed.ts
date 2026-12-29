/** 速さのつまみの目盛りと、宇宙速度のボタン */
import { needs, type Way } from './climb';
import { need } from './format';
import { fromGround, GM_E, R_E, V1, V2, V3 } from './space';

/** 打ち出しの速さの範囲 [km/s] */
export const V_MIN = 2;
export const V_MAX = 900;
/** つまみの位置（0〜1）と速さ。宇宙速度のまわりを広く取る。間は比で補う */
const KNOTS: readonly [number, number][] = [
  [0, V_MIN],
  [0.22, V1],
  [0.42, V2],
  [0.62, V3],
  [0.82, 292],
  [1, V_MAX],
];
const last = KNOTS.length - 2;

export function toSpeed(x: number): number {
  const i = Math.max(
      0,
      Math.min(
        last,
        KNOTS.findLastIndex((k) => x > k[0]),
      ),
    ),
    [a, p] = KNOTS[i],
    [b, q] = KNOTS[i + 1],
    t = (x - a) / (b - a);
  return i ? p * (q / p) ** t : p + (q - p) * t;
}
export function toKnob(v: number): number {
  const i = Math.max(
      0,
      Math.min(
        last,
        KNOTS.findLastIndex((k) => v > k[1]),
      ),
    ),
    [a, p] = KNOTS[i],
    [b, q] = KNOTS[i + 1];
  return a + (b - a) * (i ? Math.log(v / p) / Math.log(q / p) : (v - p) / (q - p));
}
/** 選べる速さに丸める。100 km/s 未満は 0.1、それ以上は 5 km/s ごと */
export const snap = (v: number): number =>
  Math.max(V_MIN, Math.min(V_MAX, v < 100 ? Math.round(v * 10) / 10 : Math.round(v / 5) * 5));
/** 目盛りの速さを、越えられる値に丸める */
export const reach = (v: number): number => (v > 100 ? Math.ceil(v / 5) * 5 : Math.round(v * 10 + 0.02) / 10);
/** ＋と − で、速さを d の向きへ 1 段変える */
export function step(v: number, d: 1 | -1): number {
  const near = v + d * 0.01,
    s = near < 30 ? 0.1 : near < 100 ? 1 : 5;
  return Math.round((v + d * s) / s) * s;
}

export interface Mark {
  v: number;
  /** 宇宙速度の名前と値 */
  name: string;
  what: string;
  /** 重なりや図の端を避けて、文字を寄せる向き */
  side: '' | 'l' | 'n' | 'r';
}
export type Mode = 'one' | 'all';

/** 宇宙速度の目盛り。高い所から打つときと、公転と逆へ打つときは「第〜」を付けない */
export function marks(table: readonly number[], mode: Mode, way: Way, altitude: number, angle: number): Mark[] {
  const one = mode === 'one',
    alt = one ? altitude : 0,
    vs = [
      Math.sqrt(GM_E / (R_E + alt)),
      ...(one ? needs(table) : [V2, V3, needs(table)[2]]).map((v) => fromGround(v, alt)),
    ],
    tight = toKnob(vs[1]) - toKnob(vs[0]) < 0.16,
    around = one && angle === 0 ? '地球を周回' : '水平なら周回';
  return vs.map((v, i) => ({
    v,
    name: `${alt || (i > 1 && one && way === 'against') ? '' : `第${'一二三四'[i]} `}${need(v)}`,
    what: [around, '地球脱出', '太陽系脱出', '銀河系脱出'][i],
    side: tight && i < 2 ? (i ? 'n' : 'l') : toKnob(v) > 0.92 ? 'r' : '',
  }));
}
export const marksHtml = (list: readonly Mark[]): string =>
  list
    .map(
      (m, i) =>
        `<span style="--at:${toKnob(m.v).toFixed(4)}"${m.side && ` class="${m.side}"`}><button type="button" data-i="${i}"><b>${m.name}</b><i>${m.what}</i></button></span>`,
    )
    .join('');
