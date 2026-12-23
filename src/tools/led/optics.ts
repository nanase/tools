/**
 * チップから出た光の道。受け皿の斜めの壁で跳ね返り、樹脂の表面で屈折して外へ出る。
 * 座標は平面の絵（lamp-art.ts）の目盛りで、立体の絵の光の表（lamp-field.ts）も同じ道から作る
 */

/** 樹脂の屈折率 */
const N = 1.5;
/** 樹脂の丸い先の中心と半径、側面の左右の端 */
const CX = 210,
  CY = 128,
  R = 88,
  LEFT = 122,
  RIGHT = 298;
/** 光の出る高さと、樹脂を出たあとに進む長さ */
const SOURCE_Y = 187,
  FAR = 900;
/** 受け皿の右の壁の下の端・上へ向かう向き・上下の範囲。左の壁は左右を逆にする */
const WALL = { x: 230, y: 198, dx: 8, dy: -20, top: 178 };

type Pt = readonly [x: number, y: number];
/** points は道の折れ点（最後の 1 つは樹脂の外）、weight は失った分を引いた明るさ */
export interface Ray {
  points: Pt[];
  weight: number;
}

/** x から、真上と angle [rad] をなす向きへ出た光。樹脂から出ない光は null */
export function trace(x: number, angle: number): Ray | null {
  let px = x,
    py = SOURCE_Y,
    dx = Math.sin(angle),
    dy = -Math.cos(angle),
    weight = Math.cos(angle);
  const points: Pt[] = [[px, py]];
  const go = (t: number): void => {
    px += dx * t;
    py += dy * t;
    points.push([px, py]);
  };
  const side = Math.sign(dx) || 1,
    qx = side > 0 ? px : 2 * CX - px,
    den = Math.abs(dx) * WALL.dy - dy * WALL.dx;
  if (Math.abs(den) > 1e-9) {
    const t = ((WALL.x - qx) * WALL.dy - (WALL.y - py) * WALL.dx) / den,
      y = py + dy * t;
    if (t > 0 && y < WALL.y && y > WALL.top) {
      go(t);
      const len = Math.hypot(WALL.dx, WALL.dy),
        nx = (WALL.dy / len) * side,
        ny = -WALL.dx / len,
        d = dx * nx + dy * ny;
      dx -= 2 * d * nx;
      dy -= 2 * d * ny;
      weight *= 0.8;
    }
  }
  if (dy > -0.05) return null;
  const ox = px - CX,
    oy = py - CY,
    b = ox * dx + oy * dy,
    t = -b + Math.sqrt(b * b - ox * ox - oy * oy + R * R),
    dome = py + dy * t < CY;
  const nx = dome ? (px + dx * t - CX) / R : Math.sign(dx),
    ny = dome ? (py + dy * t - CY) / R : 0;
  go(dome ? t : ((dx > 0 ? RIGHT : LEFT) - px) / dx);
  /* 屈折。臨界角より斜めの光は全反射して出ない */
  const ci = dx * nx + dy * ny,
    s2 = N * N * (1 - ci * ci);
  if (s2 >= 1) return null;
  const ct = Math.sqrt(1 - s2);
  weight *= 1 - ((ci * N - ct) / (ci * N + ct)) ** 2;
  dx = N * dx + (ct - N * ci) * nx;
  dy = N * dy + (ct - N * ci) * ny;
  go(FAR);
  return { points, weight };
}
