/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css の .is-how にある:
 * is-h-ln 線、is-h-gd 目安の線、is-h-ray 光、is-h-body カメラの本体、is-h-gl レンズ、is-h-ss センサー、is-h-dot 光の点、
 * is-h-off 補正なし、is-h-fix 補正、is-h-wire コイルの切り口、is-h-n・is-h-s 磁石の N 極・S 極、is-h-ar 矢印、is-h-tx 文字。
 * 押すと動く部品には is-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const rect = (c: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${c}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${more}/>`;
const dot = (c: string, x: number, y: number, r: number): string =>
  `<circle class="${c}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const text = (x: number, y: number, s: string, c = ''): string =>
  `<text class="is-h-tx${c && ` ${c}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (c: string, body: string, more = ''): string => `<g class="${c}"${more}>${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;
/** 中心 (x, y)、高さの半分 h の凸レンズ */
const lens = (x: number, y: number, h: number, w = 4): string =>
  path('is-h-gl', `M${x} ${y - h}Q${x + w * 2} ${y} ${x} ${y + h}Q${x - w * 2} ${y} ${x} ${y - h}Z`);
/** (x, y) を先とする矢じり。向きは上・下・左・右 */
const HEAD = { u: 'l-3 4m3 -4l3 4', d: 'l-3 -4m3 4l3 -4', l: 'l4 -3m-4 3l4 3', r: 'l-4 -3m4 3l-4 3' } as const;
const arrow = (a: XY, b: XY, to: keyof typeof HEAD, both = false): string =>
  `${line([a, b])}${HEAD[to]}${both ? `M${f(a[0])} ${f(a[1])}${HEAD[({ u: 'd', d: 'u', l: 'r', r: 'l' } as const)[to]]}` : ''}`;

/* 1: 角度の変化が像のずれになる。レンズの中心を軸に傾ける */
const tilt = svg(
  g(
    'is-k-tilt is-h-tilt',
    rect('is-h-body', 22, 24, 62, 38, ' rx="4"') +
      rect('is-h-ss', 27, 26, 4, 34) +
      lens(84, 43, 18) +
      path('is-h-gd', 'M31 43H84'),
  ) +
    path('is-h-ray', 'M150 43H31') +
    dot('is-h-dot', 31, 43, 3) +
    dot('is-h-dot', 150, 43, 3) +
    text(139, 33, '光の点') +
    text(24, 83, 'センサー') +
    text(94, 83, 'レンズ'),
);

/* 2: 焦点距離と、像のずれの大きさ */
const ANGLE = Math.tan((9 * Math.PI) / 180);
const camera = (y: number, len: number, name: string): string => {
  const x = 118 - len,
    d = len * ANGLE;
  return (
    rect('is-h-ss', x - 4, y - 5, 4, 30) +
    lens(118, y, 11, 3) +
    path('is-h-gd', `M${f(x)} ${y}H136`) +
    g(
      '',
      path(
        'is-h-ray is-k-swing',
        line([
          [-len, d],
          [18, -18 * ANGLE],
        ]),
      ),
      ` transform="translate(118 ${y})"`,
    ) +
    path('is-h-ar', arrow([x - 9, y], [x - 9, y + d], 'd')) +
    text(145, y + 13, name)
  );
};
const focal = svg(camera(13, 34, '短い') + camera(54, 96, '長い'));

/* 3: 露光の長さと、写る跡 */
const WANDER = 'M0 0C6 -9 14 -10 17 -3S13 13 22 14S36 2 41 6';
const exposure = svg(
  rect('is-h-photo', 8, 12, 64, 50, ' rx="2"') +
    rect('is-h-photo', 88, 12, 64, 50, ' rx="2"') +
    path('is-h-star', 'M20 34l1.500 -2.500', ' pathLength="1"') +
    g('', path('is-h-star is-k-draw', WANDER, ' pathLength="1"'), ' transform="translate(100 34)"') +
    text(40, 77, '1/500 秒') +
    text(120, 77, '1/15 秒'),
);

/* 4: 振動するおもりが、回転で横へ振れる */
const gyro = svg(
  rect('is-h-body', 34, 8, 72, 70, ' rx="4"') +
    path('is-h-ln', `M34 43${'l3 -5l6 10l3 -5'.repeat(6)}`) +
    g('is-k-side', g('is-k-buzz', rect('is-h-mass', 58, 31, 24, 24, ' rx="2"'))) +
    path('is-h-ar', arrow([60, 22], [80, 22], 'r', true)) +
    path('is-h-ar is-h-force', arrow([92, 32], [92, 56], 'd', true)) +
    path('is-h-ar', 'M118 20A34 34 0 0 1 118 66l1 -5m-1 5l5 -1.500') +
    text(143, 46, '回転') +
    text(16, 46, 'おもり', 'is-h-sm'),
);

/* 5: 角速度を足し合わせて角度にする */
const rate = (x: number): number => 9 * Math.sin(x / 9) + 5 * Math.sin(x / 4.2 + 1);
const RATE = Array.from({ length: 53 }, (_, i): XY => [44 + i * 2, 24 - rate(i * 2)]);
let turned = 0;
const ANGLES = RATE.map(([x, y]): XY => {
  turned += 24 - y;
  return [x, 74 - turned * 0.24];
});
const adding = svg(
  path('is-h-gd', 'M44 24H150M44 74H150') +
    path('is-h-off is-k-draw', line(RATE), ' pathLength="1"') +
    path('is-h-fix is-k-draw', line(ANGLES), ' pathLength="1"') +
    text(21, 27, '角速度') +
    text(21, 66, '傾き'),
);

/* 6: 磁石とコイルで、補正レンズを光の道筋と直角に動かす。磁石は左右で極が逆で、コイルの行きと帰りに同じ向きの力が働く */
const magnet = (y: number, near: 'n' | 's'): string =>
  rect(`is-h-${near}`, 14, y, 20, 13) + rect(`is-h-${near === 'n' ? 's' : 'n'}`, 34, y, 20, 13);
const drive = svg(
  magnet(14, 'n') +
    magnet(50, 's') +
    path('is-h-ray', 'M104 6V54M118 6V54') +
    g(
      'is-k-pull',
      rect('is-h-frame', 14, 34, 122, 9, ' rx="3"') +
        dot('is-h-wire', 25, 38.5, 3.4) +
        dot('is-h-wire', 45, 38.5, 3.4) +
        rect('is-h-hall', 66, 35.5, 6, 6) +
        path('is-h-gl', 'M89 38.5Q111 24 133 38.5Q111 53 89 38.5Z'),
    ) +
    path('is-h-ar', arrow([62, 22], [82, 22], 'r', true)) +
    path('is-h-gd', 'M69 43V57') +
    text(34, 76, '磁石とコイル', 'is-h-sm') +
    text(81, 66, '位置センサー', 'is-h-sm') +
    text(134, 66, '補正レンズ', 'is-h-sm'),
);

/* 7: 補正の 2 つの方式。どちらも傾いた光を、センサーの同じ位置（マーク）に当てる */
const half = (x: number, name: string, sensor: boolean): string => {
  const y = 38,
    d = 7;
  return (
    rect('is-h-body', x + 6, 10, 56, 56, ' rx="4"') +
    lens(x + 62, y, 17, 3.5) +
    g(
      sensor ? 'is-k-drop' : '',
      rect('is-h-ss', x + 11, y - 15 + (sensor ? d : 0), 4, 30) +
        path('is-h-tick', `M${x + 9} ${y + (sensor ? d : 0)}h8`),
    ) +
    (sensor
      ? path(
          'is-h-ray',
          line([
            [x + 76, y - 2],
            [x + 62, y],
            [x + 15, y + d],
          ]),
        ) + dot('is-h-dot', x + 15, y + d, 2.6)
      : g('is-k-lift', lens(x + 38, y - 4, 10, 3)) +
        path(
          'is-h-gd is-k-show',
          line([
            [x + 38, y + 3.6],
            [x + 15, y + d],
          ]),
        ) +
        path(
          'is-h-ray',
          line([
            [x + 76, y - 2],
            [x + 62, y],
            [x + 38, y + 3.6],
            [x + 15, y],
          ]),
        ) +
        dot('is-h-dot', x + 15, y, 2.6)) +
    text(x + 36, 80, name)
  );
};
const ways = svg(half(0, 'レンズシフト', false) + half(80, 'センサーシフト', true));

/* 8: 可動範囲の端。揺れが限界を超えた分だけ残る */
const TOP = 26;
const WAVE = Array.from(
  { length: 71 },
  (_, i): XY => [10 + i * 2, 74 - 33 * (1 - Math.cos(i / 11.1)) * (0.75 + i / 280)],
);
const limit = svg(
  path('is-h-gd', `M10 ${TOP}H150M10 74H150`) +
    path(
      'is-h-left is-k-show',
      `${line(WAVE.filter(([, y]) => y <= TOP))}Z`,
      ' style="--how-e:linear(0,0 62%,1 72%,1)"',
    ) +
    path('is-h-off is-k-draw', line(WAVE), ' pathLength="1"') +
    path('is-h-fix is-k-draw', line(WAVE.map(([x, y]) => [x, Math.max(TOP, y)])), ' pathLength="1"') +
    text(10, 20, '可動範囲の端', 'is-h-st is-h-sm') +
    text(131, 20, '残る揺れ', 'is-h-sm') +
    text(80, 46, '部品の動き', 'is-h-sm'),
);

export const STEPS: readonly HowStep[] = [
  {
    h: '傾きと像のずれ',
    fig: tilt,
    p: 'カメラが傾くとセンサーも一緒に動き、同じ光の点が別の場所に当たります。',
    anim: 4,
  },
  {
    h: '焦点距離とずれ',
    fig: focal,
    p: 'レンズからセンサーまでの距離（ほぼ焦点距離）が長いほど、同じ傾きでも像は大きくずれます。望遠ほどぶれやすいのはこのためです。',
    anim: 4,
  },
  {
    h: 'シャッター速度とぶれ',
    fig: exposure,
    p: 'シャッターが開いている間に像が動くと、光の点が線になって写ります。',
    anim: 4,
  },
  {
    h: '揺れの測定',
    fig: gyro,
    p: 'ジャイロセンサーの中ではおもりが振動しています。カメラが回ると振動と直角の向きに力が働き、その大きさから回転の速さ（角速度）が分かります。',
    anim: 4,
  },
  {
    h: '傾きの計算',
    fig: adding,
    p: '角速度を細かい時間ごとに足し合わせると、カメラの傾きが分かります。',
    anim: 4,
  },
  {
    h: '補正レンズを動かすしくみ',
    fig: drive,
    p: 'コイルに電流を流すと磁石との間に力が働き、補正レンズが動きます。位置は位置センサーで測り、目標に合わせます。',
    anim: 4,
  },
  {
    h: '補正の 2\u00a0つの方式',
    fig: ways,
    p: 'レンズシフトは補正レンズで光を曲げて像を元の位置へ戻し、センサーシフトはセンサーを動かして像を追いかけます。',
    anim: 4,
  },
  {
    h: '補正しきれないぶれ',
    fig: limit,
    p: '可動範囲を超えた分の揺れは、ぶれとして写ります。速すぎる揺れには部品の動きが遅れ、被写体の動きは測っていないので補正できません。',
    anim: 4,
  },
];
