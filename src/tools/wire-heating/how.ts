/**
 * 発熱のしくみ: [見出し, 小さな図（SVG）, 1 行の説明, 押したときの動きの 1 周の秒数]。押すと動く部品には wh-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）
 */
const s = (inner: string) => `<svg class="wh-mini" viewBox="0 0 150 66" aria-hidden="true">${inner}</svg>`;
const T = (x: number, y: number, t: string, c = '') => `<text${c ? ` class="${c}"` : ''} x="${x}" y="${y}">${t}</text>`;
/** 始めから順に引かれる線（長さを 1 にして破線で隠す） */
const draw = (c: string, d: string) => `<path class="${c} wh-k-draw" pathLength="1" d="${d}"/>`;

export const HOW: readonly (readonly [string, string, string, number])[] = [
  [
    'ジュール熱',
    s(
      `<rect class="fh wh-k-heat" x="14" y="27" width="122" height="12" rx="2"/><path class="k" d="M4 33h10M136 33h10M6 29.5l4 3.5-4 3.5"/><path class="k t wh-k-rise wh-k-l" d="M60 20l8-6 8 6M76 20l8-6 8 6"/>${T(75, 58, 'I² R')}`,
    ),
    '電流が抵抗を流れると電流の 2 乗と抵抗に比例する熱が出ます。',
    4,
  ],
  [
    '温度で増える抵抗',
    s(`<path class="k t" d="M14 56H140M14 56V8"/>${draw('h', 'M18 48L136 18')}${T(130, 50, 'T')}${T(24, 16, 'R')}`),
    '線が熱くなるほど抵抗が増えて発熱も増えます。',
    4,
  ],
  [
    '表皮効果',
    s(
      `<circle class="k" cx="42" cy="29" r="20"/><circle class="fh" cx="42" cy="29" r="18"/><circle class="k" cx="108" cy="29" r="20"/><circle class="fh" cx="108" cy="29" r="18"/><circle class="fs wh-k-hole" cx="108" cy="29" r="11"/>${T(42, 62, '直流')}${T(108, 62, '交流')}`,
    ),
    '交流では周波数が高いほど電流が表面へ集中し、中ほどにはあまり流れません。',
    4,
  ],
  [
    '対流',
    s(
      `<path class="h" d="M14 50H136"/><path class="v wh-k-rise" d="M40 42c-5-6 5-10 0-16s5-10 0-16M75 42c-5-6 5-10 0-16s5-10 0-16M110 42c-5-6 5-10 0-16s5-10 0-16"/>`,
    ),
    '線で温まった空気が上へ昇って表面から熱を運び去ります。',
    4,
  ],
  [
    '放射',
    s(
      `<path class="h wh-k-heat" d="M14 33H136"/><path class="h t wh-k-ray" d="M45 26l-6-14M75 26V10M105 26l6-14M45 40l-6 14M75 40v16M105 40l6 14"/>`,
    ),
    '線の表面から赤外線で熱が出て、その量は高温ほど急に増えます。',
    4,
  ],
  [
    '端子への伝導',
    s(
      `<rect class="fk" x="4" y="22" width="14" height="22"/><rect class="fk" x="132" y="22" width="14" height="22"/><path class="h" d="M18 33H132"/><path class="k wh-k-outl" d="M58 33H32M44 27l-12 6 12 6"/><path class="k wh-k-outr" d="M92 33h26M106 27l12 6-12 6"/>`,
    ),
    '熱は線を伝わって端子へも逃げるので、短い線ほど冷えやすくなります。',
    4,
  ],
  [
    '熱の釣り合い',
    s(
      `<path class="k t" d="M14 56H140M14 56V8"/>${draw('h wh-k-time', 'M16 54C40 20 70 16 138 15')}<path class="k dd t" d="M14 15H140"/>${T(120, 28, '定常', 'wh-k-late')}${T(24, 28, 'T')}${T(130, 50, 't')}`,
    ),
    '線の温度は発熱と放熱が等しくなる温度まで上がって一定になります。',
    4,
  ],
  [
    '基板への広がり',
    s(
      `<rect class="k t" x="8" y="36" width="134" height="14"/><rect class="fh wh-k-warm" x="50" y="31" width="50" height="5"/>${['M50 50l-16 10', 'M100 50l16 10', 'M75 50v12'].map((d) => draw('v t wh-k-l', d)).join('')}`,
    ),
    '銅箔の熱は基板へ広がって両面から逃げていきます。',
    4,
  ],
  [
    '溶断',
    s(
      `<g class="wh-k-glow"><path class="h wh-k-cutl" d="M14 33H66"/><path class="h wh-k-cutr" d="M84 33H136"/></g><path class="fw wh-k-spark" d="M75 24l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/>${T(75, 58, '融点', 'wh-k-melt')}`,
    ),
    '温度が融点に届いた所で線が溶けて切れます。',
    4.5,
  ],
];
