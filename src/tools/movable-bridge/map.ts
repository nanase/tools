/** 橋の場所の地図。ヨーロッパと日本の 2 枚に分ける */
import { INFOS, type Info } from './catalog';

export interface Area {
  id: 'europe' | 'japan';
  name: string;
  lon: readonly [number, number];
  lat: readonly [number, number];
}
export const AREAS: readonly Area[] = [
  { id: 'europe', name: 'ヨーロッパ', lon: [-12, 27], lat: [36, 58.5] },
  { id: 'japan', name: '日本', lon: [128.6, 141.4], lat: [30.6, 41.2] },
];
/** 幅を 1 としたときの高さ。中央の緯度で、縦と横の縮尺をそろえる */
export const tall = (a: Area): number =>
  (a.lat[1] - a.lat[0]) / Math.cos((((a.lat[0] + a.lat[1]) / 2) * Math.PI) / 180) / (a.lon[1] - a.lon[0]);

export interface Pin {
  b: Info;
  /** 本当の場所と、重ならないようにずらしたボタンの場所（幅を 1 とする） */
  at: readonly [number, number];
  put: [number, number];
}
/** ボタンどうしを gap 以上離す（幅を 1 とする） */
export function pins(a: Area, gap: number): Pin[] {
  const h = tall(a),
    list: Pin[] = INFOS.filter((b) => b.lon > a.lon[0] && b.lon < a.lon[1] && b.lat > a.lat[0] && b.lat < a.lat[1]).map(
      (b) => {
        const at = [
          (b.lon - a.lon[0]) / (a.lon[1] - a.lon[0]),
          ((a.lat[1] - b.lat) / (a.lat[1] - a.lat[0])) * h,
        ] as const;
        return { b, at, put: [at[0], at[1]] };
      },
    );
  for (let n = 0; n < 400; n++)
    for (const [i, p] of list.entries())
      for (const q of list.slice(i + 1)) {
        const dx = q.put[0] - p.put[0] || 1e-4,
          dy = q.put[1] - p.put[1],
          d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        const k = (gap - d) / d / 4;
        p.put[0] -= dx * k;
        p.put[1] -= dy * k;
        q.put[0] += dx * k;
        q.put[1] += dy * k;
      }
  return list;
}
