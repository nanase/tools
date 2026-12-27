/**
 * 「きっかけ」と「しくみ」のパネルの工程。図は viewBox 0 0 200 124 の SVG の中身で、部屋の図（box.ts）と同じ壁・引き戸・悪魔で描く。
 * 色の変数（--ms-*）と、押すと動く部品の class（mxd-k-*）は style.css にある（動きの決まりは styles/how.css）
 */
import { EYE_Y, impSvg } from './imp';

export interface Step {
  t: string;
  p: string;
  svg: string;
  /** 押すと動く図の 1 周の秒数（lib/ui/how.ts の HowStep の anim） */
  anim?: number;
}
export const VIEW = '0 0 200 124';

const WALL = 'var(--ms-wall)',
  DARK = 'var(--ms-dark)',
  LINE = 'var(--ms-line)';
const f1 = (v: number): string => String(Math.round(v * 10) / 10);
const rect = (fill: string, x: number, y: number, w: number, h: number, r = 0, more = ''): string =>
  `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${r}" style="fill:${fill}"${more}/>`;
const disc = (fill: string, x: number, y: number, r: number, more = ''): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" style="fill:${fill}"${more}/>`;
const ring = (stroke: string, x: number, y: number, r: number, w: number): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" style="fill:none;stroke:${stroke};stroke-width:${w}"/>`;
const path = (fill: string, d: string, more = ''): string => `<path d="${d}" style="fill:${fill}"${more}/>`;
const line = (stroke: string, w: number, d: string, more = ''): string =>
  `<path d="${d}" style="fill:none;stroke:${stroke};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round"${more}/>`;
/** 押すと動く部品 */
const move = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const put = (x: number, y: number, body: string): string => `<g transform="translate(${x} ${y})">${body}</g>`;
const text = (x: number, y: number, s: string): string =>
  `<text x="${x}" y="${y}" text-anchor="middle" style="fill:var(--ink-2);font:600 13px var(--sans)">${s}</text>`;
/** 矢じりのある太い矢印の輪郭。左から右へ長さ l、太さ w */
const arrow = (l: number, w: number): string => {
  const a = w / 2,
    b = w * 1.25,
    n = w * 1.7;
  return `M0 ${f1(-a)}H${f1(l - n)}V${f1(-b)}L${l} 0L${f1(l - n)} ${f1(b)}V${f1(a)}H0Z`;
};
/** 立ちのぼる熱のゆらぎ。(x, y) は下の端 */
const wisp = (x: number, y: number, h: number, w: number): string =>
  line(
    'var(--warn)',
    w,
    `M${f1(x)} ${f1(y)}c${f1(h * 0.24)} ${f1(-h * 0.25)} ${f1(-h * 0.24)} ${f1(-h * 0.4)} 0 ${f1(-h * 0.62)}s${f1(h * 0.1)} ${f1(-h * 0.28)} 0 ${f1(-h * 0.38)}`,
  );

/* ---------- 部品 ---------- */
const FAST = 'var(--ch1)',
  SLOW = 'var(--ch2)',
  /** 速さや温度の差が付く前の色 */
  PLAIN = 'var(--ink-3)';
/** 2 部屋の箱。y0〜y1 は内のりの高さ。even は、同じ温度の色から始める動きの class */
const room = (y0: number, y1: number, even = ''): string => {
  const h = y1 - y0;
  return (
    rect(WALL, 6, y0 - 7, 188, h + 14, 3) +
    rect('var(--ms-cold)', 13, y0, 87, h) +
    rect('var(--ms-hot)', 100, y0, 87, h) +
    (even ? rect('var(--ms-even)', 13, y0, 174, h, 0, ` class="${even}" opacity="0"`) : '')
  );
};
/** 仕切り。y0〜y1 のうち a〜b があいている */
const post = (y0: number, a: number, b: number, y1: number): string =>
  rect(WALL, 94.5, y0, 11, a - y0) + rect(WALL, 94.5, b, 11, y1 - b);
