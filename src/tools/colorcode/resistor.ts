/** 基板に差し込んだ抵抗器を斜め上から見た立体。輪郭線を引かず、面ごとに明るさを変えて塗る（DOM に依存しない） */
import { f1, type Pt } from '@lib/gfx/iso';
import { boneOf, solid } from '@lib/gfx/turned';
import { COLORS } from '@lib/num/colorcode';
import { AXIS, boardSvg, FX, P, solder } from './board';
import { type Code, keyOf, rolesOf } from './model';

/** 本体の半分の長さ・両端の半径・リード線の半径・軸の高さ・色の線の幅 */
const H = 72,
  R = 24,
  LR = 3.4,
  Z = R + 2,
  W = 12.4,
  /** 本体の塗りの端 */
  E = H + 6;
const c0 = P(0, 0, Z),
  c1 = P(100, 0, Z);
const bone = boneOf(H, R, 20.6, 16, 26, LR);
const body = solid({ cx: c0[0], cy: c0[1], m: AXIS, tilt: Math.atan2(c0[1] - c1[1], c1[0] - c0[0]) }, bone);
/** 色の線の中央の、軸の上の位置 */
const TX: Record<4 | 5 | 6, number[]> = {
  4: [-55, -32, -12, 52],
  5: [-56, -34, -15, 4, 52],
  6: [-57, -36, -18, 0, 35, 55],
};

const line = (ps: readonly Pt[], col: string, w: number) =>
  `<path d="M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}" fill="none" stroke="${col}" stroke-width="${f1(w)}" stroke-linejoin="round"/>`;

/** 曲げたリード線と、足元のはんだの山。side は −1 で左 */
function lead(side: number): string {
  const ps: Pt[] = [P(side * (H + 5), 0, Z)],
    b = 9;
  for (let i = 0; i <= 8; i++) {
    const a = (i * Math.PI) / 16;
    ps.push(P(side * (FX - b + b * Math.sin(a)), 0, Z - b + b * Math.cos(a)));
  }
  ps.push(P(side * FX, 0, 3));
  const sft = (d: number) => ps.map((p): Pt => [p[0] + d, p[1] + d]);
  return (
    line(ps, '#8d969d', 2 * LR) +
    line(sft(-0.7), '#c3cad0', LR * 1.15) +
    line(sft(-1.1), '#f3f6f8', LR * 0.45) +
    solder(side * FX, 0)
  );
}

/** 抵抗器の影（基板の面の座標）。光は左の奥の上から */
function shadow(): string {
  const sx = 10,
    y = -15,
    up: string[] = [],
    lo: string[] = [];
  for (let t = -H; t <= H; t += 3) {
    up.push(`${t + sx} ${f1(y + bone(t))}`);
    lo.unshift(`${t + sx} ${f1(y - bone(t))}`);
  }
  const ld = (s: number) => `M${s * FX} 0L${s * (FX - 2) + 6} -12L${s * (H - 4) + sx} ${y}`;
  return `<path d="${ld(-1)}${ld(1)}" fill="none" stroke-width="5.5" stroke-linejoin="round"/><path d="M${[...up, ...lo].join('L')}Z" stroke="none"/>`;
}

/** 動かない部分。前の 1 つは本体の後ろ、後の 1 つは本体の前に置く */
export const backSvg = (): string => boardSvg(shadow()) + lead(1);
export const frontSvg = (): string => lead(-1);
/** 本体の輪郭 */
export const OUTLINE = body.face(-E, E);

const face = (t0: number, t1: number, a0: number, a1: number, fill: string, o?: number) =>
  `<path d="${body.face(t0, t1, a0, a1)}" fill="${fill}"${o ? ` fill-opacity="${o}"` : ''}/>`;
/** 面ごとの明るさ。色を読み取る中央の広い範囲には重ねない */
const facets = (lo: string): string =>
  face(-E, E, -180, -66, '#fff', 0.2) +
  face(-E, E, -66, -42, '#fff', 0.34) +
  face(-E, E, 34, 60, lo, 0.2) +
  face(-E, E, 60, 180, lo, 0.42) +
  face(H - 9, E, -180, 180, lo, 0.1) +
  face(H - 4, E, -180, 180, lo, 0.14) +
  face(-E, -H + 7, -180, 180, '#fff', 0.16);

/** 金・銀の線の、面ごとの色 */
const METAL: Partial<Record<string, readonly string[]>> = {
  gd: ['#b98a2c', '#ffe9a6', '#d9a63c', '#a87a20', '#80590f'],
  sv: ['#8d949a', '#ffffff', '#b3bac0', '#878e94', '#5f666c'],
};
const CUTS = [-180, -62, -34, 18, 52, 180];

/** 本体の色と影の色。4 本は炭素皮膜、5・6 本は金属皮膜の抵抗器の色 */
const COAT = { c: ['#ecc79c', '#6b3d17'], m: ['#9accda', '#123c4c'] } as const;

/** 本体と色の線。帯なしは破線で囲む */
export function bandsSvg(c: Code): string {
  const [base, lo] = c.n === 4 ? COAT.c : COAT.m;
  let flat = '',
    metal = '';
  rolesOf(c.n).forEach((r, i) => {
    const k = keyOf(c, r),
      a = TX[c.n][i] - W / 2,
      b = a + W,
      m = METAL[k];
    if (k === 'no') metal += `<path class="r-no" d="${body.face(a + 1, b - 1, -84, 80)}"/>`;
    else if (m) metal += `<g data-c="${k}">${m.map((f, j) => face(a, b, CUTS[j], CUTS[j + 1], f)).join('')}</g>`;
    else flat += `<path data-c="${k}" d="${body.face(a, b)}" fill="${COLORS[k].fill}"/>`;
  });
  return `<path d="${OUTLINE}" fill="${base}"/>${flat}${facets(lo)}${metal}`;
}

/** 色の線ごとの、上の端 [x, y]・下の端 [x, y]・押せる範囲（線の形を左右へ広げた面。隣の線とは重ねない） */
export const spots = (c: Code): { up: Pt; lo: Pt; hit: string }[] =>
  TX[c.n].map((t, i, ts) => ({
    up: body.pt(t, -90),
    lo: body.pt(t, 90),
    hit: body.face(Math.max(t - 11, (t + (ts[i - 1] ?? -E)) / 2), Math.min(t + 11, (t + (ts[i + 1] ?? E)) / 2)),
  }));
