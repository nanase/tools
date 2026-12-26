/**
 * 夜の空のもとの光（DOM に依存しない）: 大気光・星・黄道光・満月。値は、太陽の光を 1 とした比（1/sr。月は面に届く光の比）。
 * 場所は赤道、日は秋分とみなす。太陽はまっすぐ沈み、星と太陽の並びは一晩変わらない。
 * 値の出どころは SOURCES.md
 */
import { type Air, BODY, type Planet, tauR } from './air';
import { LAM } from './grid';
import { lum, N, type Spec, spec, sunAt, toRgb } from './spectrum';

export type V3 = [number, number, number];
const RAD = Math.PI / 180;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const inner = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return a.map((v) => v / l) as V3;
};

/* ---- 光の強さと色 ---- */
/** ESO SkyCalc の天頂の値 [光子/s/m²/µm/平方秒角]。400〜675 nm、25 nm ごとの平均 */
const AIRGLOW = [66.56, 63.49, 62.12, 65.08, 65.51, 79.9, 233.9, 113.1, 161.8, 293.9, 144.8, 136.8],
  ZODIACAL = [64.53, 86.01, 110.5, 123.4, 128, 128.1, 137.5, 143.5, 146.4, 148, 148.8, 150.4],
  STARLIGHT = [11.69, 11.71, 11.54, 10.51, 9.263, 8.134, 7.572, 6.845, 6.243, 5.616, 5.352, 4.945];
/** 光子の数 → W/m²/nm/sr → 太陽の光との比 */
const ratio = (f: readonly number[]): Spec => spec((l, i) => (f[i] * 1.98645e-16 * 4.25452e7) / l / sunAt(l));
/** 観測所（海抜 2640 m）までに失われた分を戻す。広がった光は散らばった分も戻って来るので、減り方は 0.715 倍（Noll ほか 2012） */
const lost = (l: number): number => Math.exp(0.715 * 0.734 * tauR(l));
const AG = ratio(AIRGLOW).map((v, i) => v * lost(LAM[i])),
  REF = LAM.indexOf(500),
  V = LAM.indexOf(550);
/** 黄道光の色（500 nm で 1） */
const ZC = (() => {
  const r = ratio(ZODIACAL).map((v, i) => v * lost(LAM[i]));
  return r.map((v) => v / r[REF]);
})();
/** 星の光の合計の色（550 nm で 1）。空気で散らばった星の光を、散らばりやすさで割って戻す */
const SC = (() => {
  const r = ratio(STARLIGHT).map((v, i) => v / tauR(LAM[i]));
  return r.map((v) => v / r[V]);
})();
/** 太陽の見かけの等級 */
const SUN_V = -26.74;
/** 等級 → 太陽の光との比 */
export const magE = (m: number): number => 10 ** (-0.4 * (m - SUN_V));
/** 1 平方度に 10 等の星が 1 つある明るさ（S10）[1/sr] */
const S10 = magE(10) / RAD ** 2;
/** 銀緯の正弦 → 星の光の合計 [S10]。Roach & Gordon 1973 の値への当てはめ（Benn & Ellison 1999） */
export const ISL = [25, 250] as const;
/** 8 等までの星を 1 つずつ描くときに、残りの星の光とする値。HYG の星の光を銀緯ごとに足して差し引いた */
export const FAINT = [8, 223] as const;
const starlight = (sinB: number): number =>
  ISL[0] + ISL[1] * Math.exp(-Math.asin(Math.min(1, Math.abs(sinB))) / RAD / 20);

