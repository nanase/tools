/**
 * 形ごとの見出しと線（盤の上の SVG）。形を切り替えると、その形の群だけを出す（client.ts）
 */
import { svgEl } from '@lib/ui/dom';
import { byZ, REAL } from './elements';
import {
  BF,
  bfR,
  bfXY,
  center,
  EXT,
  H,
  JANET,
  type LayoutKey,
  LONG,
  PERIOD_LEN,
  PY,
  SH,
  SL,
  STD,
  shCol,
  shPos,
  TS,
  tsA,
  W,
} from './layouts';

type G = SVGGElement;

const txt = (g: G, x: number, y: number, s: string | number, cls = '', anchor = 'middle'): SVGTextElement =>
  svgEl('text', { x: +x.toFixed(1), y: +y.toFixed(1), class: cls, 'text-anchor': anchor }, g, String(s));

/** f ブロックの入る位置: 2 族と 3 族のあいだの欄から、下に分けた行へ破線でつなぐ */
function fslot(
  g: G,
  L: { c: number; x0: number; y0: number },
  labs: readonly string[],
  rows: readonly [number, string][],
) {
  const c = L.c,
    x = L.x0 + 2 * c,
    y = L.y0 + 5 * c,
    n = labs.length,
    bx = x + SL / 2;
  svgEl('rect', { x: x + 4, y: y + 3, width: SL - 8, height: n * c - 6, rx: 4, class: 'pt-slot' }, g);
  labs.forEach((t, i) => {
    const cy = y + (i + 0.5) * c;
    svgEl(
      'text',
      {
        x: bx,
        y: cy,
        class: 'pt-sl',
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        transform: `rotate(-90 ${bx} ${cy})`,
      },
      g,
      t,
    );
  });
  const yb = rows[rows.length - 1][0];
  svgEl('path', { d: `M${bx} ${y + n * c - 3}V${yb}`, class: 'pt-bus' }, g);
  for (const [yy, t] of rows) {
    svgEl('path', { d: `M${bx} ${yy}H${x + SL + 1}`, class: 'pt-bus' }, g);
    txt(g, bx - 6, yy + 3.5, t, '', 'end');
  }
}

/** 2 点を縦の S 字の曲線でつなぐ（ピラミッド型の族の線） */
function sCurve(a: [number, number], b: [number, number], c: number): string {
  const [x1, y1] = a,
    [x2, y2] = b,
    yy1 = y1 + c / 2,
    yy2 = y2 - c / 2,
    m = (yy1 + yy2) / 2,
    f = (v: number) => v.toFixed(1);
  return `M${f(x1)} ${f(yy1)}C${f(x1)} ${f(m)} ${f(x2)} ${f(m)} ${f(x2)} ${f(yy2)}`;
}

export interface Overlays {
  groups: Readonly<Record<LayoutKey, G>>;
  /** 地のらせんの、欄の上に重ねる群（原子量どおりの位置の点と、ずらした先までの線） */
  tellTop: G;
  /** 地のらせんで重なりを避けて右へずらした元素の数 */
  nShift: number;
}

