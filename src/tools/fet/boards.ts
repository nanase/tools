/** 回路例を基板に並べる。x は u で、横に広い画面では間を広げる */
import { TAIL } from '@lib/circuit/board/kit';
import { ICZ } from '@lib/circuit/board/parts';
import type { Branch } from '@lib/circuit/board/segments';
import type { Frame } from '@lib/circuit/board/view';
import { ampText, voltText } from '@lib/circuit/format';
import type { Pt } from '@lib/circuit/parts';
import { type DemoId, S } from './demos';
import { rpmOf } from './motor';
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

/** 1 つの回路例の図と値。vmax は build が決める */
type Part = Omit<Built, 'kit' | 'vmax'>;
const br = (k: string, ...p: Pt[]): Branch => ({ k, p: [p] });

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
  /** 図記号を置く位置の、FET からのずれ */
  get sym(): readonly [number, number] {
    return [this.wide ? 40 : 34, 0];
  }
  /** 乾電池 n 本と、上の電源の線 top（右端 xT）・下の基準の線（右端 xB） */
  cell(n: number, xT: number, xB = xT, name?: string, top = 'vcc'): void {
    const { b, L } = this,
      [M, H] = [119, n > 2 ? 48 : 30],
      E = H + TAIL;
    b.wire(top, `M${L} ${M - E}V${T}H${xT}`).wire('gnd', `M${L} ${M + E}V${B}H${xB}`);
    b.battery('v', L, M, H, -1, { n, R: 8.5, name });
    b.t('s-v', L + 8, T - 11, '', 'start', 'src').hue(top);
    b.t('s-v', L + 8, B + 17, '基準 0 V').hue('gnd');
  }
}
/** 電球のスイッチ。n チャネルは電球の下、p チャネルは電球の上に入れる */
function lamp(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    nc = S.pol === 'n',
    [x1, xk, xr, xq] = [q.u(84), q.u(104), q.u(172), q.u(238)],
    y = nc ? 150 : 88,
    yb = nc ? 84 : 154,
    [far, near] = nc ? [T, B] : [B, T];
  q.cell(4, xq);
  b.wire(nc ? 'vcc' : 'gnd', `M${x1} ${far}V${y}H${xk - 4}`).wire('gate', `M${xk + 36} ${y}H${xq - BASE}`);
  b.knife('sw', xk, xk + 34, y, 'スイッチ').t('act', xk + 17, y + (nc ? 26 : -17), 'スイッチ', 'middle');
  /* ゲートをソースの側へつなぐ抵抗 */
  if (nc)
    b.res(xr, y + 6, B - 6, 'gate', 'gnd', 100e3)
      .wire('gate', `M${xr} ${y}V${y + 6}`)
      .wire('gnd', `M${xr} ${B - 6}V${B}`);
  else
    b.res(xr, T + 6, y - 6, 'vcc', 'gate', 100e3)
      .wire('vcc', `M${xr} ${T}V${T + 6}`)
      .wire('gate', `M${xr} ${y - 6}V${y}`);
  b.t('s-n', xr - 14, (y + near) / 2 + 4, '100 kΩ', 'end');
  b.bulb('fil', xq, yb, nc ? 'vcc' : 'drain', nc ? 'drain' : 'gnd');
  if (nc)
    b.wire('vcc', `M${xq} ${T}V${yb - 24}`)
      .wire('drain', `M${xq} ${yb + 24}V${y - LEG}`)
      .wire('gnd', `M${xq} ${y + LEG}V${B}`)
      .fet(xq, y, 'n', { d: 'drain', g: 'gate', s: 'gnd' }, { at: q.sym });
  else
    b.wire('vcc', `M${xq} ${T}V${y - LEG}`)
      .wire('drain', `M${xq} ${y + LEG}V${yb - 24}`)
      .wire('gnd', `M${xq} ${yb + 24}V${B}`)
      .fet(
        xq,
        y,
        'p',
        { d: 'drain', g: 'gate', s: 'vcc' },
        { e: -1, at: q.sym, name: wide ? [22, 5, 'start'] : [6, -33, 'middle'] },
      );
  b.jn([x1, far], [xr, y], [xr, near]);
  b.read(q.u(nc ? 196 : 200) - (wide ? 6 : 4), nc ? y - 30 : y + 28, 'ゲート電流', 'ig').tint(AMP);
  b.read(xq + (wide ? 72 : 56), yb - 4, 'ドレイン電流', 'id').tint(AMP);
  b.flow(
    nc
      ? [
          br('all', [xr, B], [L, B], [L, T], [x1, T]),
          br('id', [x1, T], [xq, T], [xq, B], [xr, B]),
          br('ir', [x1, T], [x1, y], [xr, y], [xr, B]),
        ]
      : [
          br('all', [x1, B], [L, B], [L, T], [xr, T]),
          br('id', [xr, T], [xq, T], [xq, B], [x1, B]),
          br('ir', [xr, T], [xr, y], [x1, y], [x1, B]),
        ],
  );
  return {
    volts: () => ({ vcc: n.x[1], gate: n.x[2], drain: n.x[3] }),
    amps: () => {
      const { id } = n.m[0],
        ir = n.i[3];
      return { id, ir, all: id + ir };
    },
    texts: () => ({ ig: '0 mA', id: ampText(n.m[0].id) }),
  };
}
/** タッチスイッチ */
function touch(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    xs = q.u(wide ? 64 : 62),
    [xp, xg, xc, xq] = [q.u(102) + (wide ? 0 : 6), q.u(wide ? 146 : 152), q.u(178), q.u(246)],
    [y1, y2, y] = [68, 152, 128];
  q.cell(4, xq);
  b.wire('vcc', `M${xs} ${T}V${y1}H${xp - 26}`).plate('up', xp, y1, 'vcc', 'gate', 'オン側の金属板に触れる・離す');
  b.wire('gnd', `M${xs} ${B}V${y2}H${xp - 26}`).plate('down', xp, y2, 'gnd', 'gate', 'オフ側の金属板に触れる・離す');
  b.wire('gate', `M${xp + 26} ${y1}H${xg}V${y2}H${xp + 26}M${xg} ${y}H${xq - BASE}M${xc} ${y}V${y + 24}`);
  b.cap(xc, y + 32, 'gate', 'gnd', 0.1e-6).wire('gnd', `M${xc} ${y + 48}V${B}`);
  b.t('s-n', xc + 15, y + 42, '0.1 µF');
  b.t('s-t', xp + (wide ? 36 : 22), y1 - 14, wide ? '触れるとオン' : 'オン');
  b.t('s-t', xp + (wide ? 36 : 22), y2 + (wide ? 28 : 22), wide ? '触れるとオフ' : 'オフ');
  b.wire('vcc', `M${xq} ${T}V38`)
    .res(xq, 38, 72, 'vcc', 'led', 330)
    .t('s-n', xq - 14, 58, '330 Ω', 'end');
  b.wire('led', `M${xq} 72V76`).led('led', xq, 88, 'led', 'drain');
  b.wire('drain', `M${xq} 100V${y - LEG}`).wire('gnd', `M${xq} ${y + LEG}V${B}`);
  b.fet(xq, y, 'n', { d: 'drain', g: 'gate', s: 'gnd' }, { at: [q.sym[0], 4] });
  b.jn([xs, T], [xs, B], [xg, y], [xc, y], [xc, B]);
  b.read(xq + (wide ? 66 : 50), 70, 'LED の電流', 'id').tint(AMP);
  b.t('s-v', xg + (wide ? 22 : 30), y - 12, '', 'middle', 'vg').hue('gate');
  b.flow([br('id', [xs, T], [xq, T], [xq, B], [xs, B]), br('all', [xs, B], [L, B], [L, T], [xs, T])]);
  return {
    volts: () => ({ vcc: n.x[1], gate: n.x[2], drain: n.x[3], led: n.x[4] }),
    amps: () => ({ id: n.m[0].id, all: n.m[0].id }),
    texts: () => ({ id: ampText(n.m[0].id), vg: voltText(n.x[2]) }),
  };
}
/** CMOS インバータ */
function inv(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    unit = wide ? 48 : 40,
    end = unit + TAIL,
    xs = wide ? L + 46 + end : L + 24 + end,
    xg = wide ? xs + end + 60 : xs + end + 14,
    xq = wide ? xg + 74 : xg + 38,
    xo = wide ? xq + 170 : 308,
    [yp, yn, y] = [76, 162, 119];
  q.cell(4, xq, xo);
  b.wire('gnd', `M${xs - end} ${B}V${y}`)
    .supply('unit', 'h', xs, y, unit, 1)
    .wire('in', `M${xs + end} ${y}H${xg}`);
  b.wire('in', `M${xq - BASE} ${yp}H${xg}V${yn}H${xq - BASE}`);
  b.fet(
    xq,
    yp,
    'p',
    { d: 'out', g: 'in', s: 'vcc' },
    { e: -1, at: [wide ? 46 : 38, wide ? 0 : 2], name: wide ? [24, 5, 'start'] : [20, -32, 'middle'] },
  );
  b.fet(
    xq,
    yn,
    'n',
    { d: 'out', g: 'in', s: 'gnd' },
    { at: [wide ? 46 : 38, wide ? 4 : 10], name: wide ? [24, 5, 'start'] : [18, -31, 'middle'] },
  );
  b.wire('vcc', `M${xq} ${T}V${yp - LEG}`)
    .wire('out', `M${xq} ${yp + LEG}V${yn - LEG}`)
    .wire('gnd', `M${xq} ${yn + LEG}V${B}`);
  b.wire('out', `M${xq} ${y}H${xo}V124`).res(xo, 124, 158, 'out', 'led', 680);
  if (wide) b.t('s-n', xo + 14, 145, '680 Ω');
  b.wire('led', `M${xo} 158V164`).led('led', xo, 176, 'led', 'gnd').wire('gnd', `M${xo} 188V${B}`);
  b.jn([xs - end, B], [xg, y], [xq, y], [xq, B]);
  b.t('s-v', xs, y + (wide ? 36 : 39), '', 'middle', 'in').hue('in');
  b.t('s-t', xs, y - 34, '入力', 'middle').t('s-t', xo - 6, y - 26, '出力', 'end');
  b.t('s-v', xo - 6, y - 10, '', 'end', 'out').hue('out');
  b.flow([
    br('p', [xq, B], [L, B], [L, T], [xq, T], [xq, y]),
    br('n', [xq, y], [xq, B]),
    br('led', [xq, y], [xo, y], [xo, B], [xq, B]),
  ]);
  return {
    volts: () => ({ vcc: n.x[1], in: n.x[2], out: n.x[3], led: n.x[4] }),
    amps: () => ({ p: n.m[0].id, n: n.m[1].id, led: n.i[5] }),
    texts: () => ({ in: voltText(n.x[2]), out: voltText(n.x[3]) }),
  };
}
/** モータの速度制御 */
function pwm(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    [xs, xr, xq] = [q.u(92), q.u(162), q.u(232)],
    xd = xq + (wide ? 60 : 48),
    [y, ym] = [156, 86],
    half = 30;
  q.cell(2, xd, xq);
  b.chip(xs - 26, y - 22, xs + 26, y + 22, [
    [xs + 26, y, 'r'],
    [xs, y + 22, 'b'],
  ]);
  b.t('ic', xs, y - 2, 'PWM 信号', 'middle', '', ICZ).t('ic', xs, y + 15, '', 'middle', 'duty', ICZ);
  b.wire('gnd', `M${xs} ${y + 22}V${B}`).wire('sig', `M${xs + 26} ${y}H${xr - 20}`);
  b.resistor('h', xr, y, 20, 'sig', 'gate', 100).t('s-n', xr, y + 28, '100 Ω', 'middle');
  b.wire('gate', `M${xr + 20} ${y}H${xq - BASE}`);
  b.wire('vcc', `M${xq} ${T}V${ym - half}`).motor('fan', xq, ym, half, 'vcc', 'drain');
  b.wire('drain', `M${xq} ${ym + half}V${y - LEG}M${xq} 124H${xd}V${ym + 13}`).wire('vcc', `M${xd} ${T}V${ym - 13}`);
  b.free(xd, ym).fet(
    xq,
    y,
    'n',
    { d: 'drain', g: 'gate', s: 'gnd' },
    { at: [q.sym[0] + (wide ? 4 : 6), 8], big: true },
  );
  b.wire('gnd', `M${xq} ${y + LEG}V${B}`);
  b.jn([xq, T], [xq, 124], [xs, B]);
  b.read(xq - (wide ? 78 : 62), 66, '回転数', 'rpm');
  b.read(xq - (wide ? 78 : 62), 102, 'モータの電流', 'im').tint(AMP);
  b.flow([
    br('all', [xs, B], [L, B], [L, T], [xq, T]),
    br('im', [xq, T], [xq, 124]),
    br('id', [xq, 124], [xq, B], [xs, B]),
    br('dd', [xq, 124], [xd, 124], [xd, T], [xq, T]),
  ]);
  return {
    volts: () => ({ vcc: n.x[1], sig: n.x[2], gate: n.x[3], drain: n.x[4] }),
    amps: () => ({ id: n.m[0].id, im: n.i[5], dd: n.i[6], all: n.m[0].id }),
    texts: () => ({
      duty: `${Math.round(S.duty * 100)} %`,
      rpm: `${Math.round(rpmOf(S.duty) / 100) * 100} 回/分`,
      im: ampText(n.i[5]),
    }),
  };
}
/** 電池の逆接続保護 */
function rev(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    [xg, xq, xo] = [q.u(112), q.u(160), q.u(wide ? 250 : 268)],
    [y, yo] = [84, 128];
  q.cell(4, xq, xo, 'cell', 'bat');
  b.wire('bat', `M${xq} ${T}V${y - LEG}`).fet(
    xq,
    y,
    'p',
    { d: 'bat', g: 'gnd', s: 'load' },
    { at: [q.sym[0], 0], name: wide ? [22, 5, 'start'] : [18, 5, 'start'] },
  );
  b.wire('gnd', `M${xq - BASE} ${y}H${xg}V${B}`).wire('load', `M${xq} ${y + LEG}V${yo}H${xo}`);
  b.wire('load', `M${xo} ${yo}V138`).unit('dev', xo, 162, 20, '電子機器').wire('gnd', `M${xo} 182V${B}`);
  b.jn([xg, B]);
  b.t('s-v', xo + 6, yo - 12, '', 'middle', 'dev').hue('load');
  b.read(xo - (wide ? 90 : 66), 158, '機器の電流', 'i').tint(AMP);
  b.flow([br('i', [xg, B], [L, B], [L, T], [xq, T], [xq, yo], [xo, yo], [xo, B], [xg, B])]);
  return {
    volts: () => ({ bat: n.x[1], load: n.x[2] }),
    amps: () => ({ i: n.i[2] }),
    texts: () => ({ dev: voltText(n.x[2]), i: ampText(n.i[2]) }),
  };
}
/** 線の色と粒の速さを強調する倍率。信号の電圧と、ドレイン電流の変化は小さい */
const SHOWN = { volt: 20, amp: 12 };
/** 音声信号の増幅 */
function amp(q: Board, n: Net): Part {
  const { b, L, wide } = q,
    [xs, xm, xn, xq, xo] = wide ? [170, 262, 330, 400, 520] : [84, 128, 168, 220, 304],
    [y, yo] = [148, 102],
    xc = (xq + xo) / 2;
  q.cell(4, xq, xo);
  b.chip(xs - 24, y - 20, xs + 24, y + 20, [
    [xs + 24, y, 'r'],
    [xs, y + 20, 'b'],
  ]);
  b.t('ic', xs, y - 1, '音声信号', 'middle', '', ICZ).t('ic', xs, y + 15, '', 'middle', 'sig', ICZ);
  b.wire('sig', `M${xs + 24} ${y}H${xm}V${y + 1}`).wire('gnd', `M${xs} ${y + 20}V${B}`);
  b.can(xm + (wide ? 8 : 4), y, 'sig', 'gate', 0.1e-6 * 30, 1);
  b.t('s-n', xm + (wide ? 8 : 4), y + 28, '0.1 µF', 'middle');
  b.wire('gate', `M${xm + (wide ? 22 : 18)} ${y}H${xq - BASE}`);
  b.res(xn, yo, y, 'drain', 'gate', 1e6).t('s-n', xn - 14, (y + yo) / 2 + 2, '1 MΩ', 'end');
  b.wire('vcc', `M${xq} ${T}V40`)
    .res(xq, 40, 84, 'vcc', 'drain', 1000)
    .t('s-n', xq - 14, 64, '1 kΩ', 'end');
  b.wire('drain', `M${xq} 84V${y - LEG}M${xn} ${yo}H${xc - 14}`).wire('gnd', `M${xq} ${y + LEG}V${B}`);
  b.fet(xq, y, 'n', { d: 'drain', g: 'gate', s: 'gnd' }, { at: [q.sym[0], 6] });
  b.can(xc, yo, 'drain', 'out', 10e-6).wire('out', `M${xc + 14} ${yo}H${xo}V${y - 20}`);
  b.wire('gnd', `M${xo} ${y + 20}V${B}`).ear(xo, y, 'out', 'gnd', 20);
  if (wide)
    b.t('s-t', xo + 26, y - 14, 'クリスタル')
      .t('s-t', xo + 26, y + 4, 'イヤホン')
      .t('s-n', xo + 26, y + 23, '10 kΩ');
  else b.t('s-t', xo - 18, y - 62, 'イヤホン');
  b.jn([xn, y], [xn, yo], [xq, yo], [xs, B], [xq, B]);
  b.flow([
    br('id', [xq, yo], [xq, B]),
    br('all', [xq, B], [L, B], [L, T], [xq, T], [xq, yo]),
    br('in', [xq, B], [xs, B], [xs, y], [xn, y], [xn, yo], [xq, yo]),
    br('out', [xq, yo], [xo, yo], [xo, B], [xq, B]),
  ]);
  return {
    ear: [xo, y - 6, 16],
    volts: () => ({ vcc: n.x[1], sig: n.x[2] * SHOWN.volt, gate: n.x[3], drain: n.x[4], out: n.x[5] }),
    amps: () => ({
      id: n.m[0].id * SHOWN.amp,
      all: n.i[5] * SHOWN.amp,
      in: n.i[3] * SHOWN.amp,
      out: n.i[6] * SHOWN.amp,
    }),
    texts: () => ({ sig: `${Math.round(S.amp * 1000)} mV` }),
  };
}
const MAKE: Record<DemoId, (q: Board, n: Net) => Part> = { sw: lamp, touch, inv, pwm, rev, amp };
/** 回路例 id の図を、計算 n の値で組み立てる */
export function build(id: DemoId, n: Net, wide: boolean, f: Frame): Built {
  const q = new Board(f, wide),
    p = MAKE[id](q, n);
  return {
    ...p,
    kit: q.b,
    vmax: id === 'pwm' ? 5 : 6,
    volts: () => ({ gnd: 0, ...p.volts() }),
    texts: () => ({ src: voltText(n.x[1]), ...p.texts() }),
  };
}
