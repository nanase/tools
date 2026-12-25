/** 部屋の明るさと赤外線の道すじの、描く前の計算。影の地図の行列・奥まりの暗さ・光の届く距離・道すじの線 */
import { clamp } from '@lib/num/clamp';
import { aim, cast, EYE, type Pose, type Reach, ROOM, type Solid, solids, tip } from './room';
import { MAP, SPREAD } from './shaders';
import type { Shade } from './shell';
import { add, cross, dot, mul, type P3, side, sub, unit } from './vec';

/** 太陽の向き */
export const SUN: P3 = unit([1.65, 1.02, 1.5]);

/** 影の地図の行列。昼は太陽、夜は天井の照明から見る */
export function shadowMatrix(day: boolean): Float32Array {
  const m = new Float32Array(16);
  const row = (i: number, q: P3, o: P3, k: number, off = 0): void => {
    for (let j = 0; j < 3; j++) m[j * 4 + i] = q[j] * k;
    m[12 + i] = -dot(q, o) * k + off;
  };
  if (day) {
    const f = mul(SUN, -1);
    const r = side(f);
    const c: P3 = [2.8, 0.7, 2.2];
    row(0, r, c, 1 / 3.3);
    row(1, cross(r, f), c, 1 / 2.4);
    row(2, f, c, 1 / 4.5);
    m[15] = 1;
    return m;
  }
  /* 真下を見る */
  const [near, far] = [0.3, 2.6];
  const k = 1 / Math.tan((63 * Math.PI) / 180);
  const o: P3 = [2.7, 2.42, 2.6];
  const down: P3 = [0, -1, 0];
  row(0, [1, 0, 0], o, k);
  row(1, [0, 0, -1], o, k);
  row(2, down, o, (far + near) / (far - near), (-2 * far * near) / (far - near));
  row(3, down, o, 1);
  return m;
}

/** 面の点の明るさ。まわりの 28 の向きで、近くに物があるほど暗くする。動かない家具だけを数える */
export function shadeOf(): Shade {
  const list = solids(null);
  const memo = new Map<string, number>();
  const dirs = Array.from({ length: 28 }, (_, i): P3 => {
    const u = (i + 0.5) / 28;
    const a = i * 2.399963;
    return [Math.sqrt(u) * Math.cos(a), Math.sqrt(u) * Math.sin(a), Math.sqrt(1 - u)];
  });
  return (p, n) => {
    const key = `${p.map((v) => Math.round(v * 14)).join()},${n}`;
    const old = memo.get(key);
    if (old !== undefined) return old;
    const t = side(n);
    const b = cross(n, t);
    const o = add(p.map((v, i) => clamp(v, 0.01, ROOM[i] - 0.01)) as P3, n, 0.01);
    let s = 0;
    for (const d of dirs) s += Math.min(1, cast(list, o, add(add(mul(t, d[0]), b, d[1]), n, d[2])).t / 0.75);
    const v = 0.3 + 0.75 * (s / dirs.length);
    memo.set(key, v);
    return v;
  };
}

/** 光の出る所と、その軸の向き。照り返しは初めに当たった面から出る */
export const sourceOf = (pose: Pose, r: Reach, scattered: boolean): { o: P3; a: P3 } =>
  scattered ? { o: add(r.spot, r.spotN, 0.012), a: r.spotN } : { o: tip(pose), a: aim(pose) };

/** 向きごとの、初めに当たるまでの距離を out に入れる。向きは立体射影で平面に写す */
export function reachMap(list: readonly Solid[], { o, a }: { o: P3; a: P3 }, spread: 0 | 1, out: Float32Array): void {
  const t = side(a);
  const b = cross(a, t);
  const at = (i: number): number => (((i + 0.5) / MAP) * 2 - 1) * SPREAD[spread];
  for (let j = 0; j < MAP; j++)
    for (let i = 0; i < MAP; i++) {
      const [x, y] = [at(i), at(j)];
      const q = x * x + y * y;
      const k = 2 / (1 + q);
      const z = (1 - q) / (1 + q);
      out[j * MAP + i] = z < 0.01 ? 0 : cast(list, o, add(add(mul(t, x * k), b, y * k), a, z)).t;
    }
}

/** 道すじの 1 頂点の数 */
export const RAY_FLOATS = 11;
/** まっすぐ届く線の太さ。正面の光線と重なったときに隠れる細さにする */
const THIN = 0.66;
/**
 * 道すじの三角形。リモコンの正面へ伸びる光線と、受光部へまっすぐ届く線、初めに当たった面から受光部へ届く線。
 * w は光の出る所、k は正面の光線の明るさ
 */
export function rayPath(pose: Pose, r: Reach, w: number, k: number): number[] {
  const out: number[] = [];
  const line = (a: P3, b: P3, before: number, g0: number, g1: number, wide = 1): void => {
    const L = Math.hypot(...sub(b, a));
    const u = unit(sub(b, a));
    const N = 24;
    const v = (i: number, e: number): number[] => {
      const p = add(a, u, (L * i) / N);
      return [...p, ...add(p, u, 0.05), before + (L * i) / N, e, w, (g0 + ((g1 - g0) * i) / N) * k, wide];
    };
    for (let i = 0; i < N; i++)
      out.push(...v(i, -1), ...v(i, 1), ...v(i + 1, 1), ...v(i, -1), ...v(i + 1, 1), ...v(i + 1, -1));
  };
  const o = tip(pose);
  line(o, r.spot, 0, 1, 0.8);
  if (r.straight > 0) line(o, EYE, 0, r.straight, 0.9 * r.straight, THIN);
  if (r.via > 0) line(r.spot, EYE, r.spotD, 0.55 * r.via, 0.42 * r.via);
  return out;
}
