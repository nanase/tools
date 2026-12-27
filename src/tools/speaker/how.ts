/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG で、右がスピーカの前。線と塗りの class は style.css にある:
 * spk-h-mag 磁石と鉄、spk-h-coil コイルと電流、spk-h-cone コーン、spk-h-edge エッジ、spk-h-wood 箱、
 * spk-h-push 空気を押す音、spk-h-pull 空気を引く音、spk-h-ax 目盛り、spk-h-tx 文字。
 * 押すと動く部品には spk-k-* を付ける（動きは style.css の keyframes）
 */
import type { HowStep } from '@lib/ui/how';

const TAU = 2 * Math.PI;
const f = (v: number): string => String(Math.round(v * 100) / 100);
const path = (c: string, d: string, ex = ''): string => `<path class="${c}" d="${d}"${ex}/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="spk-h-tx" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${s}</text>`;
const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;
const at = (x: number, y: number, k: number, s: string): string =>
  `<g transform="translate(${f(x)} ${f(y)})${k === 1 ? '' : ` scale(${k})`}">${s}</g>`;
/** 左から順に描く線（pathLength を 1 にそろえ、破線をずらして見せる） */
const draw = (c: string, d: string): string => path(`${c} spk-k-draw`, d, ' pathLength="1"');
/** 矢印。(x, y) から横へ w 伸びる */
const arrow = (c: string, x: number, y: number, w: number): string => {
  const s = Math.sign(w);
  return path(c, `M${f(x)} ${f(y)}h${f(w - 3 * s)}m${f(-3 * s)} -4.5l${f(6 * s)} 4.5l${f(-6 * s)} 4.5`);
};

/** ユニットの断面。取り付ける面の中心が原点で、コーンの半径は 20 */
const magnet = path('spk-h-mag', 'M-36 -15H-20V-7H-30V-4H-20V4H-30V7H-20V15H-36Z'),
  moving =
    path('spk-h-coil', 'M-28 -5.5H-20M-28 5.5H-20') +
    path('spk-h-cone', 'M-20 -5.5H-14L0 -19M-20 5.5H-14L0 19M-14 -5.5Q-8 0 -14 5.5'),
  edge = path('spk-h-edge', 'M0 -19q2.5 -4.5 5 0M0 19q2.5 4.5 5 0');
const driver = (cls = 'spk-k-out'): string => `${magnet}${edge}<g class="${cls}">${moving}</g>`;
/** (x, y) から右（s が負なら左）へ広がる音。r は半径の並び */
const waves = (c: string, x: number, y: number, s: number, rs: readonly number[], a = 0.75): string =>
  rs
    .map((r, i) =>
      path(
        `${c} spk-k-in`,
        `M${f(x + s * r * Math.cos(a))} ${f(y - r * Math.sin(a))}A${r} ${r} 0 0 ${s > 0 ? 1 : 0} ${f(x + s * r * Math.cos(a))} ${f(y + r * Math.sin(a))}`,
        ` style="--how-e:linear(0,0 ${20 + i * 12}%,1 ${40 + i * 12}%,1)"`,
      ),
    )
    .join('');

/* 1: 磁石のすき間のコイルに、前向きの力が働く */
const force = svg(
  '磁石のすき間にあるコイルに電流が流れ、前向きの力が働く様子',
  at(
    76,
    40,
    1.9,
    path('spk-h-mag', 'M-36 -15H-20V-7H-30V-4H-20V4H-30V7H-20V15H-36Z') +
      `<g class="spk-k-out">${path('spk-h-coil', 'M-29 -5.5H-20M-29 5.5H-20')}${path('spk-h-cone', 'M-20 -5.5H-12M-20 5.5H-12M-12 -5.5Q-7 0 -12 5.5')}</g>`,
  ) +
    `<g class="spk-k-in">${arrow('spk-h-push', 74, 40, 34)}</g>` +
    text(114, 43.5, '力', 'start') +
    text(22, 83, '磁石', 'middle') +
    text(58, 83, 'コイル', 'middle'),
);

/* 2: コーンが空気を押し引きし、濃い所と薄い所が伝わる */
const press = svg(
  'コーンが前後に動き、空気の濃い所と薄い所が右へ伝わる様子',
  at(44, 38, 1, driver('spk-k-out')) +
    `<g class="spk-k-flow">${Array.from({ length: 19 }, (_, i) => {
      const u = i / 18,
        x = 56 + 98 * u + 3.6 * Math.sin(TAU * 2.5 * u);
      return path(
        Math.cos(TAU * 2.5 * u) < 0 ? 'spk-h-push' : 'spk-h-pull',
        `M${f(x)} 16V60`,
        ' style="stroke-width:1.4"',
      );
    }).join('')}</g>` +
    text(105, 76, '空気の濃い所と薄い所'),
);

