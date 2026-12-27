/** 海を押したときに、受信機を置く所を近くの陸へ寄せる */
import { isLand, type LandMask } from '@lib/geo/land';
import { D2R } from '@lib/geo/projection';

/** 緯度・経度 [°] に近い陸の緯度・経度 [°]。40° まで広げても陸がなければ、押した位置のまま返す */
export function shore(m: LandMask | null, lat: number, lon: number): [number, number] {
  if (!m || isLand(m, lat * D2R, lon * D2R)) return [lat, lon];
  for (let r = 0.5; r < 40; r += 0.7)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI,
        y = Math.max(-84, Math.min(84, lat + r * Math.sin(a))),
        x = lon + (r * Math.cos(a)) / Math.max(0.2, Math.cos(lat * D2R)),
        w = ((((x + 180) % 360) + 360) % 360) - 180;
      if (isLand(m, y * D2R, w * D2R)) return [y, w];
    }
  return [lat, lon];
}
