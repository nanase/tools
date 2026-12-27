/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css の .fd-how にある:
 * fd-h-ln 線、fd-h-fat 太い線、fd-h-gd 目安の線、fd-h-body ケースと台、fd-h-disk 磁気ディスク、fd-h-hub ハブ、
 * fd-h-hd ヘッド、fd-h-on 読む所、fd-h-r・fd-h-l 右向き・左向きの磁化、fd-h-sg 信号、fd-h-tx 文字。
 * 押すと動く部品には fd-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { CASES } from './files';
import { KINDS } from './plan';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const rect = (c: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${c}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${more}/>`;
const ring = (c: string, x: number, y: number, r: number): string =>
  `<circle class="${c}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const text = (x: number, y: number, s: string, c = ''): string =>
  `<text class="fd-h-tx${c && ` ${c}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (c: string, body: string, more = ''): string => `<g class="${c}"${more}>${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;
/** 1 周のうち from % から to % の間に現れる・動く */
const during = (from: number, to: number): string => ` style="--how-e:linear(0,0 ${f(from)}%,1 ${f(to)}%,1)"`;

/** 円の上の点。a は真上から時計回りの角度 [°] */
const polar = (cx: number, cy: number, r: number, a: number): XY => [
  cx + r * Math.sin((a * Math.PI) / 180),
  cy - r * Math.cos((a * Math.PI) / 180),
];
/** 内側 r0・外側 r1 の環の、角度 a0〜a1 の部分 */
const sector = (c: string, cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string => {
  const at = (r: number, a: number): string => polar(cx, cy, r, a).map(f).join(' '),
    big = a1 - a0 > 180 ? 1 : 0;
  return path(
    c,
    `M${at(r1, a0)}A${r1} ${r1} 0 ${big} 1 ${at(r1, a1)}L${at(r0, a1)}A${r0} ${r0} 0 ${big} 0 ${at(r0, a0)}Z`,
  );
};

/* 1: ケースの中の円板 */
const slab = (y: number, hole: boolean): string =>
  path('fd-h-body', `M18 ${y}L52 ${y - 14}H110L76 ${y}Z`) +
  path('fd-h-body', `M18 ${y}H76V${y + 3}H18Z`) +
  (hole
    ? path('fd-h-gap', `M68 ${y - 8.6}L77 ${y - 12.3}H83L74 ${y - 8.6}Z`)
    : `<ellipse class="fd-h-gap" cx="64" cy="${y - 7}" rx="12" ry="3.4"/>`);
const inside = svg(
  g('fd-k-down', slab(70, false)) +
    `<ellipse class="fd-h-disk" cx="64" cy="43" rx="35" ry="9.6"/>` +
    `<ellipse class="fd-h-hub" cx="64" cy="43" rx="12" ry="3.4"/>` +
    g('fd-k-up', slab(24, true)) +
    text(130, 20, 'ケース') +
    text(130, 46, '円板') +
    text(130, 69, 'ケース') +
    path('fd-h-gd', 'M113 17H104M118 43H76M113 66H88'),
);

/* 2: 送りねじでヘッドを運ぶ */
const THREADS = Array.from({ length: 12 }, (_, i) => `M${29 + i * 4} 41.5l3 -7`).join('');
const feed = svg(
  [24, 30, 36, 42]
    .map((r) => `<path class="fd-h-tr" d="M${160 - r} 8A${r * 1.5} ${r * 1.5} 0 0 0 ${160 - r} 68"/>`)
    .join('') +
    rect('fd-h-motor', 6, 26, 20, 24, ' rx="3"') +
    rect('fd-h-hub', 26, 34.5, 52, 7) +
    `<svg x="26" y="33" width="52" height="10">${g('fd-k-thread', `<g transform="translate(-26 -33)">${path('fd-h-ln', `M25 41.5l3 -7${THREADS}`)}</g>`)}</svg>` +
    g(
      'fd-k-carry',
      rect('fd-h-body', 52, 29, 14, 18, ' rx="2"') +
        path('fd-h-fat', 'M66 38H112') +
        rect('fd-h-hd', 110, 33, 8, 10, ' rx="1.5"'),
    ) +
    text(16, 63, 'モータ') +
    text(55, 63, '送りねじ') +
    text(108, 82, 'ヘッド') +
    path('fd-h-gd', 'M113 73V46'),
);

/* 3: トラックとセクタ。図の数は減らし、実際の数は文で示す */
const C: XY = [56, 43];
const tracks = [16, 21, 26, 31, 36].map((r) => ring('fd-h-tr', ...C, r)).join('');
const spokes = Array.from(
  { length: 18 },
  (_, i) => `M${line([polar(...C, 14, i * 20), polar(...C, 38, i * 20)]).slice(1)}`,
).join('');
const layout = svg(
  ring('fd-h-disk', ...C, 40) +
    tracks +
    ring('fd-h-hub', ...C, 9) +
    `<circle class="fd-h-now fd-k-turn" cx="56" cy="43" r="31" pathLength="1"/>` +
    g('fd-k-show', path('fd-h-spoke', spokes) + sector('fd-h-on', ...C, 28.5, 33.5, 60, 80), during(35, 55)) +
    path('fd-h-gd', `${line([polar(...C, 34, 70), [106, 28]])}${line([polar(...C, 31, 130), [106, 63]])}`) +
    text(127, 31, 'セクタ') +
    text(127, 66, 'トラック'),
);

/* 4: 回転待ち */
const waiting = svg(
  ring('fd-h-disk', ...C, 40) +
    ring('fd-h-tr', ...C, 28) +
    g(
      'fd-k-round',
      ring('fd-h-hub', ...C, 11) +
        ring('fd-h-hole', C[0], C[1] - 7, 1.8) +
        path('fd-h-spoke', spokes) +
        sector('fd-h-on', ...C, 21, 36, 70, 90),
    ) +
    rect('fd-h-hd', 80, 37, 8, 10, ' rx="1.5"') +
    path('fd-h-fat', 'M88 42H104') +
    text(128, 45, 'ヘッド') +
    g('fd-k-show', path('fd-h-gd', 'M90 50L101 60') + text(127, 68, '読むセクタ'), during(62, 72)) +
    path('fd-h-ar', 'M70 6A40 40 0 0 1 92 22M92 15V22.500H85'),
);

/** 磁化のひとまとまり。向きの矢印つき */
const magnet = (x0: number, x1: number, y: number, h: number, right: boolean, more = ''): string => {
  const m = (x0 + x1) / 2,
    l = Math.min(7, (x1 - x0) / 2 - 2) * (right ? 1 : -1),
    t = right ? -2.5 : 2.5,
    c = y + h / 2;
  return g(
    more ? 'fd-k-show' : '',
    rect(right ? 'fd-h-r' : 'fd-h-l', x0, y, x1 - x0, h) +
      path('fd-h-mk', `M${f(m - l)} ${f(c)}H${f(m + l)}m${t} -2.5L${f(m + l)} ${f(c)}l${t} 2.500`),
    more,
  );
};
/** 輪の形の鉄心とコイル。x が磁界の出る隙間の位置、y が下の端 */
const core = (x: number, y: number): string =>
  path('fd-h-core', `M${x - 1.5} ${y}H${x - 13}V${y - 28}H${x + 13}V${y}H${x + 1.5}`) +
  path('fd-h-coil', [0, 4, 8, 12].map((d) => `M${x - 7 + d} ${y - 32}l2 8`).join(''));

/* 5: 書き込み。ヘッドが通った所から向きがそろう */
const EDGES = [10, 34, 50, 74, 90, 122];
/** ヘッドが x を通る時刻 [%]。動きは style.css の .fd-k-pass と合わせる */
const passed = (x: number): number => 8 + (52 * (x - 10)) / 112;
const write = svg(
  rect('fd-h-disk', 10, 56, 140, 12) +
    EDGES.slice(1)
      .map((x, i) => magnet(EDGES[i], x, 56, 12, i % 2 === 0, during(passed(x) - 1, passed(x) + 1)))
      .join('') +
    g('fd-k-pass', core(122, 53)) +
    text(80, 82, '磁性体'),
);

/* 6: ビットと反転。本体の図と同じ決まり */
const BITS = [0, 1, 0, 0, 0, 1, 1, 0],
  BW = 17,
  BX = 12;
const FLIP = BITS.flatMap((b, i) => (b ? [i + 0.5] : i && !BITS[i - 1] ? [i] : [])),
  SPANS = [0, ...FLIP, BITS.length];
const rule = svg(
  BITS.map((b, i) => text(BX + (i + 0.5) * BW, 24, String(b), `fd-h-bit${b ? ' fd-h-one' : ''}`)).join('') +
    path('fd-h-gd', BITS.map((_, i) => (i ? `M${BX + i * BW} 12V66` : '')).join('')) +
    SPANS.slice(1)
      .map((b, i) => magnet(BX + SPANS[i] * BW, BX + b * BW, 40, 22, i % 2 === 0, during(i * 8, i * 8 + 6)))
      .join('') +
    path('fd-h-flip', FLIP.map((b) => `M${f(BX + b * BW)} 30V40`).join('')) +
    text(80, 80, '磁化の向き'),
);

/* 7: 読み出し。信号の形は本体の図と同じローレンツ型の山 */
const PASS = [32, 55, 71, 102],
  signal = Array.from({ length: 127 }, (_, i): XY => {
    const x = 10 + i;
    return [x, 66 - 13 * PASS.reduce((s, e, k) => s + (k % 2 ? -1 : 1) / (1 + ((x - e) / 5) ** 2), 0)];
  });
const read = svg(
  [10, ...PASS].map((x, i) => magnet(x, PASS[i] ?? 136, 34, 11, i % 2 === 1)).join('') +
    path('fd-h-gd', `M10 66H136${PASS.map((x) => `M${x} 45V${66}`).join('')}`) +
    `<path class="fd-h-sg fd-k-draw" d="${line(signal)}" pathLength="1"/>` +
    g('fd-k-scan', core(136, 32)),
);

/* 8: 連続した場所とばらばら。長さは本体の計算 */
const MAX = CASES.frag.plan.total / 132;
const timeBar = (y: number, name: string, { plan }: (typeof CASES)['run']): string => {
  let x = 14;
  const bars = KINDS.map((k) => {
    const w = plan.sum[k.id] / MAX,
      r = rect('', x, y + 4, w, 11, ` style="fill:${k.color}"`);
    x += w;
    return r;
  }).join('');
  return (
    `<text class="fd-h-tx fd-h-st" x="14" y="${y}">${name}</text>` +
    `<text class="fd-h-tx fd-h-en" x="146" y="${y}">${(plan.total / 1000).toFixed(1)} 秒</text>` +
    g('fd-k-grow', bars)
  );
};
const key = (x: number, y: number, id: string, name: string): string =>
  rect('', x, y - 6, 6, 6, ` style="fill:${KINDS.find((k) => k.id === id)?.color}"`) +
  `<text class="fd-h-tx fd-h-st fd-h-sm" x="${x + 9}" y="${y}">${name}</text>`;
const scattered = svg(
  timeBar(12, '連続した場所', CASES.run) +
    timeBar(38, 'ばらばら', CASES.frag) +
    key(14, 66, 'spin', '回転の立ち上がり') +
    key(94, 66, 'seek', '移動') +
    key(14, 80, 'wait', '回転待ち') +
    key(94, 80, 'read', '読み取り'),
);

export const STEPS: readonly HowStep[] = [
  {
    h: 'ケースの中の円板',
    fig: inside,
    p: 'ケースの中では、両面に磁性体を塗った薄い円板が 1 分間に 300 回転します。',
    anim: 4,
  },
  {
    h: 'ヘッドの移動',
    fig: feed,
    p: 'モータが送りねじを少しずつ回し、上下のヘッドを一緒に目的のトラックへ運びます。',
    anim: 4,
  },
  {
    h: 'トラックとセクタ',
    fig: layout,
    p: '片面に同心円のトラックが 80 本あり、1 本は 18 のセクタに分かれています。',
    anim: 4,
  },
  {
    h: '回転待ち',
    fig: waiting,
    p: 'ヘッドは円周方向に動かず、読むセクタが回ってくるまで最長で 1 周分の 0.2 秒待ちます。',
    anim: 4,
  },
  {
    h: '書き込み',
    fig: write,
    p: 'コイルに電流を流すと真下の磁性体が磁石になり、電流の向きを変えると磁化の向きも反転します。',
    anim: 4,
  },
  {
    h: 'ビットと反転',
    fig: rule,
    p: '1 はビットの中央で、0 が続くときは 0 と 0 の境目で磁化を反転させて記録します。',
    anim: 4,
  },
  {
    h: '読み出し',
    fig: read,
    p: '磁化の反転がヘッドの下を通るとコイルに電圧の山か谷が生じ、その位置からビットを読み取ります。',
    anim: 4,
  },
  {
    h: 'ファイルの配置と時間',
    fig: scattered,
    p: '同じ 60 KB でもばらばらの場所にあると、ヘッドの移動と回転待ちが増えて遅くなります。',
    anim: 4,
  },
];