/** 引き戸の 1 枚 */
const leaf = (y: number, h: number): string => rect('var(--ms-door)', 96.6, y, 6.8, h, 1.4);
/** 温度計。h は液の高さ。gray は、同じ温度の灰色から始める動きの class */
const thermo = (x: number, h: number, c: string, grow = '', gray = ''): string => {
  const tube = (fill: string, more = '') => rect(fill, x - 3.6, 94 - h, 7.2, h + 3, 3.6, more);
  return (
    path('var(--ms-glass)', `M${x - 7.5} 87V28.5a7.5 7.5 0 0 1 15 0V87A11.5 11.5 0 1 1 ${x - 7.5} 87Z`) +
    move(grow, tube(c) + (gray ? tube(PLAIN, ` class="${gray}" opacity="0"`) : '')) +
    disc(c, x, 94, 8) +
    (gray ? disc(PLAIN, x, 94, 8, ` class="${gray}" opacity="0"`) : '')
  );
};
/** 記憶の板。マスは 2 段 × 6 列 */
const board = (y: number): string => rect('var(--ms-board)', 8, y, 142, 54, 3);
/** 記憶のマスの 1 段。1 は濃い塗り、0 は線だけ、空き（-）は薄い塗り（悪魔の記憶の欄と同じ）。k は i 番めのマスの動きの class */
const cells = (bits: string, y: number, k: (i: number) => string = () => ''): string =>
  [...bits]
    .map((b, i) => {
      const x = 15 + i * 22,
        cls = k(i),
        empty = rect('var(--ms-empty)', x, y, 18, 18, 2.5);
      if (b === '-') return empty;
      const on =
        b === '1'
          ? rect('var(--ink)', x, y, 18, 18, 2.5)
          : rect('var(--ms-board)', x - 0.5, y - 0.5, 19, 19, 2.5) +
            `<rect x="${x + 1.2}" y="${y + 1.2}" width="15.6" height="15.6" rx="1.8" style="fill:none;stroke:var(--ink-2);stroke-width:2.4"/>`;
      return cls ? empty + move(cls, on) : on;
    })
    .join('');
/** 記憶の横で、台に乗る悪魔が立つ所 */
const ledge = (y: number): string => rect(WALL, 155, y, 40, 6, 2);

/* ---------- 羽根車（永久機関の段） ---------- */
const WX = 98,
  WY = 52,
  WR = 34,
  BLADE = `M-3-6C${f1(-WR * 0.32)} ${f1(-WR * 0.4)} ${f1(-WR * 0.2)} ${f1(-WR * 0.78)} ${f1(WR * 0.12)} ${-WR}L${f1(WR * 0.4)} ${f1(-WR * 0.92)}C${f1(WR * 0.14)} ${f1(-WR * 0.7)} ${f1(WR * 0.08)} ${f1(-WR * 0.4)} 4-5Z`,
  GOLD = 'var(--ms-gold)',
  WHEEL =
    ring('var(--ms-gold-2)', 0, 0, WR, 7) +
    Array.from({ length: 6 }, (_, i) => path(GOLD, BLADE, ` transform="rotate(${i * 60})"`)).join('') +
    ring(GOLD, 0, 0, WR, 5);
/** 時計回りを示す矢印 */
const TURN = ((): string => {
  const at = (deg: number): [string, string] => {
      const a = (deg * Math.PI) / 180;
      return [f1(Math.cos(a) * 44), f1(Math.sin(a) * 44)];
    },
    [x0, y0] = at(205),
    [x1, y1] = at(252);
  return (
    line(LINE, 3, `M${x0} ${y0}A44 44 0 0 1 ${x1} ${y1}`) +
    path(LINE, 'M-3-6.4L8 0L-3 6.4Z', ` transform="translate(${x1} ${y1}) rotate(348)"`)
  );
})();

