/**
 * カルノー図の「しくみ」の項目: [見出し, 小さな図（SVG）, 一言, 押すと動く図の 1 周の秒数]。押すと動く部品には km-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css。止まった絵は変えず、クラスを足すか g で包むだけ）
 */
import { kmapSvg } from './kmap';
import { DC, minimize, type Val } from './logic';

const mk = (n: number, on: readonly number[], dc: readonly number[] = []): Val[] =>
  Array.from({ length: 1 << n }, (_, k) => (dc.includes(k) ? DC : on.includes(k) ? 1 : 0));
let hn = 0;
/** 小さな図の設定（切り抜きの id は項目ごと） */
const o = (): { S: number; idx: boolean; id: string } => ({ S: 24, idx: false, id: `km-h${++hn}` });
const two = mk(3, [0, 1, 2, 5, 6, 7]);
const ov = (s: string) => `<span class="ov">${s}</span>`;

/** クラスが c で始まる部品に、出てくる順に add のクラスを足す（undefined の部品はそのまま） */
const tag = (svg: string, c: string, add: readonly (string | undefined)[]): string => {
  let i = 0;
  return svg.replace(new RegExp(`class="${c}[^"]*`, 'g'), (m) => {
    const a = add[i++];
    return a ? `${m} ${a}` : m;
  });
};
/** 列の符号の中の、前の列から変わった桁 */
const hb = (d: string): string => `<tspan class="km-hb">${d}</tspan>`;
/** 行番号 k のマスの値の文字にクラスを足す */
const cell = (svg: string, k: number, c: string): string =>
  svg.replace(new RegExp(`(data-k="${k}"><rect[^>]*/><text class="km-cv)`), `$1 ${c}`);

export const HOW: readonly (readonly [string, string, string, number?])[] = [
  [
    '1 のマスが最小項',
    /* 1 が出て囲まれ、囲み終わると下に最小項の式が出る。式の C の上線を表の枠から離すため、図の高さを 4 足す */
    cell(
      kmapSvg(3, mk(3, [6]), [{ t: { v: 6, m: 0 }, c: 0, inset: 2, cls: 'km-k-lasso' }], {
        ...o(),
        extra: (g) =>
          `<text class="km-eq k0 km-k-end" x="${g.ox + 4 * g.S}" y="${g.H + 1}" text-anchor="end">= A·B·<tspan class="ov">C</tspan></text>`,
      }).replace(/ 96" width="146" height="96"/, ' 100" width="146" height="100"'),
      6,
      'km-k-pop',
    ),
    `出力が 1 のマス 1 つは A · B · ${ov('C')} のような AND 1 個で表せ、これを最小項といいます。`,
    4,
  ],
  [
    /* 線が左から伸び、行き着いた列の符号が 00・01・11・10 の順に出る。前の符号から変わった桁を橙にし、伸び切ると矢じりが出る */
    'となりは 1 変数だけ違う',
    tag(
      kmapSvg(3, mk(3, []), [], {
        ...o(),
        extra: (g) => {
          const x = g.ox + 12 + 3 * g.S,
            y = g.oy - 22;
          return (
            `<path class="km-arr km-k-draw" pathLength="1" d="M${g.ox + 12} ${y}H${x - 3}"/>` +
            `<path class="km-ah km-k-end" d="M${x - 4} ${y - 3.5}L${x + 3} ${y}L${x - 4} ${y + 3.5}Z"/>`
          );
        },
      }),
      'km-hd',
      [undefined, 'km-k-hd1', 'km-k-hd2', 'km-k-hd3'],
    )
      .replace(/(km-k-hd1"[^>]*>)01</, (_, a) => `${a}0${hb('1')}<`)
      .replace(/(km-k-hd2"[^>]*>)11</, (_, a) => `${a}${hb('1')}1<`)
      .replace(/(km-k-hd3"[^>]*>)10</, (_, a) => `${a}1${hb('0')}<`),
    '00・01・11・10 と並ぶグレイコードの順なので、となりのマスは 1 変数だけ違います。',
    4.5,
  ],
  [
    /* 囲みが A · B · C̄ の 1 マスから、となりの A · B · C へ伸びる */
    'まとめると変数が減る',
    kmapSvg(3, mk(3, [6, 7]), [{ t: { v: 6, m: 1 }, c: 1, inset: 2, cls: 'km-k-wl' }], o()),
    'となりの 2 マスをまとめると A · B のように変数が 1 つ減ります。',
    4,
  ],
  [
    /* 囲みが 1 マス → 横の 2 マス → 4 マスと倍に広がる（外の g が横、中の囲みが縦） */
    '大きさは 1・\u20602・\u20604・\u20608',
    kmapSvg(4, mk(4, [5, 7, 13, 15]), [{ t: { v: 5, m: 10 }, c: 2, inset: 2, cls: 'km-k-gy' }], o()).replace(
      /<rect class="km-lp[^"]*km-k-gy"[^>]*\/>/,
      '<g class="km-k-gx">$&</g>',
    ),
    '2 マスで 1 変数、4 マスで 2 変数、8 マスで 3 変数が消えます。',
    4.5,
  ],
  [
    /* 四隅の囲みが図の外から入ってくる（端をまたいで続いている） */
    '端は反対の端のとなり',
    tag(kmapSvg(4, mk(4, [0, 2, 8, 10]), [{ t: { v: 0, m: 10 }, c: 3, inset: 2 }], o()), 'km-lp', [
      'km-k-tl',
      'km-k-tr',
      'km-k-bl',
      'km-k-br',
    ]),
    '左右の端どうしと上下の端どうしもとなりなので、四隅の 4 マスも 1 つにまとまります。',
    4,
  ],
  [
    /* 囲みが左端の 1 から X の 2 マスを越えて右端の 1 まで伸び、伸び切ると下に式が出る */
    'X はまとめやすい方へ',
    kmapSvg(3, mk(3, [4, 6], [5, 7]), [{ t: { v: 4, m: 3 }, c: 4, inset: 2, cls: 'km-k-wr' }], {
      ...o(),
      extra: (g) =>
        `<text class="km-eq k4 km-k-end" x="${g.ox + 2 * g.S}" y="${g.oy + 2 * g.S + 11}" text-anchor="middle">= A</text>`,
    }),
    'どちらでもよい X を 1 とみなすと囲みが大きくなって式は A だけになります。',
    4,
  ],
  [
    '0 をまとめると和積形',
    [0, 4].reduce(
      (s, k) => cell(s, k, 'km-k-pop'),
      kmapSvg(3, mk(3, [1, 2, 3, 5, 6, 7]), [{ t: { v: 0, m: 4 }, c: 5, inset: 2, cls: 'km-k-lasso' }], o()),
    ),
    '0 のマスをまとめると OR の項になり、それらを AND でつなぐと和積形になります。',
    4,
  ],
  [
    /* もう一方の解の囲みを先に見せ、それが消えてから今の解の囲みが出る（もう一方の解は止まった絵では見えない） */
    '解が 2\u00a0通りのことも',
    kmapSvg(
      3,
      two,
      [
        /* 色は今の解（k0〜k2）から離す。AC は今の AB の紫から遠い k7 */
        ...minimize(two, 3, 'sop').sols[1].map((t, j) => ({ t, c: [3, 4, 7][j], inset: 2, cls: 'km-k-alt' })),
        ...minimize(two, 3, 'sop').sols[0].map((t, j) => ({ t, c: j, inset: 2, cls: 'km-k-sol' })),
      ],
      o(),
    ),
    'どの 1 も 2 通りに囲める形では最小の解が 2 通りになることがあります。',
    5,
  ],
];
