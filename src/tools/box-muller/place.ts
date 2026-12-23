/** 分布の地図の上の場所。横が曲線の指数 p、縦が散らばり方 y。場所ごとの分布の名前と、半径の式も決める */
import { EQ, fnSpace, inl, MI, mi, mn, mo, par, row, sqrt, sup, supRow, symMn } from '@lib/page/mathml';
import { P_INF } from './curve';
import { EDGE_Y, ON_LINE, shapeOf } from './radius';

/** 地図の横 X（0〜1）と指数 p。p / (p + 2) を等間隔に並べる */
const Q_MIN = 0.2,
  Q_SPAN = 0.8,
  /** ここより右は正方形とみなす */
  Q_SQUARE = 0.955;
const unit = (v: number): number => Math.min(1, Math.max(0, v));
export const pOf = (X: number): number => {
  const q = Q_MIN + Q_SPAN * unit(X);
  return q > Q_SQUARE ? P_INF : (2 * q) / (1 - q);
};
export const xOf = (p: number): number => (p >= P_INF ? 1 : (p / (p + 2) - Q_MIN) / Q_SPAN);
/** 地図の縦 V（上が 0、下が 1）と散らばり方 y */
export const Y_TOP = 0.85;
export const yOf = (V: number): number => Y_TOP - unit(V) * (1 + Y_TOP);
export const vOf = (y: number): number => (Y_TOP - y) / (1 + Y_TOP);

export type KnownId = 'norm' | 'lap' | 'unis' | 'uni' | 'semi' | 'asin' | 'tri' | 'cau';
export interface Known {
  id: KnownId;
  name: string;
  /** 狭い画面の地図に出す名前 */
  short?: string;
  p: number;
  y: number;
  /** 地図で名前を置く向き */
  side: 'left' | 'right' | 'above' | 'below';
}
/** 名前のある分布の場所 */
export const KNOWN: readonly Known[] = [
  { id: 'norm', name: '正規分布', p: 2, y: 0, side: 'right' },
  { id: 'lap', name: 'ラプラス分布', p: 1, y: 0, side: 'above' },
  { id: 'unis', name: '一様分布（正方形）', short: '一様（正方形）', p: P_INF, y: 0, side: 'left' },
  { id: 'uni', name: '一様分布（円）', short: '一様（円）', p: 2, y: -0.75, side: 'right' },
  { id: 'semi', name: '半円分布', p: 2, y: -0.6, side: 'right' },
  { id: 'asin', name: '逆正弦分布', p: 2, y: -1, side: 'right' },
  { id: 'tri', name: '三角分布', p: 1, y: -0.6, side: 'below' },
  { id: 'cau', name: 'コーシー分布', p: 2, y: 0.75, side: 'right' },
];

/** 選んだ分布の場所。bent なら曲線を手で曲げてあり、地図の上にはない */
export interface Spot {
  p: number;
  y: number;
  bent: boolean;
}
export interface Naming {
  name: string;
  /** x と y が独立か */
  independent: boolean;
}
const near = (y: number, at: number): boolean => Math.abs(y - at) < ON_LINE;
const NO_NAME = '名前のない分布';
export function nameOf({ p, y, bent }: Spot): Naming {
  if (bent) return { name: NO_NAME, independent: false };
  if (p >= P_INF) return y > EDGE_Y ? { name: '一様分布', independent: true } : { name: NO_NAME, independent: false };
  if (near(y, 0))
    return { name: p === 2 ? '正規分布' : p === 1 ? 'ラプラス分布' : '一般化正規分布', independent: true };
  let name = NO_NAME;
  if (p === 2) {
    if (y <= EDGE_Y) name = '逆正弦分布';
    else if (near(y, -0.6)) name = '半円分布';
    else if (near(y, -0.75)) name = '一様分布';
    else if (near(y, 0.75)) name = 'コーシー分布';
    else name = y > 0 ? 't 分布' : '対称なベータ分布';
  } else if (p === 1) {
    /* ひし形の辺の上に一様にのる点の x は、一様分布になる */
    if (y <= EDGE_Y) name = '一様分布';
    else if (near(y, -0.6)) name = '三角分布';
  }
  return { name, independent: false };
}
/** 名前のある場所の上にいれば、その分布 */
export const knownAt = ({ p, y, bent }: Spot): Known | undefined =>
  bent ? undefined : KNOWN.find((k) => k.p === p && near(y, k.y));

const R = mi('R'),
  U = symMn('U', 1),
  ONE = mn(1),
  SQUARE_STEP = 100;
const num = (v: number): string => mn(Math.round(v * SQUARE_STEP) / SQUARE_STEP);
/** 1 の係数は書かない */
const times = (k: number): string => (Math.abs(k - 1) < 0.005 ? '' : num(k));
/** 半径の式（MathML）。U₁ の簡単な式で書けない所では、従う分布の名前を返す */
export function radiusFormula({ p, y }: Spot): string {
  const is = (...a: string[]): string => inl(row(R, EQ, ...a)),
    fixed = (v: string): string => `${is(v)}（一定）`,
    rest = row(ONE, MI, U);
  if (p >= P_INF) return y > EDGE_Y ? is(sqrt(rest)) : fixed(ONE);
  if (y <= EDGE_Y) return fixed(p === 2 ? sqrt(mn(2)) : num(2 ** (1 / p)));
  /* 曲線の中に一様に散らばる */
  if (near(y, -0.6)) return is(times((p + 2) ** (1 / p)), sqrt(rest));
  if (p !== 2) {
    const power = p === 1 ? R : sup(R, num(p)),
      kind = near(y, 0) ? 'ガンマ' : y < 0 ? 'ベータ' : 'ベータプライム';
    return `${inl(power)}${p === 1 && near(y, 0) ? '' : ' の定数倍'}が${kind}分布`;
  }
  if (near(y, 0)) return is(sqrt(row(mn(-2), fnSpace('ln', U))));
  const a = shapeOf(y);
  if (y < 0) return is(sqrt(row(num(2 * a + 2), par(row(ONE, MI, sup(U, num(1 / a)))))));
  const inner = row(supRow(U, `${mo('−')}${num(1 / a)}`), MI, ONE),
    k = times(2 * a);
  return is(sqrt(k ? row(k, par(inner)) : inner));
}

/** 割合の表示 */
export function percent(v: number): string {
  const q = v * 100;
  if (q < 1e-9) return '0 %';
  return q < 0.01 ? '0.01 % 未満' : `${q.toFixed(q < 1 ? 2 : 1)} %`;
}
