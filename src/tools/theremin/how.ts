/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css にある:
 * tmn-h-rod アンテナ、tmn-h-hand 手、tmn-h-e 電気の力線、tmn-h-fix 固定の発振、tmn-h-var 手で変わる発振、
 * tmn-h-snd 音、tmn-h-ax 軸、tmn-h-tx 文字。
 * 押すと動く部品には tmn-k-* を付ける（動きは style.css の keyframes）
 */
import { hand as HAND_D } from '@lib/cards/arts/te';
import type { HowStep } from '@lib/ui/how';
import { loud, Tuning } from './field';
import { VOICES } from './tone';

const TAU = 2 * Math.PI;
const f = (v: number): string => String(Math.round(v * 100) / 100);
const path = (c: string, d: string, ex = ''): string => `<path class="${c}" d="${d}"${ex}/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="tmn-h-tx" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${s}</text>`;
const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;
/** x0 から幅 w の曲線。y は 0〜1 の位置から高さを返す */
const curve = (x0: number, w: number, y: (u: number) => number, n = 120): string =>
  `M${Array.from({ length: n + 1 }, (_, i) => `${f(x0 + (w * i) / n)} ${f(y(i / n))}`).join('L')}`;
/** 左から順に描く線（pathLength を 1 にそろえ、破線をずらして見せる） */
const draw = (c: string, d: string): string => path(`${c} tmn-k-draw`, d, ' pathLength="1"');

/** 上から見た右手と袖。中ほどの指先が (x, y) に来る */
const HAND = HAND_D.replace(/\s+/g, ' ');
const hand = (x: number, y: number, k = 1): string =>
  `<g transform="translate(${f(x - 65 * k)} ${f(y - 20 * k)}) scale(${k})">${path('tmn-h-hand', HAND)}${path('tmn-h-coat', 'M13 34L24 26L32 37L21 45Z')}</g>`;

/* 1: 手が近いほど、力線が増える */
const field = svg(
  '手をアンテナに近づけると、間の電気の力線が増える様子',
  path('tmn-h-rod', 'M112 6V70') +
    [-3, -2, -1, 0, 1, 2, 3]
      .map((i) =>
        path(
          `tmn-h-e${i % 2 ? ' tmn-k-in' : ''}`,
          `M80 ${f(38 + i * 3)}C90 ${f(38 + i * 5)} 98 ${f(38 + i * 8)} 110 ${f(38 + i * 8)}`,
        ),
      )
      .join('') +
    `<g class="tmn-k-near">${hand(79, 38)}</g>` +
    text(20, 38, '手') +
    text(119, 41, 'アンテナ', 'start') +
    text(80, 83, '近いほど静電容量が大きい'),
);

/* 2: 静電容量が増えると、振動が遅くなる */
const wave = (y: number, n: number): string => curve(44, 108, (u) => y - 11 * Math.sin(TAU * n * u), 200);
const slow = svg(
  '手が遠いときの速い振動と、手が近いときの遅い振動',
  text(38, 26, '遠い手', 'end') +
    draw('tmn-h-fix', wave(22, 9)) +
    text(38, 62, '近い手', 'end') +
    draw('tmn-h-var', wave(58, 7)) +
    text(98, 82, '違いは広げて表示'),
);

/* 3: 2 つの振動を重ねると、強弱が現れる */
const A = 9,
  sum = (u: number): number => Math.sin(TAU * 20 * u) + Math.sin(TAU * 17 * u);
const beat = svg(
  '周波数の少し違う 2 つの振動を重ねると、強弱が現れる様子',
  path(
    'tmn-h-fix',
    curve(30, 122, (u) => 11 - 6 * Math.sin(TAU * 20 * u), 240),
  ) +
    path(
      'tmn-h-var',
      curve(30, 122, (u) => 29 - 6 * Math.sin(TAU * 17 * u), 240),
    ) +
    draw(
      'tmn-h-sum',
      curve(30, 122, (u) => 59 - (A / 1.1) * sum(u), 300),
    ) +
    draw(
      'tmn-h-snd',
      curve(30, 122, (u) => 56 - A * 1.82 * Math.abs(Math.cos(Math.PI * 3 * u))),
    ) +
    text(24, 14.5, '固定', 'end') +
    text(24, 32.5, '手', 'end') +
    text(24, 62, '和', 'end'),
);

/* 4: 手の距離と音の高さ。計算（field.ts）から描く */
const tune = new Tuning(),
  gx = (cm: number): number => 34 + cm * 3.6,
  /** 音の高さ。131 Hz（ド）から 3 オクターブ上まで */
  gy = (hz: number): number => 68 - 20 * Math.log2(hz / 130.8),
  DO = [130.8, 261.6, 523.3, 1046.5],
  far = tune.dist(DO[0]),
  close = tune.dist(DO[3]);
