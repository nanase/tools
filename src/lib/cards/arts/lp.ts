/** レコード: 斜め上から見たプレーヤー。盤が回り、わずかな反りで針先が 1 周に 1 回上下する */
import { P, r1, TAU } from '../draw';

/* 盤は上から見て時計回りに、33 1/3 回転（1 周 1.8 秒）で回る */
export const loop = 3.6;
const X = 46,
  Y = 24.3,
  RX = 42,
  RY = 17.6;
const p = (a: number, r: number, dy = 0) => `${r1(X + RX * r * Math.cos(a))} ${r1(Y + dy + RY * r * Math.sin(a))}`;
const to = (a: number, r: number, s = 1) => `A${r1(RX * r)} ${r1(RY * r)} 0 0 ${s} ${p(a, r)}`;
const arc = (r: number, a: number, b: number) => `M${p(a, r)}${to(b, r)}`;
const el = (c: string, r: number) =>
  `<ellipse class="${c}" cx="${X}" cy="${Y}" rx="${r1(RX * r)}" ry="${r1(RY * r)}"/>`;
/* 溝の面の照り返し。盤が回っても動かない */
const shine = (a: number) =>
  P('fb', `M${p(a - 0.17, 0.42)}L${p(a - 0.17, 0.95)}${to(a + 0.17, 0.95)}L${p(a + 0.17, 0.42)}Z`, ' opacity=".3"');
export function art(t: number): string {
  const w = (TAU * 2 * t) / loop,
    v = w + 0.45;
  /* 盤のわずかな反りで、針先が 1 周に 1 回上下する */
  const u = r1(0.8 * Math.sin(w)),
    hy = 30.4 - u;
  let s = `${P('c', `M88 ${Y}v3.500A42 17.600 0 0 1 4 27.800v-3.500`)}${el('fs', 1)}<g opacity=".3">${el('fc', 1)}</g>`;
  s +=
    shine(-2.4) +
    shine(0.74) +
    P('c t', arc(0.82, 1.3, 3.5) + arc(0.82, 4.4, 6.5) + arc(0.62, 1.3, 3.5) + arc(0.62, 4.4, 6.5));
  s +=
    el('hd', 0.38) +
    `<g opacity=".5">${el('fa', 0.38)}</g>` +
    P('fa', `M${p(v, 0.38)}${to(v + Math.PI, 0.38)}Z`) +
    el('hd', 0.05);
  const tube = `M113 7L103 13C97 16.600 95 15 90 18.500S83 ${r1(hy - 6)} 76 ${r1(hy - 2.6)}`;
  s +=
    `<ellipse class="fc" cx="103" cy="18.500" rx="8" ry="3.600"/>` +
    P('c w', 'M103 18V13') +
    P('hl', tube) +
    P('c w', tube) +
    P('fc', 'M106.500 7.600L113.500 3.400L116 7.600L109 11.800Z');
  return (
    s +
    P('c', `M70.500 ${r1(hy)}V${r1(33.8 - u)}`) +
    P('ka', `M78 ${r1(hy - 5.6)}L66 ${r1(hy - 0.6)}L67.800 ${r1(hy + 2.8)}L79.800 ${r1(hy - 2.2)}Z`)
  );
}
