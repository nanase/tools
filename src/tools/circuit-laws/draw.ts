/** 法則の図（law-*.ts）で使う色と、SVG の部品。線と文字の見た目は style.css の .ohm-side にある */

/** 部品ごとの色。回路の図の強調と、法則の図の線をそろえる */
const HUE: Readonly<Record<string, readonly string[]>> = {
  E: ['#a9dc4a', '#62d6b4'],
  R: ['#ff9f57', '#5fc1ff', '#ff86b6', '#b79cff', '#e8d25c'],
  /* 導線 */
  w: ['#c8d4df'],
};
/** 番号の順に色を割り当て、足りなければ初めの色に戻る */
export const hue = (id: string): string => {
  const list = HUE[id[0]];
  return list[(Number(id.slice(1)) - 1) % list.length];
};
export const VOLT = '#c6f07a';
export const AMP = '#ffd84a';
/** 基板の色。丸の縁に使う */
export const BOARD = '#1c3a5e';
export const INK = '#f3f7fa';

/** 記号の下付きの数字。R1 → R と 1 */
export const sym = (id: string): string => `<i>${id[0]}</i><sub>${id.slice(1)}</sub>`;
/** sym の、SVG の文字の中に書く形 */
export const tsym = (id: string): string =>
  `<tspan class="ohm-f-m">${id[0]}</tspan><tspan class="ohm-f-b" dy="4">${id.slice(1)}</tspan><tspan dy="-4">&#8203;</tspan>`;

type Anchor = 'start' | 'middle' | 'end';
const f = (v: number): string => v.toFixed(1);
export const text = (x: number, y: number, s: string, c: string, anchor: Anchor = 'middle', fill = ''): string =>
  `<text x="${f(x)}" y="${f(y)}" text-anchor="${anchor}" class="ohm-f-${c}"${fill && ` style="fill:${fill}"`}>${s}</text>`;
export const path = (d: string, c: string, stroke = ''): string =>
  `<path d="${d}" class="ohm-f-${c}"${stroke && ` stroke="${stroke}"`}/>`;
export const area = (d: string, fill: string, opacity = 1): string =>
  `<path d="${d}" style="fill:${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ''}/>`;
export const dot = (x: number, y: number, r: number, fill: string, stroke: string, w: number): string =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
/** 法則の名前と、言葉の式 */
export const head = (W: number, name: string, words: string): string =>
  text(W / 2, 26, name, 'h') + text(W / 2, 49, words, 's');
/** 値の式の 1 語。色を付けない語（＋ や =）は灰色になる */
export type Term = readonly [s: string, fill?: string];
export const equation = (W: number, y: number, terms: readonly Term[]): string =>
  `<text x="${f(W / 2)}" y="${f(y)}" text-anchor="middle" class="ohm-f-q">${terms
    .map(([s, c]) => `<tspan${c ? ` style="fill:${c}"` : ' class="ohm-f-o"'}>${s}</tspan>`)
    .join('<tspan> </tspan>')}</text>`;

/** 目盛りの上限。steps のうち v が収まる最も小さい値 */
export const ceil = (v: number, steps: readonly number[]): number => steps.find((s) => v <= s + 1e-6) ?? v;
/** 式に表示する桁に丸める */
export const shown = (v: number): number => Math.round(v * 100) / 100;
/** 表示する値で計算が合わないときは「≈」にする */
export const equals = (a: number, b: number): string => (Math.abs(a - b) < 1e-6 ? '=' : '≈');
