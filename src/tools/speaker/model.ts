/**
 * スピーカの低音の計算。ティールとスモールの式（集中定数の等価回路）で、1 W（2.83 V）を加えたときの
 * コーンの動き・箱の中の圧力・ポートの空気の動き・正面 1 m の音圧を周波数ごとに求める。
 * 密閉型は 2 次、バスレフ型は 4 次の高域通過になる
 */
import { cabs, cadd, cdiv, cmul, cscl, type Pair } from '@lib/num/complex-pair';
import { ampDbPlus } from '@lib/num/db';

const TAU = 2 * Math.PI,
  ONE: Pair = [1, 0];
/** 音速 [m/s]・空気の密度 [kg/m³] */
export const SOUND = 343;
const RHO = 1.2;
const RC2 = RHO * SOUND * SOUND;

/** ユニットの公表値。ウーファは Visaton W 170 S（8 Ω）の値 */
export interface Unit {
  fs: number;
  qms: number;
  qes: number;
  /** 等価容積 [m³] */
  vas: number;
  /** 振動板の有効面積 [m²] */
  sd: number;
  /** ボイスコイルの直流抵抗 [Ω] */
  re: number;
}
export const WOOFER: Unit = { fs: 36, qms: 2.43, qes: 0.66, vas: 0.038, sd: 0.0129, re: 5.9 };
/** スマートフォンの小型スピーカ。1 cm³ の箱に入れたときに、公表値の 800 Hz で共振するように決めた仮の値 */
export const MICRO: Unit = { fs: 480, qms: 4, qes: 1.1, vas: 1.78e-6, sd: 1.0e-4, re: 7 };

/** ユニットの公表値から求める、動く部分のばね [m/N]・質量 [kg]・電流 1 A あたりの力 [N/A] */
export function driveOf({ fs, qes, vas, sd, re }: Unit): { cms: number; mms: number; bl: number } {
  const w = TAU * fs,
    cms = vas / (RC2 * sd * sd),
    mms = 1 / (w * w * cms);
  return { cms, mms, bl: Math.sqrt((w * mms * re) / qes) };
}

/** 加える電圧の振幅 [V]（8 Ω のユニットに 1 W） */
const VOLTS = 2.83 * Math.SQRT2;
/** そのときの電流の目安 [A] */
export const PEAK = VOLTS / WOOFER.re;

