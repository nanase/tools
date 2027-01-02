/** 回路例を基板に並べる。x は u で、横に広い画面では間を広げる */
import { TAIL } from '@lib/circuit/board/kit';
import { ICZ } from '@lib/circuit/board/parts';
import type { Branch } from '@lib/circuit/board/segments';
import type { Frame } from '@lib/circuit/board/view';
import { ampText, voltText } from '@lib/circuit/format';
import type { Pt } from '@lib/circuit/parts';
import { COUPLING, type DemoId, S } from './demos';
import { ohmText } from './format';
import type { Net } from './net';
import { BASE, LEG, Parts } from './parts';
import type { Built } from './scene';

/** 電流の値の色 */
export const AMP = '#ffd84a';
/** 横に広い画面で、部品の間を広げる倍率 */
const WIDE = 1.72;
/** 図の大きさ w × h [px] に、回路図の幅・上端 up・下端 sy を収める */
export function frameOf(wide: boolean, w: number, h: number, sy: number, up = 0): Frame {
  const W = 340 * (wide ? WIDE : 1),
    hh = Math.max((sy - up) / 2, ((W / 2 + 8) * h) / w),
    hw = (hh * w) / h,
    [cx, cy] = [W / 2, (sy + up) / 2];
  return {
    cx,
    cy,
    hw,
    hh,
    fit: [0, up + 4, W, sy - 4],
    board: [cx - hw - 60, cy - hh - 40, cx + hw + 60, cy + hh + 60],
    least: 0.66,
  };
}
/** 回路例の図の上端と下端 */
export const HEAD = -10,
  FOOT = 240;
/** 電源の ＋ の線と、基準の線の y */
const T = 34,
  B = 204;

/** 1 つの回路例の図と値。vmax は build が電源の電圧から決める */
type Part = Omit<Built, 'kit' | 'vmax'>;
const br = (k: string, ...p: Pt[][]): Branch => ({ k, p });

/** 回路例に共通の、左端の電池と座標の決まり */
class Board {
  readonly b: Parts;
  /** 左端の電池の x */
  readonly L: number;
  constructor(
    f: Frame,
    readonly wide: boolean,
  ) {
    this.b = new Parts(f);
    this.b.wide = wide;
    this.L = wide ? 54 : 30;
  }
  u(x: number): number {
    return this.wide ? x * WIDE : x;
  }
  /** 図記号を置く位置の、トランジスタからのずれ */
  get sym(): readonly [number, number] {
    return [this.wide ? 38 : 30, 0];
  }
  /** 乾電池 n 本と、上の ＋ の線（右端 xT）・下の基準の線（右端 xB） */
  cell(n: number, xT: number, xB = xT): void {
    const { b, L } = this,
      [M, H] = [119, 48],
      E = H + TAIL;
    b.wire('vcc', `M${L} ${M - E}V${T}H${xT}`).wire('gnd', `M${L} ${M + E}V${B}H${xB}`);
    b.battery('v', L, M, H, -1, { n, R: 8.5 });
    b.t('s-v', L + 8, T - 11, '', 'start', 'src').hue('vcc');
    b.t('s-v', L + 8, B + 17, '基準 0 V').hue('gnd');
  }
}

