/**
 * 橋の場所の地図に使う陸地の輪郭を作り、land.ts に書く。リポジトリの一番上で次を実行する。
 *   bun src/tools/movable-bridge/bake/land.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { AREAS, type Area } from '../map';

const rings: number[][] = JSON.parse(readFileSync('public/solar-eclipse/land50.json', 'utf8'));
const PAD = 1.5;
/** 図の座標（幅 1000）の整数にそろえ、同じ点の続きを除く */
function path(a: Area): string {
  const k = 1000 / (a.lon[1] - a.lon[0]),
    ky = k / Math.cos((((a.lat[0] + a.lat[1]) / 2) * Math.PI) / 180);
  let out = '';
  for (const r of rings) {
    const pts: [number, number][] = [];
    let hit = false;
    for (let i = 0; i < r.length; i += 2) {
      const lon = r[i] / 100,
        lat = r[i + 1] / 100;
      if (lon > a.lon[0] && lon < a.lon[1] && lat > a.lat[0] && lat < a.lat[1]) hit = true;
      const c = (v: number, lo: number, hi: number): number => Math.min(hi + PAD, Math.max(lo - PAD, v)),
        p: [number, number] = [
          Math.round((c(lon, ...a.lon) - a.lon[0]) * k),
          Math.round((a.lat[1] - c(lat, ...a.lat)) * ky),
        ],
        q = pts[pts.length - 1];
      if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) >= 3) pts.push(p);
    }
    if (!hit || pts.length < 4) continue;
    let [x, y] = pts[0];
    out += `M${x} ${y}l`;
    out += pts
      .slice(1)
      .map(([u, v]) => {
        const s = `${u - x} ${v - y}`;
        [x, y] = [u, v];
        return s;
      })
      .join(' ');
    out += 'z';
  }
  return out;
}
const body = AREAS.map((a) => `  ${a.id}:\n    '${path(a)}',`).join('\n');
writeFileSync(
  'src/tools/movable-bridge/land.ts',
  `/** 陸地の輪郭（Natural Earth 1:50m、パブリックドメイン）。bake/land.ts が作る */\nexport const LAND = {\n${body}\n} as const;\n`,
);