/** 点が一定の速さで近づく間（1 周の 65 % まで）に、曲線に沿って上がる割合 */
const RISE = `${Array.from({ length: 13 }, (_, i) => {
  const y = gy(tune.beat(far + ((close - far) * i) / 12));
  return `${f((gy(DO[0]) - y) / (gy(DO[0]) - gy(DO[3])))} ${f((i / 12) * 65)}%`;
}).join(',')},1`;
const spacing = svg(
  '手の距離と音の高さの関係。同じ 1 オクターブでも、手が近いほど動かす距離が短い',
  path('tmn-h-ax', `M30 4V72H156`) +
    DO.slice(1)
      .map((hz) => path('tmn-h-grid', `M30 ${f(gy(hz))}H${f(gx(tune.dist(hz)))}V72`))
      .join('') +
    path(
      'tmn-h-snd',
      curve(gx(close), gx(far) - gx(close), (u) => gy(tune.beat(close + (far - close) * u))),
    ) +
    DO.map((hz) => `<circle class="tmn-h-dot" cx="${f(gx(tune.dist(hz)))}" cy="${f(gy(hz))}" r="2.6"/>`).join('') +
    `<g class="tmn-k-run" style="--tmn-x:${f(gx(far) - gx(close))}px"><g class="tmn-k-rise" style="--tmn-y:${f(gy(DO[0]) - gy(DO[3]))}px;--how-e:linear(${RISE})"><circle class="tmn-h-run" cx="${f(gx(close))}" cy="${f(gy(DO[3]))}" r="4.4"/></g></g>` +
    text(26, 13, '高い', 'end') +
    text(26, 71, '低い', 'end') +
    text(34, 82, '近い', 'start') +
    text(154, 82, '遠い', 'end'),
);
/* 5: 左手の高さと音の大きさ */
const amp = (h: number): number => 10 * loud(h),
  tone = (x: number, w: number, y: number, a: number): string => curve(x, w, (u) => y - a * Math.sin(TAU * 4 * u), 100);
const volume = svg(
  '左手を輪に近づけると音が小さくなり、上げると大きくなる様子',
  path('tmn-h-ax', 'M80 6V74') +
    [0, 80].map((x) => path('tmn-h-rod', `M${x + 72} 72H${x + 16}`)).join('') +
    hand(54, 60, 0.55) +
    `<g class="tmn-k-up">${hand(134, 43, 0.55)}</g>` +
    path('tmn-h-snd', tone(16, 52, 14, amp(9.4))) +
    `<g class="tmn-k-big">${path('tmn-h-snd', tone(96, 52, 14, amp(24)))}</g>` +
    text(40, 84, '輪に近い') +
    text(120, 84, '輪から遠い'),
);

/* 6: 音色。計算に使う波形から描く */
const shape = (id: string, y: number): string => {
  const v = VOICES.find((q) => q.id === id) ?? VOICES[0],
    p = Array.from({ length: 200 }, (_, i) => v.f(i / 200)),
    hi = Math.max(...p),
    lo = Math.min(...p);
  return curve(58, 94, (u) => y - 22 * ((v.f((u * 3 + 0.5) % 1) - lo) / (hi - lo) - 0.5), 240);
};
const color = svg(
  '澄んだ音のなめらかな波と、太い音の四角に近い波',
  text(50, 25, '澄んだ音', 'end') +
    draw('tmn-h-snd', shape('clear', 21)) +
    text(50, 67, '太い音', 'end') +
    draw('tmn-h-snd', shape('warm', 63)),
);

export const STEPS: readonly HowStep[] = [
  {
    h: '手とアンテナ',
    fig: field,
    anim: 3.5,
    p: '手とアンテナはコンデンサとして働き、近づけるほど静電容量が大きくなります。',
  },
  {
    h: '発振回路',
    fig: slow,
    anim: 4,
    p: 'アンテナは毎秒約 17 万回で振動する回路につながり、静電容量が増えると振動が遅くなります。',
  },
  {
    h: '2 つの振動の差',
    fig: beat,
    anim: 4,
    p: '固定の回路の振動と重ねると強弱が現れ、2 つの周波数の差が耳に聞こえる音になります。',
  },
  {
    h: '手の距離と音の高さ',
    fig: spacing,
    anim: 4,
    p: '同じ 1 オクターブでも手がアンテナに近いほど間隔が狭く、少しの動きで音が大きく変わります。',
  },
  {
    h: '左手と音の大きさ',
    fig: volume,
    anim: 4,
    p: '輪のアンテナも静電容量の変化を捉え、左手を近づけると音が小さくなります。',
  },
  {
    h: '音色',
    fig: color,
    anim: 4,
    p: '取り出した波を増幅して上下を切ると倍音が増え、澄んだ音から太い音に変わります。',
  },
];