/* ---------- 測定の段 ---------- */
/** 測る分子の位置と、悪魔の目から分子へ引く線 */
const MX = 58,
  MY = 85,
  LOOK = ((): { gx: number; gy: number; ray: string } => {
    const dx = MX - 100,
      dy = MY - (48 + EYE_Y),
      l = Math.hypot(dx, dy),
      gx = dx / l,
      gy = dy / l,
      ex = 95 + gx * 4.3,
      ey = 48 + EYE_Y + gy * 3.5,
      m = Math.hypot(MX - ex, MY - ey),
      ux = (MX - ex) / m,
      uy = (MY - ey) / m;
    return {
      gx,
      gy,
      ray: line(
        'var(--mxd-dm)',
        2,
        `M${f1(ex + ux * 4)} ${f1(ey + uy * 4)}L${f1(MX - ux * 15)} ${f1(MY - uy * 15)}`,
        ' opacity=".8"',
      ),
    };
  })();
/** 収支の工程のバー */
const bar = (x: number, y: number, h: number, c: string, k: string): string =>
  move(`mxd-k-bar ${k}`, rect(c, x - 14, y, 28, h));

export const STEPS_WHY: Step[] = [
  {
    t: '思考実験（1867 年）',
    p: '悪魔は同じ温度の 2 部屋を仕切る扉で、速い分子だけを右へ、遅い分子だけを左へ通します。',
    anim: 4.5,
    svg:
      room(55, 113, 'mxd-k-even') +
      post(55, 70, 98, 113) +
      move('mxd-k-up', leaf(70, 13.6)) +
      move('mxd-k-dn', leaf(84.2, 13.8)) +
      disc(SLOW, 34, 74, 6.5) +
      disc(SLOW, 64, 99, 6.5, ' class="mxd-k-tol"') +
      disc(FAST, 166, 71, 6.5) +
      disc(FAST, 144, 99, 6.5, ' class="mxd-k-tor"') +
      impSvg(100, 48, 1.02, { gx: -0.35, gy: 0.75 }),
  },
  {
    t: '仕事なしの温度差',
    p: '扉の開け閉めに仕事を使わないのに、右の部屋は熱く左の部屋は冷たくなっていきます。',
    anim: 4,
    svg:
      room(14, 111, 'mxd-k-gray') +
      post(14, 47, 79, 111) +
      leaf(33, 15.6) +
      leaf(77.6, 15.6) +
      thermo(38, 20, SLOW, 'mxd-k-cool', 'mxd-k-gray') +
      thermo(160, 58, FAST, 'mxd-k-heat', 'mxd-k-gray') +
      disc(FAST, 82, 63, 7.5) +
      path(FAST, arrow(28, 6), ' transform="translate(112 63)"'),
  },
  {
    t: 'エントロピーの減少',
    p: '仕事なしに温度差が大きくなるのは、熱力学第二法則が禁じるエントロピーの減少です。',
    anim: 4,
    svg:
      room(14, 111) +
      thermo(34, 20, SLOW) +
      thermo(166, 58, FAST) +
      path(LINE, arrow(76, 11), ' transform="translate(138 40) scale(-1 1)"') +
      put(62, 82, move('mxd-k-rev', path(LINE, arrow(76, 11), ' opacity=".55"'))) +
      line('var(--warn)', 7, 'M84 66L116 98M116 66L84 98', ' class="mxd-k-ban"'),
  },
  {
    t: '第二種永久機関',
    p: '悪魔が作った温度差で熱機関を回すと、周りの熱だけで仕事ができる第二種永久機関になります。',
    anim: 4,
    /* 時計回りの軸が、下側に掛けた綱を巻き取っておもりを引き上げる */
    svg:
      rect(WALL, 8, 107, 184, 9, 3) +
      path(DARK, `M${WX - 4} ${WY}L${WX - 12} 107H${WX + 12}L${WX + 4} ${WY}Z`) +
      move('mxd-k-rise mxd-k-early', [16, 31, 46].map((x) => wisp(x, 100, 32, 4.4)).join('')) +
      path('var(--warn)', arrow(22, 7), ' transform="translate(30 58) rotate(-10)"') +
      rect(DARK, 158.5, 40, 7, 67) +
      disc(GOLD, 162, 42, 10) +
      disc('var(--ms-gold-2)', 162, 42, 2.8) +
      line(LINE, 1.8, 'M172 42V62', ' class="mxd-k-rope"') +
      move('mxd-k-lift', rect(WALL, 167, 61, 15, 18, 3)) +
      put(WX, WY, move('mxd-k-spin', WHEEL) + TURN) +
      disc(WALL, WX, WY, 8) +
      disc(DARK, WX, WY, 3) +
      line(LINE, 1.8, `M${WX - 8} ${WY}A8 8 0 0 0 ${WX + 3.2} ${WY + 7.3}L158 32.9A10 10 0 0 1 172 42`) +
      move('mxd-k-lift', path(LINE, arrow(20, 4), ' transform="translate(190 81) rotate(-90)"')),
  },
];

