import { gbDot, mod, P, pl, r1, TAU } from '../draw';

export const loop = 6;

/* ADPCM: 静かな所と大きい音が繰り返す波を、予測と適応のある 7 段階の ADPCM で追う。左は今のサンプルを拡大した段階
   （中央が予測値、青が実際の値、黄が選んだ段階）、右上は波、右下は段階の間隔。
   16 段階は線が重なるので 7 段階に減らし、間隔が線の太さに近づいたら線を消して塗りだけにする（ページの拡大の図と同じ） */
const N = 72,
  X0 = 47,
  XC = 80,
  X1 = 116,
  DX = 69 / N;
const S = (() => {
  const x = Array.from({ length: N }, (_, n) => {
      const e = n < 26 ? 0.1 : n < 32 ? 0.1 + (0.9 * (n - 26)) / 6 : 0.1 + 0.9 * Math.exp(-(((n - 32) / 24) ** 2));
      return e * Math.sin((TAU * n) / 12);
    }),
    p = new Array<number>(N),
    q = new Array<number>(N),
    g = new Array<number>(N);
  let last = 0,
    gap = 0.05;
  for (let i = 0; i < 4 * N; i++) {
    const n = i % N;
    p[n] = last;
    g[n] = gap;
    q[n] = Math.max(-3, Math.min(3, Math.round((x[n] - last) / gap)));
    last = 0.98 * (last + q[n] * gap);
    gap = Math.max(0.055, Math.min(0.24, gap * [0.86, 0.9, 1.25, 1.7][Math.abs(q[n])]));
  }
  return { x, p, q, g };
})();
export function art(t: number): string {
  const u = mod((N * t) / loop + 41, N),
    k = Math.floor(u),
    f = u - k,
    lerp = (a: number[], i: number, r: number): number => a[mod(i, N)] * (1 - r) + a[mod(i + 1, N)] * r,
    /* 段階は 1 サンプルごとに素早く動かす */
    e = Math.min(1, f / 0.4),
    G = 27 * lerp(S.g, k - 1, e),
    yb = Math.max(
      -20,
      Math.min(
        20,
        90 *
          0.3 *
          lerp(
            S.x.map((v, i) => v - S.p[i]),
            k - 1,
            e,
          ),
      ),
    ),
    q = S.q[mod(e < 0.5 ? k - 1 : k, N)];
  const lines = r1(Math.max(0, Math.min(1, (G - 2.4) / 1.2)));
  let rung = '';
  for (let m = -3; m <= 3; m++) if (m !== q) rung += `M8 ${r1(24 - m * G)}H36`;
  const wave: [number, number][] = [],
    gap: [number, number][] = [];
  for (let i = 0; i <= 92; i++) {
    const x = X0 + ((X1 - X0) * i) / 92,
      n = u + (x - XC) / DX,
      j = Math.floor(n);
    wave.push([x, 14 - 10.5 * lerp(S.x, j, n - j)]);
    gap.push([x, 44 - 66 * lerp(S.g, j, n - j)]);
  }
  const cy = 14 - 10.5 * lerp(S.x, k, f);
  return (
    P('fa', `M8 ${r1(24 - 3 * G)}H36V${r1(24 + 3 * G)}H8Z`, ' opacity=".25"') +
    (lines ? P('c', rung, ` opacity="${lines}"`) : '') +
    P('a w', `M5 ${r1(24 - q * G)}H39`) +
    gbDot('hd', 22, 24 - yb, 3.8) +
    gbDot('fb', 22, 24 - yb, 2.7) +
    P('fa', `${pl(gap)}V44H${X0}Z`, ' opacity=".3"') +
    P('c t', `M${XC} 3V44`) +
    P('b', pl(wave)) +
    P('a', pl(gap)) +
    P('c', `M${X0} 44H${X1}`) +
    gbDot('hd', XC, cy, 3.4) +
    gbDot('fb', XC, cy, 2.4)
  );
}
