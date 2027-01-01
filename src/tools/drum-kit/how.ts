/**
 * しくみの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .drm-how にある:
 * drm-ln 線、drm-skin 膜、drm-shell 胴、drm-up・drm-dn 盛り上がった部分とへこんだ部分、drm-brass シンバル、drm-wood スティック、
 * drm-wire 響き線、drm-a・drm-b グラフの線、drm-tx 文字。
 * グラフの点（FORCE・ENERGY・LEVEL）は syn/ の計算の値で、test/drum-kit.test.ts が計算と比べる
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="drm-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const circle = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const g = (cls: string, body: string, style = ''): string =>
  `<g class="${cls}"${style && ` style="${style}"`}>${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
/** 左から描かれていく線 */
const drawn = (cls: string, ps: readonly XY[]): string => path(`${cls} drm-k-draw`, line(ps), ' pathLength="1"');
/** スティック。先が (x, y) で、右上へ伸びる */
const stick = (x: number, y: number): string =>
  g(
    'drm-k-hit',
    path('drm-wood', `M${f(x)} ${f(y)}l34 -17`) + circle('drm-tip', x, y, 2.6),
    `transform-origin:${f(x + 34)}px ${f(y - 17)}px`,
  );

/* 1: 上から見た膜。中央を叩いた形と、縁の近くを叩いた形 */
const R = 29,
  LX = 38,
  RX = 112,
  HY = 34;
const spots = (cls: string, x: number, y: number, rx: number, ry: number): string =>
  [1, 0.68, 0.36]
    .map((k) => `<ellipse class="${cls}" cx="${f(x)}" cy="${f(y)}" rx="${f(rx * k)}" ry="${f(ry * k)}"/>`)
    .join('');
const halves = (a: string, b: string): string =>
  `<g transform="rotate(35 ${RX} ${HY})">${spots(a, RX + 14, HY, 12, 22)}${spots(b, RX - 14, HY, 12, 22)}</g>`;
const edge = [RX + Math.cos(0.61) * 21, HY + Math.sin(0.61) * 21] as const;
const place =
  circle('drm-face-bg', LX, HY, R) +
  circle('drm-face-bg', RX, HY, R) +
  g('drm-k-even', spots('drm-up', LX, HY, 25, 25) + halves('drm-up', 'drm-dn')) +
  g('drm-k-odd', spots('drm-dn', LX, HY, 25, 25) + halves('drm-dn', 'drm-up')) +
  circle('drm-ring', LX, HY, R) +
  circle('drm-ring', RX, HY, R) +
  circle('drm-spot', LX, HY, 3) +
  circle('drm-spot', edge[0], edge[1], 3) +
  text(LX, 80, '中央') +
  text(RX, 80, '縁の近く');

/** 2: スネアの中央を弱く・強く叩いたときに、スティックが膜を押す力 [N]。FORCE_MS ミリ秒ごと */
export const FORCE = {
  weak: [0, 1.1, 3, 4.8, 6.3, 7.3, 8, 8.1, 7.9, 7.2, 6.3, 5.3, 4.1, 3, 1.9, 1, 0.3, 0],
  hard: [0, 16.7, 32, 42.2, 47.8, 49.4, 47.4, 42.6, 35.9, 28, 19.8, 12.1, 5.6, 1, 0],
};
export const FORCE_MS = 1 / 6;
const push = (list: readonly number[]): XY[] => list.map((v, i) => [26 + i * FORCE_MS * 36, 66 - v * 1.05]);
const force =
  path('drm-ln', 'M26 8V66H142') +
  drawn('drm-a', push(FORCE.hard)) +
  drawn('drm-b', push(FORCE.weak)) +
  text(94, 24, '強く叩く') +
  text(121, 52, '弱く叩く') +
  text(12, 14, '力') +
  text(132, 80, '時間');

/* 3: 横から見た太鼓。叩いた膜に続いて、裏側の膜も揺れる */
const skin = (y: number, cls: string): string =>
  g(cls, path('drm-skin', `M24 ${y}Q64 ${y + 14} 104 ${y}`), `transform-origin:0 ${y}px`);
const air =
  path('drm-shell', 'M24 20V64M104 20V64') +
  [0, 1, 2]
    .map((r) => [0, 1, 2, 3, 4].map((i) => circle('drm-air', 38 + i * 13, 36 + r * 9, 1.7)).join(''))
    .map((row, i) => g(`drm-k-air`, row, `--n:${i}`))
    .join('') +
  skin(20, 'drm-k-top') +
  skin(64, 'drm-k-bottom') +
  stick(64, 23) +
  text(127, 27, '叩く膜') +
  text(127, 47, '空気') +
  text(127, 70, '裏側の膜', 'drm-tight');

