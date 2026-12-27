import { mod, P, r1, TAU } from '../draw';

export const loop = 3;

/* チューナー: 直線のメータ（弦・音叉の形の合格の範囲を示す帯・駒の付いた針）と、その下の ♭・○・♯ のランプ。
   3 秒ごとに弾き直し、針が低めから 0 に落ち着くまで、低いと ▶、高いと ◀ が点き、合うと 3 つとも点く */
export function art(t: number): string {
  const X = (c: number): number => 60 + 0.9 * c,
    jt = (c: number): string => `M${r1(X(c) - 2)} 2L${r1(X(c) + 2)} 2L${r1(X(c))} 5Z`;
  let mn = '',
    mj = '';
  for (let c = -50; c <= 50; c += 5) {
    const x = r1(X(c));
    if (c % 10) mn += `M${x} 9V11.5`;
    else mj += `M${x} 7.5V12`;
  }
  const u = mod(t, 3),
    c = -16 * Math.exp(-u / 0.65) * Math.cos(TAU * 0.85 * u),
    ok = Math.abs(c) <= 2,
    lo = ok || c < -2,
    hi = ok || c > 2,
    x = r1(X(c));
  return (
    P('c t', mn) +
    P('c', mj) +
    P('fc', jt(-13.7) + jt(15.6)) +
    P('b', 'M57.8 8V17.5A2.2 2.2 0 0 0 62.2 17.5V8M60 19.7V23') +
    P('c', 'M13 16H107') +
    '<circle class="c" cx="11.5" cy="16" r="1.5"/><circle class="c" cx="108.5" cy="16" r="1.5"/>' +
    P('a', `M${x} 5V24`) +
    `<circle class="hd" cx="${x}" cy="16" r="3.2"/><circle class="a" cx="${x}" cy="16" r="2.2"/>` +
    P(lo ? 'ka' : 'c', 'M40 29.5L49 35L40 40.5Z') +
    (ok ? '<circle class="fb" cx="60" cy="35" r="5"/>' : '<circle class="c" cx="60" cy="35" r="5"/>') +
    P(hi ? 'ka' : 'c', 'M80 29.5L71 35L80 40.5Z')
  );
}
