import { ease, mod, P, r1 } from '../draw';

export const loop = 5;

/** ノードの位置と親。0 が根、6 が後から入るノード */
const N: [number, number, number][] = [
  [67, 9.4, -1],
  [43, 18.6, 0],
  [92, 18.6, 0],
  [27, 28.8, 1],
  [59, 28.8, 1],
  [109, 28.8, 2],
  [11, 38.6, 3],
];
const R = 6.2;
/** 塗り替えの前と後で赤いノード */
const RED0 = [3, 4, 5, 6],
  RED1 = [1, 5, 6];

/* 赤黒木: 赤いノード 6 が入ると親 3 も赤で、赤が続く（橙の輪と注意のマーク）。おじ 4 も赤なので、親とおじを黒、
   祖父 1 を赤に塗り替える。どの道を通っても黒の数は 2 つのまま。止まっている絵は塗り替えた直後で、変えた 3 つを黄の輪で囲む */
export function art(t: number): string {
  const u = mod(t, loop),
    /* 1.8 秒までに新しいノードを外して元の色へ戻し、2.5 秒に入れ、4.2 秒に塗り替える */
    after = u < 1.8 || u >= 4.2,
    ring = u < 1.1 || u >= 4.2,
    o = u < 1.4 ? 1 : u < 1.8 ? 1 - (u - 1.4) / 0.4 : u < 2.5 ? 0 : Math.min(1, (u - 2.5) / 0.3),
    drop = u > 2.4 && u < 3.1 ? 1 - ease((u - 2.5) / 0.55) : 0,
    red = after ? RED1 : RED0,
    clash = u > 3.05 && u < 4.2;
  let line = '',
    s = '';
  for (let i = 1; i < 6; i++) line += `M${N[N[i][2]][0]} ${N[N[i][2]][1]}L${N[i][0]} ${N[i][1]}`;
  s += P('c w', line);
  if (o > 0 && !drop) s += P(clash ? 'kr w' : 'c w', 'M27 28.8L11 38.6', clash ? '' : ` opacity="${r1(o)}"`);
  N.forEach(([x, y], i) => {
    const c = `cx="${x}" cy="${r1(i === 6 ? y - 26 * drop : y)}"`,
      b = `<circle class="hd" ${c} r="${R}"/><circle class="${red.includes(i) ? 'fr' : 'fc'}" ${c} r="${R}"/>`;
    s += i === 6 ? `<g opacity="${r1(o)}">${b}</g>` : b;
    if (ring && (i === 1 || i === 3 || i === 4)) s += `<circle class="a" ${c} r="${R + 1.3}"/>`;
    if (clash && (i === 3 || i === 6)) s += `<circle class="kr" ${c} r="${R + 1.3}"/>`;
  });
  /* 注意のマーク */
  if (clash) s += P('ka', 'M12 10.5L20.5 25H3.5Z') + P('hd', 'M11 14.8h2v5.2h-2ZM11 21.4h2v2h-2Z');
  return s;
}
