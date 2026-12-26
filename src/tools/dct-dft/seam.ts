/**
 * 写真の端の段差から出た波を見分ける。
 * 写真を「反対側の端とつながる絵」と「段差をならす滑らかな絵」に分ける Moisan（2011）の方法を使い、
 * 後ろの絵が占める割合を波ごとに求める
 */

/** 上下の端と左右の端の差を、端の画素に置いた絵を out へ足す */
export function boundary(n: number, a: Float32Array, out: Float32Array): void {
  const last = n - 1;
  for (let i = 0; i < n; i++) {
    const v = a[last * n + i] - a[i],
      h = a[i * n + last] - a[i * n];
    out[i] += v;
    out[last * n + i] -= v;
    out[i * n] += h;
    out[i * n + last] -= h;
  }
}

/** 2 × cos(2πk / n) の表 */
export const cosines = (n: number): Float64Array =>
  Float64Array.from({ length: n }, (_, k) => 2 * Math.cos((2 * Math.PI * k) / n));

/** この大きさより弱い段差の分は、赤くしない */
const FAINT = 0.3;

/**
 * 1 つの波のうち、段差から出た割合（0〜1）。(xr, xi) は写真の変換、(vr, vi) は boundary の絵の変換、
 * d は cosines の横と縦の和から 4 を引いたもの（平均の明るさの波では 0 になるので、呼ばない）
 */
export function share(xr: number, xi: number, vr: number, vi: number, d: number): number {
  const sr = vr / d,
    si = vi / d,
    s = Math.hypot(sr, si);
  return s < FAINT ? 0 : s / (s + Math.hypot(xr - sr, xi - si));
}

/**
 * 反対側の端と段差なくつながる絵か。上下と左右のどちらも、端どうしの差が、中で隣り合う画素の差と同じくらいなら、つながるとみなす。
 * 隣り合う画素がほぼ同じ絵でも決まるように、明るさ 2 段分のゆとりを足す
 */
export function isJoined(n: number, a: Float32Array): boolean {
  const last = n - 1;
  let up = 0,
    side = 0,
    inner = 0;
  for (let i = 0; i < n; i++) {
    up += (a[last * n + i] - a[i]) ** 2;
    side += (a[i * n + last] - a[i * n]) ** 2;
    for (let j = 0; j < last; j += 8)
      inner += (a[(j + 1) * n + i] - a[j * n + i]) ** 2 + (a[i * n + j + 1] - a[i * n + j]) ** 2;
  }
  const near = Math.sqrt(inner / (2 * n * Math.ceil(last / 8)));
  return Math.sqrt(Math.max(up, side) / n) <= 1.4 * near + 2;
}
