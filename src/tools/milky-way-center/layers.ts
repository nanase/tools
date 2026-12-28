/**
 * 画像の層と、近づくにつれて替える縮尺。1 つの層には 1 つの元の画像だけが入っている（scripts/milky-way-center/build.py）。
 * 別の元の画像へ替わる層（soft）はふちが透明で、替わる瞬間は色と明るさを外側の画像に合わせ、近づくにつれて本来の調子に戻す
 */
import { smooth, smoothLog, V_LIVE, V_RADIO, type View } from './view';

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
/** 重ねない層のふちを透明にする幅。画像の幅・高さに対する割合 */
export const FRINGE = 0.05;
/** 画面が、層の中心から幅・高さの k 倍までの範囲に収まるか */
const within = (l: Layer, s: View, k: number): boolean =>
  Math.abs(s.cx) + s.v / 2 <= k * l.w && Math.abs(s.cy) + (s.v * s.h) / s.w / 2 <= k * l.h;
/** この層が濃さ 1 で画面をおおい、外側の層を描かなくてよいか。ふちの透明な部分は除く */
export const covers = (l: Layer, s: View): boolean => !l.soft && layerAlpha(l, s.v) === 1 && within(l, s, 0.5 - FRINGE);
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
/** 想像図の奥に見える銀河の写真 */
const GALAXIES = '銀河: NASA/JPL-Caltech・NASA, ESA, HUDF Team';
/** 画面に映っている画像のクレジット。depth は想像図の深さ */
export function credits(s: View, bands: readonly Band[], depth = 0): string[] {
  if (depth > 0) return [...(depth < 0.36 ? ['EHT Collaboration'] : []), ...(depth > 0.2 ? [GALAXIES] : [])];
  const { v } = s,
    out = new Set<string>(),
    infrared = bands.includes('i');
  for (const band of bands) {
    if (band === 'i' && v <= V_RADIO) continue;
    const list = LAYERS.filter((l) => l.band === band && layerAlpha(l, v) > 0);
    /* 内側の画像が画面をおおっていれば、外側は映らない。元の画像の端は斜めなので、ふちの広い層（soft）の外側は残す */
    const from = list.findLastIndex((l) => covers(l, s));
    /* 恒星が動く縮尺では、中心の星団の画像から作った背景と星だけになる */
    const shown =
      band === 'i' && liveShare(v) === 1 ? list.filter((l) => l.src === 'naco') : list.slice(Math.max(0, from));
    for (const l of shown) out.add(CREDIT[l.src]);
  }
  if (bands.includes('v') && v < 10.7) out.add('ESA/Gaia/DPAC');
  if (infrared && v < V_LIVE && v > V_RADIO) out.add('恒星の位置: Gillessen et al. 2017');
  if (infrared && v <= V_RADIO) out.add('EHT Collaboration');
  return [...out];
}