export const STEPS_HOW: Step[] = [
  {
    t: '測定',
    p: '悪魔は扉に来た分子の速さを測り、しきい値より速いか遅いかを判断します。',
    anim: 4,
    svg:
      room(55, 113) +
      post(55, 70, 98, 113) +
      leaf(70, 13.6) +
      leaf(84.2, 13.8) +
      impSvg(100, 48, 1.02, { gx: LOOK.gx, gy: LOOK.gy, look: true }) +
      move('mxd-k-ray', LOOK.ray) +
      move(
        'mxd-k-come',
        line('var(--ink-2)', 2.8, 'M20 85H37M31 79l6 6-6 6') +
          disc(FAST, MX, MY, 8) +
          disc(PLAIN, MX, MY, 8, ' class="mxd-k-judge"'),
      ) +
      move('mxd-k-ray', ring('var(--ink)', MX, MY, 13, 2.2)),
  },
  {
    t: '記録',
    p: '判断のたびに、通したかどうかの 1 ビットを容量に限りのある記憶に書きます。',
    anim: 4.5,
    svg:
      board(36) +
      cells('101101', 43) +
      cells('0110--', 65, (i) => `mxd-k-wr mxd-k-w${i + 1}`) +
      ledge(95) +
      impSvg(174, 95, 1.2, { gx: -0.9, gy: 0.05, look: true }),
  },
  {
    t: '記録の消去',
    p: '満杯の記憶を消すと、1 ビットごとに kT ln 2 以上の熱が周りへ出ます（ランダウアーの原理）。',
    anim: 4,
    svg:
      board(58) +
      cells('101101', 65, () => 'mxd-k-er') +
      cells('011010', 87, () => 'mxd-k-er') +
      ledge(108) +
      impSvg(174, 108, 1.2, { gx: -0.8, gy: -0.1, look: true, hot: 1 }) +
      move('mxd-k-rise mxd-k-late', wisp(35, 51, 37, 5.4) + wisp(79, 51, 44, 5.4) + wisp(123, 51, 37, 5.4)),
  },
  {
    t: '悪魔が失敗する理由',
    p: '消去で出る熱は周りのエントロピーを気体の減り分以上に増やすので、全体では減りません。',
    anim: 4.5,
    svg:
      bar(38, 62, 26, SLOW, 'mxd-k-b1') +
      bar(100, 12, 50, 'var(--warn)', 'mxd-k-b2') +
      bar(162, 38, 24, LINE, 'mxd-k-b3') +
      rect(DARK, 10, 60.5, 180, 3, 1.5) +
      line('var(--ink-2)', 3, 'M63 34h12M69 28v12M125 31h12M125 38h12') +
      text(38, 112, '気体') +
      text(100, 112, '熱') +
      text(162, 112, '全体'),
  },
];
