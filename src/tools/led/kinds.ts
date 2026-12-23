/** LED の種類ごとの値と、図で使う色。値の出どころは SOURCES.md にある */
import { enc, mono } from '@lib/optics/spectral-color';

export type KindId = 'ir' | 'r' | 'y' | 'g' | 'b' | 'uv';
export interface Kind {
  id: KindId;
  name: string;
  /** 光の波長 [nm] */
  nm: number;
  /** 電流 iRef [A] のときの順電圧 [V] */
  vf: number;
  iRef: number;
  /** 電流が e 倍になるまでの電圧 [V] と、チップと足の抵抗 [Ω]。データシートの曲線に合わせた値 */
  slope: number;
  rs: number;
  /** 連続で流せる電流の上限 [A] */
  iMax: number;
  /** 目に見える光か */
  visible: boolean;
}
export const KINDS: readonly Kind[] = [
  { id: 'ir', name: '赤外', nm: 940, vf: 1.35, iRef: 0.1, slope: 0.0259, rs: 1.36, iMax: 0.1, visible: false },
  { id: 'r', name: '赤', nm: 624, vf: 2.1, iRef: 0.02, slope: 0.0715, rs: 6.2, iMax: 0.05, visible: true },
  { id: 'y', name: '黄', nm: 591, vf: 2.1, iRef: 0.02, slope: 0.0715, rs: 4, iMax: 0.05, visible: true },
  { id: 'g', name: '緑', nm: 527, vf: 3.2, iRef: 0.02, slope: 0.1, rs: 11, iMax: 0.03, visible: true },
  { id: 'b', name: '青', nm: 470, vf: 3.2, iRef: 0.02, slope: 0.1, rs: 11, iMax: 0.03, visible: true },
  { id: 'uv', name: '紫外', nm: 375, vf: 3.3, iRef: 0.015, slope: 0.0767, rs: 8, iMax: 0.02, visible: false },
];
export const kindOf = (id: string): Kind => KINDS.find((k) => k.id === id) ?? KINDS[1];

/** 光の粒 1 つのエネルギー [eV]。発光層のバンドギャップとみなす */
export const photonEnergy = (k: Kind): number => 1239.84 / k.nm;

/* ---------- 色。sRGB の 3 成分（0〜255）で持つ ---------- */
export type RGB = readonly [number, number, number];
const WHITE: RGB = [255, 255, 255];
const blend = (a: RGB, b: RGB, u: number): RGB => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];
export const css = (c: RGB, alpha = 1): string =>
  `rgb(${c.map((v) => Math.round(v)).join(' ')}${alpha < 1 ? ` / ${alpha}` : ''})`;
/** 計算に使う線形の値（0〜1） */
export const linear = (c: RGB): [number, number, number] => [
  (c[0] / 255) ** 2.2,
  (c[1] / 255) ** 2.2,
  (c[2] / 255) ** 2.2,
];

/** 波長の色。見えない光は、赤みと青紫みのあるくすんだ色で表す */
export const hue = (k: Kind): RGB => {
  if (!k.visible) return k.nm > 700 ? [122, 63, 61] : [125, 104, 201];
  const [r, g, b] = mono(k.nm);
  return [enc(r) * 255, enc(g) * 255, enc(b) * 255];
};
/** 暗い地の上で見せる光の色。青は暗く沈むので明るくする */
export const glowColor = (k: Kind): RGB => {
  if (!k.visible) return k.nm > 700 ? [176, 96, 90] : [175, 156, 236];
  return k.nm < 490 ? blend(hue(k), [152, 189, 255], 0.65) : blend(hue(k), WHITE, 0.1);
};
/** 色の付いた樹脂の色 */
export const resinColor = (k: Kind): RGB => (k.visible ? hue(k) : [57, 64, 106]);
/** 色を付けない透明な樹脂で作るか。緑と青は透明にする */
export const isClear = (k: Kind): boolean => k.visible && k.nm < 560;
