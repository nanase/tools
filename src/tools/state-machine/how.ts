/** ステートマシンのしくみの工程: [見出し, 小さな図（SVG）, 一言] */

const st = (x: number, y: number, t: string, on = false): string =>
  `<circle class="hs${on ? ' on' : ''}" cx="${x}" cy="${y}" r="17"/><text class="ht${on ? ' on' : ''}" x="${x}" y="${y + 4.5}" text-anchor="middle">${t}</text>`;
const ar = (d: string, cls = 'ha'): string => `<path class="${cls}" d="${d}" marker-end="url(#sm-hwa)"/>`;
/* 矢印の marker は図ごとに別の id にする。同じ id が 2 つあると参照は最初の図へ向き、その図を隠すとほかの図の矢印が消える */
let figs = 0;
const fig = (s: string): string => {
  const hwa = `sm-hwa${figs++}`;
  return `<svg class="sm-mini" viewBox="0 0 200 80" aria-hidden="true"><defs><marker id="${hwa}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="hah" d="M0 0L10 5L0 10Z"/></marker></defs>${s.replaceAll('url(#sm-hwa)', `url(#${hwa})`)}</svg>`;
};

export const HOW: readonly (readonly [string, string, string])[] = [
  [
    '状態',
    fig(`${st(40, 40, '青', true)}${st(100, 40, '待ち')}${st(160, 40, '黄')}`),
    '機械の今の段階を状態といい、いつも決まった状態のどれか 1 つにいます。',
  ],
  [
    '入力で移る',
    fig(
      `${st(36, 46, '青')}${st(164, 46, '待ち', true)}${ar('M55 46H145')}<text class="ht" x="100" y="36" text-anchor="middle">押す</text>`,
    ),
    '押す・入れるといった入力を受けると矢印の先の状態へ移ります。',
  ],
  [
    '時間で移る',
    fig(
      `${st(36, 46, '待ち', true)}<path class="hring" d="M36 22A24 24 0 1 1 12 46"/>${st(164, 46, '黄')}${ar('M62 46H145', 'ha hd')}<text class="ht" x="103" y="36" text-anchor="middle">2.5 秒</text>`,
    ),
    '状態に入ってから 2.5 秒のような決めた時間がたつと次の状態へ移ります。',
  ],
  [
    '受け付けない入力',
    fig(
      `${st(64, 48, '待ち', true)}<text class="ht nc" x="64" y="20" text-anchor="middle">変化なし</text><path class="hx" d="M114 42l14 12M128 42l-14 12"/><text class="ht" x="140" y="53">押す</text>`,
    ),
    '今の状態から矢印の出ていない入力を受けても状態は変わりません。',
  ],
  [
    '回路にする',
    fig(
      '<path class="hw2" d="M8 46H48"/><text class="ht" x="8" y="38">入力</text><path class="gb" d="M48 30H66A16 16 0 0 1 66 62H48Z"/>' +
        '<path class="hw2 on" d="M82 46H116"/><rect class="gb" x="116" y="26" width="44" height="40" rx="2"/><text class="ht" x="138" y="51" text-anchor="middle">FF</text>' +
        '<path class="hw2" d="M160 46H184V74H30V38H48"/>',
    ),
    'FF が状態を覚え、入力と今の状態からゲートが次の状態を決めます。',
  ],
];
