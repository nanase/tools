/** 回路例を基板に並べる。x は u で、横に広い画面では間を広げる */

import { TAIL } from '@lib/circuit/board/kit';
import { ICZ } from '@lib/circuit/board/parts';
import type { Branch } from '@lib/circuit/board/segments';
import type { Frame } from '@lib/circuit/board/view';
import type { Pt } from '@lib/circuit/parts';
import { stationName } from './charts';
import { back, best, type DemoId, HEARD, S, tuned } from './demos';
import { ampText, voltText } from './device';
import type { Net } from './net';
import { Parts } from './parts';

/** 電流の値の色と、警告の文字の色 */
export const AMP = '#ffd84a';
const WARN = '#ff9c86';
/** 横に広い画面で、部品の間を広げる倍率 */
export const WIDE = 1.72;
/** 図の大きさ w × h [px] に、回路図の幅 sx・上端 up・下端 sy を収める */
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
/** 組み立てた図と、毎フレームの値 */
export interface Built {
  kit: Parts;
  /** 線の名前 → 電圧 [V] */
  volts: () => Record<string, number>;
  /** 通り道の名前 → 電流 [A] */
  amps: () => Record<string, number>;
  /** 色をいちばん濃くする電圧 [V] */
  vmax: number;
  /** 文字の id → 文字 */
  texts: () => Record<string, string>;
  /** 火花の両端の点 */
  gap?: readonly [Pt3, Pt3];
  /** 電波を受ける点 */
  dish?: Pt3;
}
/** 回路図の座標と高さ */
export type Pt3 = readonly [x: number, y: number, z: number];
/** 短絡しているときの表示 */
const warn = (i: number): string => (Math.abs(i) > 1.6 ? `短絡 ${Math.abs(i).toFixed(1)} A` : '');
/** 上の線に背の高い部品がある回路は、上を広く空ける */
export const HEAD: Record<DemoId, number> = {
  fly: -26,
  light: -30,
  tune: -44,
  br: -14,
  guard: -8,
  zener: -14,
  clip: -14,
};
const T = 34,
  B = 200,
  M = 117;
