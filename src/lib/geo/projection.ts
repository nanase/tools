/**
 * 地図の投影（DOM に依存しない）: 正距円筒・Equal Earth・正射の 3 つ
 *
 * Equal Earth は Šavrič, Patterson & Jenny (2018) の式（EPSG 1078）
 */

export const D2R = Math.PI / 180;

/** 投影: 緯度・経度 [rad] と画面の座標 [px] の行き来。描けない点は null */
export interface Projection {
  w: number;
  h: number;
  fwd(lat: number, lon: number): [number, number] | null;
  inv(x: number, y: number): [number, number] | null;
  /** 経度で続く地図か（線を ±360° ずらして描き足す必要があるか） */
  wraps: boolean;
  /** 経度で続く地図で、経度を中心へ寄せずに投影する（ずらした線を描くため） */
  raw?: (lat: number, lon: number) => [number, number];
  /** 縁で切れる全球図の、中心の経度 [rad]（縁は ±180°）。線と面は cutLine・cutRing で縁に合わせて分ける */
  seam?: number;
}

/** 緯度・経度 [rad] */
export interface LatLon {
  lat: number;
  lon: number;
}

/** 経度を lon0 を中心とした ±π に寄せる */
const wrapLon = (lon: number, lon0 = 0) => {
  let d = (lon - lon0) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return lon0 + d;
};

/** 正距円筒。中心 (lat0, lon0)、1 px あたりの角度 k [rad] */
export function equirect(w: number, h: number, lat0: number, lon0: number, k: number): Projection {
  return {
    w,
    h,
    wraps: true,
    fwd: (lat, lon) => [w / 2 + (wrapLon(lon, lon0) - lon0) / k, h / 2 - (lat - lat0) / k],
    raw: (lat, lon) => [w / 2 + (lon - lon0) / k, h / 2 - (lat - lat0) / k],
    inv: (x, y) => {
      const lat = lat0 + (h / 2 - y) * k;
      if (Math.abs(lat) > Math.PI / 2) return null;
      return [lat, lon0 + (x - w / 2) * k];
    },
  };
}

const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;
const M = Math.sqrt(3) / 2;

/** Equal Earth（正積の全球図）。中心の経度 lon0、地図の幅 w に合わせる */
export function equalEarth(w: number, lon0: number, pad = 0): Projection {
  // 単位の地図の幅は 2 × 2.7066、高さは 2 × 1.3173（θ = 赤道〜極）
  const xmax = 2.706629;
  const ymax = 1.317362;
  const k = (w - 2 * pad) / (2 * xmax);
  const h = Math.ceil(2 * ymax * k + 2 * pad);
  const fy = (t: number) => t * (A1 + t * t * (A2 + t * t * t * t * (A3 + A4 * t * t)));
  const fdy = (t: number) => A1 + t * t * (3 * A2 + t * t * t * t * (7 * A3 + 9 * A4 * t * t));
  return {
    w,
    h,
    wraps: false,
    seam: lon0,
    fwd: (lat, lon) => {
      const t = Math.asin(M * Math.sin(lat));
      const l = wrapLon(lon, lon0) - lon0;
      const x = (2 * Math.sqrt(3) * l * Math.cos(t)) / (3 * fdy(t));
      return [w / 2 + x * k, h / 2 - fy(t) * k];
    },
    inv: (px, py) => {
      const x = (px - w / 2) / k;
      const y = (h / 2 - py) / k;
      if (Math.abs(y) > ymax) return null;
      let t = y;
      for (let n = 0; n < 8; n++) t -= (fy(t) - y) / fdy(t);
      const l = (3 * x * fdy(t)) / (2 * Math.sqrt(3) * Math.cos(t));
      if (Math.abs(l) > Math.PI) return null;
      const s = Math.sin(t) / M;
      if (Math.abs(s) > 1) return null;
      return [Math.asin(s), lon0 + l];
    },
  };
}

/** 正射（地球儀）。中心 (lat0, lon0) を真上から見る。半径 r [px] */
export function orthographic(w: number, h: number, lat0: number, lon0: number, r: number): Projection {
  const s0 = Math.sin(lat0);
  const c0 = Math.cos(lat0);
  return {
    w,
    h,
    wraps: false,
    fwd: (lat, lon) => {
      const cl = Math.cos(lat);
      const dl = lon - lon0;
      const cosc = s0 * Math.sin(lat) + c0 * cl * Math.cos(dl);
      if (cosc < 0) return null;
      return [w / 2 + r * cl * Math.sin(dl), h / 2 - r * (c0 * Math.sin(lat) - s0 * cl * Math.cos(dl))];
    },
    inv: (px, py) => {
      const x = (px - w / 2) / r;
      const y = (h / 2 - py) / r;
      const rho = Math.hypot(x, y);
      if (rho > 1) return null;
      const c = Math.asin(rho);
      const sc = Math.sin(c);
      const cc = Math.cos(c);
      const lat = rho === 0 ? lat0 : Math.asin(cc * s0 + (y * sc * c0) / rho);
      const lon = lon0 + Math.atan2(x * sc, rho * c0 * cc - y * s0 * sc);
      return [lat, lon];
    },
  };
}

/** 経度が飛ばないように点列の経度をつなぐ（±π をまたいでも連続にする） */
export function unwrap(lons: number[]): number[] {
  const out: number[] = [];
  for (const l of lons) {
    if (!out.length) out.push(l);
    else out.push(wrapLon(l, out[out.length - 1]));
  }
  return out;
}

/**
 * 経度が 4° より大きく飛ぶ区間に、大円に沿って点を足す。極の近くを通る線は経度が一気に変わり、
 * そのまま緯度・経度で結ぶと、極を通らずに横へ伸びる
 */
