/**
 * 画像の層と、近づくにつれて替える縮尺。1 つの層には 1 つの元の画像だけが入っている（scripts/milky-way-center/build.py）。
 * 別の元の画像へ替わる層（soft）はふちが透明で、替わる瞬間は色と明るさを外側の画像に合わせ、近づくにつれて本来の調子に戻す
 */
import { smooth, smoothLog, V_LIVE, V_RADIO } from './view';

/** v は可視光、i は近赤外線 */
export type Band = 'v' | 'i';
export type Source = 'brunier' | 'guisard' | 'twomass' | 'vvv' | 'hawk' | 'naco';

export interface Layer {
  name: string;
  band: Band;
  src: Source;
  /** 映している範囲 [°] */
  w: number;
  h: number;
  /** ふちをなじませて、別の元の画像の上に重ねる層 */
  soft: boolean;
  /** 現れ始める縮尺と、現れ終わる縮尺 [°] */
  from: number;
  to: number;
}

/** 元の画像が替わる縮尺 [°]。on は内側の画像が現れる間、off は外側に合わせた調子から本来の調子へ戻る間。w・h・nx・ny は調子の表の範囲とマスの数 */
export const TONES = {
  guisard: { on: [46, 20], off: [26, 6], w: 40, h: 30, nx: 22, ny: 16 },
  vvv: { on: [34, 12], off: [15, 1.6], w: 20, h: 16, nx: 28, ny: 22 },
  hawk: { on: [0.46, 0.15], off: [0.24, 0.014], w: 0.6, h: 0.28, nx: 34, ny: 16 },
  naco: { on: [0.0125, 0.0055], off: [0.0075, 0.0018], w: 0.0078, h: 0.0078, nx: 16, ny: 16 },
} as const;
export type ToneName = keyof typeof TONES;
/** tone.bin の中の並び */
export const TONE_ORDER: readonly ToneName[] = ['guisard', 'vvv', 'hawk', 'naco'];
const isTone = (s: Source): s is ToneName => s in TONES;

/** 外側の画像を、内側の画像が現れる前に濃くしておく量と、その間の縮尺 [°] */
const DARK: Partial<Record<Source, readonly [amount: number, from: number, to: number]>> = {
  twomass: [1, 170, 30],
  vvv: [0.6, 1.5, 0.42],
  hawk: [1.3, 0.09, 0.012],
};

const SIZES: readonly [name: string, src: Source, w: number, h: number, soft?: true][] = [
  ['v0', 'brunier', 360, 180],
  ['v1', 'brunier', 120, 90],
  ['v2', 'guisard', 38, 28.5, true],
  ['v3', 'guisard', 14.4, 10.8],
  ['v4', 'guisard', 6, 4.5],
  ['i0', 'twomass', 360, 180],
  ['i1', 'twomass', 95, 71.25],
  ['i2', 'vvv', 20, 15, true],
  ['i3', 'vvv', 10, 7.5],
  ['i4', 'vvv', 5, 3.75],
  ['i5', 'vvv', 2.2, 1.65],
  ['i6', 'vvv', 0.9, 0.675],
  ['i7', 'hawk', 0.6, 0.28, true],
  ['i8', 'hawk', 0.24, 0.18],
  ['i9', 'hawk', 0.1, 0.075],
  ['i10', 'hawk', 0.03, 0.0225],
  ['i11', 'hawk', 0.0165, 0.0124],
  ['i12', 'naco', 0.0078, 0.0078, true],
];

export const LAYERS: readonly Layer[] = SIZES.map(([name, src, w, h, soft]) => {
  const [from, to] = soft && isTone(src) ? TONES[src].on : [1.7 * w, 1.1 * w];
  return { name, band: name[0] as Band, src, w, h, soft: !!soft, from, to };
});
/** 星を除いた中心の星団。動く星の点の後ろに淡く敷く */
export const GLOW = { name: 'glow', w: 0.0092, h: 0.0069 } as const;

/** 縮尺 v での層の濃さ。軌道よりずっと近づいたら、広い層は描かない */
export function layerAlpha(l: Layer, v: number): number {
  if (l.w > 200) return v < 1e-4 * l.w ? 0 : 1;
  return v < 1e-4 * l.w ? 0 : smoothLog(l.from, l.to, v);
}
/** 外側の画像の調子に合わせる割合。wide は、画面の高さまで含めて画面をおおうのに要る幅 */
export function toneShare(l: Layer, wide: number): number {
  if (!isTone(l.src)) return 0;
  const [a, b] = TONES[l.src].off;
  return smoothLog(b, a, wide);
}
/** 次の画像に替わる前に濃くしておく量 */
export function darken(l: Layer, v: number): number {
  const d = DARK[l.src];
  return d ? d[0] * smoothLog(d[1], d[2], v) : 0;
}
/** 可視光の画像の明るさ。塵の奥へ近づくほど暗くする */
export const visibleGain = (v: number): number => (1 + 0.35 * smooth(120, 360, v)) * (1 - 0.62 * smooth(2.4, 0.5, v));
/** 動く星を描く割合 */
export const liveShare = (v: number): number => smooth(V_LIVE, V_LIVE * 0.62, v);

const CREDIT = {
  brunier: 'ESO/S. Brunier',
  guisard: 'ESO/S. Guisard (www.eso.org/~sguisard)',
  twomass: '2MASS/J. Carpenter, T. H. Jarrett, & R. Hurt',
  vvv: 'ESO/VVV Survey/D. Minniti',
  hawk: 'ESO/Nogueras-Lara et al.',
  naco: 'ESO/S. Gillessen et al.',
} as const satisfies Record<Source, string>;
/** 元の画像ごとの、映っている縮尺の範囲 [°]。広いほうの端と狭いほうの端 */
const SHOWN: readonly [src: Source, from: number, to: number][] = [
  ['brunier', Infinity, 14],
  ['guisard', 46, 0],
  ['twomass', Infinity, 12],
  ['vvv', 34, 0.15],
  ['hawk', 0.46, 0.0055],
  ['naco', 0.0125, V_RADIO],
];
/** 縮尺 v で映っている画像のクレジット */
export function credits(v: number, bands: readonly Band[]): string[] {
  const out: string[] = [];
  for (const [src, from, to] of SHOWN) {
    const band = LAYERS.find((l) => l.src === src)?.band;
    if (band && bands.includes(band) && v < from && v > to) out.push(CREDIT[src]);
  }
  if (bands.includes('v') && v < 9) out.push('ESA/Gaia/DPAC');
  if (bands.includes('i') && v < V_LIVE && v > V_RADIO) out.push('恒星の位置: Gillessen et al. 2017');
  if (bands.includes('i') && v <= V_RADIO) out.push('EHT Collaboration');
  return out;
}
