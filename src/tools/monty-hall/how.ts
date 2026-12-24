/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css の .mh-how にある（mh-h-*）。
 * 押すと動く部品には mh-m-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const svg = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const text = (x: number, y: number, s: string, c = ''): string =>
  `<text${c && ` class="${c}"`} x="${x}" y="${y}">${s}</text>`;
const g = (c: string, body: string): string => `<g class="${c}">${body}</g>`;
const at = (x: number, y: number, k: number, c: string, body: string): string =>
  `<g transform="translate(${x} ${y}) scale(${k})">${g(c, body)}</g>`;

const goat = (x: number, y: number, k = 1): string =>
  at(
    x,
    y,
    k,
    'mh-h-goat',
    path('', 'M-1.6 -6C-1.8 -8.6 -3.4 -10.4 -5.8 -10.8M1.6 -6C1.8 -8.6 3.4 -10.4 5.8 -10.8') +
      path(
        '',
        'M-4 -3.8C-6 -5 -8.2 -4.2 -9.2 -2C-7.4 -1.2 -5.2 -1.4 -3.8 -2ZM4 -3.8C6 -5 8.2 -4.2 9.2 -2C7.4 -1.2 5.2 -1.4 3.8 -2Z',
      ) +
      path('', 'M-4.2 -3.6C-4.2 -7 4.2 -7 4.2 -3.6C4.2 -.6 3 1.6 2.8 4C2.6 7 -2.6 7 -2.8 4C-3 1.6 -4.2 -.6 -4.2 -3.6Z'),
  );
const car = (x: number, y: number, k = 1): string =>
  at(
    x,
    y,
    k,
    '',
    path('mh-h-wheel', 'M-7.8 4H-4.6V7.6H-7.8ZM4.6 4H7.8V7.6H4.6Z') +
      path('mh-h-glass', 'M-6 -.6L-4.2 -6H4.2L6 -.6Z') +
      path('mh-h-car', 'M-8.4 1.2Q-8.4 -1 -6 -1H6Q8.4 -1 8.4 1.2V5H-8.4Z'),
  );

/** 扉の幅と高さ、上の端 */
const W = 32,
  H = 44,
  TOP = 24;
/** 閉じた扉。x は中心 */
const shut = (x: number, c = ''): string =>
  g(
    c,
    path('mh-h-fr', `M${x - W / 2} ${TOP + H}V${TOP}H${x + W / 2}V${TOP + H}Z`) +
      path('mh-h-leaf', `M${x - W / 2 + 2.5} ${TOP + 2.5}H${x + W / 2 - 2.5}V${TOP + H}H${x - W / 2 + 2.5}Z`) +
      `<circle class="mh-h-knob" cx="${x + W / 2 - 6.5}" cy="${TOP + H / 2 + 3}" r="1.8"/>`,
  );
/** 開いた扉。inner は中の絵で、扉の板は左に寄せて残す。moves なら閉じた姿から開く */
const open = (x: number, inner: string, c = '', moves = true): string =>
  g(
    c,
    path('mh-h-fr', `M${x - W / 2} ${TOP + H}V${TOP}H${x + W / 2}V${TOP + H}Z`) +
      inner +
      path(`mh-h-leaf${moves ? ' mh-m-shut' : ''}`, `M${x - W / 2 + 2} ${TOP + 2}h3.4V${TOP + H}h-3.4Z`),
  );
const X = [38, 80, 122] as const;
/** 扉の下の確率 */
const odds = (x: number, s: string, c: string): string => text(x, 81, s, `mh-h-num ${c}`);

/* 1: 3 枚から選んだ 1 枚は 1/3、残りの 2 枚は合わせて 2/3 */
const picking = (): string =>
  shut(X[0], 'mh-h-pick') +
  shut(X[1]) +
  shut(X[2]) +
  g('mh-m-drop', path('mh-h-stay', 'M33 9H43L38 17Z')) +
  odds(X[0], '1/3', 'mh-h-stay') +
  path('mh-h-br', 'M64 22V17H138V22') +
  text(101, 12, '2/3', 'mh-h-num mh-h-swap');
/* 2: 司会者が、残りの 2 枚からはずれを開ける */
const opening = (): string =>
  shut(X[0], 'mh-h-pick') + shut(X[1]) + open(X[2], goat(125, 50)) + text(X[2], 81, '必ずはずれ');
