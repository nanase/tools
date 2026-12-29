/** 1 つの天体の重力だけを受ける物の道（楕円・放物線・双曲線） */
import type { Path } from './path';
import { add, cross, dot, len, mul, unit, type V } from './vec';

const TAU = 2 * Math.PI;

export interface Orbit extends Path {
  /** 半径 hit まで落ちた */
  hit: boolean;
  /** 半径 out まで離れた */
  out: boolean;
  /** 1 周の時間。離れていくなら 0 */
  period: number;
}

export interface OrbitOptions {
  /** この半径まで離れたら終える */
  out: number;
  /** この半径まで落ちたら終える。0 なら落ちない */
  hit?: number;
  /** 道を分ける数 */
  n?: number;
  /** 出発の直後と着く直前を細かく分ける。近づいて見ても折れないようにするため */
  fine?: boolean;
}

/**
 * 重力の強さ gm の天体のまわりを、位置 p・速度 v から進む道。回り続けるなら 1 周分を返す。
 * 角度（真近点角）で刻み、時刻はケプラーの方程式で求める
 */
export function kepler(gm: number, p: V, v: V, { out: rOut, hit: rHit = 0, n = 360, fine }: OrbitOptions): Orbit {
  const h = cross(p, v),
    H = len(h),
    energy = dot(v, v) / 2 - gm / len(p),
    ev = add(mul(cross(v, h), 1 / gm), unit(p), -1),
    e = len(ev),
    a = -gm / (2 * energy),
    semi = (H * H) / gm,
    bound = energy < 0,
    apo = bound ? a * (1 + e) : Infinity;
  /* 近点の向きと、そこから 90° 進んだ向き */
  const eh = e > 1e-6 ? mul(ev, 1 / e) : unit(p),
    qh = mul(cross(h, eh), 1 / H);
  const from = Math.atan2(dot(p, qh), dot(p, eh));
  /** 半径 r になる角度 */
  const angleAt = (r: number): number => Math.acos(Math.max(-1, Math.min(1, (semi / r - 1) / e)));

  let to = from + TAU,
    hit = false,
    out = false;
  if (semi / (1 + e) < rHit * (1 - 1e-12)) {
    const c = angleAt(rHit);
    if (bound && apo < rOut) {
      to = -c;
      while (to <= from) to += TAU;
      hit = true;
    } else if (from < 0) {
      to = -c;
      hit = true;
    }
  }
  if (!hit && apo > rOut) {
    to = Math.max(from, angleAt(rOut));
    out = true;
  }

  const pos = (u: number): V => {
    const r = semi / (1 + e * Math.cos(u));
    return add(mul(eh, r * Math.cos(u)), qh, r * Math.sin(u));
  };
  const vel = (u: number): V => add(mul(eh, (-gm / H) * Math.sin(u)), qh, (gm / H) * (e + Math.cos(u)));
  const sinceNear = (u: number): number => {
    if (bound) {
      const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(u / 2), Math.sqrt(1 + e) * Math.cos(u / 2)),
        turns = Math.round((u - E) / TAU);
      return Math.sqrt(a ** 3 / gm) * (E + TAU * turns - e * Math.sin(E));
    }
    const x = Math.sqrt((e - 1) / (e + 1)) * Math.tan(u / 2),
      F = 2 * Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, x)));
    return Math.sqrt(-(a ** 3) / gm) * (e * Math.sinh(F) - F);
  };

  let us = out ? spread(from, to, n, angleAt, (u) => semi / (1 + e * Math.cos(u)), rOut) : even(from, to, n);
  if (fine) us = refine(us, out, hit);
  const t0 = sinceNear(from);
  return {
    t: us.map((u) => sinceNear(u) - t0),
    p: us.map(pos),
    v: us.map(vel),
    hit,
    out,
    period: bound ? TAU * Math.sqrt(a ** 3 / gm) : 0,
  };
}

const even = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

/** 遠くまで行く道の角度。半径の対数でほぼ等間隔にする */
function spread(
  from: number,
  to: number,
  n: number,
  angleAt: (r: number) => number,
  radius: (u: number) => number,
  rOut: number,
): number[] {
  const us: number[] = [];
  /* 近点へ向かうなら、初めの 4 割を近点までに使う */
  const m = from >= 0 ? 0 : Math.floor(n * 0.4),
    near = radius(Math.max(0, from));
  for (let i = 0; i < n; i++) {
    if (i < m) us.push(from * (1 - i / m));
    else us.push(Math.max(from, angleAt(near * (rOut / near) ** ((i - m) / (n - m)))));
  }
  us.push(to);
  return us;
}

/** 出発の直後と着く直前に、等比で細かくした角度を足す */
function refine(us: number[], out: boolean, hit: boolean): number[] {
  const last = us.length - 1,
    head: number[] = [],
    tail: number[] = [];
  for (let k = 30; k > 0; k--) {
    head.push(us[0] + (us[1] - us[0]) * 0.62 ** k);
    if (hit) tail.unshift(us[last] + (us[last - 1] - us[last]) * 0.62 ** k);
  }
  const mid: number[] = [us[1]];
  for (let i = 2; i < last; i++) {
    const d = us[i] - us[i - 1];
    /* 遠くへ行く道は初めの数区間で大きく曲がるので、そこも細かく分ける */
    if (out && i < 9) for (let k = 1; k < 16; k++) mid.push(us[i - 1] + (d * k) / 16);
    mid.push(us[i]);
  }
  if (out) for (let k = 1; k < 48; k++) head.push(us[0] + (us[1] - us[0]) * (k / 48) ** 2);
  head.sort((a, b) => a - b);
  return [us[0], ...head, ...mid, ...tail, us[last]];
}
