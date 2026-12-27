/**
 * 「しくみ」の工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .mbx-how にある:
 * mbx-br 真鍮、mbx-st 鋼、mbx-pb おもり、mbx-pn ピン、mbx-ln 線、mbx-wv 音の波、mbx-gh 揺れの幅、mbx-tx 文字。
 * 押すと動く部品には mbx-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { BAR_RATIO, FAN_RATIO } from './shapes';
import { gearOutline } from './solid';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="mbx-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const circle = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${r}"/>`;
const rect = (cls: string, x: number, y: number, w: number, h: number, r = 1): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}"/>`;
const g = (cls: string, body: string, style = ''): string =>
  `<g class="${cls}"${style && ` style="${style}"`}>${body}</g>`;
/** (x, y) を中心に回る部品 */
const about = (x: number, y: number): string => `transform-origin:${f(x)}px ${f(y)}px`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const deg = (a: number): number => (a * Math.PI) / 180;
/** 中心から角度 a [度]（右が 0、上が負）の点 */
const polar = (x: number, y: number, r: number, a: number): XY => [x + r * Math.cos(deg(a)), y + r * Math.sin(deg(a))];
const gear = (cls: string, x: number, y: number, r: number, n: number, turn = 0): string =>
  path(
    cls,
    `${line(
      gearOutline(r, n, 2.4).map(([a, b]) => {
        const c = Math.cos(turn),
          s = Math.sin(turn);
        return [x + a * c - b * s, y + a * s + b * c];
      }),
    )}Z`,
  );
/** 音の波。n は山の数 */
const wave = (x: number, y: number, w: number, n: number, h: number): string =>
  path(
    'mbx-wv mbx-k-draw',
    line(Array.from({ length: n * 12 + 1 }, (_, i) => [x + (w * i) / (n * 12), y - h * Math.sin((i / 6) * Math.PI)])),
    ' pathLength="1"',
  );
/** 円筒の断面に立てたピン。根元から先まで */
const pin = (x: number, y: number, r: number, l: number, a: number): string =>
  path('mbx-pn', line([polar(x, y, r - 1, a), polar(x, y, r + l, a)]));

/* 1: ぜんまいの筒が歯車で円筒を回す。A が筒の中心、B が円筒の中心 */
const A: XY = [40, 36],
  B: XY = [82, 36],
  spiral = path(
    'mbx-ln mbx-coil',
    line(Array.from({ length: 127 }, (_, i) => polar(...A, 4.5 + (i / 126) * 17.5, i * 12))),
  ),
  TEETH = 33,
  PIN_TEETH = Math.round(TEETH / BAR_RATIO),
  drive =
    g(
      'mbx-k-drum',
      circle('mbx-br', ...B, 24) + [10, 62, 110, 165, 215, 262, 318].map((a) => pin(...B, 24, 4.5, a)).join(''),
      about(...B),
    ) +
    g('mbx-k-bar', gear('mbx-br', ...A, 30.6, TEETH) + circle('mbx-in', ...A, 24) + spiral, about(...A)) +
    g('mbx-k-drum', gear('mbx-st', ...B, 11.2, PIN_TEETH, Math.PI / PIN_TEETH), about(...B)) +
    circle('mbx-ax', ...B, 2.4) +
    circle('mbx-ax', ...A, 2.4) +
    text(126, 39, '円筒') +
    text(40, 81, 'ぜんまい');

/* 円筒と歯を横から見た絵。歯の根元は (130, 45)、先は x = 62 */
const C: XY = [34, 50],
  R = 24,
  TOOTH = { x: 62, y: 45, root: 124 };
const tooth = (cls: string): string =>
  g(cls, rect('mbx-st', TOOTH.x, TOOTH.y - 1.5, TOOTH.root - TOOTH.x + 2, 3), about(TOOTH.root, TOOTH.y));
const block = rect('mbx-br', TOOTH.root, 47, 20, 28, 0) + rect('mbx-st', TOOTH.root, 42.5, 20, 5, 0);
const ghost = (cls: string): string =>
  path(
    cls,
    `M${TOOTH.root} ${TOOTH.y}Q90 ${TOOTH.y} ${TOOTH.x} ${TOOTH.y - 7}V${TOOTH.y + 7}Q90 ${TOOTH.y} ${TOOTH.root} ${TOOTH.y}Z`,
  );
