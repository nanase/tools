/**
 * ピットの並びから、レンズに戻る光の強さを求める。
 * ディスクに集まる光を、レンズの開口に入る向きごとの波に分ける。ピットで位相のずれた波を向きごとに足し、開口に戻る強さを合計する。
 * 長さの単位は µm
 */
import { clamp } from '@lib/num/clamp';
import { BIT, BITS, TRACKS } from './tracks';
import { TRACK } from './travel';

/** 光の波長（空気中）・レンズの開口数・ディスクの樹脂の屈折率（ECMA-130） */
export const LAMBDA = 0.78,
  NA = 0.45,
  INDEX = 1.55;
/** ピットの幅 */
export const PIT_WIDTH = 0.5;
/** 1 ビットあたりのサンプル数と、並び全体のサンプル数 */
export const SUB = 4,
  SAMPLES = BITS * SUB;

export interface Optics {
  /** ピットの高さ・ピントのずれ・トラックのずれ */
  depth: number;
  focus: number;
  off: number;
}

/** 開口の中の向き。x・y は波数、a は振幅 */
interface Mode {
  x: number;
  y: number;
  a: number;
}
/** 開口の半径を何段に分けるか */
const RINGS = 6;
const EDGE = (2 * Math.PI * NA) / LAMBDA,
  STEP = EDGE / RINGS;
const MODES: readonly Mode[] = (() => {
  const m: Mode[] = [];
  for (let i = -RINGS; i <= RINGS; i++)
    for (let j = -RINGS; j <= RINGS; j++) {
      const q = (i * i + j * j) / RINGS ** 2;
      /* 開口の縁で強さが半分になる明るさ（ECMA-130 の測定の条件） */
      if (q <= 1.001) m.push({ x: i * STEP, y: j * STEP, a: Math.sqrt(0.5 ** q) });
    }
  const sum = Math.sqrt(m.reduce((s, o) => s + o.a ** 2, 0));
  for (const o of m) o.a /= sum;
  return m;
})();
const M = MODES.length,
  AREA = ((2 * Math.PI) / STEP) ** 2;
/** レンズとディスクの間が dz だけずれたときの、向きごとの位相の差。変わるのは空気の層の厚さ */
const blur = (m: Mode, dz: number): number => {
  const s2 = (m.x ** 2 + m.y ** 2) / EDGE ** 2;
  return ((2 * Math.PI) / LAMBDA) * dz * (Math.sqrt(1 - NA ** 2 * s2) - 1);
};

/** 光の点の明るさの表の刻みと数 */
export const SPOT_STEP = 0.05,
  SPOT_N = 128;
const PEAK = MODES.reduce((s, m) => s + m.a, 0) ** 2;
/** ディスクに当たる光の点の明るさ。中心からの距離ごとの表で、ピントが合ったときの中心を 1 とする */
export function spotTable(focus: number): Float32Array {
  return Float32Array.from({ length: SPOT_N }, (_, i) => {
    const r = i * SPOT_STEP;
    let re = 0,
      im = 0;
    for (const m of MODES) {
      const p = m.x * r + blur(m, focus);
      re += m.a * Math.cos(p);
      im += m.a * Math.sin(p);
    }
    /* 向きの刻みが粗いので、離れた所には偽の輪が出る。そこは消す */
    return ((re * re + im * im) / PEAK) * clamp((4.6 - r) / 1.2, 0, 1);
  });
}

/** 計算に入れるピットの範囲（光の中心から前後）と、その刻み */
const REACH = 1.9,
  DX = 0.095,
  NX = Math.round((2 * REACH) / DX),
  NY = 10;
/** 向きごとの波 */
interface Wave {
  re: Float64Array;
  im: Float64Array;
}
const wave = (n: number): Wave => ({ re: new Float64Array(n), im: new Float64Array(n) });
/** ディスクに届く波の、向きごとの値 */
function incident(focus: number): Wave {
  const w = wave(M);
  MODES.forEach((m, p) => {
    const b = blur(m, focus);
    w.re[p] = m.a * Math.cos(b);
    w.im[p] = m.a * Math.sin(b);
  });
  return w;
}
/** 中心の高さが y0 のトラックで、左の端から x までがピットのときに返る波。x の刻みごとに並べる */
function swept(light: Wave, y0: number): Wave {
  const out = wave((NX + 1) * M),
    dy = PIT_WIDTH / NY,
    area = (DX * dy) / AREA,
    c = new Float64Array(M),
    s = new Float64Array(M);
  for (let i = 0; i < NX; i++) {
    const x = -REACH + (i + 0.5) * DX,
      from = i * M,
      to = from + M;
    out.re.copyWithin(to, from, to);
    out.im.copyWithin(to, from, to);
    for (let j = 0; j < NY; j++) {
      const y = y0 - PIT_WIDTH / 2 + (j + 0.5) * dy;
      let re = 0,
        im = 0;
      for (let p = 0; p < M; p++) {
        const q = MODES[p].x * x + MODES[p].y * y;
        c[p] = Math.cos(q);
        s[p] = Math.sin(q);
        re += light.re[p] * c[p] - light.im[p] * s[p];
        im += light.re[p] * s[p] + light.im[p] * c[p];
      }
      for (let p = 0; p < M; p++) {
        out.re[to + p] += (re * c[p] + im * s[p]) * area;
        out.im[to + p] += (im * c[p] - re * s[p]) * area;
      }
    }
  }
  return out;
}

/** 読むトラックに沿った、戻る光の強さ。ピットのない所を 1 とする */
export function returned({ depth, focus, off }: Optics): Float32Array {
  const light = incident(focus),
    /* ピットの上で返る光は、往復する分だけ位相が進む */
    phase = (4 * Math.PI * INDEX * depth) / LAMBDA,
    cr = Math.cos(phase) - 1,
    ci = Math.sin(phase),
    table = TRACKS.map((_, t) => swept(light, (t - 1) * TRACK - off)),
    sum = wave(M),
    first = TRACKS.map(() => 0);
  /** ピットの端が光の中心から x の所にあるときの波を足す */
  const add = (t: Wave, x: number, sign: number): void => {
    const u = clamp((x + REACH) / DX, 0, NX),
      i = Math.min(NX - 1, Math.floor(u)),
      f = u - i;
    for (let p = 0, a = i * M, b = a + M; p < M; p++, a++, b++) {
      sum.re[p] += sign * (t.re[a] + (t.re[b] - t.re[a]) * f);
      sum.im[p] += sign * (t.im[a] + (t.im[b] - t.im[a]) * f);
    }
  };
  return Float32Array.from({ length: SAMPLES }, (_, s) => {
    const x = ((s + 0.5) / SUB) * BIT;
    sum.re.fill(0);
    sum.im.fill(0);
    TRACKS.forEach(({ pits }, t) => {
      while (first[t] < pits.length && pits[first[t]][1] * BIT < x - REACH) first[t]++;
      for (let i = first[t]; i < pits.length && pits[i][0] * BIT < x + REACH; i++) {
        add(table[t], pits[i][1] * BIT - x, 1);
        add(table[t], pits[i][0] * BIT - x, -1);
      }
    });
    let e = 0;
    for (let p = 0; p < M; p++) {
      const re = light.re[p] + cr * sum.re[p] - ci * sum.im[p],
        im = light.im[p] + cr * sum.im[p] + ci * sum.re[p];
      e += re * re + im * im;
    }
    return e;
  });
}