export type BoxId = 'bare' | 'board' | 'small' | 'large' | 'reflex' | 'twoway' | 'phone';
export interface Box {
  id: BoxId;
  kind: 'open' | 'closed' | 'vented';
  unit: Unit;
  /** 箱の容積 [m³] */
  vb: number;
  /** ポートの共振周波数 [Hz] */
  fb: number;
  /** 開いた板: 板の縁までの距離 [m]（まわりの向きごと） */
  edge: number[];
  /** 高い音の限界 [Hz]（2 次） */
  top: number;
}
/** 板 w×h の中で、下から y の高さに付けたユニットから縁までの距離。コーンの面の各点から、まわりの向きごとに求める */
function rim(w: number, h: number, y: number): number[] {
  const out: number[] = [];
  for (const [q, n] of [
    [0, 1],
    [0.03, 6],
    [0.055, 10],
  ])
    for (let j = 0; j < n; j++) {
      const px = q * Math.cos((TAU * j) / n),
        py = y + q * Math.sin((TAU * j) / n);
      for (let i = 0; i < 48; i++) {
        const a = ((i + 0.5) / 48) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        out.push(Math.min((c > 0 ? w / 2 - px : w / 2 + px) / Math.abs(c), s > 0 ? (h - py) / s : py / -s));
      }
    }
  return out;
}
/** ウーファの高い音の限界: 公表の「8 kHz で −10 dB」に合わせた */
const WTOP = 4620;
export const BOXES: readonly Box[] = [
  { id: 'bare', kind: 'open', unit: WOOFER, vb: 0, fb: 0, edge: rim(0.176, 0.176, 0.088), top: WTOP },
  { id: 'board', kind: 'open', unit: WOOFER, vb: 0, fb: 0, edge: rim(0.6, 0.6, 0.34), top: WTOP },
  { id: 'small', kind: 'closed', unit: WOOFER, vb: 0.005, fb: 0, edge: [], top: WTOP },
  { id: 'large', kind: 'closed', unit: WOOFER, vb: 0.04, fb: 0, edge: [], top: WTOP },
  { id: 'reflex', kind: 'vented', unit: WOOFER, vb: 0.03, fb: 39, edge: [], top: WTOP },
  { id: 'twoway', kind: 'vented', unit: WOOFER, vb: 0.03, fb: 39, edge: [], top: 0 },
  { id: 'phone', kind: 'closed', unit: MICRO, vb: 1e-6, fb: 0, edge: [], top: 15000 },
];
export const boxOf = (id: BoxId): Box => BOXES.find((b) => b.id === id) ?? BOXES[0];
/** ポートの断面積 [m²]（内径 66 mm）と、共振周波数に合わせた長さ [m]。両端の空気も一緒に動く分を引く */
export const PORT_S = Math.PI * 0.033 ** 2;
export const portLength = ({ vb, fb }: Box): number => PORT_S / (vb * ((TAU * fb) / SOUND) ** 2) - 0.732 * 0.066;
/** 箱の漏れなどの損失（スモールの Q_L。よく使われる値） */
export const QL = 7;
export interface State {
  /** コーンの動き [m]。前が正。電圧の向きが正のとき */
  x: Pair;
  /** 箱の中の圧力 [Pa]。開いた板では 0 */
  p: Pair;
  /** ポートから出る空気の量 [m³] */
  port: Pair;
  /** 音圧。コーンの動きだけで決まる中音の大きさを 1 とする */
  out: Pair;
  /** ボイスコイルの電流 [A] */
  i: Pair;
}
/** 板の縁を回り込む音の、距離による遅れの平均 */
function around(edge: readonly number[], f: number): Pair {
  let a = 0,
    b = 0;
  for (const r of edge) {
    const q = (-TAU * f * r) / SOUND;
    a += Math.cos(q);
    b += Math.sin(q);
  }
  return [a / edge.length, b / edge.length];
}
export function solve(box: Box, f: number, volts = VOLTS): State {
  const { unit: u } = box,
    s: Pair = [0, TAU * f],
    s2: Pair = [-((TAU * f) ** 2), 0],
    { cms, mms, bl } = driveOf(u),
    rms = (TAU * u.fs * mms) / u.qms,
    force = (bl * volts) / u.re;
  let z: Pair = cadd(cadd(cscl(s2, mms), cscl(s, rms + (bl * bl) / u.re)), [1 / cms, 0]),
    adm: Pair = [0, 0];
  const ported = box.kind === 'vented',
    wb = TAU * box.fb,
    cab = box.vb / RC2,
    mv = ported ? 1 / (wb * wb * cab) : 0;
  if (box.kind !== 'open') {
    adm = cadd(cscl(s, cab), [ported ? (wb * cab) / QL : 0, 0]);
    if (ported) adm = cadd(adm, cdiv(ONE, cscl(s, mv)));
    z = cadd(z, cmul(cscl(s, u.sd * u.sd), cdiv(ONE, adm)));
  }
  const x = cscl(cdiv(ONE, z), force),
    p: Pair = box.kind === 'open' ? [0, 0] : cscl(cmul(cmul(s, x), cdiv(ONE, adm)), -u.sd),
    port: Pair = ported ? cmul(p, cdiv(ONE, cscl(s2, mv))) : [0, 0],
    leak: Pair = ported ? cscl(cmul(p, cdiv(ONE, s)), (wb * cab) / QL) : [0, 0],
    mid = (force / mms) * u.sd,
    flow = cadd(cadd(cscl(x, u.sd), port), leak);
  let out = cscl(cmul(s2, flow), 1 / mid);
  if (box.kind === 'open') {
    /* 前後の音の差を、箱に入れた同じ板から出る音で割る */
    const e = around(box.edge, f);
    out = cmul(out, cmul([1 - e[0], -e[1]], cdiv(ONE, [1 - e[0] / 2, -e[1] / 2])));
  }
  if (box.top) {
    const r = f / box.top;
    out = cmul(out, cdiv(ONE, [1 - r * r, Math.SQRT2 * r]));
  }
  return { x, p, port, out, i: cscl(cadd([volts, 0], cscl(cmul(s, x), -bl)), 1 / u.re) };
}
/** 音圧の大きさ [dB]（中音を 0 とする） */
export const level = (b: Box, f: number): number => ampDbPlus(cabs(solve(b, f).out), 1e-9);
/** 中音より 3 dB・10 dB 下がる周波数 */
export function corner(b: Box, down: number): number {
  let f = b.id === 'phone' ? 3000 : 700;
  while (f > 8 && level(b, f) > -down) f /= 1.004;
  return f;
}
