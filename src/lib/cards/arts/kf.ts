import { hn, mod, P, r1, TAU } from '../draw';

export const loop = 6;

/* 線路を往復する台車と、距離計の観測（線路の下の青い点。新しいほど濃い）、位置の推定とその幅（黄色の楕円、横の半径は 3σ）。
   推定は位置と速度のカルマンフィルタを実際に解いたもの。1 秒に 3 回観測し、間は予測だけなので楕円が膨らむ */
const FPS = 24,
  N = loop * FPS,
  EV = 8,
  AMP = 24,
  truth = (k: number): number => 68 + AMP * Math.sin((TAU * k) / N),
  SEED = 139,
  SIG = 7;
const OBS: number[] = Array.from({ length: N / EV }, (_, i) => {
  /* 正規乱数の代わりに、一様乱数 4 つの和 */
  const g = hn(i * 4 + SEED) + hn(i * 4 + SEED + 1) + hn(i * 4 + SEED + 2) + hn(i * 4 + SEED + 3) - 2;
  return truth(i * EV) + SIG * g * 1.7;
});
/** コマごとの [推定の位置, 標準偏差]。4 周まわして落ち着いた 1 周を使う */
const EST: [number, number][] = (() => {
  const dt = 1 / FPS,
    q = 110,
    out: [number, number][] = [];
  let x = 68,
    v = 0,
    a = 50,
    b = 0,
    c = 400;
  for (let k = 0; k < 4 * N; k++) {
    x += v * dt;
    a += 2 * dt * b + dt * dt * c + (q * dt ** 3) / 3;
    b += dt * c + (q * dt ** 2) / 2;
    c += q * dt;
    if (k % EV === 0) {
      const S = a + SIG * SIG,
        k0 = a / S,
        k1 = b / S,
        e = OBS[(k / EV) % OBS.length] - x;
      x += k0 * e;
      v += k1 * e;
      c -= k1 * b;
      b *= 1 - k0;
      a *= 1 - k0;
    }
    if (k >= 3 * N) out.push([x, Math.sqrt(a)]);
  }
  return out;
})();
const T0 = 3;
export function art(t: number): string {
  const k = mod(Math.floor(t * FPS + 1e-9) + T0, N),
    x = truth(k),
    [m, sd] = EST[k],
    n = Math.floor(k / EV),
    w = (k * TAU) / N,
    /* 車輪の回転: 進んだ距離 ÷ 半径 */
    ro = (AMP * Math.sin(w)) / 3.6;
  let s = P('c', 'M3 36H117M8 29V36') + P('fs', 'M4 15H12V29H4Z') + P('b d', `M14.5 22H${r1(x - 11)}`);
  s += `<ellipse class="fa" cx="${r1(m)}" cy="21" rx="${r1(3 * sd)}" ry="14" opacity=".22"/><ellipse class="a" cx="${r1(m)}" cy="21" rx="${r1(3 * sd)}" ry="14"/>`;
  s += P('fs', `M${r1(x - 9)} 14.5H${r1(x + 9)}V28.5H${r1(x - 9)}Z`);
  for (const d of [-4.8, 4.8]) {
    const c = Math.cos(ro),
      e = Math.sin(ro);
    s +=
      `<circle class="fs" cx="${r1(x + d)}" cy="32" r="3.6"/>` +
      P('c t', `M${r1(x + d - 3.2 * c)} ${r1(32 - 3.2 * e)}L${r1(x + d + 3.2 * c)} ${r1(32 + 3.2 * e)}`);
  }
  for (let j = 4; j >= 0; j--)
    s += `<circle class="fb" cx="${r1(OBS[mod(n - j, OBS.length)])}" cy="41.5" r="2" opacity="${[1, 0.6, 0.42, 0.28, 0.16][j]}"/>`;
  return `${s + P('a', `M${r1(m)} 7V35`)}<circle class="fa" cx="${r1(m)}" cy="21" r="2.6"/>`;
}
