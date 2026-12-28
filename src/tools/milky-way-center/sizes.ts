/** 見かけの大きさの目安として中心に重ねる天体。どれも地球から見た大きさで、実際の大きさではない */

export interface Body {
  name: string;
  /** 地球から見た見かけの直径 [″]。最も遠いときと最も近いとき */
  min: number;
  max: number;
  /** discs.webp の中の番号。car と donut は絵を図の中で描く */
  pic: number | 'car' | 'donut';
}
export const BODIES: readonly Body[] = [
  { name: '月', min: 1764, max: 2010, pic: 0 },
  { name: '金星', min: 9.7, max: 66.1, pic: 1 },
  { name: '木星', min: 30.5, max: 50.1, pic: 3 },
  { name: '火星', min: 3.5, max: 25.6, pic: 2 },
  { name: '土星', min: 14.5, max: 19.9, pic: 4 },
  { name: '天王星', min: 3.3, max: 4.1, pic: 5 },
  { name: '海王星', min: 2.2, max: 2.4, pic: 6 },
  { name: '冥王星', min: 0.06, max: 0.11, pic: 7 },
  { name: '月面の自動車（4 m）', min: 2.15e-3, max: 2.15e-3, pic: 'car' },
  { name: '月面のドーナツ（10 cm）', min: 54e-6, max: 54e-6, pic: 'donut' },
];

/** 画面の短い辺 side [px] に収まる中で、最も大きく見える天体。k は 1″ の長さ [px] */
export function pickBody(side: number, k: number): Body | null {
  let best: Body | null = null;
  for (const b of BODIES) {
    const d = b.max * k;
    /* 月は、全体を映したときにも小さな点で出す。空の全体に対する大きさが分かる */
    if (d >= side * 0.86 || d <= (b.name === '月' ? 0 : Math.max(12, side * 0.024))) continue;
    if (!best || b.max > best.max) best = b;
  }
  return best;
}