/** 電球のスイッチ。npn 型は電球の下、pnp 型は電球の上に入れる */
function lamp(q: Board, n: Net): Part {
  const { b, L } = q,
    npn = S.pol === 'npn',
    [x1, xk, xr, xq] = [q.u(84), q.u(100), q.u(168), q.u(238)],
    y = npn ? 158 : 80,
    /* 電球の y と、抵抗器とスイッチの名前・ベース電流の、配線からのずれ */
    yb = npn ? 88 : 150,
    name = npn ? 28 : -18;
  q.cell(4, xq);
  b.wire(npn ? 'vcc' : 'gnd', `M${x1} ${npn ? T : B}V${y}H${xk - 4}`).wire('mid', `M${xk + 36} ${y}H${xr - 24}`);
  b.knife('sw', xk, xk + 34, y, 'スイッチ').resistor('h', xr, y, 24, 'mid', 'base', 1000);
  b.t('s-n', xr, y + name, '1 kΩ', 'middle').wire('base', `M${xr + 24} ${y}H${xq - BASE}`);
  b.t('act', xk + 17, y + name, 'スイッチ', 'middle');
  const [top, low] = npn ? ['vcc', 'col'] : ['col', 'gnd'];
  b.bulb('fil', xq, yb, top, low);
  if (npn)
    b.wire('vcc', `M${xq} ${T}V${yb - 24}`)
      .wire('col', `M${xq} ${yb + 24}V${y - LEG}`)
      .wire('gnd', `M${xq} ${y + LEG}V${B}`)
      .tr(xq, y, 'npn', { c: 'col', b: 'base', em: 'gnd' });
  else
    b.wire('vcc', `M${xq} ${T}V${y - LEG}`)
      .wire('col', `M${xq} ${y + LEG}V${yb - 24}`)
      .wire('gnd', `M${xq} ${yb + 24}V${B}`)
      .tr(xq, y, 'pnp', { c: 'col', b: 'base', em: 'vcc' }, { e: -1 });
  b.jn([x1, npn ? T : B]);
  b.read(xr, y + (npn ? -36 : 28), 'ベース電流', 'ib').tint(AMP);
  b.read(xq + (q.wide ? 70 : 54), yb - 4, 'コレクタ電流', 'ic').tint(AMP);
  const tr: Pt = [xq, y];
  b.flow(
    npn
      ? [
          br('ie', [tr, [xq, B], [L, B], [L, T], [x1, T]]),
          br('ic', [[x1, T], [xq, T], tr]),
          br('ib', [[x1, T], [x1, y], tr]),
        ]
      : [
          br('ie', [[x1, B], [L, B], [L, T], [xq, T], tr]),
          br('ic', [tr, [xq, B], [x1, B]]),
          br('ib', [tr, [x1, y], [x1, B]]),
        ],
  );
  return {
    volts: () => ({ vcc: n.x[1], mid: n.x[2], base: n.x[3], col: n.x[4] }),
    amps: () => {
      const { ib, ic } = n.q[0];
      return { ib, ic, ie: ib + ic };
    },
    texts: () => ({ ib: ampText(n.q[0].ib), ic: ampText(n.q[0].ic) }),
  };
}

/** 暗くなると光る LED */
function dark(q: Board, n: Net): Part {
  const { b, L } = q,
    [x1, xr, xq] = [q.u(110), q.u(190), q.u(250)],
    y = 134;
  q.cell(3, xr - 26, xq);
  b.wire('vcc', `M${x1} ${T}V46`)
    .res(x1, 46, 100, 'vcc', 'base', 47e3)
    .t('s-n', x1 - 14, 78, '47 kΩ', 'end');
  b.wire('base', `M${x1} 100V158M${x1} ${y}H${xq - BASE}`).wire('gnd', `M${x1} 176V${B}`);
  b.photo(x1, 168)
    .rays(x1, 168)
    .t('s-t', x1 - 22, 172, '光センサ', 'end');
  b.resistor('h', xr, T, 26, 'vcc', 'led', 150).t('s-n', xr, T + 27, '150 Ω', 'middle');
  b.wire('led', `M${xr + 26} ${T}H${xq}V62`).led('led', xq, 74, 'led', 'col');
  b.wire('col', `M${xq} 86V${y - LEG}`).wire('gnd', `M${xq} ${y + LEG}V${B}`);
  b.tr(xq, y, 'npn', { c: 'col', b: 'base', em: 'gnd' }).jn([x1, T], [x1, y], [x1, B]);
  b.read(q.u(176), y - 27, 'ベース電流', 'ib').tint(AMP);
  b.read(xq + (q.wide ? 66 : 50), 70, 'LED の電流', 'ic').tint(AMP);
  const tr: Pt = [xq, y];
  b.flow([
    br('ie', [tr, [xq, B], [x1, B]]),
    br('all', [
      [x1, B],
      [L, B],
      [L, T],
      [x1, T],
    ]),
    br('ic', [[x1, T], [xq, T], tr]),
    br('r', [
      [x1, T],
      [x1, y],
    ]),
    br('ib', [[x1, y], tr]),
    br('cds', [
      [x1, y],
      [x1, B],
    ]),
  ]);
  return {
    volts: () => ({ vcc: n.x[1], base: n.x[2], col: n.x[3], led: n.x[4] }),
    amps: () => {
      const { ib, ic } = n.q[0];
      return { ib, ic, ie: ib + ic, r: n.i[2], cds: n.i[3], all: -n.i[1] };
    },
    texts: () => ({ ib: ampText(n.q[0].ib), ic: ampText(n.i[5]) }),
  };
}

