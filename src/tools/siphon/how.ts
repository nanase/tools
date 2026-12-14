/**
 * 「しくみ」の小さな図（ビルド時に SVG にする）。断面図と同じ画風で、器は丸みのある濃い輪郭、水には斜めの光 2 本、
 * 管は輪郭・中の水・流れの光の 3 本の線で描く。左に水槽、右へ管を渡す同じ形で、状態だけを変える
 */
const ROUTE = 'M72 94V32A18 18 0 0 1 90 14H114Q132 14 138 32L164 110';
const VESSEL = 'M9 44H12V98Q12 105 19 105H85Q92 105 92 98V44H95';
const svg = (body: string) => `<svg class="sf-mini" viewBox="0 0 188 120" aria-hidden="true">${body}</svg>`;
const p = (c: string, d: string) => `<path class="${c}" d="${d}"/>`;
const dot = (c: string, x: number, y: number, r: number) => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`;
const txt = (x: number, y: number, s: string, c = '') =>
  `<text class="sf-hw-x${c ? ` ${c}` : ''}" x="${x}" y="${y}">${s}</text>`;
/** 器の水: 水・底の濃い帯・斜めの光・水面の線 */
const water = (fill: string, deep: string, glint: string, level: string) =>
  p('sf-hw-f', fill) + p('sf-hw-dp', deep) + p('sf-hw-gl', glint) + p('sf-hw-s', level);
/** 管: 輪郭と中（core は中の色のクラス） */
const pipe = (d: string, core = 'sf-hw-ai') => p('sf-hw-t', d) + p(core, d);
const flow = (d: string) => p('sf-hw-fl', d);
const TANK =
  water(
    'M12 61H92V98Q92 105 85 105H19Q12 105 12 98Z',
    'M12 93H92V98Q92 105 85 105H19Q12 105 12 98Z',
    'M33 67H42L25 91H16ZM47 67H51L40 83H36Z',
    'M12 61H92',
  ) + p('sf-hw-w', VESSEL);

const PRIME = svg(
  TANK +
    pipe(ROUTE) +
    p('sf-hw-a', 'M72 94V61') +
    p('sf-hw-a sf-hw-pr', 'M72 61V32A18 18 0 0 1 90 14H114Q132 14 138 32L164 110') +
    flow('M72 94V61') +
    p('sf-hw-pt', 'M145 27L151 21') +
    dot('sf-hw-pd', 145, 27, 1.6) +
    txt(167, 23, '空気'),
);
const HEAD = svg(
  TANK +
    pipe(ROUTE, 'sf-hw-a') +
    flow(ROUTE) +
    p('sf-hw-l sf-hw-dl', 'M92 61H178M164 110H178') +
    p('sf-hw-l', 'M178 61V110M174 61H181M174 110H181') +
    txt(121, 90, '落差', 'sf-hw-c1'),
);
const NEG = svg(
  TANK +
    pipe(ROUTE, 'sf-hw-a') +
    p('sf-hw-a sf-hw-lo', 'M72 69V32A18 18 0 0 1 90 14H114Q132 14 138 32L144 50') +
    flow(ROUTE) +
    p('sf-hw-ar', 'M22 32H26V49H30L24 57L18 49H22ZM37 32H41V49H45L39 57L33 49H37ZM52 32H56V49H60L54 57L48 49H52Z') +
    txt(39, 24, '大気圧') +
    p('sf-hw-lg', 'M110 21V29') +
    dot('sf-hw-ld', 110, 22, 1.8) +
    txt(110, 45, '負圧', 'sf-hw-lc'),
);
const LR = 'M38 105V27Q38 11 54 11H124Q140 11 140 27V105';
const LIMIT = svg(
  water(
    'M10 94H56V106Q56 112 50 112H16Q10 112 10 106ZM123 101H169V106Q169 112 163 112H129Q123 112 123 106Z',
    'M10 106H56Q56 112 50 112H16Q10 112 10 106ZM123 107H169Q169 112 163 112H129Q123 112 123 107Z',
    'M21 97H26L19 107H14ZM29 97H31L27 103H25ZM155 103H160L156 109H151ZM163 103H165L162 107H160Z',
    'M10 94H56M123 101H169',
  ) +
    p(
      'sf-hw-w',
      'M7 85H10V106Q10 112 16 112H50Q56 112 56 106V85H59M120 85H123V106Q123 112 129 112H163Q169 112 169 106V85H172',
    ) +
    pipe(LR) +
    p('sf-hw-a', 'M38 105V41M140 105V48') +
    p('sf-hw-s', 'M33.5 41H42.5M135.5 48H144.5') +
    dot('sf-hw-v', 38, 34.5, 2.5) +
    dot('sf-hw-v', 39, 26, 1.65) +
    dot('sf-hw-v', 140, 41.5, 2.4) +
    dot('sf-hw-v', 139, 33.5, 1.5) +
    p('sf-hw-lm', 'M6 41H31M45 41H133M147 41H182') +
    txt(89, 34, '水が沸騰', 'sf-hw-wt') +
    txt(89, 61, '約 10 m', 'sf-hw-wt'),
);
const AIR = svg(
  water(
    'M12 99H92Q92 105 85 105H19Q12 105 12 99Z',
    'M14 102H90L85 105H19Z',
    'M30 100H39L36 104H27ZM44 100H48L46 103H42Z',
    'M12 99H92',
  ) +
    p('sf-hw-w', VESSEL) +
    pipe(ROUTE) +
    p('sf-hw-a sf-hw-rm', 'M138 32L164 110') +
    dot('sf-hw-b', 72, 87, 3.2) +
    dot('sf-hw-b', 72, 72, 2.6) +
    dot('sf-hw-b', 72, 57, 2) +
    p('sf-hw-pt', 'M79 87H99') +
    dot('sf-hw-pd', 80, 87, 1.6) +
    txt(119, 92, '空気'),
);
const AR = 'M42 95V44A11 11 0 0 1 64 44V114';
const AUTO = svg(
  water(
    'M12 14H92V98Q92 105 85 105H19Q12 105 12 98Z',
    'M12 86H92V98Q92 105 85 105H19Q12 105 12 98Z',
    'M28 21H36L20 44H12ZM43 21H47L38 34H34Z',
    'M12 14H92',
  ) +
    p('sf-hw-w', 'M9 7H12V98Q12 105 19 105H57M71 105H85Q92 105 92 98V7H95') +
    p('sf-hw-j', 'M64 113V120') +
    pipe(AR, 'sf-hw-a') +
    flow(AR) +
    p('sf-hw-l sf-hw-dl', 'M68 33H127') +
    txt(149, 38, '頂上'),
);
const CYCLE = svg(
  p('sf-hw-gw', 'M8 86L54 24L66 91L112 24L124 91L170 24V91H8Z') +
    p('sf-hw-gq', 'M54 111L57 87L64 106L66 111ZM112 111L115 87L122 106L124 111ZM170 111L173 87L180 106L182 111Z') +
    p('sf-hw-l sf-hw-dl', 'M8 20H181') +
    txt(164, 15, '頂上') +
    p('sf-hw-lv', 'M8 86L54 24L66 91L112 24L124 91L170 24') +
    dot('sf-hw-c2d', 54, 24, 2.5) +
    dot('sf-hw-c2d', 112, 24, 2.5) +
    dot('sf-hw-c2d', 170, 24, 2.5) +
    p('sf-hw-q', 'M8 111H54L57 87L64 106L66 111H112L115 87L122 106L124 111H170L173 87') +
    dot('sf-hw-c1d', 57, 87, 2.1) +
    dot('sf-hw-c1d', 115, 87, 2.1) +
    dot('sf-hw-c1d', 173, 87, 2.1) +
    txt(40, 76, '水位', 'sf-hw-c2') +
    txt(87, 105, '流量', 'sf-hw-c1'),
);

/** [見出し, 図, 一言] */
export const HOW: readonly (readonly [string, string, string])[] = [
  ['呼び水', PRIME, '吸う・押す・沈めるで管を満たす最初の水'],
  ['落差', HEAD, '上の水面と出口の高さの差で決まる流れの速さ'],
  ['頂上の負圧', NEG, '大気圧が水面を押して支える、大気圧より低い頂上の圧力'],
  ['限界の高さ', LIMIT, '水面から約 10 m で頂上の水が沸騰し、水柱が 2 本に分かれる高さ'],
  ['入口からの空気', AIR, '水面が入口より下がったときに入り、流れを止める空気'],
  ['自然に始まる流れ', AUTO, '水面が頂上を越えると管が満ち、入口まで一気に抜ける流れ'],
  ['くり返す湧き出し', CYCLE, '流入が排水より少ないときに起こる、溜まっては抜ける水位の上下'],
];
