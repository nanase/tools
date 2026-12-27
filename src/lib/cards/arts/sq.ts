import { gbDot, mod, P, pl, r1 } from '../draw';

export const loop = 2.4;

const TC = 1.44,
  V = 15,
  NOW = 89;
const volt = (t: number): number => {
  const u = mod(t, loop);
  return u < TC ? 1 - (2 / 3) * 2 ** (-u / TC) : (2 / 3) * 2 ** (-(u - TC) / (loop - TC));
};
const Y = (v: number): number => 45 - 42 * v;

/* 555: コンデンサの電圧を右の容器の水位で見せ、これまでの電圧を左へ流す。充電中（出力 H）は黄の面。
   しきい値に触れた位置に点を打つ。縦の目盛りは下端が 0 V、上端が VCC */
export function art(t: number): string {
  const tt = t + 0.95,
    X = (s: number): number => NOW - (tt - s) * V,
    s0 = tt - (NOW - 4) / V;
  let on = '',
    base = '',
    dot = '';
  const p: [number, number][] = [];
  for (let k = Math.floor(s0 / loop); k * loop < tt; k++) {
    const a = Math.max(s0, k * loop),
      b = Math.min(tt, k * loop + TC);
    if (b > a) {
      on += `M${r1(X(a))} 5H${r1(X(b))}V38H${r1(X(a))}Z`;
      base += `M${r1(X(a))} 38H${r1(X(b))}V44H${r1(X(a))}Z`;
    }
    if (k * loop > s0) dot += gbDot('ka', X(k * loop), Y(1 / 3), 2.3);
    if (k * loop + TC > s0 && k * loop + TC < tt) dot += gbDot('ka', X(k * loop + TC), Y(2 / 3), 2.3);
  }
  /* 折り返す時刻を必ず通るよう、区間ごとに 12 等分する */
  const cut = [s0];
  for (let k = Math.floor(s0 / loop); k * loop < tt; k++)
    for (const c of [k * loop, k * loop + TC]) if (c > s0 && c < tt) cut.push(c);
  cut.push(tt);
  for (let i = 1; i < cut.length; i++)
    for (let j = i > 1 ? 1 : 0; j <= 12; j++) {
      const s = cut[i - 1] + ((cut[i] - cut[i - 1]) * j) / 12;
      p.push([X(s), Y(volt(s - 1e-6))]);
    }
  const v = volt(tt),
    y = r1(Y(v)),
    up = mod(tt, loop) < TC,
    m = r1((Y(v) + 45) / 2);
  return (
    P('fa', on, ' opacity=".22"') +
    P('fa', base) +
    P('fb', `M90 ${y}H114V42Q114 45 111 45H93Q90 45 90 42Z`) +
    P('hd', up ? `M102 ${m - 6}l5 6h-3v5h-4v-5h-3Z` : `M102 ${m + 6}l5 -6h-3v-5h-4v5h-3Z`) +
    P('c', 'M90 3V42Q90 45 93 45H111Q114 45 114 42V3') +
    P('c d', `M4 ${Y(1 / 3)}H114M4 ${Y(2 / 3)}H114`) +
    P('b', pl(p)) +
    dot
  );
}
