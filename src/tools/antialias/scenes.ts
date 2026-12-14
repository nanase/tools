/**
 * アンチエイリアスのページの場面。景色は 320 × 180 の座標で決める。
 * どの場面も top（一番手前の物の番号）・shade（その色）・prev（前のフレームでの位置）を持ち、
 * 手法（methods.ts）は点ごとにこれを呼んで画像を作る
 */
import { parseRgb } from '@lib/gfx/color';
import type { RGB, Scene } from './methods';

const TAU = Math.PI * 2;
const mix = (a: RGB, b: RGB, u: number): RGB => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const hex = (h: string): RGB => {
  const [r, g, b] = parseRgb(h);
  return [r / 255, g / 255, b / 255];
};
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface Mask {
  at(x: number, y: number): number;
}
/**
 * 細かな形はキャンバスに大きく描き、画素の色をパレットの番号（1 から）に直して引く。
 * 範囲 (x0, y0, w, h) を sc 倍で描く。範囲の外と透明な所は 0
 */
function makeMask(
  x0: number,
  y0: number,
  w: number,
  h: number,
  sc: number,
  palette: readonly string[],
  draw: (g: CanvasRenderingContext2D) => void,
): Mask {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * sc);
  cv.height = Math.ceil(h * sc);
  const g = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  draw(g);
  const W = cv.width,
    H = cv.height,
    d = g.getImageData(0, 0, W, H).data,
    ids = new Uint8Array(W * H),
    pal = palette.map((p) => hex(p).map((v) => v * 255));
  for (let i = 0; i < W * H; i++) {
    if (d[i * 4 + 3] < 128) continue;
    let best = 0,
      bd = 1e9;
    for (let k = 0; k < pal.length; k++) {
      const dr = d[i * 4] - pal[k][0],
        dg = d[i * 4 + 1] - pal[k][1],
        db = d[i * 4 + 2] - pal[k][2],
        e = dr * dr + dg * dg + db * db;
      if (e < bd) {
        bd = e;
        best = k;
      }
    }
    ids[i] = best + 1;
  }
  return {
    at(x, y) {
      const i = Math.floor((x - x0) * sc),
        j = Math.floor((y - y0) * sc);
      return i < 0 || j < 0 || i >= W || j >= H ? 0 : ids[j * W + i];
    },
  };
}

/* ===================== 丘と風車 =====================
   目の高さ 1.6 m、焦点距離 200（景色の画素）。平らな地面の行 y の奥行きは z = 320 / (y − 118) m。
   庭（芝）の奥 30 m に生け垣、その先は上り坂の畑で、坂の上の稜線の向こうに風車が立つ。
   カメラは横に ±2 m 動き、近い物ほど大きくずれる */
