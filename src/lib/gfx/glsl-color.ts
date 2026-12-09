/**
 * 色の GLSL の断片（シェーダの文字列へ `${…}` で差し込む）。
 * 等色関数と XYZ → sRGB の数値は color.ts の表から作る（TS と GLSL で同じ数値を 2 か所に持たない）
 */
import { CMF_LOBES, XYZ_TO_SRGB } from './color';

/** GLSL の float の書き方（整数にも小数点を付ける） */
const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/**
 * 線形 → sRGB（`vec3 srgbEncode(vec3)`）。範囲は切らない。
 * 呼び出し側で 0〜1 に収まる値（1 - exp(-x) など）だけを渡す。収まらない値は `srgb` を使う
 */
export const SRGB_ENCODE_GLSL = `
vec3 srgbEncode(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
`;

/** 線形 → sRGB（`vec3 srgb(vec3)`）。0〜1 に切ってから符号化する。`srgbEncode` も使える */
export const SRGB_GLSL = `${SRGB_ENCODE_GLSL}
vec3 srgb(vec3 c) {
  return srgbEncode(clamp(c, 0.0, 1.0));
}
`;

/**
 * 波長 nm の線形 sRGB（`vec3 wlRgb(float nm)`）。CIE 1931 の等色関数の近似（Wyman ほか 2013）を XYZ → sRGB へ通す。
 * sRGB の外の色は負の成分になる（切らない）
 */
export const WAVELENGTH_RGB_GLSL = `
float g1(float x, float m, float s1, float s2) { float t = (x - m) / (x < m ? s1 : s2); return exp(-0.5 * t * t); }
vec3 wlRgb(float nm) {
  vec3 c = vec3(${CMF_LOBES.map((lobes) =>
    lobes
      .map(
        ([w, m, s1, s2], i) => `${w < 0 ? '- ' : i ? '+ ' : ''}${f(Math.abs(w))} * g1(nm, ${f(m)}, ${f(s1)}, ${f(s2)})`,
      )
      .join(' '),
  ).join(',\n    ')});
  return mat3(${[0, 1, 2].flatMap((col) => XYZ_TO_SRGB.map((row) => f(row[col] as number))).join(', ')}) * c;
}
`;
