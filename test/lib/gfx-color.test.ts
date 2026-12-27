/**
 * 色の計算（sRGB の変換・等色関数・XYZ → 線形 sRGB・16 進の色・色温度の色）と GLSL の断片を、
 * 集約する前のコピー（このファイルの legacy…）と比べる。数は toBe（Object.is）で比べ、最下位ビットのずれも通さない。
 */
import { describe, expect, it } from 'vitest';
import {
  cmf,
  hexToLinear,
  kelvinRgb,
  linearToSrgb,
  mix,
  parseHex,
  parseRgb,
  srgbToLinear,
  XYZ_TO_SRGB,
  xyzToRgb,
} from '../../src/lib/gfx/color';
import { SRGB_ENCODE_GLSL, SRGB_GLSL, WAVELENGTH_RGB_GLSL } from '../../src/lib/gfx/glsl-color';

/* ---------- 集約する前のコピー ---------- */

/** image-resize・focusing-mask・lens・demosaic・white-balance・optics/light の復号の式 */
const legacyDecode = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** image-resize・focusing-mask・prism-lens・white-balance・optics/light・shading の符号化の式 */
const legacyEncode = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** optics/light と focusing-mask の cmf */
function legacyCmf(nm: number): [number, number, number] {
  const g = (m: number, s1: number, s2: number) => {
    const t = (nm - m) / (nm < m ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  };
  return [
    1.056 * g(599.8, 37.9, 31.0) + 0.362 * g(442.0, 16.0, 26.7) - 0.065 * g(501.1, 20.4, 26.2),
    0.821 * g(568.8, 46.9, 40.5) + 0.286 * g(530.9, 16.3, 31.1),
    1.217 * g(437.0, 11.8, 36.0) + 0.681 * g(459.0, 26.0, 13.8),
  ];
}
/** prism-lens の cmf（定数の書き方が違うコピー） */
function legacyPrismXyz(l: number): [number, number, number] {
  const g = (x: number, m: number, a: number, b: number): number => {
    const t = (x - m) / (x < m ? a : b);
    return Math.exp(-0.5 * t * t);
  };
  return [
    1.056 * g(l, 599.8, 37.9, 31) + 0.362 * g(l, 442, 16, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2),
    0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1),
    1.217 * g(l, 437, 11.8, 36) + 0.681 * g(l, 459, 26, 13.8),
  ];
}
/** white-balance の cmf（成分ごとに 3 つの関数） */
const legacyWb = (l: number): [number, number, number] => {
  const gp = (x: number, m: number, s1: number, s2: number): number => {
    const t = (x - m) / (x < m ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  };
  return [
    1.056 * gp(l, 599.8, 37.9, 31.0) + 0.362 * gp(l, 442.0, 16.0, 26.7) - 0.065 * gp(l, 501.1, 20.4, 26.2),
    0.821 * gp(l, 568.8, 46.9, 40.5) + 0.286 * gp(l, 530.9, 16.3, 31.1),
    1.217 * gp(l, 437.0, 11.8, 36.0) + 0.681 * gp(l, 459.0, 26.0, 13.8),
  ];
};
/** optics/light と focusing-mask の toRgb */
const legacyToRgb = ([X, Y, Z]: [number, number, number]): [number, number, number] => [
  3.2406 * X - 1.5372 * Y - 0.4986 * Z,
  -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
  0.0557 * X - 0.204 * Y + 1.057 * Z,
];
/** prism-lens の負を 0 にする行列 */
const legacyPrismRgb = (X: number, Y: number, Z: number): [number, number, number] => [
  Math.max(0, 3.2406 * X - 1.5372 * Y - 0.4986 * Z),
  Math.max(0, -0.9689 * X + 1.8758 * Y + 0.0415 * Z),
  Math.max(0, 0.0557 * X - 0.204 * Y + 1.057 * Z),
];
/** white-balance の mv（行列 × ベクトル） */
const legacyMv = (M: number[][], v: readonly number[]): [number, number, number] =>
  [0, 1, 2].map((i) => M[i][0] * (v[0] as number) + M[i][1] * (v[1] as number) + M[i][2] * (v[2] as number)) as [
    number,
    number,
    number,
  ];
const LEGACY_WB_MATRIX = [
  [3.2406, -1.5372, -0.4986],
  [-0.9689, 1.8758, 0.0415],
  [0.0557, -0.204, 1.057],
];
/** 色温度の色（Y = 1 を書き下した式） */
function legacyKelvinRgb(T: number): [number, number, number] {
  const a = 1e9 / T ** 3,
    b = 1e6 / T ** 2,
    c = 1e3 / T;
  const x =
    T <= 4000
      ? -0.2661239 * a - 0.234358 * b + 0.8776956 * c + 0.17991
      : -3.0258469 * a + 2.1070379 * b + 0.2226347 * c + 0.24039;
  const y =
    T <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : T <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y,
    Z = (1 - x - y) / y;
  const r = Math.max(0, 3.2406 * X - 1.5372 - 0.4986 * Z),
    g = Math.max(0, -0.9689 * X + 1.8758 + 0.0415 * Z),
    bl = Math.max(0, 0.0557 * X - 0.204 + 1.057 * Z),
    l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  return [r / l, g / l, bl / l];
}
/** shading の hexToLinear と optics/light の hexRgb */
function legacyHexToLinear(hex: string): [number, number, number] {
  const c = (i: number): number => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return [c(1), c(3), c(5)];
}

/* ---------- 入力 ---------- */

/** しきい値の前後・両端・範囲の外・8 bit の全段・刻みの細かい列 */
const VALUES: number[] = [
  -1, -0.5, -1e-9, 0, 1e-9, 0.0031308, 0.0031309, 0.003130799, 0.04045, 0.04046, 0.5, 1, 1.5, 8,
];
for (let i = 0; i <= 255; i++) VALUES.push(i / 255);
for (let i = 0; i <= 4096; i++) VALUES.push(i / 4096);
for (let i = 0; i < 400; i++) VALUES.push(i * 0.0007919);

/** 400〜700 nm を 1 nm と 0.25 nm、可視の外、ピークの境目 */
const NMS: number[] = [];
for (let nm = 300; nm <= 900; nm += 1) NMS.push(nm);
for (let nm = 380; nm <= 780; nm += 0.25) NMS.push(nm);
NMS.push(599.8, 442, 501.1, 568.8, 530.9, 437, 459, 0, 1000);

describe('sRGB の変換', () => {
  it('srgbToLinear は写しと同じ', () => {
    for (const v of VALUES) expect(srgbToLinear(v)).toBe(legacyDecode(v));
  });
  it('linearToSrgb は写しと同じ', () => {
    for (const v of VALUES) expect(linearToSrgb(v)).toBe(legacyEncode(v));
  });
  it('8 bit に丸めた符号化の表も写しと同じ', () => {
    for (let i = 0; i <= 4096; i++)
      expect(Math.round(255 * linearToSrgb(i / 4096))).toBe(Math.round(255 * legacyEncode(i / 4096)));
  });
  it('hexToLinear は写しと同じ', () => {
    for (const h of ['#000000', '#ffffff', '#808080', '#c4372e', '#0a0b0c', '#f2c230', '#52c4dd', '#040404', '#0b0b0b'])
      expect(hexToLinear(h)).toEqual(legacyHexToLinear(h));
  });
});

describe('等色関数と XYZ → 線形 sRGB', () => {
  it('cmf は 3 つの写し（optics/light・prism-lens・white-balance）と同じ', () => {
    for (const nm of NMS) {
      const c = cmf(nm);
      for (const k of [0, 1, 2]) {
        expect(c[k]).toBe(legacyCmf(nm)[k]);
        expect(c[k]).toBe(legacyPrismXyz(nm)[k]);
        expect(c[k]).toBe(legacyWb(nm)[k]);
      }
    }
  });
  it('xyzToRgb は写し（optics/light・focusing-mask）と同じ', () => {
    for (const nm of NMS) {
      const v = legacyCmf(nm);
      expect(xyzToRgb(v)).toEqual(legacyToRgb(v));
    }
    for (const xyz of [
      [0, 0, 0],
      [1, 1, 1],
      [0.9505, 1, 1.089],
      [-0.1, 0.5, 2],
    ] as [number, number, number][])
      expect(xyzToRgb(xyz)).toEqual(legacyToRgb(xyz));
  });
  it('prism-lens の負を 0 にする行列と、xyzToRgb を max(0, …) で包んだものが同じ', () => {
    for (const nm of NMS) {
      const [X, Y, Z] = legacyPrismXyz(nm);
      expect(xyzToRgb(cmf(nm)).map((v) => Math.max(0, v))).toEqual(legacyPrismRgb(X, Y, Z));
    }
  });
  it('white-balance の行列（mv で掛ける）と同じ', () => {
    expect(XYZ_TO_SRGB).toEqual(LEGACY_WB_MATRIX);
    for (const nm of NMS) {
      const v = legacyCmf(nm);
      expect(xyzToRgb(v)).toEqual(legacyMv(XYZ_TO_SRGB, v));
    }
  });
  it('kelvinRgb は Y = 1 を書き下した写しと同じ', () => {
    for (let T = 1000; T <= 40000; T += 37) expect(kelvinRgb(T)).toEqual(legacyKelvinRgb(T));
    for (const T of [1667, 2222, 2222.5, 3999, 4000, 4000.001, 6500, 25000])
      expect(kelvinRgb(T)).toEqual(legacyKelvinRgb(T));
  });
});

/** 空白の違いを除く */
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

describe('GLSL の断片', () => {
  it('波長の色は、halo のシェーダに書いていた式と空白を除いて同じ', () => {
    expect(squash(WAVELENGTH_RGB_GLSL)).toBe(
      squash(`
float g1(float x, float m, float s1, float s2) { float t = (x - m) / (x < m ? s1 : s2); return exp(-0.5 * t * t); }
vec3 wlRgb(float nm) {
  vec3 c = vec3(1.056 * g1(nm, 599.8, 37.9, 31.0) + 0.362 * g1(nm, 442.0, 16.0, 26.7) - 0.065 * g1(nm, 501.1, 20.4, 26.2),
    0.821 * g1(nm, 568.8, 46.9, 40.5) + 0.286 * g1(nm, 530.9, 16.3, 31.1),
    1.217 * g1(nm, 437.0, 11.8, 36.0) + 0.681 * g1(nm, 459.0, 26.0, 13.8));
  return mat3(3.2406, -0.9689, 0.0557, -1.5372, 1.8758, -0.204, -0.4986, 0.0415, 1.057) * c;
}`),
    );
  });
  it('切らない符号化は、halo・moon のシェーダに書いていた式と同じ', () => {
    expect(squash(SRGB_ENCODE_GLSL)).toBe(
      squash(`vec3 srgbEncode(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}`),
    );
  });
  it('0〜1 に切る符号化は、切ってから切らない符号化を呼ぶ', () => {
    expect(squash(SRGB_GLSL)).toBe(
      squash(`${SRGB_ENCODE_GLSL}
vec3 srgb(vec3 c) {
  return srgbEncode(clamp(c, 0.0, 1.0));
}`),
    );
  });
});

/** circuit/flow の rgbOf（trim・#rgb・rgb() を読み、読めない 16 進は 0） */
function legacyRgbOf(s: string): [number, number, number] {
  const h = s.trim();
  if (h.startsWith('#')) {
    const x = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join('') : h.slice(1, 7);
    return [0, 2, 4].map((i) => Number.parseInt(x.slice(i, i + 2), 16) || 0) as [number, number, number];
  }
  const m = h.match(/[\d.]+/g) ?? ['0', '0', '0'];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}
/** mix の中にあった解析（# を除いた 16 進だけ） */
function legacyMixParse(h: string): number[] {
  const x = h.replace('#', '');
  return x.length === 3
    ? [...x].map((ch) => Number.parseInt(ch + ch, 16))
    : [0, 2, 4].map((i) => Number.parseInt(x.slice(i, i + 2), 16));
}

/** thunder・bifurcation の rgb（# を除き、#rgb は各桁を重ねて、全体を 16 進の整数として読む） */
function legacyWholeInt(h: string): number[] {
  let x = h.replace('#', '');
  if (x.length === 3) x = [...x].map((c) => c + c).join('');
  const v = Number.parseInt(x, 16);
  return [v >> 16, (v >> 8) & 255, v & 255];
}
/** clustering・mp3・png・antialias の解析（位置で切って 2 桁ずつ読む。#rrggbb だけ） */
const legacySlice = (h: string): number[] => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
/** chord-progression・fm-synth の解析（#rgb か #rrggbb だけを読み、ほかは null） */
function legacyStrict(c: string): number[] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
}

