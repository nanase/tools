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

const isLongNumbers = (v: unknown): v is ArrayLike<number> =>
  (Array.isArray(v) && v.length > 24 && v.every((x) => typeof x === 'number')) ||
  ((v instanceof Float64Array || v instanceof Float32Array) && v.length > 24);

const sig = (x: number, digits: number): number => (Number.isFinite(x) ? Number(x.toPrecision(digits)) : x);

/**
 * 長い数の列を、最小・最大・RMS と、等分した区間ごとの RMS だけにして返す。
 * support.ts の要約は丸めた全要素のハッシュを含むため、環境で 1 ビット違う列では毎回食い違う。ここでは桁を粗くして、そのハッシュを避ける
 */
export function coarse<T>(v: T, blocks = 16): T {
  if (isLongNumbers(v)) {
    const n = v.length;
    let mn = Infinity,
      mx = -Infinity,
      s2 = 0;
    for (let i = 0; i < n; i++) {
      const x = v[i];
      if (x < mn) mn = x;
      if (x > mx) mx = x;
      s2 += x * x;
    }
    const rms = Math.sqrt(s2 / n);
    const floor = rms * 1e-6;
    const out: number[] = [];
    for (let b = 0; b < blocks; b++) {
      const a = Math.floor((n * b) / blocks),
        z = Math.floor((n * (b + 1)) / blocks);
      let t = 0;
      for (let i = a; i < z; i++) t += v[i] * v[i];
      const r = Math.sqrt(t / Math.max(1, z - a));
      out.push(r <= floor ? 0 : sig(r, 4));
    }
    return { n, min: sig(mn, 6), max: sig(mx, 6), rms: sig(rms, 6), blocks: out } as T;
  }
  if (
    v === null ||
    typeof v !== 'object' ||
    ArrayBuffer.isView(v) ||
    v instanceof Map ||
    v instanceof Set ||
    v instanceof Date
  )
    return v;
  if (Array.isArray(v)) return v.map((x) => coarse(x, blocks)) as T;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, coarse(x, blocks)])) as T;
}

/** 場面の戻り値に coarse を掛ける。環境で最後の桁が変わる長い列を持つ場面だけに使う */
export function coarsened(scenes: Record<string, () => unknown>, names: readonly string[]): void {
  for (const n of names) {
    const f = scenes[n];
    if (!f) throw new Error(`場面がありません: ${n}`);
    scenes[n] = () => coarse(f());
  }
}