/* 3: 後ろの逆向きの音が縁を回り込む */
const both = svg(
  '箱のないユニットの前と後ろに逆向きの音が出て、縁を回り込む様子',
  at(82, 40, 1, driver()) +
    waves('spk-h-push', 78, 40, 1, [22, 34, 46]) +
    waves('spk-h-pull', 62, 40, -1, [22, 32, 42]) +
    draw('spk-h-turn', 'M58 16C68 2 96 2 104 14') +
    draw('spk-h-turn', 'M58 64C68 78 96 78 104 66') +
    text(140, 78, '前') +
    text(18, 78, '後ろ'),
);

/** 箱の断面。前の板の穴はユニットの分だけ空ける */
const crate = (x: number, y0: number, y1: number, holes: readonly (readonly [number, number])[]): string => {
  let front = `M85 ${y0}`;
  for (const [a, b] of holes) front += `V${a}M85 ${b}`;
  return path('spk-h-wood', `M85 ${y0}H${x}V${y1}H85M${front.slice(1)}V${y1}`);
};
/* 4: 密閉型 */
const closed = svg(
  '箱が後ろの音を閉じ込め、前の音だけが外へ出る様子',
  path('spk-h-in spk-k-in', 'M32 7H83V67H32Z') +
    crate(30, 5, 69, [[16, 58]]) +
    at(82, 37, 1, driver()) +
    waves('spk-h-push', 80, 37, 1, [24, 38, 52], 0.65) +
    text(57, 84, '中の空気がばねになる'),
);

/* 5: バスレフ型 */
const vented = svg(
  '箱の中の空気がポートの空気を押し、コーンと同じ向きに外へ出る様子',
  path('spk-h-in spk-k-in', 'M32 6H83V78H32Z') +
    crate(30, 4, 80, [
      [9, 50],
      [59, 73],
    ]) +
    path('spk-h-wood', 'M85 59H56M85 73H56') +
    at(82, 29.5, 0.94, driver()) +
    waves('spk-h-push', 80, 29.5, 1, [24, 38], 0.6) +
    `<g class="spk-k-out">${arrow('spk-h-push', 64, 66, 38)}</g>` +
    text(112, 69.5, 'ポート', 'start'),
);

/* 6: 2 ウェイ */
const wave = (x: number, w: number, y: number, a: number, n: number): string =>
  `M${Array.from({ length: 81 }, (_, i) => `${f(x + (w * i) / 80)} ${f(y - a * Math.sin((TAU * n * i) / 80))}`).join('L')}`;
const pair = svg(
  '高い音がツイータへ、低い音がウーファへ分かれる様子',
  crate(30, 4, 80, [
    [9, 27],
    [33, 74],
  ]) +
    at(82, 18, 0.42, driver('spk-k-tiny')) +
    at(82, 53.5, 0.94, driver()) +
    draw('spk-h-pull', wave(96, 58, 18, 5, 9)) +
    draw('spk-h-push', wave(96, 58, 53.5, 13, 1.5)) +
    text(125, 34, 'ツイータ') +
    text(125, 80, 'ウーファ'),
);

export const STEPS: readonly HowStep[] = [
  {
    h: 'コイルに働く力',
    fig: force,
    anim: 3.5,
    p: '磁石のすき間にあるコイルに電流を流すと、電流の向きに応じて前か後ろへ力が働きます。',
  },
  {
    h: 'コーンと空気',
    fig: press,
    anim: 4,
    p: 'コイルにつながったコーンが前後に動き、空気の濃い所と薄い所を作って音にします。',
  },
  {
    h: '前と後ろの音',
    fig: both,
    anim: 4,
    p: '後ろには前と逆向きの音が出るので、波長の長い低音は縁を回り込んで打ち消し合います。',
  },
  {
    h: '密閉型',
    fig: closed,
    anim: 4,
    p: '箱で後ろの音を閉じ込めると低音が残りますが、小さな箱では中の空気が硬いばねになります。',
  },
  {
    h: 'バスレフ型',
    fig: vented,
    anim: 4,
    p: '箱とポートの空気が共振する音の高さ（共振周波数）の近くでは、ポートからも前へ音が出て低音を補います。',
  },
  {
    h: '2 ウェイ',
    fig: pair,
    anim: 4,
    p: '音を高さで分け、低い音は大きなウーファ、高い音は小さなツイータで鳴らします。',
  },
];