/** さわると光る LED */
function touch(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    [xp, xr, x1, x2] = [q.u(92), q.u(154), q.u(204), q.u(262)],
    [y1, y2] = [100, 158],
    /* ＋ の線から指へ下りる線の x */
    xs = Math.max(L + 24, xp - 38),
    fork = 126;
  q.cell(4, x2);
  b.wire('vcc', `M${xs} ${T}V${y1}H${xp - 26}`).touch('touch', xp, y1, 'vcc', 'skin');
  b.wire('skin', `M${xp + 26} ${y1}H${xr - 23}`).resistor('h', xr, y1, 23, 'skin', 'b1', 100e3);
  b.t('s-n', xr, y1 - 17, '100 kΩ', 'middle');
  b.wire('vcc', `M${x2} ${T}V40`)
    .res(x2, 40, 78, 'vcc', 'led', 330)
    .t('s-n', x2 + 14, 62, '330 Ω');
  b.wire('led', `M${x2} 78V88`).led('led', x2, 100, 'led', 'col');
  b.wire('col', `M${x2} 112V${y2 - LEG}`).wire('gnd', `M${x2} ${y2 + LEG}V${B}`);
  b.tr(x2, y2, 'npn', { c: 'col', b: 'b2', em: 'gnd' });
  if (S.two) {
    b.wire('b1', `M${xr + 23} ${y1}H${x1 - BASE}`);
    b.tr(x1, y1, 'npn', { c: 'col', b: 'b1', em: 'b2' }, { at: wide ? [-42, 34] : [-30, 32] });
    b.wire('b2', `M${x1} ${y1 + LEG}V${y2}H${x2 - BASE}`);
    b.wire('col', `M${x1} ${y1 - LEG}V70H${x1 + 26}V${fork}H${x2}`).jn([x2, fork]);
    b.t('s-t', x1 - (wide ? 66 : 52), y1 + 40, '1 個目', 'end').t('s-t', x2 - 20, y2 + 24, '2 個目', 'end');
  } else b.wire('b2', `M${xr + 23} ${y1}H${x1}V${y2}H${x2 - BASE}`);
  b.jn([xs, T]);
  b.read(xr - (wide ? 0 : 12), 48, '指を流れる電流', 'ib').tint(AMP);
  b.read(x2 + (wide ? 60 : 44), 104, 'LED', 'ic').tint(AMP);
  b.flow([
    br('ie', [
      [x2, y2],
      [x2, B],
      [L, B],
      [L, T],
      [xs, T],
    ]),
    br('led', [
      [xs, T],
      [x2, T],
      [x2, fork],
    ]),
    br('ib', [
      [xs, T],
      [xs, y1],
      [x1, y1],
    ]),
    br('b2', [
      [x1, y1],
      [x1, y2],
      [x2, y2],
    ]),
    br('c2', [
      [x2, fork],
      [x2, y2],
    ]),
    ...(S.two
      ? [
          br('c1', [
            [x2, fork],
            [x1 + 26, fork],
            [x1 + 26, 70],
            [x1, 70],
            [x1, y1],
          ]),
        ]
      : []),
  ]);
  const led = (): number => n.i[n.i.length - 1];
  return {
    volts: () => ({ vcc: n.x[1], skin: n.x[2], b1: n.x[3], b2: n.x[S.two ? 4 : 3], col: n.x[5], led: n.x[6] }),
    amps: () => {
      const [a, z] = n.q,
        ends = { ib: a.ib, led: led() };
      return S.two
        ? { ...ends, c1: a.ic, b2: a.ib + a.ic, c2: z.ic, ie: z.ib + z.ic }
        : { ...ends, b2: a.ib, c2: a.ic, ie: a.ib + a.ic };
    },
    texts: () => ({ ib: ampText(n.q[0].ib), ic: ampText(led()) }),
  };
}

