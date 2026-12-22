/**
 * 陸地のデータ（Natural Earth、パブリックドメイン）: 輪郭の描画と、正距円筒の陸地の網（画素ごとの判定に使う）
 *
 * 輪郭は [経度×100, 緯度×100, …] の整数の並びで持つ。±180° をまたぐ輪郭は Natural Earth の側で切ってある
 */
import { fetchJson } from '../page/data';
import { cutLine, D2R, type LatLon, type Projection } from './projection';

export type Rings = number[][];

/** 陸地の輪郭を読む（base はサイトの BASE_URL）。detail = '110' は全球の図、'50' は拡大図。ファイルは日食のページのもの */
export const loadLand = (base: string, detail: '110' | '50' = '110'): Promise<Rings> =>
  fetchJson<Rings>(`${base}solar-eclipse/land${detail}.json`);

/** データの側で切った ±180° と南極点の辺か（海岸線ではない） */
const isCut = (r: number[], a: number, b: number) =>
  (Math.abs(r[a]) === 18000 && r[a] === r[b]) || (r[a + 1] === -9000 && r[b + 1] === -9000);

/** 縁で切れる全球図の海岸線。面にはならないので、線を引くのに使う */
function coastPath(proj: Projection, rings: Rings, lon0: number): Path2D {
  const path = new Path2D();
  const stroke = (pts: LatLon[]) => {
    for (const seg of cutLine(pts, lon0))
      seg.forEach((p, k) => {
        const q = proj.fwd(p.lat, p.lon);
        if (!q) return;
        if (k) path.lineTo(q[0], q[1]);
        else path.moveTo(q[0], q[1]);
      });
  };
  for (const r of rings) {
    const at = (n: number) => ({ lat: (r[n + 1] / 100) * D2R, lon: (r[n] / 100) * D2R });
    let run = [at(0)];
    for (let n = 2; n <= r.length; n += 2) {
      // 最後に始めの点へ戻って閉じる
      const m = n % r.length;
      if (isCut(r, n - 2, m)) {
        stroke(run);
        run = [];
      }
      run.push(at(m));
    }
    stroke(run);
  }
  return path;
}

/** 輪郭を投影して Path2D にする。経度で続く地図は ±360° ずらした分も足す。縁で切れる全球図では海岸線だけ */
export function ringsPath(proj: Projection, rings: Rings): Path2D {
  if (proj.seam !== undefined) return coastPath(proj, rings, proj.seam);
  const path = new Path2D();
  const raw = proj.raw;
  const shifts = raw ? [-360, 0, 360] : [0];
  for (const sh of shifts) {
    for (const r of rings) {
      let started = false;
      for (let n = 0; n < r.length; n += 2) {
        const lon = r[n] / 100;
        const lat = r[n + 1] / 100;
        // 正距円筒は中心から ±180° の外へも描く（ずらした分と合わせて画面を埋める）
        const q = raw ? raw(lat * D2R, (lon + sh) * D2R) : proj.fwd(lat * D2R, lon * D2R);
        if (!q) {
          started = false;
          continue;
        }
        if (started) path.lineTo(q[0], q[1]);
        else {
          path.moveTo(q[0], q[1]);
          started = true;
        }
      }
      if (started) path.closePath();
    }
  }
  return path;
}

/** 陸地の網: 正距円筒（経度 −180〜180°、緯度 90〜−90°）の w × h の 0/1 */
export interface LandMask {
  w: number;
  h: number;
  data: Uint8Array;
}

export function landMask(rings: Rings, w = 4096, h = 2048): LandMask {
  const cv = new OffscreenCanvas(w, h);
  const ctx = cv.getContext('2d') as OffscreenCanvasRenderingContext2D;
  ctx.fillStyle = '#fff';
  const p = new Path2D();
  for (const r of rings) {
    for (let n = 0; n < r.length; n += 2) {
      const x = ((r[n] / 100 + 180) / 360) * w;
      const y = ((90 - r[n + 1] / 100) / 180) * h;
      if (n === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    p.closePath();
  }
  ctx.fill(p);
  const img = ctx.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let k = 0; k < data.length; k++) data[k] = img[k * 4] > 127 ? 1 : 0;
  return { w, h, data };
}

export function isLand(m: LandMask, lat: number, lon: number): boolean {
  let x = Math.floor(((lon / D2R + 180) / 360) * m.w) % m.w;
  if (x < 0) x += m.w;
  const y = Math.min(m.h - 1, Math.max(0, Math.floor(((90 - lat / D2R) / 180) * m.h)));
  return m.data[y * m.w + x] === 1;
}
