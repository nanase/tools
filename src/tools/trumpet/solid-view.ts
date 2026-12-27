/**
 * 立体図の、見る向き・影の範囲・文字の置き場所（DOM に依存しない）。
 * どちらの図も、横と縦を傾けずに奥行きだけを斜めにずらして写す。SVG の図と同じ座標なので、文字と押せる所をそのまま重ねられる
 */
import { dot, unit, type V3 } from './mesh';
import { MP_VIEW, rect } from './shapes';
import { SIDE_VIEW, VX } from './side';

export interface View {
  /** 図の中心に来る点（モデルの座標） */
  at: V3;
  /** 図の幅・高さ */
  w: number;
  h: number;
  /** 手前へ 1 進むごとの、左・下へのずれ */
  shear: readonly [number, number];
}
/** 影の絵の範囲（中心と半分の幅・高さ・奥行き） */
export interface ShadowBox {
  at: V3;
  w: number;
  h: number;
  d: number;
  /** 光の来る向き */
  light: V3;
}
/** 見る側・右・上の向き（y は上向き） */
export const basis = ({ shear: [a, b] }: View): { c: V3; r: V3; u: V3 } => ({
  c: unit([a, b, 1]),
  r: [1, 0, -a],
  u: [0, 1, -b],
});

const [X0, Y0, W, H] = SIDE_VIEW.split(' ').map(Number);
export const SIDE_SOLID: View = { at: [480, 138, 0], w: W, h: H, shear: [0.16, 0.3] };
export const LIPS_SOLID: View = {
  at: [MP_VIEW.w / 2, MP_VIEW.h / 2, 0],
  w: MP_VIEW.w,
  h: MP_VIEW.h,
  shear: [0.3, 0.52],
};
export const LIPS_SHADOW: ShadowBox = {
  at: [420, -150, -60],
  w: 700,
  h: 380,
  d: 700,
  light: unit([0.34, 0.78, 0.55]),
};
/** 全体の図で管を切り開く向き（y は下向き） */
export const SIDE_TOWARD: V3 = (() => {
  const { c } = basis(SIDE_SOLID);
  return [c[0], -c[1], c[2]];
})();

/** モデルの点が写る、全体の図の SVG の座標 */
export const sideAt = (p: V3): readonly [number, number] => {
  const { r, u } = basis(SIDE_SOLID),
    { at } = SIDE_SOLID,
    q: V3 = [p[0] - at[0], at[1] - p[1], p[2] - at[2]];
  return [X0 + W / 2 + dot(q, r), Y0 + H / 2 - dot(q, u)];
};

/** 部品の名前。p は指す点、d は文字までのずれ。line があれば引き出し線を引く */
const NAMES: readonly { t: string; p: V3; d: readonly [number, number]; a: 'start' | 'middle' | 'end'; line?: true }[] =
  [
    { t: 'マウスピース', p: [46, 142, 29], d: [0, 40], a: 'middle' },
    { t: 'リードパイプ', p: [250, 142, 29], d: [0, 30], a: 'middle' },
    { t: '主管抜差し', p: [748, 178, 20], d: [14, 0], a: 'start' },
    { t: 'ウォーターキー', p: [722, 256, 11], d: [6, 22], a: 'middle' },
    { t: '第 3 抜差し', p: [590, 208, -11], d: [0, -17], a: 'middle' },
    { t: '第 1 抜差し', p: [290, 255, 10], d: [0, 28], a: 'middle' },
    { t: '第 2 抜差し', p: [382, 252, 58], d: [-68, 44], a: 'end', line: true },
    { t: 'ベル', p: [800, 140, -35], d: [0, 20], a: 'middle' },
  ];
const f1 = (x: number) => Number(x.toFixed(1));
export const SOLID_TEXT = NAMES.map(({ t, p, d, a, line }) => {
  const [x, y] = sideAt(p);
  return {
    t,
    a,
    x: f1(x + d[0]),
    y: f1(y + d[1]),
    lead: line && `M${f1(x)} ${f1(y)}L${f1(x + d[0] + 4)} ${f1(y + d[1] - 4)}`,
  };
});
/** ピストンのケースに書く番号の位置 */
export const SOLID_NUM = VX.map((x, i) => {
  const [a, b] = sideAt([x, 164, 18]);
  return { t: String(i + 1), x: f1(a), y: f1(b + 4) };
});

/** ピストンの押せる所（caps）・指しているときに縁を出すボタンの上の面（pearls）・押したことを示すマーク（marks）。押し具合 0〜1 で 19 px 下がる */
export function solidKeys(press: readonly number[]): { caps: string[]; pearls: string[]; marks: string[] } {
  const at = VX.map((x, i) => sideAt([x, 74 + 19 * press[i], 0]));
  return {
    caps: at.map(([x, y]) => `M${f1(x - 18)} ${f1(y - 10)}h36v44h-36Z`),
    pearls: at.map(([x, y]) => `M${f1(x - 15.5)} ${f1(y)}a15.5 5.4 0 1 1 31 0a15.5 5.4 0 1 1 -31 0Z`),
    marks: at.map(([x, y], i) => (press[i] > 0.5 ? rect(x - 19, y - 9, x + 19, y + 16, 7) : 'M0 0')),
  };
}
