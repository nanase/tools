/** 電池: 横いっぱいの切り開いた乾電池。黄のイオンがセパレータを越えて中心へ、青の電子が集電棒を左へ進む */
import { ease, gbDot, mod, P, r1 } from '../draw';

export const loop = 4;
const IONS = 7;
const ELECTRONS = 4;
const at = (o: number, s: string): string => `<g opacity="${o}">${s}</g>`;
const BODY =
  P('hd', 'M8 6H109V42H8Z') +
  at(0.3, P('w1', 'M8 6H109V15H8ZM8 33H109V42H8Z')) +
  at(0.55, P('fc', 'M10 8H107V15H10ZM10 33H107V40H10Z')) +
  at(0.4, P('w3', 'M10 17H105V31H10Z')) +
  P(
    'c',
    'M10 6H106A3 3 0 0 1 109 9V39A3 3 0 0 1 106 42H10A3 3 0 0 1 7 39V9A3 3 0 0 1 10 6ZM109 18.500H114V29.500H109',
  ) +
  P('c d', 'M10 16H107M10 32H107') +
  P('c w', 'M7 24H82');

export function art(t: number): string {
  let s = BODY;
  for (let i = 0; i < IONS; i++) {
    const u = mod(t / loop + i * 0.373, 1),
      far = 13.5 - ease(u) * 9;
    s += at(r1(Math.min(1, u * 6, (1 - u) * 6)), gbDot('fa', 20 + i * 13, 24 + (i % 2 ? far : -far), 2.6));
  }
  for (let i = 0; i < ELECTRONS; i++) s += gbDot('fb', 82 - mod(t / loop + i / ELECTRONS + 0.1, 1) * 75, 24, 2.7);
  return s;
}
