/** 回路例の図の配置。位置は回路図の座標で、線の色は電圧、粒は電流 */
import { TAIL } from '@lib/circuit/board/kit';
import { ICZ } from '@lib/circuit/board/parts';
import { type Branch, snap } from '@lib/circuit/board/segments';
import type { Frame } from '@lib/circuit/board/view';
import type { Pt } from '@lib/circuit/parts';
import type { DemoId, Ops, Run } from './demos';
import { ampText, capText, voltText } from './format';
import { Parts } from './parts';
import type { Built } from './scene';

/** 電流の値の色 */
export const AMP = '#ffd84a';
/** 図の大きさ w × h [px] に、回路図の上の端 up から下の端 sy までを収める。wide なら横に長い回路図にする */
export function frameOf(wide: boolean, w: number, h: number, sy: number, up = 0): Frame {
  const W = wide ? 584.8 : 340,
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
/** 電流の通り道 */
export const br = (k: string, ...p: Pt[][]): Branch => ({ k, p });

/** 奥と手前の線・電源と部品の中央の位置、電源の半分の長さ、左の線の位置 */
const T = 32,
  B = 200,
  M = 116,
  H = 40,
  L = 32;
/** 図に収める範囲の下の端と上の端 */
export const FOOT = 226,
  HEAD = -24;
/** 粒の通り道が曲がる所と分かれる所。粒の間隔の整数倍にそろえる */
const at = (x: number): number => snap(L, x);

/** 回路例の図に共通の部品 */
class Board extends Parts {
  constructor(
    f: Frame,
    private readonly has: boolean,
    private readonly c: number,
  ) {
    super(f);
  }
  /** 左の電源と、部品までの線。x は線の終わり */
  source(x: number, ac = false): void {
    const e = H + TAIL;
    this.wire('vcc', `M${L} ${M - e}V${T}H${x}`).wire('gnd', `M${L} ${M + e}V${B}H${x}`);
    this.supply('unit', 'v', L, M, H, -1, ac);
    this.poles();
  }
  /** 電源の電圧と 0 V */
  poles(): void {
    this.t('s-v', L + 9, T + 21, '', 'start', 'src').hue('vcc');
    this.t('s-v', L + 9, B - 11, '0 V', 'start').hue('gnd');
  }
  /** x に立てるコンデンサ。コンデンサなしの回路では何も置かない */
  store(x: number): void {
    if (!this.has) return;
    this.wire('out', `M${x} ${T}V${M - 8}`)
      .wire('gnd', `M${x} ${M + 8}V${B}`)
      .cap(x, M - 4, 'out', 'gnd', this.c * 1e-6)
      .jn([x, T], [x, B]);
    this.t('s-n', x - 14, M + 34, '', 'end', 'cv');
  }
  /** 横の抵抗器と値 */
  res2(x: number, a: string, b: string, ohm: number, s: string): void {
    this.resistor('h', x, T, 24, a, b, ohm).t('s-n', x, T + 24, s, 'middle');
  }
  /** 電源 → コンデンサ（xc）と負荷（xl）の並列の、電流の通り道 */
  split(xc: number, xl: number): void {
    this.flow([
      br('src', [
        [xc, B],
        [L, B],
        [L, T],
        [xc, T],
      ]),
      ...(this.has
        ? [
            br(
              'cap',
              [
                [xc, T],
                [xc, M - 14],
              ],
              [
                [xc, M + 14],
                [xc, B],
              ],
            ),
          ]
        : []),
      br('load', [
        [xc, T],
        [xl, T],
        [xl, B],
        [xc, B],
      ]),
    ]);
  }
}

export function build(id: DemoId, run: Run, ops: Ops, f: Frame): Built {
  const b = new Board(f, run.has, ops.c),
    { net: n, q } = run,
    texts = (more: () => Record<string, string>) => (): Record<string, string> => ({
      src: voltText(n.x[1]),
      cv: capText(ops.c),
      ...more(),
    });
  switch (id) {
    case 'ripple': {
      const [xd, xc, xl] = [122, at(208), at(298)];
      b.source(xd - 25, true);
      b.wire('gnd', `M${xd - 25} ${B}H${xl}V${M + 24}`).wire('out', `M${xd + 25} ${T}H${xl}V${M - 24}`);
      b.turnDiode('d', 'pn', 'h', xd, T, 'vcc', 'out', 1, { mark: 1 });
      /* この回路のダイオードは回せない */
      b.hits.pop();
      b.store(xc);
      b.bulb('fil', xl, M, 'out', 'gnd')
        .read(xl - 16, T + 24, '電球', 'out', 'end')
        .hue('out');
      b.split(xc, xl);
      return {
        kit: b,
        vmax: 12,
        volts: () => ({ vcc: n.x[1], out: n.x[2], gnd: 0 }),
        moved: () => ({ src: q[1], cap: q[3], load: q[2] }),
        texts: texts(() => ({ out: voltText(n.x[2]) })),
      };
    }
    case 'hold': {
      const [k0, k1, xe, xc, xr, xl] = [56, 90, 124, at(186), 242, at(298)];
      b.source(k0);
      b.wire('sw', `M${k1 + 2} ${T}H${xe - 24}`)
        .wire('out', `M${xe + 24} ${T}H${xr - 24}`)
        .wire('mid', `M${xr + 24} ${T}H${xl}V${M}`)
        .wire('gnd', `M${k0} ${B}H${xl}V${M}`);
      b.knife('sw', k0, k1, T, 'スイッチ');
      b.res2(xe, 'sw', 'out', 220, '220 Ω');
      b.store(xc);
      b.res2(xr, 'out', 'mid', 1000, '1 kΩ');
      b.led('led', xl, M, 'mid', 'gnd')
        .read(xc + 14, M + 36, 'LED 回路の電圧', 'out', 'start')
        .hue('out');
      b.split(xc, xl);
      return {
        kit: b,
        vmax: 5,
        volts: () => ({ vcc: n.x[1], sw: ops.on ? n.x[1] : n.x[2], out: n.x[2], mid: n.x[3], gnd: 0 }),
        moved: () => ({ src: ops.on ? q[1] : null, cap: q[4], load: q[2] }),
        texts: texts(() => ({ out: voltText(n.x[2]) })),
      };
    }
    case 'flash': {
      const [xr, xc, xl, yb, yl] = [106, at(176), at(270), 74, 152],
        x2 = (xc + xl) / 2;
      b.source(xr - 24);
      b.wire('out', `M${xr + 24} ${T}H${x2 - 24}`)
        .wire('lo', `M${x2 + 24} ${T}H${xl}V${yb}`)
        .wire('mid', `M${xl} ${yb}V${yl}`)
        .wire('gnd', `M${xr - 24} ${B}H${xl}V${yl}`);
      b.res2(xr, 'vcc', 'out', 47, '47 Ω');
      b.store(xc);
      b.res2(x2, 'out', 'lo', 2.2, '2.2 Ω');
      b.btn('go', xl, yb, 'ボタン').flash('fl', xl, yl, 'mid', 'gnd');
      b.read(xl - 24, yl - 14, 'LED の電流', 'amp', 'end').tint(AMP);
      b.t('s-n', xl - 24, yl + 26, '', 'end', 'peak').tint(AMP);
      b.split(xc, xl);
      return {
        kit: b,
        vmax: 5,
        volts: () => ({ vcc: n.x[1], out: n.x[2], lo: ops.press ? n.x[3] : n.x[2], mid: n.x[3], gnd: 0 }),
        moved: () => ({ src: q[1], cap: q[4], load: ops.press ? q[2] : null }),
        texts: texts(() => ({
          amp: ampText(n.i[3]),
          peak: run.peak > 0.001 ? `最大 ${ampText(run.peak)}` : '',
        })),
      };
    }
    case 'bounce': {
      const [xr, xs, xc, xo, yb, yr] = [106, at(158), at(226), 296, 82, 146];
      b.source(xr - 24);
      b.wire('out', `M${xr + 24} ${T}H${xo}V${M - 34}M${xs} ${T}V${yb}`)
        .wire('mid', `M${xs} ${yb}V${yr - 24}`)
        .wire('gnd', `M${xr - 24} ${B}H${xo}V${M + 36}M${xs} ${yr + 24}V${B}`);
      b.res2(xr, 'vcc', 'out', 10e3, '10 kΩ');
      b.btn('go', xs, yb, 'ボタン');
      /* ボタンの名前は左に書く */
      b.labels.pop();
      b.res(xs, yr - 24, yr + 24, 'mid', 'gnd', 1000).t('s-n', xs - 14, yr + 5, '1 kΩ', 'end');
      b.t('act', xs - 16, yb + 6, 'ボタン', 'end').t('s-n', xs - 16, yb + 24, '', 'end', 'tap');
      b.store(xc);
      b.jn([xs, T], [xs, B]);
      b.chip(xo - 33, M - 34, xo + 33, M + 36, [
        [xo, M - 34, 't'],
        [xo, M + 36, 'b'],
      ]);
      b.t('ic', xo, M - 9, 'カウンタ', 'middle', '', ICZ).t('ic', xo, M + 15, '', 'middle', 'cnt', ICZ);
      b.flow([
        br('src', [
          [xs, B],
          [L, B],
          [L, T],
          [xs, T],
        ]),
        br('sw', [
          [xs, T],
          [xs, B],
        ]),
        ...(run.has
          ? [
              br(
                'cap',
                [
                  [xs, T],
                  [xc, T],
                  [xc, M - 14],
                ],
                [
                  [xc, M + 14],
                  [xc, B],
                  [xs, B],
                ],
              ),
            ]
          : []),
      ]);
      return {
        kit: b,
        vmax: 5,
        volts: () => ({ vcc: n.x[1], out: n.x[2], mid: ops.press ? n.x[2] : 0, gnd: 0 }),
        /* 接点がはずんでいる間は、粒を消さずに止める */
        moved: () => ({
          src: q[1],
          sw: ops.press || ops.edges.some((e) => e > n.t) ? q[2] : null,
          cap: q[3],
        }),
        texts: texts(() => ({ cnt: `${run.count}`, tap: `押した回数 ${ops.taps}` })),
      };
    }
    case 'treble': {
      const [xs, yc, ys] = [at(256), 74, 144],
        out = run.has ? 'out' : 'vcc';
      b.wire('vcc', `M${L} ${M - 34}V${T}H${xs}V${run.has ? yc - 8 : ys - 32}`).wire(
        'gnd',
        `M${L} ${M + 36}V${B}H${xs}V${ys + 32}`,
      );
      b.chip(L - 30, M - 34, L + 34, M + 36, [
        [L, M - 34, 't'],
        [L, M + 36, 'b'],
      ]);
      b.t('ic', L + 2, M - 9, 'アンプ', 'middle', '', ICZ)
        .t('ic', L + 2, M + 10, '200 Hz', 'middle', '', ICZ)
        .t('ic', L + 2, M + 26, '+ 5 kHz', 'middle', '', ICZ);
      b.poles();
      /* 静電容量を変えても、フィルムコンデンサの形のままにする */
      if (run.has)
        b.wire('out', `M${xs} ${yc + 8}V${ys - 32}`)
          .cap(xs, yc - 4, 'vcc', 'out', 0.5e-6)
          .t('s-n', xs - 16, yc + 5, '', 'end', 'cv');
      b.speaker(xs, ys, 32, out, 'gnd')
        .read(xs - 34, ys + 2, 'スピーカ', 'out', 'end')
        .hue(out);
      b.flow([
        br(
          'i',
          [
            [xs, ys],
            [xs, B],
            [L, B],
            [L, M],
          ],
          [
            [L, M],
            [L, T],
            [xs, T],
            [xs, yc - 14],
          ],
          [
            [xs, run.has ? yc + 14 : yc - 14],
            [xs, ys],
          ],
        ),
      ]);
      return {
        kit: b,
        vmax: 6,
        volts: () => ({ vcc: n.x[1], out: n.x[2], gnd: 0 }),
        moved: () => ({ i: q[2] }),
        texts: texts(() => ({ out: voltText(n.x[2]) })),
      };
    }
  }
}