/* 4: 裏側の膜を拡大し、響き線が離れてはぶつかる様子 */
const wire = (y: number): string => {
  let d = `M14 ${y}`;
  for (let i = 0; i < 20; i++) d += `q3 ${i % 2 ? 5 : -5} 6 0`;
  return path('drm-wire', d);
};
const wires =
  g('drm-k-shiver', path('drm-skin', 'M10 30Q75 38 140 30'), 'transform-origin:0 30px') +
  g('drm-k-bounce', wire(47)) +
  path('drm-spark', 'M44 40l-3 -3M75 42v-4M106 40l3 -3') +
  text(75, 19, '裏側の膜') +
  text(75, 68, '響き線');

/** 5: ハイハットを普通の強さで叩いた後の音の大きさ [dB]。LEVEL_AT 秒の値で、叩いた直後を 0 とする */
export const LEVEL = { shut: [0, -13, -21, -34, -47], open: [0, -10, -11, -13, -16, -19, -23] };
export const LEVEL_AT = [0, 0.05, 0.1, 0.2, 0.3, 0.6, 1];
const cym = (x: number, y: number, up: number): string => {
  const s = (v: number): string => f(y - v * up);
  return path(
    'drm-brass',
    `M${x - 27} ${f(y)}Q${x - 16} ${s(4)} ${x - 8} ${s(5)}Q${x} ${s(14)} ${x + 8} ${s(5)}Q${x + 16} ${s(4)} ${x + 27} ${f(y)}`,
  );
};
const fall = (x: number, list: readonly number[]): XY[] => list.map((v, i) => [x + LEVEL_AT[i] * 52, 44 - v * 0.48]);
const hats = [
  { x: 38, gap: 1, list: LEVEL.shut, s: 'クローズ' },
  { x: 112, gap: 5, list: LEVEL.open, s: 'オープン' },
]
  .map(
    ({ x, gap, list, s }) =>
      path('drm-ln', `M${x} 2V34`) +
      cym(x, 19 - gap, 1) +
      cym(x, 19 + gap, -1) +
      path('drm-ln', `M${x - 27} 40V68H${x + 29}`) +
      drawn('drm-a', fall(x - 26, list)) +
      text(x, 80, s),
  )
  .join('');

/** 6: クラッシュを強く叩いた後の、700 Hz より低い揺れと 2.5〜6 kHz の揺れのエネルギー [dB]。ENERGY_AT ミリ秒の値 */
export const ENERGY = {
  low: [25, 25.8, 25.9, 25.7, 25, 23.9, 22.5, 20.1, 16.2],
  high: [8.5, 8.5, 8.7, 9.4, 11.1, 13.2, 14.4, 13.7, 9.5],
};
export const ENERGY_AT = [2, 5, 10, 20, 40, 80, 150, 300, 600];
const grow = (list: readonly number[]): XY[] =>
  list.map((v, i) => [14 + (Math.log(ENERGY_AT[i] / 2) / Math.log(300)) * 122, 78 - v * 2.5]);
const cascade =
  path('drm-ln', 'M10 6V68H142') +
  drawn('drm-b', grow(ENERGY.low)) +
  drawn('drm-a', grow(ENERGY.high)) +
  text(42, 28, '低い音') +
  text(42, 50, '高い音') +
  text(132, 80, '時間');

export const STEPS: readonly HowStep[] = [
  {
    h: '叩く場所で揺れが変わる',
    fig: svg(place),
    p: '中央を叩くと主に膜の全体が同じ向きに動き、縁の近くを叩くと盛り上がる部分とへこむ部分に分かれる揺れも加わります。',
    anim: true,
  },
  {
    h: '強いほど高い音が増える',
    fig: svg(force),
    p: '強く叩くとスティックが膜に触れる時間が短くなり、細かい揺れも強くなります。',
    anim: true,
  },
  {
    h: '裏側の膜も一緒に揺れる',
    fig: svg(air),
    p: '叩いた膜が胴の中の空気を押し、裏側の膜も揺れます。',
    anim: true,
  },
  {
    h: '響き線が膜に当たる',
    fig: svg(wires),
    p: 'スネアの響き線は裏側の膜に何度も当たり、「ザッ」という音を加えます。',
    anim: true,
  },
  {
    h: '閉じると音が短くなる',
    fig: svg(hats),
    p: 'ハイハットを閉じると 2 枚のシンバルが触れ合い、揺れがすぐに止まります。',
    anim: true,
  },
  {
    h: '高い音が遅れて強まる',
    fig: svg(cascade),
    p: 'クラッシュを強く叩くと、ゆっくりした大きな揺れが細かい揺れを起こし、高い音が少し遅れて強くなります。',
    anim: true,
  },
];
