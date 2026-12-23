/**
 * 「しくみ」の小さな図（ビルド時に SVG にする）。断面図と同じ、手前で切った立体の画風で描く。
 * 手前の面が切り口で、奥は (14, −9) だけ右上へずらす。左に水槽、右へ管を渡す同じ形で、状態だけを変える。
 * 押すと動く部品には sf-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const ROUTE = 'M72 84V32A18 18 0 0 1 90 14H114Q132 14 138 32L164 110';
const p = (c: string, d: string, a = '') => `<path class="${c}" d="${d}"${a ? ` ${a}` : ''}/>`;
const dot = (c: string, x: number, y: number, r: number) => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`;
const txt = (x: number, y: number, s: string, c = '') =>
  `<text class="sf-hw-x${c ? ` ${c}` : ''}" x="${x}" y="${y}">${s}</text>`;
/** 再生の後半に出る部品をまとめる */
const late = (body: string, k = 'sf-k-late') => `<g class="${k}">${body}</g>`;
/** 始めから順に引かれる線（長さを 1 にして破線で隠す） */
const draw = (c: string, d: string) => `<path class="${c} sf-k-draw" pathLength="1" d="${d}"/>`;
/** 図ごとに名前の違う、上から下への水の色の移り変わり */
const svg = (n: number, body: (water: string) => string) =>
  `<svg class="sf-mini" viewBox="0 0 188 120" aria-hidden="true"><defs><linearGradient id="sf-hw-g${n}" x2="0" y2="1"><stop class="sf-hw-g0" offset="0"/><stop class="sf-hw-g1" offset="1"/></linearGradient></defs>${body(`style="fill:url(#sf-hw-g${n})"`)}</svg>`;

/** 奥行きのずれ */
const X = 14,
  Y = 9;
/** 水平な面（左の端・右の端・高さ） */
const flat = (x0: number, x1: number, y: number) => `M${x0} ${y}H${x1}L${x1 + X} ${y - Y}H${x0 + X}Z`;
/** 右を向いた面（位置・上・下） */
const side = (x: number, y0: number, y1: number) => `M${x} ${y0}L${x + X} ${y0 - Y}V${y1 - Y}L${x} ${y1}Z`;
/** 木の台 */
const wood = (x0: number, x1: number, y0: number, y1: number) =>
  p('sf-hw-kt', flat(x0, x1, y0)) + p('sf-hw-kf', `M${x0} ${y0}H${x1}V${y1}H${x0}Z`) + p('sf-hw-ks', side(x1, y0, y1));
/** ガラスの水槽と水。rim は縁、top は水面、bot は底の高さ。hole は底の穴の左右 */
function tank(w: string, x0: number, x1: number, rim: number, top: number, bot: number, hole?: [number, number]) {
  const W = x1 - x0;
  return (
    p('sf-hw-kb', `M${x0 + X} ${rim - Y}H${x1 + X}V${bot - Y}H${x0 + X}Z`) +
    p('sf-hw-kl', side(x0, rim, bot)) +
    p('sf-hw-kr', side(x1, rim, bot)) +
    p('sf-hw-wt', flat(x0, x1, top)) +
    p('sf-hw-ws', side(x1, top, bot)) +
    p('sf-hw-gl', `M${x0 + W * 0.22} ${top - 5.6}h${W * 0.18}M${x0 + W * 0.57} ${top - 3}h${W * 0.12}`) +
    p('', `M${x0} ${top}H${x1}V${bot}H${x0}Z`, w) +
    p('sf-hw-s', `M${x0} ${top}H${x1}`) +
    p(
      'sf-hw-ke',
      `M${x0} ${rim}V${bot}${hole ? `H${hole[0]}M${hole[1]} ${bot}` : ''}H${x1}V${rim}L${x1 + X} ${rim - Y}H${x0 + X}L${x0} ${rim}`,
    )
  );
}
/** 丸く見せる線を重ねた管の中身 */
const core = (d: string, c = '', k = '') =>
  p(`sf-hw-a ${c} ${k}`, d) + [7, 4.5, 2.3].map((w) => p(`sf-hw-r ${k}`, d, `style="stroke-width:${w}"`)).join('');
/** 管: 壁・中の空気か水・つや。inside は中身の上、つやの下に重ねる */
const pipe = (d: string, wet: boolean, inside = '', k = '') =>
  p('sf-hw-t', d) +
  (wet ? core(d, '', k) : p('sf-hw-a sf-hw-ai', d)) +
  inside +
  p('sf-hw-gs', d, 'transform="translate(-3.4 -1.6)"');
const flow = (d: string) => p('sf-hw-fl sf-k-flow', d);
const TANK = (w: string, top = 61) => wood(4, 102, 108, 120) + tank(w, 12, 92, 40, top, 105);