/** 形ごとの群を ov（欄の下）と ovTop（欄の上）に作る */
export function buildOverlays(ov: SVGSVGElement, ovTop: SVGSVGElement): Overlays {
  const mk = (): G => svgEl('g', {}, ov);
  const groups = {} as Record<LayoutKey, G>;

  /* 長周期型 */
  let g = mk();
  groups.std = g;
  fslot(
    g,
    STD,
    ['57–70', '89–102'],
    [
      [STD.y0 + 7.85 * STD.c, '57–70'],
      [STD.y0 + 8.85 * STD.c, '89–102'],
    ],
  );

  /* Long form: ブロックの見出し */
  g = mk();
  groups.long = g;
  {
    const { c, x0, y0 } = LONG;
    for (const [b, s, n] of [
      ['s', 0, 2],
      ['f', 2, 14],
      ['d', 16, 10],
      ['p', 26, 6],
    ] as const) {
      svgEl('line', { x1: x0 + s * c + 2, x2: x0 + (s + n) * c - 2, y1: y0 - 18, y2: y0 - 18, class: 'pt-rule' }, g);
      txt(g, x0 + (s + n / 2) * c, y0 - 24, `${b} ブロック`, 'pt-blk');
    }
    /* p ブロックの見出しの下にあるヘリウムの例外 */
    txt(g, x0 + 32 * c - 1, y0 - 5, 'He は s ブロック', 'pt-ox', 'end');
  }

  /* Left-Step: ブロックの見出し（左から f・d・p・s） */
  g = mk();
  groups.janet = g;
  {
    const { c, x0, y0 } = JANET;
    for (const [b, s, n] of [
      ['f', 0, 14],
      ['d', 14, 10],
      ['p', 24, 6],
      ['s', 30, 2],
    ] as const) {
      svgEl('line', { x1: x0 + s * c + 2, x2: x0 + (s + n) * c - 2, y1: y0 - 18, y2: y0 - 18, class: 'pt-rule' }, g);
      txt(g, x0 + (s + n / 2) * c, y0 - 24, b, 'pt-blk');
    }
  }

  /* 拡張周期表: f ブロックと g ブロックの行。第 8 周期の上に破線 */
  g = mk();
  groups.ext = g;
  {
    const { c, x0, y0 } = EXT;
    fslot(
      g,
      EXT,
      ['57–70', '89–102', '121–152'],
      [
        [y0 + 8.8 * c, '57–70'],
        [y0 + 9.8 * c, '89–102'],
        [y0 + 10.8 * c, '139–152'],
        [y0 + 12.05 * c, '121–138'],
      ],
    );
    svgEl(
      'line',
      {
        x1: x0 - 46,
        x2: x0 + 18 * c + SL,
        y1: y0 + 7 * c - 3,
        y2: y0 + 7 * c - 3,
        class: 'pt-rule',
        'stroke-dasharray': '3 3',
      },
      g,
    );
  }

  /* 短周期型（メンデレーエフ）: 族のローマ数字・A と B・最高酸化物の形・系列の番号 */
  g = mk();
  groups.short = g;
  {
    const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', '0'],
      OX = ['R₂O', 'RO', 'R₂O₃', 'RO₂', 'R₂O₅', 'RO₃', 'R₂O₇', 'RO₄', ''];
    for (let i = 0; i < 9; i++) {
      const x = i < 8 ? shCol(i + 1) : shCol(9),
        w = i < 7 ? SH.colW : i === 7 ? 3 * SH.c + 6 : SH.c;
      txt(g, x + w / 2, SH.y0 - 24, ROM[i], 'pt-rom');
      txt(g, x + w / 2, SH.y0 - 9, OX[i], 'pt-ox');
      if (i < 7) {
        txt(g, x + 5, SH.y0 - 24, 'A', 'pt-ox', 'start');
        txt(g, x + SH.colW - 5, SH.y0 - 24, 'B', 'pt-ox', 'end');
      }
    }
    for (let s = 1; s <= 11; s++) txt(g, SH.x0 - 12, SH.y0 + (s - 1) * SH.pitch + SH.c / 2 + 4, s, '', 'end');
    txt(g, SH.x0 - 12, SH.y0 + 11.3 * SH.pitch + SH.c / 2 + 4, '＊ 58–71', '', 'end');
    txt(g, SH.x0 - 12, SH.y0 + 12.3 * SH.pitch + SH.c / 2 + 4, '＊＊ 90–103', '', 'end');
    /* f ブロックの行が入る位置 */
    for (const [z, m] of [
      [57, '＊'],
      [89, '＊＊'],
    ] as const) {
      const p = shPos(byZ(z));
      txt(g, p[0] - 3, p[1] + SH.c / 2 + 4, m, 'pt-ast', 'end');
    }
    txt(g, SH.x0 - 12, SH.y0 - 24, '族', 'pt-cap2', 'end');
    txt(g, SH.x0 - 12, SH.y0 - 9, '系列', 'pt-cap2', 'end');
  }

  /* ピラミッド型（トムセン・ボーア）: 同じ族を線でつなぐ。水素とハロゲン（フッ素）の関係は破線 */
  g = mk();
  groups.pyr = g;
  {
    const byG = new Map<string, (typeof REAL)[number][]>();
    for (const e of REAL) {
      const key = e.b === 'f' ? `f${e.fi}` : `g${e.g}`;
      byG.set(key, [...(byG.get(key) ?? []), e]);
    }
    let d = '';
    for (const a of byG.values()) {
      a.sort((x, y) => x.p - y.p);
      for (let i = 0; i + 1 < a.length; i++) d += sCurve(center('pyr', a[i]), center('pyr', a[i + 1]), PY.c);
    }
    svgEl('path', { d, class: 'pt-link' }, g);
    svgEl(
      'path',
      { d: sCurve(center('pyr', byZ(1)), center('pyr', byZ(9)), PY.c), class: 'pt-link', 'stroke-dasharray': '3 3' },
      g,
    );
  }

  /* スパイラル周期表（ベンフィー）: 原子番号の順の線。輪の上は弧でつなぐ */
  g = mk();
  groups.spiral = g;
  {
    let d = '',
      prev: (typeof REAL)[number] | null = null;
    for (const e of REAL) {
      const [x, y] = center('spiral', e);
      if (prev && prev.b !== 'f' && prev.b !== 'd' && e.b !== 'f' && e.b !== 'd' && e.z !== 2 && prev.z !== 1) {
        const a0 = BF.ang[prev.g ?? 1],
          a1 = BF.ang[e.g ?? 1] + (BF.ang[e.g ?? 1] <= a0 ? 360 : 0),
          p0 = prev.p;
        for (let a = a0 + 4; a < a1; a += 4) {
          const pp = a >= 360 ? p0 + 1 : p0,
            aa = a % 360;
          const [xx, yy] = bfXY(aa, bfR(pp, aa));
          d += `L${xx.toFixed(1)} ${yy.toFixed(1)}`;
        }
      }
      d += `${prev ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      prev = e;
    }
    svgEl('path', { d, class: 'pt-path' }, g);
  }

  /* 地のらせん（ド・シャンクルトワ）: 原子量 16 ごとの縦線と、らせんの線 */
  g = mk();
  groups.tell = g;
  for (let i = 0; i <= 16; i++) {
    const x = TS.x0 + i * TS.ux;
    svgEl('line', { x1: x, x2: x, y1: TS.y0 - 8, y2: TS.y0 + 19 * TS.rowH, class: 'pt-gen' }, g);
    if (i < 16) txt(g, x, TS.y0 - 14, i);
  }
  for (let r = 0; r < 19; r++)
    svgEl(
      'line',
      { x1: TS.x0, x2: TS.x0 + 16 * TS.ux, y1: TS.y0 + r * TS.rowH, y2: TS.y0 + (r + 1) * TS.rowH, class: 'pt-helix' },
      g,
    );
  const tellTop = svgEl('g', {}, ovTop);
  let nShift = 0;
  for (const e of REAL) {
    const a = e.wn,
      b = tsA[e.z];
    if (b - a < 0.01) continue;
    nShift++;
    const x0 = TS.x0 + (a % 16) * TS.ux,
      x1 = TS.x0 + (b % 16) * TS.ux,
      y = TS.y0 + (a / 16) * TS.rowH + TS.c / 2 - 2.5;
    svgEl('line', { x1: x0, x2: x1, y1: y, y2: y, class: 'pt-shift' }, tellTop);
    svgEl('circle', { cx: x0, cy: y, r: 2.4, class: 'pt-orig' }, tellTop);
  }
  return { groups, tellTop, nShift };
}

/** 盤の大きさ（ov の viewBox） */
export const BOARD_VIEW = `0 0 ${W} ${H}`;
/** 周期の長さ（ピラミッド型の周期の番号の位置） */
export { PERIOD_LEN };
