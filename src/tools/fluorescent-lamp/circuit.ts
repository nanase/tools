/**
 * グロースタータ式の点灯回路（20 形・100 V・50 Hz）の時間変化。
 * 電源・安定器（コイル）・右の電極・点灯管・左の電極をつないだ輪を 10 µs 刻みで解き、0.1 ms ごとに残す
 */
import { clamp } from '@lib/num/clamp';
import type { Wear } from './wear';

/** glow: 点灯管の放電 / heat: 電極の予熱 / kick: 高い電圧 / run: 点灯 / open: 電極が切れて電流が通らない */
export type Phase = 'glow' | 'heat' | 'kick' | 'run' | 'open';
export interface Mark {
  p: Phase;
  t0: number;
  t1: number;
}
/** 0.1 ms ごとの記録と、そこから求めた値 */
export interface Run {
  n: number;
  /** 管の両端の電圧 [V] と回路の電流 [A] */
  v: Float32Array;
  i: Float32Array;
  /** 電極の熱さ。1 で予熱が十分 */
  heat: Float32Array;
  /** バイメタルの熱さ。1 で接点が閉じる */
  bend: Float32Array;
  closed: Uint8Array;
  lit: Uint8Array;
  marks: Mark[];
  /** 高い電圧が出た時刻 [s] */
  kicks: number[];
  /** 記録の終わりまで来た後にくり返す区間 [s]。切れかけの管は、消えた時から次に消えた時まで */
  loop: readonly [number, number];
  peak: number;
  /** 点灯中の実効値 */
  volts: number;
  amps: number;
}
export const DT = 1e-4;
const H = 1e-5,
  SUB = Math.round(DT / H);
/** 電源の角周波数と最大値、安定器のコイルと巻線の抵抗、点灯管に並ぶ雑音防止のコンデンサ */
const OMEGA = 2 * Math.PI * 50,
  VMAX = 100 * Math.SQRT2,
  L = 0.57,
  R = 22,
  C = 6e-9;
/** 点灯管の放電が始まる電圧と続く電圧 [V]、放電の抵抗 [Ω] */
const GLOW_ON = 92,
  GLOW_OFF = 62,
  GLOW_V = 60,
  GLOW_R = 2600;
/** 開いた接点の間で放電するので、電圧はこれより高くならない [V] */
const VTOP = 1500;
/** 高い電圧で管の放電が始まる電圧 [V] と、予熱した電極で下がる分 */
const STRIKE_COLD = 1385,
  STRIKE_DROP = 600;
/** 切れかけの管が、点いてから消えるまでの時間 [s]。順に使ってくり返す */
const LASTS = [1.7, 0.16, 2.3, 0.16, 1.1, 0.16];

