import { ease, mod, P, r1 } from '../draw';

export const loop = 6;
/* クイックソートの分割。橙のピボットの高さ（破線）より低いバーを左へ、高いバーを右へ集める。
   動かすと、左右それぞれを並べ、また元のばらばらに戻って分け直す */
const MIX = [11, 3, 14, 6, 1, 9, 13, 5, 0, 12, 4, 10, 2, 15, 7, 8],
  PV = 8,
  PART = [3, 6, 1, 5, 0, 4, 2, 7, 8, 11, 14, 9, 13, 12, 10, 15],
  HALF = [1, 0, 2, 3, 6, 5, 4, 7, 8, 9, 10, 11, 14, 13, 12, 15],
  SORT = [...PART].sort((a, b) => a - b),
  /** [その並びで止まり始める時刻, 並び]。前の並びから MOVE 秒で移る */
  KEY: [number, number[]][] = [
    [0, PART],
    [1.4, HALF],
    [2.6, SORT],
    [4, MIX],
    [5.6, PART],
  ];
const MOVE = 0.6;
const H = (v: number): number => 4 + v * 2.55;
export function art(t: number): string {
  const T = mod(t, loop);
  let n = 0;
  while (n + 1 < KEY.length && T >= KEY[n + 1][0] - MOVE) n++;
  const to = KEY[n][1],
    from = KEY[Math.max(0, n - 1)][1],
    u = n ? ease((T - KEY[n][0] + MOVE) / MOVE) : 1;
  const lay: Record<string, string> = { fb: '', fc: '', ka: '' };
  for (let v = 0; v < 16; v++) {
    const a = from.indexOf(v),
      b = to.indexOf(v),
      x = 4.4 + (a + (b - a) * u) * 7;
    lay[v === PV ? 'ka' : v < PV ? 'fb' : 'fc'] += `M${r1(x)} ${r1(46 - H(v))}h5.600v${r1(H(v))}h-5.600Z`;
  }
  /* 基準の高さの破線は、ばらばらに戻り終えてから、分け終えて左右を並べ始めるまで引く */
  const y = r1(46 - H(PV));
  return (
    P('fb', lay.fb) +
    P('fa', lay.fc, ' opacity=".75"') +
    P('ka', lay.ka) +
    (n === 0 || T >= KEY[3][0] ? P('kr d', `M4 ${y}H116`, ' style="opacity:1"') : '')
  );
}