export function alongGreatCircle(pts: LatLon[]): LatLon[] {
  const xyz = (p: LatLon) => [Math.cos(p.lat) * Math.cos(p.lon), Math.cos(p.lat) * Math.sin(p.lon), Math.sin(p.lat)];
  const out: LatLon[] = [];
  /** a と b の間を、経度の差が小さくなるまで半分に割る */
  const fill = (a: LatLon, b: LatLon, depth: number) => {
    if (!depth || Math.abs(wrapLon(b.lon - a.lon)) <= 4 * D2R) return;
    const [p, q] = [xyz(a), xyz(b)];
    const [x, y, z] = p.map((v, k) => v + q[k]);
    const m = { lat: Math.atan2(z, Math.hypot(x, y)), lon: Math.atan2(y, x) };
    fill(a, m, depth - 1);
    out.push(m);
    fill(m, b, depth - 1);
  };
  pts.forEach((p, k) => {
    if (k) fill(pts[k - 1], p, 8);
    out.push(p);
  });
  return out;
}

/** 縁の点が、丸めで反対側の縁へ回らないように内側へ寄せる分 [rad] */
const INSET = 1e-9;

/** 線を、中心 lon0 の全球図の縁（±180°）で分ける。縁をまたぐ所は、両側の縁まで線を延ばす */
export function cutLine(pts: LatLon[], lon0: number): LatLon[][] {
  const lons = unwrap(pts.map((p) => p.lon));
  const turn = (lon: number) => Math.floor((lon - lon0 + Math.PI) / (2 * Math.PI));
  const out: LatLon[][] = [];
  let cur: LatLon[] = [];
  pts.forEach((p, k) => {
    const n = turn(lons[k]);
    if (k) {
      const m = turn(lons[k - 1]);
      if (n !== m) {
        // 1 区間は半周までなので、またぐ縁は 1 つ
        const edge = lon0 + (Math.max(n, m) * 2 - 1) * Math.PI;
        const u = (edge - lons[k - 1]) / (lons[k] - lons[k - 1]);
        const lat = pts[k - 1].lat + (p.lat - pts[k - 1].lat) * u;
        const side = (n > m ? 1 : -1) * (Math.PI - INSET);
        cur.push({ lat, lon: lon0 + side });
        out.push(cur);
        cur = [{ lat, lon: lon0 - side }];
      }
    }
    const d = lons[k] - n * 2 * Math.PI - lon0;
    cur.push({ lat: p.lat, lon: lon0 + Math.max(INSET - Math.PI, Math.min(Math.PI - INSET, d)) });
  });
  if (cur.length) out.push(cur);
  return out;
}

/** 面の輪郭の経度をつなぐ。極を囲む輪郭は 1 周しても元の経度に戻らないので、極を通って閉じる */
export function closeRing(pts: LatLon[]): LatLon[] {
  const lons = unwrap(pts.map((p) => p.lon));
  const ring = pts.map((p, k) => ({ lat: p.lat, lon: lons[k] }));
  if (!ring.length) return ring;
  const end = wrapLon(lons[0], lons[lons.length - 1]);
  if (Math.abs(end - lons[0]) < Math.PI) return ring;
  const pole = (Math.PI / 2) * Math.sign(pts.reduce((a, p) => a + p.lat, 0) || 1);
  ring.push({ lat: pts[0].lat, lon: end }, { lat: pole, lon: end }, { lat: pole, lon: lons[0] });
  return ring;
}

/** 面を、中心 lon0 の全球図の縁（±180°）で分ける */
export function cutRing(pts: LatLon[], lon0: number): LatLon[][] {
  const ring = closeRing(pts);
  const out: LatLon[][] = [];
  if (!ring.length) return out;
  const lons = ring.map((p) => p.lon - lon0);
  const T = 2 * Math.PI;
  const n0 = Math.floor((Math.min(...lons) + Math.PI) / T);
  const n1 = Math.floor((Math.max(...lons) + Math.PI) / T);
  const half = Math.PI - INSET;
  for (let n = n0; n <= n1; n++) {
    let poly = ring.map((p, k) => ({ lat: p.lat, lon: lons[k] - n * T }));
    for (const side of [1, -1]) poly = clipLon(poly, side, half);
    if (poly.length > 2) out.push(poly.map((p) => ({ lat: p.lat, lon: p.lon + lon0 })));
  }
  return out;
}

/** 面のうち side × 経度 ≤ half の側を残す（Sutherland–Hodgman）。縁に沿う辺は、縁の曲がりに合うように 2° ごとに刻む */
function clipLon(poly: LatLon[], side: number, half: number): LatLon[] {
  const out: LatLon[] = [];
  const at = side * half;
  const add = (p: LatLon) => {
    const a = out[out.length - 1];
    if (a && a.lon === at && p.lon === at) {
      const m = Math.ceil(Math.abs(p.lat - a.lat) / (2 * D2R));
      for (let j = 1; j < m; j++) out.push({ lat: a.lat + ((p.lat - a.lat) * j) / m, lon: at });
    }
    out.push(p);
  };
  poly.forEach((b, k) => {
    const a = poly[(k || poly.length) - 1];
    const ia = side * a.lon <= half;
    const ib = side * b.lon <= half;
    if (ia !== ib) add({ lat: a.lat + ((b.lat - a.lat) * (at - a.lon)) / (b.lon - a.lon), lon: at });
    if (ib) add(b);
  });
  if (out.length > 1 && out[0].lon === at) add(out[0]);
  return out;
}