interface HillSt {
  /** 羽の回転 [rad] */
  rot: number;
  /** カメラの横の位置 [m] */
  cx: number;
  /** 羽の向き（cos, sin）。点ごとに計算しないよう、状態ごとに 1 回だけ作る */
  bl?: [number, number][][];
}
function hill(): Scene<HillSt> {
  const HZ = 118,
    F = 200,
    KZ = 320,
    HEDGE_Z = 30,
    HOUSE_Z = 18,
    POLE_Z = 21,
    /* 畑の坂: 生け垣から先は 1 m 進むごとに 0.1 m 上る。稜線はおよそ 115 m 先 */
    SLOPE = 0.1,
    CREST_Z = 115;
  const I = {
    SKY: 1,
    SUN: 2,
    FAR: 3,
    NEAR: 4,
    TOWER: 5,
    NAC: 6,
    BLADE: 7,
    FIELD: 8,
    HEDGE: 9,
    LAWN: 10,
    POLE: 11,
    WIRE: 12,
    PATH: 13,
    FENCE: 14,
    H0: 20,
  };
  const yOf = (z: number) => HZ + KZ / z;
  /** 坂の畑の行 y の奥行き [m] */
  const zField = (y: number) => (F * (1.6 + SLOPE * HEDGE_Z)) / (y - HZ + F * SLOPE);
  /* 風車: 奥行き z [m] の地面に立つ。高さ 80 m、羽 40 m。根元は稜線に隠れる */
  const MILLS = [
    { x: 205, z: 260, ph: 0.3 },
    { x: 268, z: 420, ph: 1.4 },
    { x: 310, z: 640, ph: 2.2 },
    { x: 238, z: 900, ph: 0.8 },
  ].map((m) => ({
    ...m,
    base: yOf(m.z),
    hub: yOf(m.z) - (F * 80) / m.z,
    L: (F * 40) / m.z,
    w: Math.max(0.7, (F * 2.2) / m.z),
  }));
  const farY = (x: number) => HZ - 24 - 6 * Math.sin(x * 0.02 + 0.4) - 3 * Math.sin(x * 0.051 + 2.1);
  const nearY = (x: number) => HZ - 15 - 4 * Math.sin(x * 0.011 + 2.6) - 2 * Math.sin(x * 0.04);
  const crestY = (x: number) => HZ - 12 - 3 * Math.sin(x * 0.013 + 0.6) - 1.5 * Math.sin(x * 0.041 + 2);
  /* 家・木の色 */
  const HPAL = [
    '#d9cfba',
    '#bfb5a0',
    '#a2988a',
    '#8a3024',
    '#6a2219',
    '#3b2b24',
    '#efeae0',
    '#f2c264',
    '#6b4a32',
    '#7d7a74',
    '#3a4a5c',
    '#2c4a28',
    '#3a6431',
    '#4f7535',
    '#4e3826',
    '#3e5a2a',
    '#5a1d15',
    '#b1aa9a',
  ];
  const HC = HPAL.map(hex);
  /* 家: 手前の角を (−5.6 m, 15 m) に置き、35° 回す。長い壁（9 m）は右奥へ、妻（幅 6.4 m）は左奥へ。
     軒の高さ 2.7 m、棟 5 m */
  const SB = Math.sin((35 * Math.PI) / 180),
    CB = Math.cos((35 * Math.PI) / 180);
  /** 家の座標（u: 長い壁に沿う、v: 妻に沿う、h: 高さ。どれも m）を景色の座標へ */
  const hp = (u: number, v: number, h: number): [number, number] => {
    const X = -5.6 + u * SB - v * CB,
      Z = 15 + u * CB + v * SB;
    return [160 + (F * X) / Z, HZ + (F * (1.6 - h)) / Z];
  };
  /** 右の屋根の面の高さ（v は軒の −0.45 から棟の 3.2 まで） */
  const roofH = (v: number) => 2.38 + (v + 0.45) * (2.62 / 3.65);
  let mask: Mask | null = null;
  /** 家（妻を左前に、長い壁を右奥へ）・左奥の木 */
  function drawHouse(g: CanvasRenderingContext2D): void {
    const Q = (c: number, pts: readonly (readonly [number, number, number])[]) => {
      g.fillStyle = HPAL[c];
      g.beginPath();
      pts.forEach(([u, v, h], i) => {
        const [x, y] = hp(u, v, h);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.closePath();
      g.fill();
    };
    const L = (c: number, w: number, pts: readonly (readonly [number, number, number])[]) => {
      g.strokeStyle = HPAL[c];
      g.lineWidth = w;
      g.beginPath();
      pts.forEach(([u, v, h], i) => {
        const [x, y] = hp(u, v, h);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
    };
    /* 木（奥行き 24 m、高さ 7 m）。夕日を背にして暗く、右上の縁だけ明るい */
    {
      const z = 24,
        bx = 160 + (F * -15) / z,
        by = yOf(z),
        k = F / z;
      g.fillStyle = HPAL[14];
      g.fillRect(bx - 0.18 * k, by - 3 * k, 0.36 * k, 3 * k);
      for (const [dx, h, r, c] of [
        [0, 4.6, 2.1, 11],
        [-1.5, 3.9, 1.4, 11],
        [1.5, 4.1, 1.4, 11],
        [-0.9, 5.6, 1.4, 11],
        [0.8, 5.7, 1.5, 12],
        [0.2, 6.5, 1.0, 12],
        [1.9, 4.5, 0.8, 12],
        [1.4, 6.0, 0.7, 13],
        [2.4, 4.9, 0.5, 13],
      ]) {
        g.fillStyle = HPAL[c];
        g.beginPath();
        g.arc(bx + dx * k, by - h * k, r * k, 0, TAU);
        g.fill();
      }
    }
    /* 根元の芝の陰 */
    Q(15, [
      [-0.5, -0.5, 0],
      [9.4, -0.5, 0],
      [9.4, 0, 0],
      [0, 0, 0],
      [0, 6.4, 0],
      [-0.5, 6.4, 0],
    ]);
    /* 妻の壁と長い壁 */
    Q(0, [
      [0, 0, 0],
      [0, 6.4, 0],
      [0, 6.4, 2.7],
      [0, 3.2, 5],
      [0, 0, 2.7],
    ]);
    Q(1, [
      [0, 0, 0],
      [9, 0, 0],
      [9, 0, 2.7],
      [0, 0, 2.7],
    ]);
    /* 板張りの線 */
    for (let h = 0.75; h < 4.7; h += 0.45) {
      if (h < 2.7)
        L(2, 0.45, [
          [9, 0, h],
          [0, 0, h],
          [0, 6.4, h],
        ]);
      else {
        const hw = (3.2 * (5 - h)) / 2.3;
        L(2, 0.45, [
          [0, 3.2 - hw, h],
          [0, 3.2 + hw, h],
        ]);
      }
    }
    /* 基礎・軒の陰 */
    Q(9, [
      [9, 0, 0],
      [0, 0, 0],
      [0, 6.4, 0],
      [0, 6.4, 0.3],
      [0, 0, 0.3],
      [9, 0, 0.3],
    ]);
    Q(2, [
      [0, 0, 2.45],
      [9, 0, 2.45],
      [9, 0, 2.7],
      [0, 0, 2.7],
    ]);
    /* 長い壁の窓 2 つ（明かりがついている）と妻の窓・玄関・踏み台 */
    const win = (pts: (a: number, h: number) => [number, number, number], a0: number, a1: number, lit: boolean) => {
      Q(6, [pts(a0, 0.9), pts(a1, 0.9), pts(a1, 2.1), pts(a0, 2.1)]);
      Q(lit ? 7 : 10, [pts(a0 + 0.1, 1), pts(a1 - 0.1, 1), pts(a1 - 0.1, 2), pts(a0 + 0.1, 2)]);
      const m = (a0 + a1) / 2;
      Q(6, [pts(m - 0.04, 1), pts(m + 0.04, 1), pts(m + 0.04, 2), pts(m - 0.04, 2)]);
      Q(6, [pts(a0 + 0.1, 1.46), pts(a1 - 0.1, 1.46), pts(a1 - 0.1, 1.54), pts(a0 + 0.1, 1.54)]);
    };
    const onSide = (a: number, h: number): [number, number, number] => [a, -0.02, h],
      onGable = (a: number, h: number): [number, number, number] => [-0.02, a, h];
    win(onSide, 1.4, 2.6, true);
    win(onSide, 5.4, 6.6, true);
    win(onGable, 3.9, 5.1, false);
    Q(6, [onGable(1.02, 0), onGable(2.08, 0), onGable(2.08, 2.08), onGable(1.02, 2.08)]);
    Q(8, [onGable(1.1, 0), onGable(2, 0), onGable(2, 2), onGable(1.1, 2)]);
    Q(6, [onGable(1.18, 1), onGable(1.3, 1), onGable(1.3, 1.1), onGable(1.18, 1.1)]);
    Q(17, [
      [-0.6, 0.9, 0.15],
      [-0.6, 2.2, 0.15],
      [0, 2.2, 0.15],
      [0, 0.9, 0.15],
    ]);
    Q(9, [
      [-0.6, 0.9, 0],
      [-0.6, 2.2, 0],
      [-0.6, 2.2, 0.15],
      [-0.6, 0.9, 0.15],
    ]);
    /* 妻の丸窓 */
    {
      const ring = (r: number) =>
        Array.from({ length: 20 }, (_, i): [number, number, number] => {
          const a = (i / 20) * TAU;
          return [-0.02, 3.2 + r * Math.cos(a), 3.75 + r * Math.sin(a)];
        });
      Q(6, ring(0.38));
      Q(10, ring(0.27));
    }
    /* 右の屋根（屋根材の重なり）と軒先 */
    Q(3, [
      [-0.35, -0.45, 2.38],
      [9.35, -0.45, 2.38],
      [9.35, 3.2, 5],
      [-0.35, 3.2, 5],
    ]);
    for (let k = 1; k < 7; k++) {
      const v = -0.45 + (3.65 * k) / 7;
      L(4, 0.45, [
        [-0.35, v, roofH(v)],
        [9.35, v, roofH(v)],
      ]);
    }
    Q(5, [
      [-0.35, -0.45, 2.38],
      [9.35, -0.45, 2.38],
      [9.35, -0.45, 2.24],
      [-0.35, -0.45, 2.24],
    ]);
    /* 煙突 */
    Q(4, [
      [6.2, 1.3, roofH(1.3)],
      [6.2, 1.9, roofH(1.9)],
      [6.2, 1.9, 5.8],
      [6.2, 1.3, 5.8],
    ]);
    Q(16, [
      [6.2, 1.3, roofH(1.3)],
      [6.8, 1.3, roofH(1.3)],
      [6.8, 1.3, 5.8],
      [6.2, 1.3, 5.8],
    ]);
    Q(5, [
      [6.12, 1.22, 5.8],
      [6.88, 1.22, 5.8],
      [6.88, 1.22, 5.95],
      [6.12, 1.22, 5.95],
    ]);
    Q(5, [
      [6.12, 1.22, 5.8],
      [6.12, 1.98, 5.8],
      [6.12, 1.98, 5.95],
      [6.12, 1.22, 5.95],
    ]);
    /* 破風板 */
    Q(5, [
      [-0.35, -0.45, 2.38],
      [-0.35, 3.2, 5],
      [-0.35, 6.85, 2.38],
      [-0.35, 6.85, 2.16],
      [-0.35, 3.2, 4.78],
      [-0.35, -0.45, 2.16],
    ]);
  }
  /* 小道: 玄関の踏み台から手前へ曲がりながら下りる（地面の座標 X, z [m]、幅 1 m） */
  const PATH: readonly [number, number][] = [
    [-7.2, 15.4],
    [-7.3, 13.4],
    [-6.4, 10.6],
    [-4.8, 8],
    [-3.6, 6],
    [-3, 4.6],
  ];
  const onPath = (X: number, z: number): boolean => {
    if (X < -8.5 || X > -2 || z > 15.8) return false;
    for (let i = 1; i < PATH.length; i++) {
      const [ax, az] = PATH[i - 1],
        [bx, bz] = PATH[i],
        dx = bx - ax,
        dz = bz - az,
        u = clamp01(((X - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      if (Math.hypot(X - ax - u * dx, z - az - u * dz) < 0.5) return true;
    }
    return false;
  };
  /* 庭の右の柵: X = 4.6 m に沿って 4〜30 m 先まで（手前は画面の外へ出る）。杭は 2.5 m ごと（高さ 1.1 m）、横木は高さ 0.5 m と 0.95 m */
  const FX = 4.6;
  /** 柵の点の奥行き [m]（柵でなければ 0） */
  const fence = (sx: number, sy: number, cx: number): number => {
    const Xr = FX - cx,
      w = (sx - 160) / (F * Xr);
    if (w < 1 / 30.1 || w > 1 / 3.9) return 0;
    for (const h of [0.5, 0.95]) if (Math.abs(sy - HZ - F * (1.6 - h) * w) < F * 0.045 * w) return 1 / w;
    for (let z = 4; z <= 30; z += 2.6) {
      const x = 160 + (F * Xr) / z;
      if (Math.abs(sx - x) < (F * 0.065) / z && sy > HZ + (F * 0.5) / z && sy < HZ + (F * 1.6) / z) return z;
    }
    return 0;
  };
  const shift = (z: number, st: HillSt) => (-F * st.cx) / z;
  /* 電線: 柱の間 (x = 20, 300) に 3 本。たるみ付き */
  const poleTop = yOf(POLE_Z) - (F * 9) / POLE_Z;
  const wireY = (x: number, k: number) => {
    const u = (x - 20) / 280;
    return poleTop + 3 + k * 4 + 22 * 4 * u * (1 - u) + (x - 20) * 0.03;
  };
  function bl(st: HillSt): [number, number][][] {
    if (!st.bl)
      st.bl = MILLS.map((m, i) =>
        [0, 1, 2].map((k): [number, number] => {
          const a = st.rot * (1 + i * 0.13) + m.ph + (k * TAU) / 3;
          return [Math.cos(a), Math.sin(a)];
        }),
      );
    return st.bl;
  }
  const SKYT = hex('#2b3157'),
    SKYM = hex('#a5617a'),
    SKYB = hex('#f2a35e'),
    SUN_X = 172,
    SUN_Y = 101;
  /* 夕焼けの筋雲: 中心の行・左右の範囲・厚さ */
  const CLOUDS: readonly [number, number, number, number][] = [
    [34, 20, 150, 2.4],
    [52, 150, 330, 1.8],
    [68, -10, 110, 1.5],
    [26, 220, 330, 2],
    [80, 200, 300, 1.2],
  ];
  return {
    key: 'hill',
    init() {
      mask ??= makeMask(12, 58, 160, 94, 8, HPAL, drawHouse);
    },
    state: (t, mv) => ({ rot: mv ? t * 0.5 : 0.9, cx: mv ? 2 * Math.sin(t * 0.33) : 0 }),
    top(sx, sy, st) {
      let id = I.SKY;
      if (Math.hypot(sx - SUN_X, sy - SUN_Y) < 13) id = I.SUN;
      if (sy > farY(sx)) id = I.FAR;
      if (sy > nearY(sx - shift(3000, st))) id = I.NEAR;
      const B = bl(st);
      for (let i = MILLS.length - 1; i >= 0; i--) {
        const m = MILLS[i],
          mx = m.x + shift(m.z, st);
        if (Math.abs(sx - mx) > m.L + 2) continue;
        const tw = m.w * (0.55 + (0.45 * (sy - m.hub)) / (m.base - m.hub));
        if (sy > m.hub && sy < m.base && Math.abs(sx - mx) < tw) id = I.TOWER;
        for (let k = 0; k < 3; k++) {
          const [ca, sa] = B[i][k],
            lx = (sx - mx) * ca + (sy - m.hub) * sa,
            ly = -(sx - mx) * sa + (sy - m.hub) * ca;
          if (lx > 0 && lx < m.L) {
            const half = m.w * 0.9 * (1 - (0.8 * lx) / m.L) * Math.min(1, 0.55 + (2.2 * lx) / m.L);
            if (ly > -half * 0.5 && ly < half) {
              id = I.BLADE;
              break;
            }
          }
        }
        if (Math.abs(sx - mx - m.w * 0.4) < m.w * 1.4 && Math.abs(sy - m.hub) < m.w * 0.75) id = I.NAC;
      }
      /* 坂の畑（稜線より下） */
      if (sy > HZ - 17 && sy > crestY(sx - shift(CREST_Z, st))) id = I.FIELD;
      /* 生け垣: 奥行き 30 m、高さ 1 m、上は波打つ */
      const hy = yOf(HEDGE_Z),
        hx = sx - shift(HEDGE_Z, st);
      if (
        sy <= hy + 0.4 &&
        sy > hy - 8 &&
        sy > hy - (F / HEDGE_Z) * (0.85 + 0.15 * Math.sin(hx * 0.9) + 0.1 * Math.sin(hx * 2.3))
      )
        id = I.HEDGE;
      if (sy > hy + 0.4) {
        id = I.LAWN;
        const z = KZ / (sy - HZ);
        if (onPath(((sx - 160) * z) / F + st.cx, z)) id = I.PATH;
      }
      if (sx > 170 && sy > HZ && fence(sx, sy, st.cx)) id = I.FENCE;
      const h = mask ? mask.at(sx - shift(HOUSE_Z, st), sy) : 0;
      if (h) id = I.H0 + h - 1;
      /* 柱と電線（奥行き 21 m、高さ 9 m） */
      const ps = shift(POLE_Z, st),
        pb = yOf(POLE_Z);
      for (const px of [20, 300]) {
        const X = px + ps;
        if (Math.abs(sx - X) < 1.3 && sy > poleTop && sy < pb) id = I.POLE;
        if (Math.abs(sx - X) < 7 && sy > poleTop + 1.2 && sy < poleTop + 2.4) id = I.POLE;
      }
      const wx = sx - ps;
      if (wx > 20 && wx < 300)
        for (let k = 0; k < 3; k++)
          if (Math.abs(sy - wireY(wx, k)) < 0.45) {
            id = I.WIRE;
            break;
          }
      return id;
    },
    shade(id, sx, sy, st) {
      if (id >= I.H0) return HC[id - I.H0];
      switch (id) {
        case I.SKY: {
          const u = clamp01(sy / HZ);
          let c = u < 0.6 ? mix(SKYT, SKYM, u / 0.6) : mix(SKYM, SKYB, (u - 0.6) / 0.4);
          /* 日の周りの明るみ */
          const d2 = ((sx - SUN_X) ** 2 + (sy - SUN_Y) ** 2 * 2.5) / 2500;
          if (d2 < 7) c = mix(c, [1, 0.82, 0.55], 0.55 * Math.exp(-d2));
          /* 下から照らされた筋雲 */
          let cl = 0;
          for (const [cy, x0, x1, th] of CLOUDS) {
            if (sx < x0 || sx > x1 || Math.abs(sy - cy) > 2 + 3 * th) continue;
            const e = sstep(x0, x0 + 30, sx) * (1 - sstep(x1 - 30, x1, sx));
            cl += e * Math.exp(-(((sy - cy - 2 * Math.sin(sx * 0.045 + cy)) / th) ** 2));
          }
          return cl > 0.01
            ? mix(c, mix([0.45, 0.36, 0.5], [1, 0.66, 0.52], clamp01((sy - 20) / 70)), 0.75 * clamp01(cl))
            : c;
        }
        case I.SUN:
          return [1, 0.9, 0.66];
        case I.FAR:
          return [0.5, 0.4, 0.5];
        case I.NEAR:
          return [0.33, 0.3, 0.36];
        case I.TOWER:
        case I.NAC:
          return [0.86, 0.84, 0.86];
        case I.BLADE:
          return [0.95, 0.93, 0.93];
        case I.FIELD: {
          /* 畝: 坂を上る列。1.2 m ごとに作物と土。遠いほどかすむ */
          const z = zField(Math.max(sy, HZ - 19)),
            X = ((sx - 160) * z) / F + st.cx,
            f = X / 1.2 - Math.floor(X / 1.2);
          return mix(f < 0.55 ? [0.3, 0.42, 0.19] : [0.38, 0.27, 0.19], [0.56, 0.45, 0.45], sstep(40, 140, z) * 0.45);
        }
        case I.HEDGE:
          return mix([0.1, 0.19, 0.1], [0.17, 0.29, 0.15], clamp01((yOf(HEDGE_Z) - sy) / 6));
        case I.LAWN: {
          /* 芝刈りの筋: 1.6 m ごとに濃さを変える */
          const z = KZ / (sy - HZ),
            X = ((sx - 160) * z) / F + st.cx,
            k = Math.floor(X / 1.6) & 1;
          return mix(k ? [0.3, 0.48, 0.21] : [0.36, 0.55, 0.25], [0.38, 0.48, 0.28], sstep(8, 30, z) * 0.45);
        }
        case I.PATH:
          return [0.68, 0.63, 0.55];
        case I.FENCE:
          return [0.4, 0.31, 0.24];
        case I.POLE:
          return [0.16, 0.13, 0.12];
        case I.WIRE:
          return [0.06, 0.06, 0.08];
      }
      return [1, 0, 1];
    },
    prev(id, sx, sy, st, ps) {
      const dz = (z: number): [number, number] => [sx + (F * (st.cx - ps.cx)) / z, sy];
      if (id === I.SKY || id === I.SUN || id === I.FAR) return [sx, sy];
      if (id === I.NEAR) return dz(3000);
      if (id === I.FIELD) return dz(zField(Math.max(sy, HZ - 19)));
      if (id === I.LAWN || id === I.PATH) return dz(KZ / (sy - HZ));
      if (id === I.HEDGE) return dz(HEDGE_Z);
      if (id === I.FENCE) return dz((F * (FX - st.cx)) / (sx - 160));
      if (id >= I.H0) return dz(HOUSE_Z);
      if (id === I.POLE || id === I.WIRE) return dz(POLE_Z);
      /* 風車: 一番近い風車の羽を前の角度へ戻す */
      let best = MILLS[0],
        bi = 0,
        bd = 1e9;
      MILLS.forEach((m, i) => {
        const d = Math.hypot(sx - m.x - shift(m.z, st), sy - m.hub);
        if (d < bd) {
          bd = d;
          best = m;
          bi = i;
        }
      });
      const mx = best.x + shift(best.z, st),
        pmx = best.x + shift(best.z, ps);
      if (id === I.BLADE) {
        const da = (st.rot - ps.rot) * (1 + bi * 0.13),
          c = Math.cos(-da),
          s = Math.sin(-da),
          rx = sx - mx,
          ry = sy - best.hub;
        return [pmx + rx * c - ry * s, best.hub + rx * s + ry * c];
      }
      return [sx - mx + pmx, sy];
    },
  };
}

/* ===================== 文字と線（地図がゆっくり回る） ===================== */
interface MapSt {
  /** 回る角 [rad] */
  a: number;
  /** 拡大の倍率 */
  z: number;
}
function map(): Scene<MapSt> {
  const PAL = [
    '#efe9dc',
    '#e7e0d2',
    '#bcd8a3',
    '#97c1e3',
    '#ffffff',
    '#c7bfae',
    '#f6d27e',
    '#cf9f42',
    '#3c3c3c',
    '#2a2a2a',
    '#2c5e8c',
    '#d0342c',
    '#7a7364',
    '#3e763c',
    '#d4cbbb',
    '#fff3cf',
  ];
  const C = PAL.map(hex);
  let mask: Mask | null = null;
  function draw(g: CanvasRenderingContext2D): void {
    const fill = (c: number) => {
        g.fillStyle = PAL[c];
      },
      strokeC = (c: number, w: number) => {
        g.strokeStyle = PAL[c];
        g.lineWidth = w;
      },
      line = (pts: readonly number[]) => {
        g.beginPath();
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        g.stroke();
      };
    fill(0);
    g.fillRect(-100, -80, 520, 340);
    /* 街区ごとに建物の向きや大きさを変える */
    for (let x = -98; x < 420; x += 44) {
      for (let y = -78; y < 260; y += 36) {
        fill(1);
        g.fillRect(x + 4, y + 4, 36, 28);
        fill(14);
        const split = 11 + (Math.abs(x + 3 * y) % 17);
        g.fillRect(x + 6, y + 6, split - 6, 10);
        g.fillRect(x + split + 2, y + 6, 36 - split, 7);
        g.fillRect(x + split + 2, y + 15, 36 - split, 14);
      }
    }
    /* 川沿いの通りを省き、公園の中を抜ける道を止める */
    const roads: number[][] = [];
    for (let x = -98; x < 420; x += 44) {
      if (x === 166) roads.push([x, -80, x, -6], [x, 66, x, 260]);
      else roads.push([x, -80, x, 260]);
    }
    for (let y = -78; y < 260; y += 36) {
      if (y === 30) roads.push([-100, y, 122, y], [210, y, 420, y]);
      else if (y !== 138) roads.push([-100, y, 420, y]);
    }
    const avenue = [-80, 250, 400, -40];
    const streets = (paths: number[][]) => {
      /* 道の縁を先にまとめて描き、交差点をつなぐ */
      for (const [c, w] of [
        [5, 4.8],
        [4, 3.2],
      ]) {
        strokeC(c, w);
        for (const pts of paths) line(pts);
      }
    };
    streets(roads);
    /* 水際に緑地を残し、幹線だけに橋を架ける */
    g.beginPath();
    g.moveTo(-100, 150);
    g.bezierCurveTo(40, 110, 120, 190, 220, 140);
    g.bezierCurveTo(300, 100, 360, 150, 420, 130);
    strokeC(2, 21);
    g.stroke();
    strokeC(3, 15);
    g.stroke();
    streets([
      [34, 115, 34, 164],
      [166, 122, 166, 172],
      [298, 107, 298, 151],
    ]);
    /* 公園の外周は道に沿わせる */
    fill(2);
    g.fillRect(124.4, -3.6, 83.2, 67.2);
    strokeC(15, 2.6);
    line([123, 30, 146, 30, 164, 44, 184, 30, 209, 30]);
    line([164, 44, 166, 65]);
    fill(3);
    g.beginPath();
    g.ellipse(187, 46, 12, 6, -0.45, 0, TAU);
    g.fill();
    fill(13);
    for (const [x, y] of [
      [133, 20],
      [142, 21],
      [135, 38],
      [148, 44],
      [142, 52],
      [155, 56],
      [175, 34],
      [201, 21],
      [199, 55],
    ]) {
      g.beginPath();
      g.arc(x, y, 2.4, 0, TAU);
      g.fill();
    }
    strokeC(7, 7.6);
    line(avenue);
    strokeC(6, 6);
    line(avenue);
    /* 線路（白黒の破線） */
    strokeC(8, 3);
    line([-100, 92, 420, 76]);
    strokeC(4, 1.6);
    g.setLineDash([6, 6]);
    line([-100, 92, 420, 76]);
    g.setLineDash([]);
    /* 区の境（細い破線） */
    strokeC(12, 0.8);
    g.setLineDash([3, 2]);
    line([120, -80, 100, 60, 150, 260]);
    g.setLineDash([]);
    /* 駅の印は低解像度でも窓と車輪を分ける */
    fill(11);
    g.beginPath();
    g.roundRect(134, 78.5, 19, 13, 3);
    g.fill();
    fill(4);
    g.fillRect(138, 81, 11, 5);
    g.fillRect(138, 87, 3, 2);
    g.fillRect(146, 87, 3, 2);
    const txt = (s: string, x: number, y: number, size: number, c: number, ang = 0, bold = false) => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      fill(c);
      g.font = `${bold ? 700 : 500} ${size}px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",Meiryo,sans-serif`;
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.lineJoin = 'round';
      strokeC(4, 2);
      g.strokeText(s, 0, 0);
      g.fillText(s, 0, 0);
      g.restore();
    };
    txt('中央駅', 143, 71.5, 11, 9, 0, true);
    txt('市役所', 56, 52, 10, 9);
    txt('みなと公園', 166, 14, 11, 13, 0, true);
    txt('桜川', 236, 132, 10, 10, -0.38, true);
    txt('青葉通り', 152, 123, 10, 9, -0.54);
    txt('1丁目', 13, 48, 8, 12);
    txt('2丁目', 188, 93, 8, 12);
    txt('3丁目', 58, 195, 8, 12);
    txt('4丁目', 234, 160, 8, 12);
    txt('図書館', 56, 116, 10, 9);
    txt('郵便局', 276, 93, 10, 9);
  }
  const toMap = (sx: number, sy: number, st: MapSt): [number, number] => {
    const c = Math.cos(-st.a),
      s = Math.sin(-st.a),
      x = (sx - 160) / st.z,
      y = (sy - 90) / st.z;
    return [160 + x * c - y * s, 90 + x * s + y * c];
  };
  const toScr = (mx: number, my: number, st: MapSt): [number, number] => {
    const c = Math.cos(st.a),
      s = Math.sin(st.a),
      x = mx - 160,
      y = my - 90;
    return [160 + (x * c - y * s) * st.z, 90 + (x * s + y * c) * st.z];
  };
  return {
    key: 'map',
    init() {
      mask ??= makeMask(-90, -70, 500, 320, 7, PAL, draw);
    },
    state: (t, mv) => ({ a: mv ? 0.24 * Math.sin(t * 0.25) : 0.08, z: mv ? 1 + 0.12 * Math.sin(t * 0.17) : 1.05 }),
    top(sx, sy, st) {
      const [mx, my] = toMap(sx, sy, st);
      return (mask ? mask.at(mx, my) : 0) || 1;
    },
    shade: (id) => C[id - 1],
    prev(_id, sx, sy, st, ps) {
      const [mx, my] = toMap(sx, sy, st);
      return toScr(mx, my, ps);
    },
  };
}

/* ===================== 光る金属（波板の床・金属の球・手すり） =====================
   目の高さ 1.2 m。灯りが動き、波板の山と球に細い光が映る */
interface MetalSt {
  /** カメラの横の位置 [m] */
  cx: number;
  /** 灯りの位置 [m]（カメラの足もとが原点、y 上、z 奥） */
  lx: number;
  ly: number;
  lz: number;
}
type V3 = [number, number, number];
function metal(): Scene<MetalSt> {
  const HZ = 66,
    F = 200,
    KZ = 240;
  const I = { WALL: 1, TUBE: 2, FLOOR: 3, BALL: 4, RAIL: 5, POST: 6 };
  const BZ = 3.4,
    RZ = 6,
    WZ = 14;
  const yOf = (z: number) => HZ + KZ / z;
  const radius = 0.57,
    BR = (F * radius) / BZ,
    BY = yOf(BZ) - BR,
    BX = 205,
    ballX = ((BX - 160) * BZ) / F;
  const RB = yOf(RZ),
    RT = RB - (F * 1.2) / RZ,
    RM = RB - (F * 0.5) / RZ,
    RTH = (F * 0.045) / RZ,
    PW = (F * 0.05) / RZ;
  const sh = (z: number, st: MetalSt) => (-F * st.cx) / z;
  const norm = (v: V3): V3 => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** 点 P の明るさ（Blinn-Phong）。n 法線、base 地の色、ex 鋭さ、ks 強さ */
  function lit(P: V3, n: V3, base: RGB, ex: number, ks: number, st: MetalSt): RGB {
    const L = norm([st.lx - P[0], st.ly - P[1], st.lz - P[2]]),
      V = norm([st.cx - P[0], 1.2 - P[1], -P[2]]),
      H = norm([L[0] + V[0], L[1] + V[1], L[2] + V[2]]),
      nd = Math.max(0, dot(n, L)),
      sp = Math.max(0, dot(n, H)) ** ex * ks;
    return [base[0] * (0.18 + 0.7 * nd) + sp, base[1] * (0.18 + 0.7 * nd) + sp, base[2] * (0.2 + 0.7 * nd) + sp * 0.95];
  }
  /** 上半球には天井の照明と壁、下半球には床に届いた位置の波板を映す */
  function env(R: V3, P: V3): RGB {
    if (R[1] >= 0) {
      const h = R[1];
      if (Math.abs(h - 0.56) < 0.045 && Math.abs(R[0]) > 0.08 && Math.abs(R[0]) < 0.79) return [1.4, 1.4, 1.3];
      if (h > 0.7) return mix([0.12, 0.17, 0.25], [0.54, 0.67, 0.8], (h - 0.7) / 0.3);
      return mix([1, 0.89, 0.69], [0.19, 0.24, 0.34], sstep(0, 0.52, h));
    }
    const x = P[0] - (P[1] * R[0]) / R[1],
      stripe = 0.12 * Math.cos((x * TAU) / 0.2) * sstep(0, -0.45, R[1]),
      s = (0.3 + stripe + 0.35 * R[1] ** 2) * sstep(-0.1, 0.35, P[1]);
    return [s, s * 1.09, s * 1.23];
  }
  const lampX = (x: number, st: MetalSt) => Math.abs(Math.abs(x - sh(WZ, st) - 160) - 76);
  return {
    key: 'metal',
    init() {},
    state(t, mv) {
      const u = mv ? t : 2;
      return {
        cx: mv ? 0.25 * Math.sin(t * 0.3) : 0,
        lx: 1.6 * Math.sin(u * 0.45),
        ly: 1.4,
        lz: 9 + 3 * Math.cos(u * 0.45),
      };
    },
    top(sx, sy, st) {
      let id = sy < yOf(WZ) ? I.WALL : I.FLOOR;
      if (Math.abs(sy - 21) < 0.9 && lampX(sx, st) < 53) id = I.TUBE;
      if (Math.abs(sy - RT) < RTH || Math.abs(sy - RM) < RTH) id = I.RAIL;
      const px = sx - sh(RZ, st);
      if (sy > RT - RTH && sy < RB && Math.abs(px - 56 * Math.round(px / 56)) < PW) id = I.POST;
      if (Math.hypot(sx - BX - sh(BZ, st), sy - BY) < BR) id = I.BALL;
      return id;
    },
    shade(id, sx, sy, st) {
      switch (id) {
        case I.WALL: {
          const x = lampX(sx, st),
            d = sy - 21;
          /* 天井から吊った照明の枠・壁の継ぎ目・巾木 */
          if ((d < -1 && d > -4 && x < 55) || (d < -4 && Math.abs(x - 39) < 0.7)) return [0.08, 0.1, 0.14];
          if (sy > yOf(WZ) - 3 || x > 75 || x < 0.7) return [0.13, 0.17, 0.22];
          const glow = 1 / (1 + (d * d + Math.max(0, x - 49) ** 2) / 150);
          return mix([0.13, 0.18, 0.26], [0.84, 0.85, 0.84], 0.56 * glow + 0.14 * (sy / HZ));
        }
        case I.TUBE:
          return [1, 0.98, 0.9];
        case I.FLOOR: {
          /* 波板: 0.2 m ごとの山。山の傾きで法線が傾く */
          const z = KZ / (sy - HZ),
            X = ((sx - 160) * z) / F + st.cx,
            s = 0.9 * Math.cos((X * TAU) / 0.2);
          const floor = lit([X, 0, z], norm([-s, 1, 0]), [0.36, 0.43, 0.54], 90, 1.6, st);
          /* 球の接地部から光源の反対側へ影を伸ばす */
          if (z < BZ + radius) {
            const dz = BZ - z,
              dx = X - ballX - ((ballX - st.lx) * dz) / (st.lz - BZ),
              shadow = sstep(0.52, 0.1, dx * dx + 0.55 * dz * dz);
            return mix(floor, [0.02, 0.03, 0.06], shadow);
          }
          return floor;
        }
        case I.BALL: {
          const bx = BX + sh(BZ, st),
            nx = (sx - bx) / BR,
            ny = -(sy - BY) / BR,
            nz = -Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
          const n: V3 = [nx, ny, nz],
            R: V3 = [-2 * nz * nx, -2 * nz * ny, 1 - 2 * nz * nz];
          const P: V3 = [ballX + nx * radius, radius + ny * radius, BZ + nz * radius];
          const e = env(R, P),
            l = lit(P, n, [0.05, 0.05, 0.05], 2400, 4, st);
          const rim = 0.52 * (1 + nz) ** 3;
          return [e[0] + l[0] + rim, e[1] + l[1] + rim, e[2] + l[2] + rim];
        }
        case I.RAIL: {
          const cy = Math.abs(sy - RT) < RTH ? RT : RM,
            u = (sy - cy) / RTH,
            n: V3 = [0, -u, -Math.sqrt(Math.max(0, 1 - u * u))];
          const l = lit([((sx - 160) * RZ) / F + st.cx, cy === RT ? 1.2 : 0.5, RZ], n, [0.5, 0.52, 0.55], 500, 3, st);
          return mix(l, [0.83, 0.9, 1], sstep(0.1, -0.8, u));
        }
        case I.POST: {
          const px = sx - sh(RZ, st),
            u = (px - 56 * Math.round(px / 56)) / PW,
            n: V3 = [u, 0, -Math.sqrt(Math.max(0, 1 - u * u))];
          const l = lit([((sx - 160) * RZ) / F + st.cx, 0.6, RZ], n, [0.5, 0.52, 0.55], 500, 3, st);
          return mix(l, [0.64, 0.72, 0.84], sstep(0.55, 0, Math.abs(u + 0.4)));
        }
      }
      return [1, 0, 1];
    },
    prev(id, sx, sy, st, ps) {
      const d = (z: number): [number, number] => [sx + (F * (st.cx - ps.cx)) / z, sy];
      if (id === I.WALL || id === I.TUBE) return d(WZ);
      if (id === I.FLOOR) return d(KZ / (sy - HZ));
      if (id === I.BALL) return d(BZ);
      return d(RZ);
    },
  };
}

export type SceneKey = 'hill' | 'map' | 'metal';
// biome-ignore lint/suspicious/noExplicitAny: 場面ごとに状態の型が違う
export const SCENES: Record<SceneKey, Scene<any>> = { hill: hill(), map: map(), metal: metal() };