/** 下端の位置 */
export const FOOT = 236;
export function build(id: DemoId, n: Net, wide: boolean, f: Frame): Built {
  const b = new Parts(f),
    u = (x: number): number => (wide ? x * WIDE : x),
    kind = S.kind.id,
    L = wide ? 50 : 32,
    br = (k: string, ...p: Pt[][]): Branch => ({ k, p }),
    /** 左の電源と、部品までの線の端。＋ は奥で、上の線につながる */
    H = 40,
    E = H + TAIL;
  const values = (): void => {
    b.t('s-v', L + 9, T + 21, '', 'start', 'src').hue('vcc');
    b.t('s-v', L + 9, B - 11, '基準 0 V', 'start').hue('gnd');
    b.t('s-v', L + 34, M + 4, '', 'start', 'warn').tint(WARN);
  };
  /** 電源装置。線は x まで引く */
  const unit = (x: number, ac: boolean): void => {
    b.wire('vcc', `M${L} ${M - E}V${T}H${x}`).wire('gnd', `M${L} ${M + E}V${B}H${x}`);
    b.supply('unit', 'v', L, M, H, -1, ac);
    values();
  };
  if (id === 'br') {
    const [x1, x2, xl, xc] = S.cap ? [u(38), u(178), u(252), u(316)] : [u(44), u(200), u(290), 0],
      m = (x1 + x2) / 2,
      h = wide ? 50 : 44,
      ac = S.src === 'ac',
      xe = S.cap ? xc : xl;
    b.wire('p', `M${x1} 62V${T}H${xl}V${M - 24}M${x2} ${T}V62`).wire(
      'n',
      `M${x1} 172V${B}H${xl}V${M + 24}M${x2} ${B}V172`,
    );
    b.wire('a', `M${x1} 88V146M${x1} ${M}H${m - h - TAIL}`).wire('b', `M${x2} 88V146M${m + h + TAIL} ${M}H${x2}`);
    b.turnDiode('d0', kind, 'v', x1, 75, 'p', 'a', -1, { mark: 1 }).turnDiode('d1', kind, 'v', x2, 75, 'p', 'b', -1);
    b.turnDiode('d2', kind, 'v', x1, 159, 'a', 'n', -1, { mark: 1 }).turnDiode('d3', kind, 'v', x2, 159, 'b', 'n', -1);
    b.supply('unit', 'h', m, M, h, -1, ac);
    b.jn([x1, M], [x2, M], [x2, T], [x2, B]);
    b.bulb('fil', xl, M, 'p', 'n');
    b.t('s-v', m, M - 37, '', 'middle', 'src');
    /* 狭い画面では図記号の間に入らないので、下の線の下に出す */
    b.t('s-v', m, wide ? M + 44 : B + 36, '', 'middle', 'warn')
      .tint(WARN)
      .t('s-t', m, wide ? M + 60 : B + 52, '', 'middle', 'low');
    /* 交流の電源の、いま ＋ の側と − の側 */
    b.t('s-v', m - h - 9, M - 11, '', 'middle', 'pa').t('s-v', m + h + 9, M - 11, '', 'middle', 'pb');
    b.read(xl - 19, M + 34, '電球', 'out', 'end').hue('p');
    b.t('s-v', m, B + 17, '基準 0 V', 'middle').hue('n');
    const P: Pt = [xl, T],
      N: Pt = [xl, B],
      flow = [
        br('d0', [[x1, M], [x1, T], P]),
        br('d1', [[x2, M], [x2, T], P]),
        br('d2', [N, [x1, B], [x1, M]]),
        br('d3', [N, [x2, B], [x2, M]]),
        br('src', [
          [x2, M],
          [x1, M],
        ]),
        br('load', [P, N]),
      ];
    if (S.cap) {
      b.wire('p', `M${xl} ${T}H${xc}V${M - 12}`)
        .wire('n', `M${xc} ${M + 4}V${B}H${xl}`)
        .cap(xc, M - 4, 'p', 'n', 220e-6);
      b.jn([xl, T], [xl, B]).t('s-n', xc - 9, M + 44, '220 µF', 'end');
      flow.push(br('cap', [P, [xe, T], [xe, M - 4]], [[xe, M + 4], [xe, B], N]));
    }
    b.flow(flow);
    return {
      kit: b,
      vmax: 12,
      volts: () => ({ p: n.x[2] - n.x[3], n: 0, a: n.x[1] - n.x[3], b: -n.x[3] }),
      amps: () => ({ d0: n.i[0], d1: n.i[1], d2: n.i[2], d3: n.i[3], src: -n.i[4], load: n.i[5], cap: n.i[6] }),
      texts: () => {
        const e = n.x[1],
          i = Math.abs(n.i[4]),
          /* 電球とコンデンサを通らない電流 */
          bad = i - Math.abs(n.i[5] + n.i[6]) > 0.3,
          s = !ac || Math.abs(e) < 0.3 ? 0 : Math.sign(e);
        return {
          warn: bad ? `短絡 ${i.toFixed(1)} A` : '',
          low: bad ? '電源の電圧が低下' : '',
          src: voltText(Math.abs(e)),
          pa: s ? (s > 0 ? '+' : '−') : '',
          pb: s ? (s > 0 ? '−' : '+') : '',
          out: voltText(n.x[2] - n.x[3]),
        };
      },
    };
  }
  if (id === 'guard') {
    const [xd, xo] = [u(158), u(282)],
      e = 48 + TAIL;
    b.wire('vcc', `M${L} ${M - e}V${T}${S.has ? `H${xd - 25}` : `H${xo}V80`}`).wire(
      'gnd',
      `M${L} ${M + e}V${B}H${xo}V152`,
    );
    b.battery('v', L, M, 48, -1, { n: 4, R: 8.5, name: 'unit' });
    if (S.has)
      b.wire('out', `M${xd + 25} ${T}H${xo}V80`).turnDiode('d0', kind, 'h', xd, T, 'vcc', 'out', 1, { mark: 1 });
    b.chip(xo - 34, 84, xo + 34, 148, [
      [xo, 84, 't'],
      [xo, 148, 'b'],
    ]);
    b.t('ic', xo, 110, '機器', 'middle', '', ICZ).t('ic', xo, 132, '', 'middle', 'state', ICZ);
    b.t('s-t', L + 27, M + 4, '乾電池 4 本', 'start')
      .t('s-v', L + 9, T + 21, '', 'start', 'src')
      .hue('vcc');
    b.t('s-v', xd, B + 17, '基準 0 V', 'middle').hue('gnd');
    b.read(xo - 12, T + 18, '機器の電圧', 'out', 'end').hue(S.has ? 'out' : 'vcc');
    b.flow([
      br('i', [
        [L, M],
        [L, T],
        [xo, T],
        [xo, B],
        [L, B],
        [L, M],
      ]),
    ]);
    return {
      kit: b,
      vmax: 6,
      volts: () => ({ vcc: n.x[1], out: n.x[2], gnd: 0 }),
      amps: () => ({ i: n.i[2] }),
      texts: () => ({
        src: voltText(n.x[1]),
        out: voltText(n.x[2]),
        state: n.x[2] > 4 ? '動作中' : n.x[2] < -1 ? '逆電圧' : '停止',
      }),
    };
  }
  if (id === 'fly') {
    const [k0, xd, xr] = [u(100), u(204), u(286)],
      k1 = k0 + 34;
    unit(k0, false);
    b.wire('out', `M${k1 + 2} ${T}H${xr}V${M - 30}`).wire('gnd', `M${k0} ${B}H${xr}V${M + 30}`);
    b.knife('sw', k0, k1, T, 'スイッチ').relay(xr, M, 30, 'out', 'gnd');
    if (S.has)
      b.wire('out', `M${xd} ${T}V92`)
        .wire('gnd', `M${xd} 142V${B}`)
        .turnDiode('d0', kind, 'v', xd, M, 'out', 'gnd', -1)
        .jn([xd, T], [xd, B]);
    b.t('act', (k0 + k1) / 2, T + 23, 'スイッチ', 'middle').t(
      's-t',
      (k0 + k1) / 2,
      T + 48,
      '',
      'middle',
      'maxn',
      0,
      '',
      'max',
    );
    b.t('s-v', xr - 12, T + 21, '', 'end', 'out').hue('out');
    b.t('s-t', xr - 17, M + 2, 'リレーの', 'end').t('s-t', xr - 17, M + 17, 'コイル', 'end');
    b.flow([
      br(
        'src',
        [
          [xd, B],
          [L, B],
          [L, T],
          [k0 - 4, T],
        ],
        [
          [k1 + 4, T],
          [xd, T],
        ],
      ),
      br('sw', [
        [k0 - 4, T],
        [k1 + 4, T],
      ]),
      br('coil', [
        [xd, T],
        [xr, T],
        [xr, B],
        [xd, B],
      ]),
      ...(S.has
        ? [
            br('d', [
              [xd, B],
              [xd, T],
            ]),
          ]
        : []),
    ]);
    return {
      kit: b,
      vmax: 12,
      gap: [
        [k0 + 18, T, 39],
        [k1, T, 11],
      ],
      volts: () => ({ vcc: n.x[1], out: n.x[2], gnd: 0 }),
      /* 切った後は、放電の線が電流の通り道になる */
      amps: () => ({ src: n.i[2], sw: S.sw ? n.i[2] : 0, coil: n.i[4], d: n.i[0] }),
      texts: () => ({
        src: voltText(n.x[1]),
        out: voltText(n.x[2], Math.abs(n.x[2]) > 99 ? 0 : 1),
        maxn: S.sw ? '' : '両端の最大電圧',
        max: S.sw ? '' : voltText(S.surge, S.surge > 99 ? 0 : 1),
        warn: warn(n.i[1]),
      }),
    };
  }
  if (id === 'zener') {
    const { load } = S,
      [xr, xd, xl] = [u(114), u(load ? 198 : 246), u(284)];
    unit(xr - 26, false);
    b.wire('out', `M${xr + 26} ${T}H${load ? xl : xd}${load ? `V${M - 24}` : ''}M${xd} ${T}V92`).wire(
      'gnd',
      `M${xr - 26} ${B}H${load ? xl : xd}${load ? `V${M + 24}` : ''}M${xd} 142V${B}`,
    );
    b.resistor('h', xr, T, 26, 'vcc', 'out', 100).t('s-n', xr, T + 26, '100 Ω', 'middle');
    b.turnDiode('d0', kind, 'v', xd, M, 'out', 'gnd', -1);
    if (load)
      b.bulb('fil', xl, M, 'out', 'gnd')
        .jn([xd, T], [xd, B])
        .read(xl - 18, T + 28, '出力', 'out', 'end')
        .hue('out');
    else b.read(xd + 22, T + 28, '出力', 'out', 'start').hue('out');
    b.flow([
      br('src', [
        [xd, B],
        [L, B],
        [L, T],
        [xd, T],
      ]),
      br('d', [
        [xd, B],
        [xd, T],
      ]),
      ...(load
        ? [
            br('load', [
              [xd, T],
              [xl, T],
              [xl, B],
              [xd, B],
            ]),
          ]
        : []),
    ]);
    return {
      kit: b,
      vmax: 12,
      volts: () => ({ vcc: n.x[1], out: n.x[2], gnd: 0 }),
      amps: () => ({ src: n.i[2], d: n.i[0], load: n.i[3] }),
      texts: () => ({ src: voltText(n.x[1]), out: voltText(n.x[2]), warn: warn(n.i[1]) }),
    };
  }
  if (id === 'clip') {
    const [xr, x1, x2, xo] = [u(114), u(182), u(236), u(308)];
    unit(xr - 26, true);
    b.wire('out', `M${xr + 26} ${T}H${xo}V${M - 32}M${x1} ${T}V92M${x2} ${T}V92`).wire(
      'gnd',
      `M${xr - 26} ${B}H${xo}V${M + 32}M${x1} 142V${B}M${x2} 142V${B}`,
    );
    b.resistor('h', xr, T, 26, 'vcc', 'out', 1000).t('s-n', xr, T + 26, '1 kΩ', 'middle');
    b.turnDiode('d0', kind, 'v', x1, M, 'out', 'gnd', 1).turnDiode('d1', kind, 'v', x2, M, 'out', 'gnd', -1, {
      mark: 1,
    });
    b.res(xo, M - 32, M + 32, 'out', 'gnd', 100e3).t('s-n', xo - 12, M + 46, '100 kΩ', 'end');
    b.jn([x1, T], [x2, T], [x1, B], [x2, B])
      .read(xo - 10, T + 28, '出力', 'out', 'end')
      .hue('out');
    b.flow([
      br('src', [
        [x1, B],
        [L, B],
        [L, T],
        [x1, T],
      ]),
      br('d0', [
        [x1, T],
        [x1, B],
      ]),
      br('d1', [
        [x1, B],
        [x2, B],
        [x2, T],
        [x1, T],
      ]),
      br('load', [
        [x1, T],
        [xo, T],
        [xo, B],
        [x1, B],
      ]),
    ]);
    return {
      kit: b,
      vmax: 10,
      volts: () => ({ vcc: n.x[1], out: n.x[2], gnd: 0 }),
      amps: () => ({ src: n.i[3], d0: n.i[0], d1: n.i[1], load: n.i[4] }),
      texts: () => ({ src: voltText(n.x[1]), out: voltText(n.x[2]), warn: '' }),
    };
  }
  if (id === 'light') {
    const [xd, xr] = [u(158), u(290)],
      e = 48 + TAIL;
    b.wire('vcc', `M${L} ${M - e}V${T}H${xd - 25}`)
      .wire('out', `M${xd + 25} ${T}H${xr}V${M - 32}`)
      .wire('gnd', `M${L} ${M + e}V${B}H${xr}V${M + 32}`);
    b.battery('v', L, M, 48, -1, { n: 3, R: 9 });
    b.t('s-t', L + 27, M + 4, '乾電池 3 本', 'start')
      .t('s-v', L + 9, T + 21, '', 'start', 'src')
      .hue('vcc')
      .t('s-v', xd, B + 17, '基準 0 V', 'middle')
      .hue('gnd');
    b.turnDiode('d0', kind, 'h', xd, T, 'vcc', 'out', -1, { mark: 1 }).sun(xd, T, 14);
    b.res(xr, M - 32, M + 32, 'out', 'gnd', 100e3).t('s-n', xr - 14, M + 4, '100 kΩ', 'end');
    b.read(xr - 14, T + 28, '出力', 'out', 'end').hue('out');
    b.flow([
      br('i', [
        [L, M],
        [L, T],
        [xr, T],
        [xr, B],
        [L, B],
        [L, M],
      ]),
    ]);
    return {
      kit: b,
      vmax: 5,
      volts: () => ({ vcc: n.x[1], out: n.x[2], gnd: 0 }),
      amps: () => ({ i: n.i[2] }),
      texts: () => ({ src: voltText(n.x[1]), out: voltText(n.x[2], 2), warn: '' }),
    };
  }
  const [xr, xd, xc, xs, xo] = [u(110), u(156), u(197), u(238), u(295)];
  unit(xr - 26, false);
  b.wire('out', `M${xr + 26} ${T}H${xc - 12}M${xd} ${T}V92`)
    .wire('rf', `M${xc + 12} ${T}H${xo}V${M - 40}M${xs} ${T}V${M - 34}`)
    .wire('gnd', `M${xr - 26} ${B}H${xo}V${M + 42}M${xd} 142V${B}M${xs} ${M + 34}V${B}`);
  b.resistor('h', xr, T, 26, 'vcc', 'out', 100e3).t('s-n', xr, T - 16, '100 kΩ', 'middle');
  b.turnDiode('d0', kind, 'v', xd, M, 'out', 'gnd', -1)
    .disc(xc, T, 'out', 'rf', 1e-9)
    .t('s-n', xc, T + 32, '1000 pF', 'middle');
  b.spring(xs, M, 34, 'rf', 'gnd')
    .mast(xs, T)
    .t('s-t', xs - 15, M + 40, 'コイル', 'end');
  b.jn([xd, T], [xd, B], [xs, B])
    .read(L + 57, M - 4, '電流', 'dc')
    .tint(AMP);
  b.chip(xo - 32, M - 34, xo + 32, M + 36, [
    [xo, M - 34, 't'],
    [xo, M + 36, 'b'],
  ]);
  b.t('ic', xo, M - 13, '受信機', 'middle', '', ICZ)
    .t('ic', xo, M + 7, '', 'middle', 'out', ICZ)
    .t('ic', xo, M + 27, '', 'middle', 'st', ICZ);
  b.flow([
    br('i', [
      [xd, B],
      [L, B],
      [L, T],
      [xd, T],
      [xd, B],
    ]),
    br(
      'rf',
      [
        [xs, B],
        [xd, B],
        [xd, T],
        [xs, T],
      ],
      [
        [xs, T],
        [xs, B],
      ],
    ),
    br('get', [
      [xs, T],
      [xo, T],
      [xo, B],
      [xs, B],
    ]),
  ]);
  const pick = () => best(tuned(back(n)));
  return {
    kit: b,
    vmax: 10,
    dish: [xs, T, 62],
    volts: () => ({ vcc: n.x[1], out: n.x[2], rf: 0, gnd: 0 }),
    /* 受信した電波の電流。向きが入れ替わる速さは実際よりずっと遅くする */
    amps: () => {
      const { g } = pick(),
        i = g > HEARD ? g * Math.sin(n.t * 5) : 0;
      /* 選局の電流はほかよりずっと小さいので、100 µA を上限とみなして粒を動かす */
      return { i: n.i[2] * 1000, rf: 0.06 * i, get: 0.012 * i };
    },
    texts: () => {
      const { g, k } = pick();
      return {
        dc: ampText(n.i[2]),
        src: voltText(n.x[1]),
        out: `${tuned(back(n)).toFixed(1)} MHz`,
        st: g > HEARD ? stationName(k) : '局なし',
        warn: '',
      };
    },
  };
}