export function solve(wear: Wear): Run {
  const failing = wear === 'failing',
    span = failing ? 16 : 6,
    n = Math.round(span / DT),
    r: Run = {
      n,
      v: new Float32Array(n),
      i: new Float32Array(n),
      heat: new Float32Array(n),
      bend: new Float32Array(n),
      closed: new Uint8Array(n),
      lit: new Uint8Array(n),
      marks: [],
      kicks: [],
      loop: [span - 1, span],
      peak: 0,
      volts: 0,
      amps: 0,
    };
  if (wear === 'cut') {
    /* 電流が流れなければ安定器で電圧は下がらず、電源の電圧がそのまま点灯管にかかる */
    for (let j = 0; j < n; j++) r.v[j] = VMAX * Math.sin(OMEGA * j * DT);
    r.marks.push({ p: 'open', t0: 0, t1: span });
    r.volts = 100;
    return r;
  }
  const outs: number[] = [];
  let i = 0,
    v = 0,
    heat = 0,
    bend = 0,
    closed = false,
    glow = false,
    lit = false,
    /* 管のコンダクタンスと、点いた時刻・放電が弱い時間・消えた回数 */
    g = 0,
    since = 0,
    weak = 0,
    phase = 'glow' as Phase,
    t0 = 0,
    top = 0;
  const go = (p: Phase, t: number): void => {
    if (p === phase) return;
    r.marks.push({ p: phase, t0, t1: t });
    phase = p;
    t0 = t;
  };
  for (let s = 0; s < n * SUB; s++) {
    const t = s * H,
      e = VMAX * Math.sin(OMEGA * t);
    if (closed) {
      const hot = 2 * (3 + 11 * Math.min(heat, 1.6));
      i += (H * (e - R * i - hot * i)) / L;
      v = i * hot;
    } else {
      i += (H * (e - R * i - v)) / L;
      const a = Math.abs(v),
        sign = Math.sign(v);
      /* 管と点灯管を、抵抗と一定の電圧の組とみなして v を解く */
      let q = 0,
        shift = 0;
      if (!glow && a > GLOW_ON && !lit) glow = true;
      if (glow && a < GLOW_OFF) glow = false;
      if (glow) {
        q = 1 / GLOW_R;
        shift = (-GLOW_V * sign) / GLOW_R;
      }
      /* 電極が熱いほど、低い電圧で管の放電が始まる */
      if (!lit && a > STRIKE_COLD - STRIKE_DROP * Math.min(1, heat)) {
        lit = true;
        g = 1 / 5000;
        weak = 0;
        since = t;
      }
      if (lit) {
        const flow = Math.abs(g * v),
          hold = 46 + 2.6 / (flow + 0.05) + cathode(wear, sign, t - since);
        g += ((Math.max(1 / 4200, flow / hold) - g) * H) / 3.2e-4;
        weak = g < 1 / 3000 ? weak + H : 0;
        if (failing ? t - since > LASTS[outs.length % LASTS.length] && a < 40 : weak > 4e-3) {
          lit = false;
          glow = false;
          outs.push(t);
        }
        q += g;
      }
      v = (v + (H / C) * (i - shift)) / (1 + (H / C) * q);
      if (Math.abs(v) > VTOP) {
        v = VTOP * Math.sign(v);
        i *= 0.985;
      }
      r.peak = Math.max(r.peak, Math.abs(v));
    }
    const warm = glow ? Math.abs((Math.abs(v) - GLOW_V) / GLOW_R) * 66 : 0;
    bend += H * (warm * 1.75 - bend / 2);
    heat += H * (10.6 * (closed ? i * i : lit ? 0.17 : 0) - heat / 0.5);
    if (!closed && bend >= 1) {
      closed = true;
      glow = false;
      go('heat', t);
    } else if (closed && bend < 0.6 && Math.abs(i) > 0.33 && Math.abs(i) < 0.37) {
      /* 接点が離れる瞬間の電流は毎回違う。ここでは、1 回で点く大きさの所で離す */
      closed = false;
      v = 0;
      r.kicks.push(t);
      go('kick', t);
    }
    if (phase === 'kick' && t > (r.kicks.at(-1) ?? 0) + 0.012) go(lit ? 'run' : 'glow', t);
    if (phase === 'glow' && lit) go('run', t);
    if (phase === 'run' && !lit) go('glow', t);
    /* 高い電圧は 0.1 ms より短いので、区間の中の最大を残す */
    if (s % SUB === 0) top = 0;
    if (Math.abs(v) > Math.abs(top)) top = v;
    if (s % SUB === SUB - 1) {
      const j = (s + 1) / SUB - 1;
      r.v[j] = Math.abs(top) > 200 ? top : v;
      r.i[j] = i;
      r.heat[j] = heat;
      r.bend[j] = bend;
      r.closed[j] = +closed;
      r.lit[j] = +lit;
    }
  }
  r.marks.push({ p: phase, t0, t1: span });
  if (failing && outs.length > 2) r.loop = [outs[0], outs[1 + 2 * Math.floor((outs.length - 2) / 2)]];
  rms(r, failing);
  return r;
}
/** 弱った電極から電子が出る向きで、余分に要る電圧 [V]。点いている間にも上がっていく。sign > 0 は左の電極から出る向き */
function cathode(wear: Wear, sign: number, on: number): number {
  if (wear === 'old') return 3;
  return wear === 'failing' && sign > 0 ? 34 + 26 * Math.min(1, on / 1.5) : 0;
}
/** 点灯中の実効値。切れかけの管は点いている間だけ、ほかは終わりの 1 秒で平均する */
function rms(r: Run, failing: boolean): void {
  let vv = 0,
    ii = 0,
    m = 0;
  for (let j = failing ? 0 : r.n - Math.round(1 / DT); j < r.n; j++) {
    if (failing && !(r.lit[j] && Math.abs(r.v[j]) < 200)) continue;
    m++;
    vv += r.v[j] ** 2;
    ii += r.i[j] ** 2;
  }
  r.volts = Math.sqrt(vv / Math.max(1, m));
  r.amps = Math.sqrt(ii / Math.max(1, m));
}
/** 記録の終わりまで来た時刻を、くり返す区間へ戻す */
export const wrap = ({ loop: [a, b] }: Run, t: number): number => (t < b ? t : a + ((t - a) % (b - a)));
/** 時刻 t の記録の番号 */
export const at = (r: Run, t: number): number => clamp(Math.floor(wrap(r, t) / DT), 0, r.n - 1);
