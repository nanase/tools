/**
 * 計算の固定の駆動部で使う補助。support.ts の `show` が丸めきれない、理論上 0 の誤差（sin π の 1e-16 など）を、固定する前に 0 へ寄せる。
 * 式の順序を変えただけで変わる値を、意味のない差分にしないために使う
 */

/** 数・配列・オブジェクトの中の、絶対値が floor 未満の数を 0 にして返す。floor は 1e-12 が既定 */
export function clean<T>(v: T, floor = 1e-12): T {
  if (typeof v === 'number') return (Math.abs(v) < floor ? 0 : v) as T;
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => clean(x, floor)) as T;
  if (v instanceof Float64Array) return Float64Array.from(v, (x) => (Math.abs(x) < floor ? 0 : x)) as T;
  if (v instanceof Float32Array) return Float32Array.from(v, (x) => (Math.abs(x) < floor ? 0 : x)) as T;
  if (ArrayBuffer.isView(v) || v instanceof Map || v instanceof Set || v instanceof Date) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, floor)])) as T;
}

/** 場面の戻り値に clean を掛ける。場面の一覧の最後で、名前を挙げて呼ぶ */
export function cleaned(scenes: Record<string, () => unknown>, names: readonly string[], floor = 1e-12): void {
  for (const n of names) {
    const f = scenes[n];
    if (!f) throw new Error(`場面がありません: ${n}`);
    scenes[n] = () => clean(f(), floor);
  }
}
