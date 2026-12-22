/** 図で共通に使う色の計算と SVG の断片。ページだけの色（--cw-*）は style.css にある */
import { clamp } from '@lib/num/clamp';

/** 2 色を t（0〜1）の割合で混ぜる CSS の色 */
export const mix = (a: string, b: string, t: number): string => {
  const p = Math.round((1 - t) * 100);
  return `color-mix(in srgb,${a} ${p}%,${b})`;
};
/** 熱い所を示す橙 */
export const HOT = '#cf5a20';
/**
 * 触媒の色。冷えていれば灰、熱いほど橙から黄。
 * 実物は 350 ℃ では光って見えない。温度を示す色分けなので、凡例に「熱い所」と書く
 */
export const catColor = (T: number): string =>
  mix(mix('#7a7067', HOT, clamp((T - 60) / 420, 0, 1)), '#ffb640', clamp((T - 420) / 320, 0, 1));

export const f1 = (v: number): string => v.toFixed(1);

/** 角や位置で選ぶ文字の属性 */
type Anchor = 'start' | 'middle' | 'end';
/** グラフの文字。地の色で縁取りする（halo）か、目盛りの薄い文字（s）か */
export const label = (
  x: number,
  y: number,
  text: string,
  o: { anchor?: Anchor; size?: number; cls?: string; color?: string; bold?: boolean } = {},
): string =>
  `<text class="${o.cls ?? 'cw-halo'}" x="${f1(x)}" y="${f1(y)}" text-anchor="${o.anchor ?? 'start'}" font-size="${o.size ?? 12}"${
    o.bold ? ' font-weight="700"' : ''
  }${o.color ? ` style="fill:var(${o.color})"` : ''}>${text}</text>`;