/** 交互に点滅する LED */
function blink(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    [xa, xb, xc, xd] = [q.u(98), q.u(148), q.u(236), wide ? q.u(290) : 274],
    y = 156,
    /* 2 つのコンデンサの y と x */
    [y1, y2] = [104, 128],
    mid = (xb + xc) / 2,
    [h1, h2] = wide ? [mid - 34, mid + 34] : [mid - 17, mid + 17];
  q.cell(3, xd);
  for (const [x, l, c, k] of [
    [xa, 'l1', 'c1', 'led1'],
    [xd, 'l2', 'c2', 'led2'],
  ] as const) {
    b.wire('vcc', `M${x} ${T}V36`).res(x, 36, 68, 'vcc', l, 220).wire(l, `M${x} 68V72`).led(k, x, 84, l, c);
    b.wire(c, `M${x} 96V${y - LEG}`).wire('gnd', `M${x} ${y + LEG}V${B}`);
  }
  for (const [x, k] of [
    [xb, 'b1'],
    [xc, 'b2'],
  ] as const)
    b.wire('vcc', `M${x} ${T}V36`).res(x, 36, 78, 'vcc', k, 47e3).wire(k, `M${x} 78V${y}`);
  b.wire('b1', `M${xb} ${y}H${xa + BASE}M${xb} ${y2}H${h2 - 14}`);
  b.wire('b2', `M${xc} ${y}H${xd - BASE}M${xc} ${y1}H${h1 + 14}`);
  b.wire('c1', `M${xa} ${y1}H${xb - 9}M${xb + 9} ${y1}H${h1 - 14}`);
  b.wire('c2', `M${xd} ${y2}H${xc + 9}M${xc - 9} ${y2}H${h2 + 14}`);
  b.hop(xb - 9, xb + 9, y1).hop(xc - 9, xc + 9, y2);
  b.can(h1, y1, 'c1', 'b2', S.cap).can(h2, y2, 'b1', 'c2', S.cap, 1);
  b.tr(xa, y, 'npn', { c: 'c1', b: 'b1', em: 'gnd' }, { base: 1, at: [-q.sym[0], 0] });
  b.tr(xd, y, 'npn', { c: 'c2', b: 'b2', em: 'gnd' }, { at: q.sym });
  b.jn([xa, T], [xb, T], [xc, T], [xa, B], [xa, y1], [xd, y2], [xb, y2], [xc, y1]);
  if (wide)
    b.t('s-n', xb + 16, 60, '47 kΩ')
      .t('s-n', xc - 16, 60, '47 kΩ', 'end')
      .t('s-n', xa + 16, 54, '220 Ω')
      .t('s-n', xd - 16, 54, '220 Ω', 'end');
  else
    b.t('s-n', mid, 62, '47 kΩ', 'middle')
      .t('s-n', xa - 14, 52, '220 Ω', 'end')
      .t('s-n', xd + 14, 54, '220 Ω');
  b.t('s-n', mid, 160, '', 'middle', 'cap');
  b.flow([
    br('all', [
      [xa, B],
      [L, B],
      [L, T],
      [xa, T],
    ]),
    br('e2', [
      [xd, y],
      [xd, B],
      [xa, B],
    ]),
    br('e1', [
      [xa, y],
      [xa, B],
    ]),
    br('l1', [
      [xa, T],
      [xa, y1],
    ]),
    br('q1', [
      [xa, y1],
      [xa, y],
    ]),
    br('t1', [
      [xa, T],
      [xb, T],
    ]),
    br('r1', [
      [xb, T],
      [xb, y2],
    ]),
    br('b1', [
      [xb, y2],
      [xb, y],
      [xa, y],
    ]),
    br('t2', [
      [xb, T],
      [xc, T],
    ]),
    br('r2', [
      [xc, T],
      [xc, y1],
    ]),
    br('b2', [
      [xc, y1],
      [xc, y],
      [xd, y],
    ]),
    br('l2', [
      [xc, T],
      [xd, T],
      [xd, y2],
    ]),
    br('q2', [
      [xd, y2],
      [xd, y],
    ]),
    br('k1', [
      [xa, y1],
      [xc, y1],
    ]),
    br('k2', [
      [xd, y2],
      [xb, y2],
    ]),
  ]);
  return {
    volts: () => ({ vcc: n.x[1], c1: n.x[2], c2: n.x[3], b1: n.x[4], b2: n.x[5], l1: n.x[6], l2: n.x[7] }),
    amps: () => {
      const [p, z] = n.q,
        [, , all, , l1, , l2, r1, r2, k1, k2] = n.i;
      return {
        ...{ l1, l2, r1, r2, k1, k2, all: -all, t2: l2 + r2, t1: l2 + r2 + r1 },
        ...{ q1: p.ic, b1: p.ib, e1: p.ic + p.ib, q2: z.ic, b2: z.ib, e2: z.ic + z.ib },
      };
    },
    texts: () => ({ cap: `${Number((S.cap * 1e6).toPrecision(3))} µF` }),
  };
}