/** ページの CSS 変数に実際にある形（#rrggbb・#rgb） */
const HEX = ['#000', '#fff', '#a3abb1', '#5d9e00', '#566069', '#a8e04a', '#F2C230', '#08090a', '#c3c9c2'];

describe('色の文字列の解析', () => {
  it('parseRgb は circuit/flow の写しと同じ', () => {
    for (const s of [
      ...HEX,
      ' #abc ',
      '#11223344',
      '#zzz',
      'rgb(1, 2, 3)',
      'rgba(10,20,30,0.5)',
      'rgb(1.5 2 3)',
      'red',
    ])
      expect(parseRgb(s)).toEqual(legacyRgbOf(s));
  });
  it('空の文字列は、mix にあった解析と同じく NaN', () => {
    expect(parseRgb('')).toEqual(legacyMixParse(''));
    expect(mix('', '#fff', 0.5)).toBe('rgb(NaN,NaN,NaN)');
    expect(mix('', 'rgb(1,2,3)', 0.35)).toBe('rgb(NaN,NaN,NaN)');
  });
  it('#rrggbb と #rgb では、mix にあった解析とも同じ', () => {
    for (const s of HEX) expect(parseRgb(s)).toEqual(legacyMixParse(s));
  });
  it('#rrggbb は、ほかのツールにあった 16 進の解析と同じ', () => {
    for (const s of HEX.filter((h) => h.length === 7)) {
      expect(parseRgb(s)).toEqual(legacySlice(s));
      expect(parseRgb(s)).toEqual(legacyWholeInt(s));
      expect(parseRgb(s)).toEqual(legacyStrict(s));
      /* gif の見本は # を付けずに書く */
      expect(parseRgb(`#${s.slice(1)}`)).toEqual([0, 2, 4].map((i) => Number.parseInt(s.slice(1 + i, 3 + i), 16)));
    }
  });
  it('#rgb は、各桁を重ねて読んでいた解析と同じ', () => {
    for (const s of HEX.filter((h) => h.length === 4)) {
      expect(parseRgb(s)).toEqual(legacyWholeInt(s));
      expect(parseRgb(s)).toEqual(legacyStrict(s));
    }
  });
  it('mix は写しと同じ', () => {
    for (const a of HEX)
      for (const b of HEX)
        for (const u of [0, 0.14, 0.4, 0.55, 0.86, 1]) {
          const A = legacyMixParse(a),
            B = legacyMixParse(b);
          expect(mix(a, b, u)).toBe(`rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * u)).join(',')})`);
        }
  });
});

describe('parseHex', () => {
  it('#rrggbb・#rgb は、parseRgb と同じ', () => {
    for (const s of [...HEX, '#ABCDEF', '#0A0']) {
      expect(parseHex(s)).toEqual(parseRgb(s));
      expect(parseHex(s)).toEqual(legacyStrict(s));
    }
  });
  it('読めないものは null（空・桁の違い・# のない色・成分の文字の誤り・rgb()・色名・前後の空白）', () => {
    for (const s of [
      '',
      '#',
      '#12',
      '#1234',
      '#12345',
      '#1234567',
      'abc123',
      '#ggg',
      '#12345g',
      'rgb(1,2,3)',
      'red',
      ' #abc',
    ])
      expect(parseHex(s)).toBeNull();
  });
});