/** 黄道光 [1e-8 W/m²/sr/µm]（500 nm、Leinert ほか 1998 の表 17）。行は太陽からの黄経の差、列は黄緯。太陽に近い空欄は、いちばん近い値で埋めた */
const ZL_LON = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180],
  ZL_LAT = [0, 5, 10, 15, 20, 25, 30, 45, 60, 75, 90],
  ZL = [
    [11500, 11500, 4740, 3140, 1610, 985, 640, 275, 150, 100, 77],
    [11500, 11500, 4740, 2940, 1540, 945, 625, 271, 150, 100, 77],
    [11500, 11500, 4740, 2470, 1370, 865, 590, 264, 148, 100, 77],
    [11500, 6780, 3440, 1860, 1110, 755, 525, 251, 146, 100, 77],
    [6400, 4480, 2410, 1410, 910, 635, 454, 237, 141, 99, 77],
    [3840, 2830, 1730, 1100, 749, 545, 410, 223, 136, 97, 77],
    [2480, 1870, 1220, 845, 615, 467, 365, 207, 131, 95, 77],
    [1650, 1270, 910, 680, 510, 397, 320, 193, 125, 93, 77],
    [1180, 940, 700, 530, 416, 338, 282, 179, 120, 92, 77],
    [910, 730, 555, 442, 356, 292, 250, 166, 116, 90, 77],
    [505, 442, 352, 292, 243, 209, 183, 134, 104, 86, 77],
    [338, 317, 269, 227, 196, 172, 151, 116, 93, 82, 77],
    [259, 251, 225, 193, 166, 147, 132, 104, 86, 79, 77],
    [212, 210, 197, 170, 150, 133, 119, 96, 82, 77, 77],
    [188, 186, 177, 154, 138, 125, 113, 90, 77, 74, 77],
    [179, 178, 166, 147, 134, 122, 110, 90, 77, 73, 77],
    [179, 178, 165, 148, 137, 127, 116, 96, 79, 72, 77],
    [196, 192, 179, 165, 151, 141, 131, 104, 82, 72, 77],
    [230, 212, 195, 178, 163, 148, 134, 105, 83, 72, 77],
  ];
const seek = (t: readonly number[], x: number): [number, number] => {
  let i = 0;
  while (i < t.length - 2 && x > t[i + 1]) i++;
  return [i, Math.min(1, Math.max(0, (x - t[i]) / (t[i + 1] - t[i])))];
};
/** 黄道光の表を 5° ごとに並べ直した、明るさの対数。シェーダへはこの形で送る */
export const ZW = 37,
  ZH = 19;
export const zlTable = Float32Array.from({ length: ZW * ZH }, (_, q) => {
  const [i, f] = seek(ZL_LON, (q % ZW) * 5),
    [j, g] = seek(ZL_LAT, Math.floor(q / ZW) * 5),
    l = (a: number, b: number): number => Math.log(ZL[a][b]);
  return (l(i, j) * (1 - f) + l(i + 1, j) * f) * (1 - g) + (l(i, j + 1) * (1 - f) + l(i + 1, j + 1) * f) * g;
});
/** 表の 1 → 太陽の光との比 */
const ZU = 1e-11 / sunAt(500);
const zodiacal = (lon: number, sinB: number): number => {
  const x = (lon / Math.PI) * (ZW - 1),
    y = (Math.asin(Math.min(1, Math.abs(sinB))) / (Math.PI / 2)) * (ZH - 1),
    i = Math.min(ZW - 2, Math.floor(x)),
    j = Math.min(ZH - 2, Math.floor(y)),
    f = x - i,
    g = y - j,
    t = (a: number, b: number): number => zlTable[b * ZW + a];
  return Math.exp((t(i, j) * (1 - f) + t(i + 1, j) * f) * (1 - g) + (t(i, j + 1) * (1 - f) + t(i + 1, j + 1) * f) * g);
};

/** 満月の光。満ち欠けの角度が 5° のときの ROLO の値（Kieffer & Stone 2005 の式 10 と表 4）を直線に当てはめた */
export const MOON: Spec = spec((l) => 2.2e-6 * (1 + 0.00143 * (l - 550)));
/** 月の見かけの半径 [rad] と、真東・真西の線からのずれ [°]（ずれがなければ月食になる） */
export const MOON_R = 0.00452;
const MOON_OFF = 5;
/** 満月の光は、太陽の光の何分の 1 か */
export const MOON_DIM = 1 / lum(toRgb(MOON));