/* 3: 2/3 が、閉じている 1 枚に移る */
const gathering = (): string =>
  shut(X[0], 'mh-h-pick') +
  shut(X[1], 'mh-h-to') +
  open(X[2], goat(125, 50), '', false) +
  odds(X[0], '1/3', 'mh-h-stay') +
  `<path class="mh-h-br mh-m-wide" d="M64 22V17H96V22"/>` +
  g('mh-m-join', text(80, 12, '2/3', 'mh-h-num mh-h-swap'));
/* 4: 当たりの場所の 3 通り。いつも左の扉を選んだとき */
function counting(): string {
  let h = text(24, 11, '選んだ扉') + text(130, 11, '変えると');
  for (let i = 0; i < 3; i++) {
    const y = 28 + i * 23;
    let r = '';
    for (let j = 0; j < 3; j++) {
      const x = 24 + j * 30;
      r += `<rect class="mh-h-fr" x="${x - 12}" y="${y - 10}" width="24" height="20"/>`;
      r += i === j ? car(x, y, 0.9) : goat(x, y + 1.6, 0.8);
    }
    r += i ? text(130, y + 3.5, '当たり', 'mh-h-swap') : text(130, y + 3.5, 'はずれ', 'mh-h-stay');
    h += g(`mh-m-${'abc'[i]}`, r);
  }
  return h + path('mh-h-mark', 'M9 15.5H39V86H9Z');
}
/* 5: 知らずに開けたとき。当たりが開く回を除くと、残りは半分ずつ */
const unknowing = (): string =>
  shut(X[0], 'mh-h-pick') +
  shut(X[1], 'mh-h-to') +
  open(X[2], goat(125, 50)) +
  text(X[2], 81, 'たまたま') +
  odds(X[0], '1/2', 'mh-h-stay') +
  odds(X[1], '1/2', 'mh-h-swap');
/* 6: 最初が当たりのときだけ提案する司会者。表の形で、最初の扉・提案・変えた結果を並べる */
const trap = (): string =>
  text(28, 13, '最初の扉') +
  text(82, 13, '交換') +
  text(134, 13, '変えると') +
  path('mh-h-no', 'M8 20H152M8 53H152') +
  g('mh-m-a', car(28, 37, 1.2) + text(82, 40.5, '提案する') + text(134, 40.5, 'はずれ', 'mh-h-stay')) +
  g('mh-m-b', goat(28, 71, 1.15) + text(82, 74.5, '提案しない') + text(134, 74.5, '—'));

export const STEPS: readonly HowStep[] = [
  {
    h: '扉を 1 枚選ぶ',
    fig: svg('選んだ扉に 1/3、残りの 2 枚を合わせて 2/3 と書いた図', picking()),
    p: '3 枚のうち 1 枚が当たりなので、選んだ扉が当たりの確率は 1/3 です。',
    anim: 3.5,
  },
  {
    h: '司会者が開ける',
    fig: svg('残りの 2 枚のうち 1 枚が開き、中にヤギがいる図', opening()),
    p: '当たりの場所を知っている司会者は、残りの 2 枚から必ずはずれの扉を開けます。',
    anim: 3.5,
  },
  {
    h: '確率が集まる',
    fig: svg('残りの 2 枚に掛かっていた 2/3 が、閉じている 1 枚に集まる図', gathering()),
    p: '選んだ扉は 1/3 のままなので、残りの 2/3 は閉じているもう 1 枚に集まります。',
    anim: 4,
  },
  {
    h: '3 通りを数える',
    fig: svg('左の扉を選んだとき、当たりが左なら変えるとはずれ、中央か右なら変えると当たりになる表', counting()),
    p: '当たりの場所は 3 通りあり、そのうち 2 通りでは変えると当たります。',
    anim: 4.5,
  },
  {
    h: '知らずに開ける',
    fig: svg('当たりを知らずに開けた扉がたまたまはずれで、残りの 2 枚に 1/2 ずつと書いた図', unknowing()),
    p: '当たりを知らない司会者がたまたまはずれを開けたときは、どちらの扉も 1/2 です。',
    anim: 3.5,
  },
  {
    h: '意地悪な提案',
    fig: svg(
      '最初の扉が当たりなら交換を提案し、変えるとはずれになる。最初の扉がはずれなら提案しない、という表',
      trap(),
    ),
    p: '最初が当たりのときだけ交換を提案する司会者なら、変えると必ずはずれます。',
    anim: 4,
  },
];
