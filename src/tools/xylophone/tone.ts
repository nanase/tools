/** 板を叩いた音: 振動ごとの大きさと消える速さを決め、減っていく正弦波の和にする */
import { at, type Material, type Mode } from './bar';
import { type Bar, type KindId, massOf } from './kinds';

export type MalletId = 'yarn' | 'rubber' | 'plastic' | 'brass';
export interface Mallet {
  id: MalletId;
  name: string;
  /** 板に触れている時間 [s] */
  tc: number;
  /** 頭の半径 [m]。図だけに使う */
  r: number;
  color: [number, number, number];
}
export const MALLETS: Record<MalletId, Mallet> = {
  yarn: { id: 'yarn', name: '毛糸', tc: 0.0016, r: 0.017, color: [0.4, 0.045, 0.055] },
  rubber: { id: 'rubber', name: 'ゴム', tc: 0.0008, r: 0.0145, color: [0.1, 0.24, 0.42] },
  plastic: { id: 'plastic', name: 'プラスチック', tc: 0.00035, r: 0.0135, color: [0.88, 0.86, 0.8] },
  brass: { id: 'brass', name: '真ちゅう', tc: 0.00016, r: 0.0095, color: [0.85, 0.63, 0.22] },
};
/** 半波の正弦の形で押した力に含まれる、振動数 f の強さ（低い音で 1） */
export function push(f: number, tc: number): number {
  const x = 2 * f * tc,
    d = 1 - x * x;
  return Math.abs(d) < 1e-3 ? Math.PI / 4 : Math.abs(Math.cos((Math.PI * x) / 2) / d);
}
export interface Partial {
  f: number;
  /** 音の大きさ。符号つき */
  a: number;
  /** 60 dB 小さくなるまでの時間 [s] */
  t60: number;
}
export interface Hit {
  mat: Material;
  modes: readonly Mode[];
  /** 板の質量 [kg] */
  mass: number;
  /** 叩く位置（−1〜1） */
  u: number;
  tc: number;
  /** 共鳴管の長さが合っている度合い（0 なら管なし、1 なら 1 つ目の振動にちょうど合う） */
  tube: number;
}
export const loss = (m: Material, f: number): number => m.loss0 * (f / 440) ** m.lossP;
/** ばちが板に触れる時間。軽い板ほど早く離れる */
export const touch = (tc: number, mass: number): number => tc * Math.min(1.25, Math.max(0.3, (mass / 0.3) ** 0.45));
/** 共鳴管が f の音にどれだけ合うか。管は元の板の高さ f0 に合わせてあり、板の高さがずれるほど強まり方が小さくなる */
export const tuned = (f: number, f0: number): number => 1 / (1 + (12 * Math.log2(f / f0)) ** 2);
export function partials(h: Hit): Partial[] {
  const root = Math.sqrt(h.mass);
  return h.modes.map((m, i) => {
    const tube = i ? 0 : h.tube,
      /* 管は音として出ていく分を増やすので、その分だけ早く消える */
      eta = loss(h.mat, m.f) + tube * (h.mat.rho < 1500 ? 0.0032 : 0.0004) * Math.sqrt(440 / m.f),
      /* 小さな板ほど低い音を出しにくい。前後の空気が回り込んで打ち消すため */
      out = m.f / Math.hypot(m.f, 900),
      a = at(m.w, h.u) * root * push(m.f, h.tc) * out * (1 + 2.6 * tube);
    return { f: m.f, a: m.f > 17000 ? 0 : a, t60: 2.2 / (m.f * eta) };
  });
}
/** 波形の長さの上限 [s] */
const TAIL = 6;
/** 音の波形 */
export function render(ps: readonly Partial[], fs: number, tc: number, gain: number): Float32Array<ArrayBuffer> {
  const top = Math.max(...ps.map((p) => Math.abs(p.a)), 1e-9);
  let T = 0.05;
  for (const p of ps) {
    const db = 20 * Math.log10(Math.abs(p.a) / top + 1e-9);
    if (db > -70) T = Math.max(T, (p.t60 * (70 + db)) / 60);
  }
  const n = Math.ceil(Math.min(T, TAIL) * fs),
    o = new Float32Array(n),
    at0 = Math.max(6, Math.round(tc * fs));
  for (const p of ps) {
    if (Math.abs(p.a) < top * 1e-4 || p.f > fs * 0.45) continue;
    const w = (2 * Math.PI * p.f) / fs,
      r = Math.exp(-6.9078 / (p.t60 * fs)),
      c = 2 * r * Math.cos(w),
      m = Math.min(n, Math.ceil((p.t60 * 1.25 + 0.02) * fs));
    let y1 = -Math.sin(w) / r,
      y2 = -Math.sin(2 * w) / (r * r);
    for (let i = 0; i < m; i++) {
      const y = c * y1 - r * r * y2;
      y2 = y1;
      y1 = y;
      o[i] += p.a * gain * y * (i < at0 ? 0.5 - 0.5 * Math.cos((Math.PI * i) / at0) : 1);
    }
  }
  /* ばちが当たる「コツ」という短い音 */
  let lp = 0,
    seed = 7;
  const k = Math.min(n, Math.round(0.012 * fs)),
    a = Math.min(0.9, 1 / (1 + tc * 2500));
  for (let i = 0; i < k; i++) {
    seed = (seed * 16807) % 2147483647;
    lp += a * (seed / 1073741823.5 - 1 - lp);
    o[i] += 0.1 * top * gain * lp * Math.sin((Math.PI * Math.min(i, at0)) / (2 * at0)) * Math.exp(-i / (0.0022 * fs));
  }
  const cut = Math.min(n, Math.round(0.02 * fs));
  for (let i = 0; i < cut; i++) o[n - 1 - i] *= i / cut;
  return o;
}
/** 板とばちから、音の部品と、触れている時間を求める */
export function hitOf(bar: Bar, mallet: Mallet, u: number, tube: boolean): { ps: Partial[]; tc: number } {
  const mass = massOf(bar),
    tc = touch(mallet.tc, mass);
  return {
    tc,
    ps: partials({ mat: bar.mat, modes: bar.modes, mass, u, tc, tube: tube ? tuned(bar.modes[0].f, bar.f0) : 0 }),
  };
}
/** 楽器ごとの波形の大きさ。同じ音量の設定で、曲がほぼ同じ大きさに聞こえるようにそろえる */
export const LEVEL: Record<KindId, number> = { xylo: 0.31, marimba: 0.5, glock: 0.7, vibes: 0.6 };
