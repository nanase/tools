/**
 * しくみの工程。図は viewBox 0 0 160 86 の SVG で、音は左から来る。線と塗りの class は style.css にある:
 * mph-h-body マイクの形と部品、mph-h-mag 磁石、mph-h-coil コイル、mph-h-film 膜、mph-h-air 音の波、mph-h-late 遅れて届く音、
 * mph-h-volt 電圧、mph-h-dot 炭素の粒、mph-h-tx 文字。
 * 再生すると動く部品には mph-k-* を付ける（動きは style.css の keyframes）
 */
import type { HowStep } from '@lib/ui/how';
import { gainAt, PATS } from './pickup';

const TAU = 2 * Math.PI;
const f = (v: number): string => String(Math.round(v * 100) / 100);
const path = (c: string, d: string, ex = ''): string => `<path class="${c}" d="${d}"${ex}/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="mph-h-tx" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${s}</text>`;
const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;
const line = (n: number, at: (u: number) => readonly [number, number]): string =>
  `M${Array.from({ length: n + 1 }, (_, i) =>
    at(i / n)
      .map(f)
      .join(' '),
  ).join('L')}`;
/** 左から順に描く線（pathLength を 1 にそろえ、破線をずらして見せる） */
const draw = (c: string, d: string): string => path(`${c} mph-k-draw`, d, ' pathLength="1"');
const wave = (c: string, x: number, w: number, y: number, a: number, n: number): string =>
  draw(
    c,
    line(72, (u) => [x + w * u, y - a * Math.sin(TAU * n * u)]),
  );
/** 左から届く音。右へ行くほど大きい弧 */
const sound = (x: number, y: number, rs: readonly number[], c = 'mph-h-air'): string =>
  rs
    .map((r, i) => {
      const [dx, dy] = [r * Math.cos(0.6), r * Math.sin(0.6)];
      return path(
        `${c} mph-k-in`,
        `M${f(x + dx)} ${f(y - dy)}A${r} ${r} 0 0 1 ${f(x + dx)} ${f(y + dy)}`,
        ` style="--how-e:linear(0,0 ${10 + i * 12}%,1 ${28 + i * 12}%,1)"`,
      );
    })
    .join('');

/* 1: 音の圧力で膜が揺れる */
const film = svg(
  '左から届いた音の圧力で膜が前後に揺れる様子',
  sound(-2, 38, [18, 31, 44]) +
    path('mph-h-body', 'M82 8H74V68H82') +
    `<g class="mph-k-shake">${path('mph-h-film', 'M76 11Q90 38 76 65')}</g>` +
    path('mph-h-ghost', 'M76 11Q62 38 76 65') +
    wave('mph-h-air', 98, 56, 38, 15, 2) +
    text(30, 82, '音') +
    text(77, 82, '膜') +
    text(126, 82, '膜の動き'),
);

/* 2: ダイナミック型 */
const coil = svg(
  '膜に付いたコイルが磁石のすき間で動き、電圧が生まれる様子',
  sound(-6, 38, [16, 27]) +
    path('mph-h-mag', 'M92 12H42V24H80V32H50V44H80V52H42V64H92Z') +
    `<g class="mph-k-shake">${path('mph-h-film', 'M34 12Q26 38 34 64')}${path('mph-h-coil', 'M32 28H60M32 48H60')}</g>` +
    wave('mph-h-volt', 102, 54, 38, 15, 2) +
    text(36, 82, 'コイル') +
    text(74, 82, '磁石') +
    text(129, 82, '電圧'),
);

/* 3: コンデンサ型 */
const signs = (x: number, s: string): string =>
  [20, 32, 44, 56]
    .map((y) => `<text class="mph-h-sign" x="${x}" y="${y + 3.4}" text-anchor="middle">${s}</text>`)
    .join('');
const plate = svg(
  '電気をためた膜と電極の間隔が変わり、電圧が変わる様子',
  sound(0, 38, [18, 31]) +
    `<g class="mph-k-shake">${path('mph-h-film', 'M42 10V66')}${signs(49, '−')}</g>` +
    path('mph-h-body', 'M74 10V66') +
    signs(66, '＋') +
    wave('mph-h-volt', 100, 54, 38, 15, 2) +
    text(42, 82, '膜') +
    text(74, 82, '電極') +
    text(127, 82, '電圧'),
);