const PRIME = svg(
  1,
  (w) =>
    TANK(w) +
    pipe(
      ROUTE,
      false,
      core('M72 84V61') +
        p('sf-hw-a sf-hw-pr sf-k-prime', 'M72 61V32A18 18 0 0 1 90 14H114Q132 14 138 32L164 110') +
        flow('M72 84V61'),
    ) +
    p('sf-hw-pt', 'M145 27L151 21') +
    dot('sf-hw-pd', 145, 27, 1.6) +
    txt(167, 23, '空気'),
);
const HEAD = svg(
  2,
  (w) =>
    TANK(w) +
    pipe(ROUTE, true) +
    flow(ROUTE) +
    late(
      p('sf-hw-l sf-hw-dl', 'M92 61H178M164 110H178') +
        p('sf-hw-l', 'M178 61V110M174 61H181M174 110H181') +
        txt(125, 90, '落差', 'sf-hw-c1'),
    ),
);
const NEG = svg(
  3,
  (w) =>
    TANK(w) +
    pipe(
      ROUTE,
      true,
      `<g class="sf-k-fade">${core('M72 61V32A18 18 0 0 1 90 14H114Q132 14 138 32L147.7 61', 'sf-hw-lo')}</g>`,
    ) +
    flow(ROUTE) +
    p(
      'sf-hw-ar sf-k-push',
      'M22 32H26V49H30L24 57L18 49H22ZM37 32H41V49H45L39 57L33 49H37ZM52 32H56V49H60L54 57L48 49H52Z',
    ) +
    txt(39, 24, '大気圧') +
    late(txt(110, 43, '負圧', 'sf-hw-lc')),
);
const LR = 'M36 108V27Q36 11 52 11H120Q136 11 136 27V108';
const LIMIT = svg(
  4,
  (w) =>
    tank(w, 10, 56, 88, 96, 114) +
    tank(w, 110, 156, 92, 103, 114) +
    pipe(LR, false, core('M36 108V41M136 108V48') + p('sf-hw-s', 'M31.3 41H40.7M131.3 48H140.7')) +
    dot('sf-hw-v sf-k-bub', 36, 34.5, 2.5) +
    dot('sf-hw-v sf-k-bub', 37, 26, 1.65) +
    dot('sf-hw-v sf-k-bub', 136, 41.5, 2.4) +
    dot('sf-hw-v sf-k-bub', 135, 33.5, 1.5) +
    late(
      p('sf-hw-lm', 'M6 41H29M43 41H129M143 41H182') +
        txt(86, 34, '水が沸騰', 'sf-hw-wn') +
        txt(86, 61, '約 10 m', 'sf-hw-wn'),
    ),
);
const AIR = svg(
  5,
  (w) =>
    TANK(w, 100) +
    pipe(ROUTE, false, p('sf-hw-a sf-hw-rm sf-k-drain', 'M138 32L164 110')) +
    late(dot('sf-hw-b', 72, 77, 3.2) + dot('sf-hw-b', 72, 63, 2.6) + dot('sf-hw-b', 72, 49, 2), 'sf-k-rise') +
    p('sf-hw-pt', 'M79 77H108') +
    dot('sf-hw-pd', 80, 77, 1.6) +
    txt(124, 82, '空気'),
);
const AR = 'M42 95V44A11 11 0 0 1 64 44V114';
const AUTO = svg(
  6,
  (w) =>
    wood(4, 54, 108, 120) +
    wood(74, 116, 108, 120) +
    tank(w, 12, 92, 11, 16, 105, [57, 71]) +
    p('sf-hw-j sf-k-late', 'M64 112V120') +
    pipe(AR, true, '', 'sf-k-fill') +
    flow(AR) +
    p('sf-hw-l sf-hw-dl', 'M70 33H127') +
    txt(149, 38, '頂上'),
);
const LEVEL = 'M8 86L54 24L66 91L112 24L124 91L170 24',
  FLOW = 'M8 111H54L57 87L64 106L66 111H112L115 87L122 106L124 111H170L173 87';
const CYCLE = svg(
  7,
  (w) =>
    late(p('sf-hw-gw', `${LEVEL}V94H8Z`, w)) +
    p(
      'sf-hw-gq sf-k-late',
      'M54 111L57 87L64 106L66 111ZM112 111L115 87L122 106L124 111ZM170 111L173 87L180 106L182 111Z',
    ) +
    p('sf-hw-l sf-hw-dl', 'M8 20H181') +
    txt(164, 15, '頂上') +
    draw('sf-hw-lv', LEVEL) +
    late(dot('sf-hw-c2d', 54, 24, 2.5) + dot('sf-hw-c2d', 112, 24, 2.5) + dot('sf-hw-c2d', 170, 24, 2.5)) +
    draw('sf-hw-q', FLOW) +
    late(dot('sf-hw-c1d', 57, 87, 2.1) + dot('sf-hw-c1d', 115, 87, 2.1) + dot('sf-hw-c1d', 173, 87, 2.1)) +
    txt(41, 77, '水位', 'sf-hw-c2') +
    txt(87, 105, '流量', 'sf-hw-c1'),
);

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  { h: '呼び水', fig: PRIME, anim: 4.5, p: '管を水に沈めるなどして、最初に管の中を水で満たします。' },
  { h: '落差', fig: HEAD, anim: 4, p: '上の水面から出口までの落差が大きいほど、水は速く流れます。' },
  { h: '頂上の負圧', fig: NEG, anim: 4.5, p: '水面より高い管の頂上では、水の圧力が大気圧より低くなります。' },
  { h: '限界の高さ', fig: LIMIT, anim: 4, p: '管の高さが限界を超えると、頂上で水が沸騰して水柱が二つに分かれます。' },
  { h: '入口からの空気', fig: AIR, anim: 4.5, p: '水面が管の入口より下がると、管に空気が入って水の流れが止まります。' },
  {
    h: '自然に始まる流れ',
    fig: AUTO,
    anim: 4.5,
    p: '頂上を越えた水が空気を運び出して管を満たすと、呼び水なしで流れ始めます。',
  },
  {
    h: 'くり返す湧き出し',
    fig: CYCLE,
    anim: 5,
    p: '間欠冷泉では、地下に水がたまって水位が上がり、湧き出すと一気に下がります。',
  },
];
