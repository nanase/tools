/**
 * 色空間のページの色の計算（DOM に依存しない）。sRGB の値は 0〜1 の [r, g, b] で持つ。
 * 定数の出典は SOURCES.md と動作原理のパネル（Theory.astro）にある
 */
import { linearToSrgb, srgbToLinear } from '@lib/gfx/color';

export type Vec3 = [number, number, number];

/** sRGB の伝達関数（IEC 61966-2-1:1999） */
export const lin = srgbToLinear;
export const gam = linearToSrgb;

/** 線形 sRGB → XYZ（D65）と逆行列。Bruce Lindbloom "RGB/XYZ Matrices"（sRGB, D65） */
export const M_RX = [0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.072175, 0.0193339, 0.119192, 0.9503041];
export const M_XR = [
  3.2404542, -1.5371385, -0.4985314, -0.969266, 1.8760108, 0.041556, 0.0556434, -0.2040259, 1.0572252,
];
/**
 * D65 の白色点（2° 視野）。行列 M_RX で白 (1, 1, 1) を写した値（行の和）を XYZ の白とし、xy もそこから求めて 1 つにそろえる
 * （XYZ は (0.95047, 1, 1.08883)、xy は約 (0.31273, 0.32902)）。xy を公表の 4 桁 (0.3127, 0.3290) にすると、
 * 白色点の近くで主波長を出すかどうかが、画素の白と食い違う
 */
export const WN: Vec3 = [M_RX[0] + M_RX[1] + M_RX[2], M_RX[3] + M_RX[4] + M_RX[5], M_RX[6] + M_RX[7] + M_RX[8]];
const WS = WN[0] + WN[1] + WN[2];
export const W65: [number, number] = [WN[0] / WS, WN[1] / WS];
/** CIELAB の ε と κ（CIE 15:2004 を Lindbloom の有理数の形で） */
const EPS = 216 / 24389,
  KAP = 24389 / 27;

export const mul = (m: readonly number[], a: number, b: number, c: number): Vec3 => [
  m[0] * a + m[1] * b + m[2] * c,
  m[3] * a + m[4] * b + m[5] * c,
  m[6] * a + m[7] * b + m[8] * c,
];
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const rgb2xyz = (r: number, g: number, b: number): Vec3 => mul(M_RX, lin(r), lin(g), lin(b));

export function xyz2lab(X: number, Y: number, Z: number): Vec3 {
  const f = (t: number): number => (t > EPS ? Math.cbrt(t) : (KAP * t + 16) / 116);
  const fx = f(X / WN[0]),
    fy = f(Y / WN[1]),
    fz = f(Z / WN[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIELAB（D65）→ 線形 sRGB。sRGB の外は 0〜1 の外の値になる */
export function lab2linrgb(L: number, a: number, b: number): Vec3 {
  const fy = (L + 16) / 116,
    fx = fy + a / 500,
    fz = fy - b / 200;
  const fi = (t: number): number => {
    const t3 = t * t * t;
    return t3 > EPS ? t3 : (116 * t - 16) / KAP;
  };
  const Y = L > KAP * EPS ? fy * fy * fy : L / KAP;
  return mul(M_XR, fi(fx) * WN[0], Y * WN[1], fi(fz) * WN[2]);
}

export const rgb2lab = (r: number, g: number, b: number): Vec3 => {
  const x = rgb2xyz(r, g, b);
  return xyz2lab(x[0], x[1], x[2]);
};

/** CIE 1931 xy。黒は X + Y + Z = 0 で色度が定まらないので null */
export const rgb2xy = (r: number, g: number, b: number): [number, number] | null => {
  const [X, Y, Z] = rgb2xyz(r, g, b),
    s = X + Y + Z;
  return s > 1e-9 ? [X / s, Y / s] : null;
};

/** OKLab: Björn Ottosson "A perceptual color space for image processing"（2020）の M1・M2（線形 sRGB から直接） */
export function linrgb2oklab(R: number, G: number, B: number): Vec3 {
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export const rgb2oklab = (r: number, g: number, b: number): Vec3 => linrgb2oklab(lin(r), lin(g), lin(b));

export function oklab2linrgb(L: number, a: number, b: number): Vec3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** 直交の (a, b) → [彩度, 色相 °]。彩度がほぼ 0 の色は色相が定まらないので [0, 0] */
export const polar = (a: number, b: number): [number, number] => {
  const c = Math.hypot(a, b);
  if (c < 1e-4) return [0, 0];
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return [c, h < 0 ? h + 360 : h];
};

/* HSV・HSL: A. R. Smith "Color Gamut Transform Pairs"（1978）。HSL は CSS Color Module Level 4 の式 */
function hueOf(r: number, g: number, b: number, mx: number, d: number): number {
  if (d === 0) return 0;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}
export function rgb2hsv(r: number, g: number, b: number): Vec3 {
  const mx = Math.max(r, g, b),
    d = mx - Math.min(r, g, b);
  return [hueOf(r, g, b, mx, d), mx ? d / mx : 0, mx];
}
export function rgb2hsl(r: number, g: number, b: number): Vec3 {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn,
    l = (mx + mn) / 2;
  return [hueOf(r, g, b, mx, d), d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l];
}
export function hsv2rgb(h: number, s: number, v: number): Vec3 {
  const f = (n: number): number => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}
export function hsl2rgb(h: number, s: number, l: number): Vec3 {
  const a = s * Math.min(l, 1 - l),
    f = (n: number): number => {
      const k = (n + h / 30) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
  return [f(0), f(8), f(4)];
}

export const hex2rgb = (h: string): Vec3 => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255) as Vec3;
export const rgb2hex = (r: number, g: number, b: number): string =>
  `#${[r, g, b]
    .map((v) =>
      Math.round(clamp01(v) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** 入力した 16 進（# の有無・3 桁を許す）を #rrggbb にする。読めなければ null */
export function normHex(s: string): string | null {
  let v = s.trim().replace(/^#?/, '#');
  if (/^#[0-9a-f]{3}$/i.test(v)) v = `#${[...v.slice(1)].map((x) => x + x).join('')}`;
  return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
}

/** 色域の三角の原色。sRGB は IEC 61966-2-1・ITU-R BT.709-6、Display P3 は SMPTE EG 432-1:2010（白は D65） */
export const GAMUTS: readonly { name: string; prim: readonly [number, number][]; dash: readonly number[] }[] = [
  {
    name: 'sRGB',
    prim: [
      [0.64, 0.33],
      [0.3, 0.6],
      [0.15, 0.06],
    ],
    dash: [],
  },
  {
    name: 'Display P3',
    prim: [
      [0.68, 0.32],
      [0.265, 0.69],
      [0.15, 0.06],
    ],
    dash: [5, 4],
  },
];

/** OKLab の色差（ΔE OK）。近い色の選択に使う */
export const deltaOk = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