/** 入力信号は 30 mV ほどで、そのままでは色も粒も変わらない。線の色と粒だけを、この倍率で大きくする */
const SHOWN = { volt: 20, amp: 12 };
/** 音声信号の増幅 */
function amp(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    [xs, xr, xm, xn, xq, xo] = wide ? [150, 236, 288, 336, 400, 520] : [76, 130, 164, 186, 228, 304],
    [y, yo] = [146, 104],
    half = wide ? 22 : 18,
    xc = (xq + xo) / 2;
  q.cell(4, xq, xo);
  b.chip(xs - 24, y - 20, xs + 24, y + 20, [
    [xs + 24, y, 'r'],
    [xs, y + 20, 'b'],
  ]);
  b.t('ic', xs, y - 1, '音声信号', 'middle', '', ICZ).t('ic', xs, y + 15, '', 'middle', 'sig', ICZ);
  b.wire('sig', `M${xs + 24} ${y}H${xr - half}`).wire('gnd', `M${xs} ${y + 20}V${B}`);
  b.resistor('h', xr, y, half, 'sig', 'mid', 2200).t('s-n', xr, y + 28, '2.2 kΩ', 'middle');
  b.wire('mid', `M${xr + half} ${y}H${xm - 14}`).can(xm, y, 'mid', 'base', COUPLING, 1);
  b.wire('base', `M${xm + 14} ${y}H${xq - BASE}M${xn} ${y}V96`).wire('vcc', `M${xn} ${T}V40M${xq} ${T}V40`);
  b.res(xn, 40, 96, 'vcc', 'base', S.rb).t('s-n', xn - 14, 72, ohmText(S.rb), 'end');
  b.res(xq, 40, 84, 'vcc', 'col', 1000).t('s-n', xq + 14, 66, '1 kΩ');
  b.wire('col', `M${xq} 84V${y - LEG}M${xq} ${yo}H${xc - 14}`).wire('gnd', `M${xq} ${y + LEG}V${B}`);
  b.tr(xq, y, 'npn', { c: 'col', b: 'base', em: 'gnd' }, { at: q.sym });
  b.can(xc, yo, 'col', 'out', COUPLING).wire('out', `M${xc + 14} ${yo}H${xo}V${y - 20}`);
  b.wire('gnd', `M${xo} ${y + 20}V${B}`).ear(xo, y, 'out', 'gnd', 20);
  if (wide)
    b.t('s-t', xo + 26, y - 14, 'クリスタル')
      .t('s-t', xo + 26, y + 4, 'イヤホン')
      .t('s-n', xo + 26, y + 23, '10 kΩ');
  else b.t('s-t', xo - 18, y - 62, 'イヤホン');
  b.jn([xn, T], [xn, y], [xq, yo], [xs, B], [xq, B]);
  b.flow([
    br('ie', [
      [xq, y],
      [xq, B],
    ]),
    br('all', [
      [xq, B],
      [L, B],
      [L, T],
      [xn, T],
    ]),
    br('rb', [
      [xn, T],
      [xn, y],
    ]),
    br('rc', [
      [xn, T],
      [xq, T],
      [xq, yo],
    ]),
    br('ic', [
      [xq, yo],
      [xq, y],
    ]),
    br('in', [
      [xq, B],
      [xs, B],
      [xs, y],
      [xn, y],
    ]),
    br('ib', [
      [xn, y],
      [xq, y],
    ]),
    br('out', [
      [xq, yo],
      [xo, yo],
      [xo, B],
      [xq, B],
    ]),
  ]);
  return {
    ear: [xo, y - 6, 16],
    volts: () => ({ vcc: n.x[1], sig: n.x[2] * SHOWN.volt, mid: n.x[3], base: n.x[4], col: n.x[5], out: n.x[6] }),
    amps: () => {
      const { ib, ic } = n.q[0],
        i = { ib, ic, ie: ib + ic, rb: n.i[5], rc: n.i[6], in: n.i[3], out: n.i[7], all: -n.i[1] };
      return Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v * SHOWN.amp]));
    },
    texts: () => ({ sig: `${Math.round(S.amp * 1000)} mV` }),
  };
}

const MAKE: Record<DemoId, (q: Board, n: Net) => Part> = { sw: lamp, dark, touch, blink, amp };
/** 回路例 id の図を組み立てる */
export function build(id: DemoId, n: Net, wide: boolean, f: Frame): Built {
  const q = new Board(f, wide),
    p = MAKE[id](q, n);
  return {
    ...p,
    kit: q.b,
    vmax: id === 'dark' || id === 'blink' ? 4.5 : 6,
    volts: () => ({ gnd: 0, ...p.volts() }),
    texts: () => ({ src: voltText(n.x[1]), ...p.texts() }),
  };
}
