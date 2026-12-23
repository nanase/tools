/** LED: 左に光る LED、右にそのチップの中。電子（青）が正孔（橙の輪）へ落ちて光の粒（黄）になる */
import { ease, gbDot, mod, P, r1 } from '../draw';

/** 光の粒が 1 つ出るまでの秒数 */
const ONE = 1.2;
export const loop = 2 * ONE;
const BODY = 'M10 32V15A10 10 0 0 1 30 15V32Z';
/** 光の粒の飛ぶ向き [°]。交互に使う */
const DIR = [-32, -148];

/** 尾を引く光の粒。(x, y) が先頭、a が進む向き [rad]、l が尾の長さ、r が粒の半径 */
function grain(x: number, y: number, a: number, l: number, r: number): string {
  const c = Math.cos(a),
    s = Math.sin(a);
  return `<g opacity=".28">${gbDot('fa', x, y, r1(r * 1.9))}</g><g opacity=".55">${P(
    'fa',
    `M${r1(x - l * c)} ${r1(y - l * s)}L${r1(x - r * s)} ${r1(y + r * c)}L${r1(x + r * s)} ${r1(y - r * c)}Z`,
  )}</g>${gbDot('fa', x, y, r)}`;
}

export function art(t: number): string {
  const c = mod(t + 0.75 * ONE, loop) / ONE,
    n = Math.floor(c),
    u = c - n;
  let s =
    P('c', 'M14 36V47M24 36V43') +
    P('hd', BODY) +
    `<g opacity=".32">${P('fa', BODY)}</g>` +
    P('c', BODY) +
    P('fs', 'M6.500 31.500H30V36H6.500Z') +
    P('c', 'M24 31V24M14 31V21.500') +
    P('a t', 'M14 21.500Q15 11.500 22 17') +
    P('fs', 'M17.500 18.500H28L25.500 23.500H20Z') +
    gbDot('fa', 22.7, 17.5, 2.4) +
    P('c t', 'M26 16L46 4M26.500 21L46 44') +
    P('fs', 'M46 3H117V45H46Z') +
    P('b w', 'M47 14.500H116') +
    P('kr w', 'M47 33.500H116');
  /* 電子と正孔が、左右から中央へ 1 つずつ進む */
  for (let i = 0; i < 2; i++) {
    const d = 14 * (i + 1 - ease((u - 0.6) / 0.4));
    s += `<g opacity="${r1(Math.min(1, (31 - d) / 4))}">${gbDot('fb', 82 + d, 9.6, 2.8)}<circle class="kr" cx="${r1(82 - d)}" cy="38.500" r="2.400"/></g>`;
  }
  const w = u < 0.4 ? u + 0.6 : u - 0.4,
    a = (DIR[mod(u < 0.4 ? n - 1 : n, 2)] * Math.PI) / 180,
    m = 36 * w;
  s += `<g opacity="${r1(Math.min(1, (1 - w) * 4))}">${grain(82 + m * Math.cos(a), 34 + m * Math.sin(a), a, Math.min(14, m), 2.8)}</g>`;
  /* 落ちた電子は正孔に重なり、光が離れるまでに薄れて消える */
  if (u < 0.95) {
    const h = 9.6 + 28.9 * Math.min(1, u / 0.4) ** 2;
    s += `<g opacity="${r1(Math.min(1, (0.95 - u) / 0.15))}"><circle class="kr" cx="82" cy="38.500" r="3"/>${u < 0.35 ? gbDot('hd', 82, h, 3.8) : ''}${gbDot('fb', 82, h, u < 0.4 ? 2.8 : 2)}</g>`;
  }
  return s;
}