const drum = (cls: string, at: number): string =>
  circle('mbx-br', ...C, R) +
  g(cls, pin(...C, R, 5, at) + pin(...C, R, 5, at + 150) + pin(...C, R, 5, at + 235), about(...C)) +
  circle('mbx-ax', ...C, 2.4);

/* 2: ピンが歯を持ち上げて離す */
const pluck =
  drum('mbx-k-lift', -32) +
  ghost('mbx-gh mbx-k-after') +
  tooth('mbx-k-pluck') +
  block +
  path('mbx-ln', 'M12 27A32 32 0 0 0 5 38M5 38L4 32M5 38L10.500 35.500') +
  text(34, 14, '円筒') +
  text(94, 34, '歯');

/* 3: 歯の長さと音の高さ。上から見た歯 */
const lengths =
  [44, 40, 36, 32, 28, 24, 20]
    .map((l, i) => g('mbx-k-each', rect('mbx-st', 20 + i * 16.5, 62 - l, 11, l + 2), `--n:${i}`))
    .join('') +
  rect('mbx-st', 12, 62, 126, 10) +
  wave(12, 9, 42, 2, 4) +
  wave(94, 9, 42, 7, 4) +
  text(33, 82.5, '低い音') +
  text(116, 82.5, '高い音');

/* 4: 先のおもり。同じ長さの歯を並べる */
const held = (y: number, lead: boolean, cls: string): string =>
  rect('mbx-br', 6, y - 7, 12, 16, 0) +
  g(cls, rect('mbx-st', 16, y - 1.5, 62, 3) + (lead ? rect('mbx-pb', 62, y + 1.5, 14, 9) : ''), about(17, y));
const weight =
  held(24, false, 'mbx-k-fast') +
  held(58, true, 'mbx-k-slow') +
  wave(92, 24, 50, 7, 5) +
  wave(92, 58, 50, 2, 5) +
  text(47, 13, 'おもりなし') +
  text(47, 81, 'おもりあり');

/* 5: 次のピンの直前に、ダンパーが揺れを止める */
const damper =
  drum('mbx-k-near', 0) +
  ghost('mbx-gh mbx-k-before') +
  tooth('mbx-k-ring') +
  g('mbx-k-wire', path('mbx-wire', `M116 58C96 58 78 54 ${TOOTH.x + 1} ${TOOTH.y + 3}`), about(116, 58)) +
  rect('mbx-ax', 113, 55, 12, 6) +
  block +
  text(94, 34, '歯') +
  text(88, 71, 'ダンパー');

/* 6: 同じ音の歯を 2 本にして打ち分ける。円筒を開いた図 */
const sheet = (y: number, rows: number, pins: readonly (readonly [number, number, boolean?])[]): string =>
  rect('mbx-br', 26, y, 118, rows * 13, 0) +
  Array.from(
    { length: rows },
    (_, i) => rect('mbx-st', 6, y + i * 13 + 1, 18, 11) + text(15, y + i * 13 + 10, 'ソ', 'mbx-key'),
  ).join('') +
  (rows > 1 ? path('mbx-rule', `M26 ${y + 13}h118`) : '') +
  pins
    .map(([x, r, bad]) => {
      const cy = y + r * 13 + 6.5;
      return (
        circle(bad ? 'mbx-bad' : 'mbx-dot', x, cy, 3.4) +
        (bad ? path('mbx-x', `M${x - 1.6} ${cy - 1.6}l3.2 3.2m0 -3.2l-3.2 3.2`) : '')
      );
    })
    .join('');
const twin =
  sheet(14, 1, [
    [42, 0],
    [60, 0, true],
    [78, 0],
    [96, 0, true],
    [114, 0],
    [132, 0, true],
  ]) +
  sheet(48, 2, [
    [42, 1],
    [60, 0],
    [78, 1],
    [96, 0],
    [114, 1],
    [132, 0],
  ]) +
  path('mbx-now mbx-k-sweep', 'M138 11V30M138 45V77') +
  text(85, 9, '1 本では間に合わない', 'mbx-sm') +
  text(85, 42.5, '2 本で交互に鳴らす', 'mbx-sm');

