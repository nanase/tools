import { mod, P, r1 } from '../draw';

export const loop = 4;

const BODY =
  'M22 6H33Q36 6 38 8Q40 10 43 10H77Q80 10 82 8Q84 6 87 6H98Q107 6 107 15V33Q107 42 98 42H87Q84 42 82 40Q80 38 77 38H43Q40 38 38 40Q36 42 33 42H22Q13 42 13 33V15Q13 6 22 6Z';
/** 塗りの class・左端の x・上端・下端。青 6・灰 8・橙 ×10³・金 ±5 % で 68 kΩ */
const BANDS: [string, number, number, number][] = [
  ['fb', 24, 6, 42],
  ['fc', 45, 10, 38],
  ['ka', 60, 10, 38],
  ['fa', 90, 6, 42],
];

/* 抵抗カラーコード: 4 本帯の抵抗器を正面から見る。止まっているときは全部の帯が濃く、
   動かすと読んでいる帯だけを濃くして左から右へ進む */
export function art(t: number): string {
  const u = mod(t, loop),
    /* 0.3 s から 0.8 s ずつ 1 本を読み、3.5 s で全部の濃さに戻る */
    k = u < 0.3 || u >= 3.5 ? -1 : Math.floor((u - 0.3) / 0.8 + 1e-9);
  let s = P('c w', 'M4 24H13M107 24H116') + P('fs', BODY);
  BANDS.forEach(([c, x, y0, y1], i) => {
    s += P(c, `M${x} ${y0}h7v${y1 - y0}h-7Z`, ` style="opacity:${k < 0 || k === i ? (c === 'fc' ? 0.75 : 1) : 0.25}"`);
  });
  /* 金の帯は中央に光の筋を入れる */
  return (
    s +
    P('hd', 'M92.6 7h1.8v34h-1.8Z', ' opacity=".6"') +
    P('c', BODY) +
    (k < 0 ? '' : P('ka', `M${r1(BANDS[k][1] + 3.5)} 3.6l-2.4 -3.2h4.8Z`, ' transform="translate(0 .8)"'))
  );
}