/* ---- 向き。空の座標（J2000 の赤道座標）→ その場の座標（x が北、y が真上、z が太陽の沈む方位） ---- */
const EPS = 23.4393 * RAD;
const pole = (ra: number, de: number): V3 => [
  Math.cos(de * RAD) * Math.cos(ra * RAD),
  Math.cos(de * RAD) * Math.sin(ra * RAD),
  Math.sin(de * RAD),
];
/** 黄道座標 → 赤道座標 */
const fromEcl = ([x, y, z]: V3): V3 => [
  x,
  y * Math.cos(EPS) - z * Math.sin(EPS),
  y * Math.sin(EPS) + z * Math.cos(EPS),
];
const orbit = (inc: number, node: number): V3 =>
  fromEcl([
    Math.sin(inc * RAD) * Math.sin(node * RAD),
    -Math.sin(inc * RAD) * Math.cos(node * RAD),
    Math.cos(inc * RAD),
  ]);
/** 自転の北極と、公転面の北極。火星の値は IAU 2015 の自転軸と、公転面の傾き 1.85°・昇交点 49.56° */
const SPIN: Record<Planet, readonly [V3, V3]> = {
  earth: [[0, 0, 1], orbit(0, 0)],
  mars: [pole(317.681, 52.887), orbit(1.85, 49.56)],
};
/** 銀河の北極（赤道座標） */
const GALACTIC: V3 = [-0.867666149, -0.1980763734, 0.4559837762];
/** 赤道座標の向きに掛けると、その場の向きになる 3 行 */
export function turnSky(planet: Planet, sun: number): [V3, V3, V3] {
  const [n, p] = SPIN[planet],
    s = unit(cross(p, n)),
    e = cross(n, s),
    [S, C] = [Math.sin(sun * RAD), Math.cos(sun * RAD)];
  return [n, s.map((v, i) => v * S + e[i] * C) as V3, s.map((v, i) => v * C - e[i] * S) as V3];
}
const apply = (m: readonly V3[], v: V3): V3 => m.map((r) => inner(r, v)) as V3;
/** 満月の向き */
export const moonDir = (sun: number): V3 => [
  Math.sin(MOON_OFF * RAD),
  -Math.cos(MOON_OFF * RAD) * Math.sin(sun * RAD),
  -Math.cos(MOON_OFF * RAD) * Math.cos(sun * RAD),
];

