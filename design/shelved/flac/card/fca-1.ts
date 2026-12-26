import { gbDot, mod, P, pl, r1 } from '../draw';

export const loop = 7;

/* FLAC: 上は波の標本と、直前の 2 個を結ぶ直線の先にある予測（白抜きの丸）。下は標本ごとに書くビットの数で、
   済んだ列は WAV の 16 ビット（灰）から FLAC の短い列（黄）になる。前半で進み、後半で元の長さへ戻る */
const N = 14,
  X = (i: number): number => 8 + i * 8,
  S = Array.from({ length: N + 1 }, (_, i) => 9 * Math.sin(i * 0.62 + 0.4) + 2.5 * Math.sin(i * 1.31)),
  Y = (v: number): number => 13 - v * 0.95,
  Q = S.map((_, i) => (i < 2 ? 0 : 2 * S[i - 1] - S[i - 2])),
  LEN = S.map((v, i) => (i < 2 ? 16 : 2.5 + 1.5 * Math.log2(1 + 2 * Math.abs(v - Q[i])))),
  BASE = 46,
  U = 1.05;
export function art(t: number): string {
  const u = mod(t / loop + 0.27, 1),
    h = 2 + 12.4 * (u < 0.5 ? u * 2 : 2 - 2 * u),
    k = Math.min(N - 1, Math.floor(h)),
    f = h - k;
  let raw = '',
    out = '';
  for (let i = 0; i < N; i++) {
    const done = i < k ? 1 : i === k ? f : 0,
      l = 16 + (LEN[i] - 16) * done,
      d = `M${r1(X(i) - 2.7)} ${BASE}v${r1(-l * U)}h5.4V${BASE}Z`;
    if (done > 0.02 && i > 1) out += d;
    else raw += d;
  }
  const w = S.slice(0, N).map((v, i): [number, number] => [X(i), Y(v)]),
    a = Math.max(2, k),
    e = Math.min(1, f * 1.6),
    qy = Math.max(2.5, Math.min(24, Y(Q[a])));
  return (
    P('fc', raw, ' opacity=".45"') +
    P('fa', out) +
    P('c t', `M4 ${BASE}H116`) +
    P('b', pl(w)) +
    w.map(([x, y]) => gbDot('fb', x, y, 1.5)).join('') +
    P('c d', `M${r1(X(a - 2))} ${r1(Y(S[a - 2]))}L${r1(X(a - 2) + 16 * e)} ${r1(Y(S[a - 2]) + (Y(2 * S[a - 1] - S[a - 2]) - Y(S[a - 2])) * e)}`) +
    P('a w', `M${X(a)} ${r1(qy)}V${r1(Y(S[a]))}`) +
    gbDot('hd', X(a), qy, 3) +
    `<circle class="c" cx="${X(a)}" cy="${r1(qy)}" r="2.4"/>` +
    gbDot('fb', X(a), Y(S[a]), 2.2)
  );
}