/* 4: カーボン型 */
const grains = svg(
  '膜が炭素の粒を押し、電池から流れる電流が増える様子',
  sound(-6, 34, [16, 27]) +
    path('mph-h-body', 'M38 14H70V54H38') +
    `<g class="mph-k-shake">${path('mph-h-film', 'M38 14V59')}</g><g class="mph-k-press">${Array.from(
      { length: 20 },
      (_, i) => {
        const [c, r] = [i % 4, Math.floor(i / 4)];
        return `<circle class="mph-h-dot" cx="${f(44 + c * 6.6 + (r % 2 ? 2 : 0))}" cy="${f(18.5 + r * 7.8)}" r="3.1"/>`;
      },
    ).join('')}</g>` +
    path('mph-h-wire', 'M38 59V70H51M58 70H84V34H70M51 65V75M58 62.5V77.5') +
    draw(
      'mph-h-volt',
      line(72, (u) => {
        const s = 0.8 * Math.sin(TAU * 2 * u);
        return [98 + 56 * u, 42 - (11 * s) / (1 - 0.5 * s)];
      }),
    ) +
    text(57, 9, '炭素の粒') +
    text(127, 82, '電流'),
);

/* 5: 単一指向性 */
const back = svg(
  '後ろからの音が膜の表と裏へ同時に届き、打ち消し合う様子',
  path('mph-h-body', 'M44 20H84V28M84 48V56H44') +
    path('mph-h-film', 'M46 20V56') +
    draw('mph-h-air', 'M150 12H30V32H41M37 28l5 4l-5 4') +
    draw('mph-h-late', 'M150 38H80V30H72V46H64V38H51M56 33l-5 5l5 5') +
    text(46, 72, '膜') +
    text(76, 82, '後ろの穴') +
    text(134, 28, '後ろの音') +
    path('mph-h-lead', 'M76 73L84 52'),
);

/* 6: 近接効果。横は対数の周波数で 50 Hz〜5 kHz */
const near = (r: number): string => line(48, (u) => [66 + 88 * u, 56 - 1.9 * gainAt(PATS.card, r, 1, 50 * 100 ** u)]);
const close = svg(
  '口に近いほど低い音が大きく録れることを示すグラフ',
  path('mph-h-body', 'M4 31Q15 33 14 41L17 45H11V48H16Q15 57 4 58') +
    path('mph-h-body', 'M36 39a6.5 6.5 0 1 0 0 13zM36 41H40V50H36M40 42.5L56 44V47L40 48.5') +
    path('mph-h-wire', 'M66 10V66H156') +
    draw('mph-h-volt', near(0.05)) +
    path('mph-h-ghost', near(1)) +
    text(96, 20, '5 cm', 'start') +
    text(11, 82, '口') +
    text(42, 82, 'マイク') +
    text(150, 49, '1 m', 'end') +
    text(66, 82, '低音', 'start') +
    text(156, 82, '高音', 'end'),
);

export const STEPS: readonly HowStep[] = [
  {
    h: '音と膜',
    fig: film,
    anim: 4,
    p: '音は気圧の細かな変化です。薄い膜が押されたり引かれたりして、音と同じように揺れます。',
  },
  {
    h: 'コイルと磁石',
    fig: coil,
    anim: 4,
    p: 'ダイナミック型は膜に付いたコイルが磁石のすき間で動き、速さに比例する電圧が生まれます。',
    sub: 'リボン型は薄いアルミのリボンが膜とコイルを兼ねます。',
  },
  {
    h: '膜と電極',
    fig: plate,
    anim: 4,
    p: 'コンデンサ型は膜と電極に電気をためておきます。膜が揺れて間隔が変わると、電圧も変わります。',
    sub: 'スマートフォンのマイクも同じしくみです。',
  },
  {
    h: '炭素の粒',
    fig: grains,
    anim: 4,
    p: '昔の電話機（カーボン型）では膜が炭素の粒を押します。粒どうしがよく触れ合うほど、電池からの電流が増えます。',
    sub: '押したときと引いたときで電流の変わり方が違うので、波形がひずみます。',
  },
  {
    h: '後ろからの音',
    fig: back,
    anim: 4,
    p: '単一指向性のマイクには後ろにも穴があります。後ろからの音は膜の表と裏へ同時に届き、打ち消し合います。',
  },
  {
    h: '近い口と低音',
    fig: close,
    anim: 4,
    p: '膜の表と裏の圧力差で動くマイクは、口に近いほど低い音を大きく拾います。これを近接効果と呼びます。',
  },
];