/* 7: 羽根が速さを抑える */
const governor =
  g(
    'mbx-k-drum',
    circle('mbx-br', 32, 40, 23) + [20, 75, 140, 200, 250, 310].map((a) => pin(32, 40, 23, 4.5, a)).join(''),
    about(32, 40),
  ) +
  circle('mbx-ax', 32, 40, 2.4) +
  path('mbx-ln', 'M64 40H78M74 36.500L78 40L74 43.500') +
  path('mbx-ln', 'M112 14V68M104 68H120') +
  path('mbx-ln', 'M108 52l8 -2.500M108 56.500l8 -2.500M108 61l8 -2.500') +
  g('mbx-k-fan', rect('mbx-st', 92, 18, 17, 22) + rect('mbx-st', 115, 18, 17, 22), about(112, 29)) +
  path(
    'mbx-air',
    'M88 16C84 22 84 36 88 42M83 19C80 25 80 33 83 39M136 16C140 22 140 36 136 42M141 19C144 25 144 33 141 39',
  ) +
  text(112, 9, '空気の抵抗', 'mbx-sm') +
  text(32, 81, '円筒 1 周') +
  text(112, 81, `羽根 ${FAN_RATIO} 回転`);

/* 8: 箱の板が空気を揺らす */
const machine = (x: number, y: number): string =>
  rect('mbx-br', x - 15, y - 4, 30, 4, 0) +
  circle('mbx-br', x - 6, y - 11, 7) +
  rect('mbx-st', x + 1, y - 11, 13, 3) +
  rect('mbx-br', x + 8, y - 8, 6, 5, 0);
const arcs = (x: number, y: number, rs: readonly number[]): string =>
  rs
    .map((r, i) =>
      g(
        'mbx-k-arc',
        path('mbx-wv', `M${f(x - r * 0.8)} ${f(y - r * 0.6)}A${r} ${r} 0 0 1 ${f(x + r * 0.8)} ${f(y - r * 0.6)}`),
        `--n:${i};${about(x, y)}`,
      ),
    )
    .join('');
const box =
  machine(32, 66) +
  arcs(32, 60, [22, 28]) +
  machine(106, 52) +
  rect('mbx-wood', 76, 52, 60, 15, 1) +
  rect('mbx-in', 80, 56, 52, 8, 1) +
  arcs(106, 58, [32, 40, 48]) +
  text(32, 81, '機械だけ') +
  text(106, 81, '箱に付ける');

export const STEPS: readonly HowStep[] = [
  {
    h: 'ぜんまいが円筒を回す',
    fig: svg(drive),
    p: '巻いたぜんまいがほどける力を歯車で伝え、円筒をゆっくり回します。',
    anim: true,
  },
  {
    h: 'ピンが歯をはじく',
    fig: svg(pluck),
    p: 'ピンが鋼の歯の先を持ち上げ、外れた歯が細かく揺れて音を出します。',
    anim: true,
  },
  {
    h: '長い歯ほど音が低い',
    fig: svg(lengths),
    p: '長い歯はゆっくり揺れて低い音になり、短い歯は速く揺れて高い音になります。',
    anim: true,
  },
  {
    h: 'おもりで音を下げる',
    fig: svg(weight),
    p: '低い音の歯は長さだけでは足りないので、先に鉛などのおもりを付けて揺れを遅くします。',
    anim: true,
  },
  {
    h: 'ダンパーが揺れを止める',
    fig: svg(damper),
    p: '揺れる歯にピンが触れると雑音が出るので、その直前にダンパーを押し当てて止めます。',
    anim: true,
  },
  {
    h: '同じ音の歯を打ち分ける',
    fig: svg(twin),
    p: '1 本の歯は続けて速くはじけないので、同じ音の歯を並べて交互に鳴らします。',
    anim: true,
  },
  {
    h: '羽根が速さを保つ',
    fig: svg(governor),
    p: '羽根は速く回るほど空気の抵抗が増えるので、円筒はほぼ同じ速さで回ります。',
    anim: true,
  },
  {
    h: '箱が音を大きくする',
    fig: svg(box),
    p: '細い歯の揺れを箱の広い板へ伝えると、空気が大きく動いて音が大きくなります。',
    anim: true,
  },
];