/* ---- 大気の外から来る夜の光 ---- */
/** 大気光の出る高さ [km] */
export const GLOW_H = 90;
/** 火星での黄道光。太陽からの距離の 2.6 乗に反比例する（Toller & Weinberg 1985）。太陽の光も弱まる分で割る */
const ZL_MARS = 1.524 ** -2.6 / BODY.mars.e;
export interface Night {
  /** 銀河の北極・公転面の北極・太陽の向き（その場の座標） */
  gal: V3;
  ecl: V3;
  sun: V3;
  /** 大気光・星・黄道光の強さ（それぞれの明るさの単位に掛ける） */
  ag: Spec;
  is: Spec;
  zl: Spec;
  /** 大気光の、低い向きほど厚く見える度合い */
  bow: number;
  /** 上の半球の平均 */
  mean: Spec;
}
/** 向き v から大気に入る夜の光 */
export function nightAt(k: Night, v: V3, out = new Float64Array(N)): Spec {
  const b = inner(k.ecl, v),
    s = inner(k.sun, v),
    /* 太陽は公転面の上にある */
    c = Math.min(1, Math.max(-1, s / Math.sqrt(Math.max(1e-9, 1 - b * b)))),
    z = zodiacal(Math.acos(c), b),
    q = starlight(inner(k.gal, v)),
    x = 1 / Math.sqrt(1 - k.bow * (1 - v[1] * v[1]));
  for (let i = 0; i < N; i++) out[i] = k.ag[i] * x + k.is[i] * q + k.zl[i] * z;
  return out;
}
let last: { key: string; k: Night } | null = null;
export function night(a: Air, sun: number, h: number): Night {
  const key = `${a.planet}${a.air > 0}${sun}/${h}`;
  if (last?.key === key) return last.k;
  const mars = a.planet === 'mars',
    m = turnSky(a.planet, sun),
    { R, e } = BODY[a.planet],
    /* 大気光は空気の出す光なので、空気がなければない。火星はそろった観測値がないので入れない */
    glow = mars || a.air <= 0 ? 0 : 1,
    k: Night = {
      gal: apply(m, GALACTIC),
      ecl: apply(m, SPIN[a.planet][1]),
      sun: [0, Math.sin(sun * RAD), Math.cos(sun * RAD)],
      ag: AG.map((v) => v * glow),
      is: SC.map((v) => (v * S10) / e),
      zl: ZC.map((v) => v * ZU * (mars ? ZL_MARS : 1)),
      bow: ((R + h) / (R + GLOW_H)) ** 2,
      mean: new Float64Array(N),
    },
    [n, w] = [12, 24],
    t = new Float64Array(N);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < w; j++) {
      const y = (i + 0.5) / n,
        c = Math.sqrt(1 - y * y),
        p = ((j + 0.5) / w) * 2 * Math.PI;
      nightAt(k, [c * Math.sin(p), y, c * Math.cos(p)], t);
      for (let q = 0; q < N; q++) k.mean[q] += t[q] / (n * w);
    }
  last = { key, k };
  return k;
}

/* ---- 星（HYG の 8 等まで） ---- */
/** B−V → 色温度 [K]（Ballesteros 2012） */
const kelvin = (bv: number): number => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
/** 星の色。太陽の光が白、明るさは 1 */
function starColor(bv: number): [number, number, number] {
  const t = kelvin(bv),
    s = spec((l) => l ** -5 / (Math.exp(1.438777e7 / (l * t)) - 1) / sunAt(l)),
    c = toRgb(s).map((v) => Math.max(0, v)),
    y = lum(c);
  return c.map((v) => v / y) as [number, number, number];
}
/** 1 つの星の値の数。向き（赤道座標）と、光の強さの色ごとの値（×1e12） */
export const STAR = 6;
/** public/proper-motion/stars.bin（1 星 15 バイト、明るい順）→ 描くための並び */
export function readStars(buf: ArrayBuffer): Float32Array {
  const d = new DataView(buf),
    n = Math.floor(buf.byteLength / 15),
    out = new Float32Array(n * STAR),
    colors = new Map<number, [number, number, number]>();
  for (let i = 0; i < n; i++) {
    const p = i * 15,
      ra = (d.getUint16(p, true) * 360) / 65536,
      de = (d.getInt16(p + 2, true) * 90) / 32767,
      e = magE(d.getUint8(p + 4) * 0.05 - 1.5) * 1e12,
      bv = d.getInt8(p + 5);
    let c = colors.get(bv);
    if (!c) {
      c = starColor(Math.max(-0.4, bv * 0.025));
      colors.set(bv, c);
    }
    out.set([...pole(ra, de), c[0] * e, c[1] * e, c[2] * e], i * STAR);
  }
  return out;
}

/* ---- 目で見た明るさ。色の見え方は spectrum.ts の tone ---- */
/** 大気の外の太陽の光の照度 [lx]。空の明るさを cd/m² に直す */
export const LUX = 133100;
/**
 * 明るさ y [cd/m²] に慣れた目に見える暗さ。明るい景色を 1 とする。
 * 目は暗さに慣れるが、夜は夜として見える。明るさが 1 万分の 1 になると 10 分の 1 に見せる、という目安で決めた
 */
export const seen = (y: number): number => Math.min(1, (y / 100) ** 0.25);
