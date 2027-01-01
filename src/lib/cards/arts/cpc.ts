/** コンデンサ: 整流した電圧（青）の山の間を、コンデンサの電圧（黄）がつなぐ。右に図記号 */
import { fx, gbDot, mod, P, TAU } from '../draw';

export const loop = 2.4;
/** 波の周期の長さ・基準の横位置・波の上の端・0 V の高さ */
const LEN = 32,
  X = 52,
  TOP = 8,
  BASE = 42;
export function art(t: number): string {
  const ph = (x: number): number => (x - X) / LEN + t / loop + 0.62,
    wave = (x: number): number => Math.max(0, Math.sin(TAU * ph(x))),
    /* 山を過ぎると、次の山と交わるまでゆっくり下がる */
    flat = (x: number): number => Math.max(wave(x), Math.exp(-0.62 * mod(ph(x) - 0.25, 1))),
    y = (v: number): number => BASE - (BASE - TOP) * v,
    line = fx((x) => y(flat(x)), 3, 88, 120),
    dot = (f: string, v: number): string => gbDot('hd', X, y(v), 4) + gbDot(f, X, y(v), 2.9);
  return (
    P('c t', `M3 ${BASE}H88`) +
    P('c', 'M104 5V20M104 28V43') +
    P('a w', 'M94 20H114') +
    P('b w', 'M94 28H114') +
    P('fa', `${line}V${BASE}H3Z`, ' opacity=".18"') +
    P(
      'b',
      fx((x) => y(wave(x)), 3, 88, 120),
    ) +
    P('hl', line) +
    P('a', line) +
    P('c t d', `M${X} 3V${BASE}`) +
    dot('fb', wave(X)) +
    dot('fa', flat(X))
  );
}
