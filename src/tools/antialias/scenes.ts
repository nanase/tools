/**
 * アンチエイリアスのページの場面。景色は 320 × 180 の座標で決める。
 * どの場面も top（一番手前の物の番号）・shade（その色）・prev（前のフレームでの位置）を持ち、
 * 手法（methods.ts）は点ごとにこれを呼んで画像を作る
 */
import type { RGB, Scene } from './methods';

const TAU = Math.PI * 2;
const mix = (a: RGB, b: RGB, u: number): RGB => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const hex = (h: string): RGB => [
  Number.parseInt(h.slice(1, 3), 16) / 255,
  Number.parseInt(h.slice(3, 5), 16) / 255,
  Number.parseInt(h.slice(5, 7), 16) / 255,
];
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
   目の高さ 1.6 m、焦点距離 200（景色の画素）。地面の行 y の奥行きは z = 320 / (y − 118) m。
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
    HEDGE_Z = 15,
    HOUSE_Z = 12,
    POLE_Z = 21;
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
    H0: 20,
  };
  const yOf = (z: number) => HZ + KZ / z;
  /* 風車: 奥行き z [m] の地面に立つ。高さ 80 m、羽 40 m */
  const MILLS = [
    { x: 205, z: 260, ph: 0.3 },
    { x: 268, z: 420, ph: 1.4 },
    { x: 128, z: 620, ph: 2.2 },
    { x: 300, z: 900, ph: 0.8 },
  ].map((m) => ({
    ...m,
    base: yOf(m.z),
    hub: yOf(m.z) - (F * 80) / m.z,
    L: (F * 40) / m.z,
    w: Math.max(0.7, (F * 2.2) / m.z),
  }));
  const farY = (x: number) => HZ - 7 - 5 * Math.sin(x * 0.02 + 0.4) - 3 * Math.sin(x * 0.051 + 2.1);
  const nearY = (x: number) => HZ - 2 - 6 * Math.sin(x * 0.011 + 2.6) - 2 * Math.sin(x * 0.04);
  /* 家・木・小道の色 */
  const HPAL = [
    '#e9e1cf',
    '#c9bfa8',
    '#b8afa0',
    '#8c2f22',
    '#6d2219',
    '#3b2b24',
    '#f4f1ea',
    '#33475b',
    '#6b4a32',
    '#7d7d78',
    '#4f5a3a',
    '#2f4f2a',
    '#3d6a33',
    '#58873f',
    '#5b4128',
    '#c8c1ae',
    '#a39a86',
  ];
  const HC = HPAL.map(hex);
  const HX = 58,
    HY = yOf(HOUSE_Z);
  let mask: Mask | null = null;
  /** 家（妻側を正面に、長い側の壁を右の奥へ）・左の木・玄関から手前への小道 */
  function drawHouse(g: CanvasRenderingContext2D): void {
    const P = (c: number, pts: number[]) => {
      g.fillStyle = HPAL[c];
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.closePath();
      g.fill();
    };
    const R = (c: number, x: number, y: number, w: number, h: number) => {
      g.fillStyle = HPAL[c];
      g.fillRect(x, y, w, h);
    };
    g.save();
    g.translate(HX, HY);
    P(15, [9, 0, 18, 0, 30, 60, 4, 60]);
    P(16, [9, 0, 18, 0, 18.5, 1.2, 8.6, 1.2]);
    R(14, -17.5, -14, 2.4, 14);
    for (const [x, y, r, c] of [
      [-16, -22, 9, 11],
      [-21, -16, 6.5, 11],
      [-11, -15, 6.5, 11],
      [-16, -24, 7.5, 12],
      [-19, -19, 5, 12],
      [-12.5, -20, 5.5, 13],
      [-15, -27, 4.5, 13],
    ]) {
      g.fillStyle = HPAL[c];
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    P(0, [0, -26, 28, -26, 28, 0, 0, 0]);
    P(1, [28, -26, 78, -23, 78, -1.2, 28, 0]);
    /* 板張りの線 */
    for (let k = 1; k < 9; k++) {
      const f = k / 9;
      R(2, 0, -26 + 26 * f, 28, 0.45);
      const yl = -26 + 26 * f,
        yr = -23 + 21.8 * f;
      P(2, [28, yl, 78, yr, 78, yr + 0.45, 28, yl + 0.45]);
    }
    /* 軒の影・基礎 */
    P(2, [28, -26, 78, -23, 78, -21.3, 28, -24.2]);
    P(9, [0, -1.6, 28, -1.6, 28, 0, 0, 0]);
    P(9, [28, -1.6, 78, -2.6, 78, -1.2, 28, 0]);
    /* 妻の三角と屋根（屋根材の重なり） */
    P(0, [-1, -26, 14, -41, 29, -26]);
    P(3, [14, -42.5, 66, -39.5, 82, -22.5, 30, -25.6]);
    for (let k = 1; k < 6; k++) {
      const u = k / 6,
        a = [14 + 16 * u, -42.5 + 16.9 * u],
        b = [66 + 16 * u, -39.5 + 17 * u];
      P(4, [a[0], a[1], b[0], b[1], b[0], b[1] + 0.5, a[0], a[1] + 0.5]);
    }
    /* 破風板 */
    g.strokeStyle = HPAL[5];
    g.lineWidth = 1.3;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(-2.5, -25.2);
    g.lineTo(14, -42.3);
    g.lineTo(30.5, -25.2);
    g.stroke();
    /* 煙突 */
    P(4, [50, -47, 56, -46.8, 56, -38.5, 50, -38.8]);
    P(5, [49.3, -48.2, 56.7, -48, 56.7, -46.6, 49.3, -46.8]);
    /* 妻の丸窓・玄関 */
    g.fillStyle = HPAL[6];
    g.beginPath();
    g.arc(14, -32, 3.4, 0, TAU);
    g.fill();
    g.fillStyle = HPAL[7];
    g.beginPath();
    g.arc(14, -32, 2.4, 0, TAU);
    g.fill();
    R(6, 8.2, -17.2, 11.6, 17.2);
    R(8, 9.4, -16, 9.2, 16);
    R(6, 17.2, -8.6, 1.1, 1.1);
    /* 長い側の窓 2 つ（枠・ガラス・桟） */
    for (const x of [36, 58]) {
      const t = (xx: number) => (xx - 28) * 0.06 * (1 - 0.29),
        b = (xx: number) => (xx - 28) * 0.06 * (1 - 0.75);
      P(6, [x, -18.5 + t(x), x + 13, -18.5 + t(x + 13), x + 13, -6.5 + b(x + 13), x, -6.5 + b(x)]);
      P(7, [x + 1.2, -17.3 + t(x), x + 11.8, -17.3 + t(x + 13), x + 11.8, -7.7 + b(x + 13), x + 1.2, -7.7 + b(x)]);
      P(6, [x + 6, -17.6 + t(x + 6), x + 7, -17.6 + t(x + 7), x + 7, -7.4 + b(x + 7), x + 6, -7.4 + b(x + 6)]);
      P(6, [x + 1, -12.6 + t(x), x + 12, -12.6 + t(x + 12), x + 12, -11.7 + t(x + 12), x + 1, -11.7 + t(x)]);
    }
    g.restore();
  }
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
    SKYB = hex('#f2a35e');
  return {
    key: 'hill',
    init() {
      mask ??= makeMask(20, HY - 56, 150, 120, 8, HPAL, drawHouse);
    },
    state: (t, mv) => ({ rot: mv ? t * 0.5 : 0.9, cx: mv ? 2 * Math.sin(t * 0.33) : 0 }),
    top(sx, sy, st) {
      let id = I.SKY;
      if (Math.hypot(sx - 172, sy - 104) < 13) id = I.SUN;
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
      if (sy > HZ + 0.25) id = KZ / (sy - HZ) > HEDGE_Z ? I.FIELD : I.LAWN;
      /* 生け垣: 奥行き 15 m、高さ 1.2 m、上は波打つ */
      const hy = yOf(HEDGE_Z),
        hx = sx - shift(HEDGE_Z, st);
      if (
        sy <= hy + 0.4 &&
        sy > hy - ((F * 1.2) / HEDGE_Z) * (0.8 + 0.2 * Math.sin(hx * 0.9) + 0.12 * Math.sin(hx * 2.3))
      )
        id = I.HEDGE;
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
          return u < 0.6 ? mix(SKYT, SKYM, u / 0.6) : mix(SKYM, SKYB, (u - 0.6) / 0.4);
        }
        case I.SUN:
          return [1, 0.9, 0.66];
        case I.FAR:
          return [0.42, 0.36, 0.45];
        case I.NEAR:
          return [0.24, 0.27, 0.27];
        case I.TOWER:
        case I.NAC:
          return [0.9, 0.89, 0.87];
        case I.BLADE:
          return [0.97, 0.96, 0.94];
        case I.FIELD: {
          /* 畝: 奥へ延びる列。0.8 m ごとに作物と土。遠いほどかすむ */
          const z = KZ / (sy - HZ),
            X = ((sx - 160) * z) / F + st.cx,
            f = X / 0.8 - Math.floor(X / 0.8);
          return mix(f < 0.55 ? [0.33, 0.45, 0.2] : [0.36, 0.27, 0.18], [0.55, 0.45, 0.42], sstep(60, 500, z) * 0.5);
        }
        case I.HEDGE:
          return [0.14, 0.25, 0.13];
        case I.LAWN: {
          /* 芝刈りの筋: 1.6 m ごとに濃さを変える */
          const z = KZ / (sy - HZ),
            X = ((sx - 160) * z) / F + st.cx,
            k = Math.floor(X / 1.6) & 1;
          return mix(k ? [0.33, 0.52, 0.23] : [0.38, 0.58, 0.26], [0.4, 0.52, 0.28], sstep(6, 15, z) * 0.5);
        }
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
      if (id === I.FIELD || id === I.LAWN) return dz(KZ / (sy - HZ));
      if (id === I.HEDGE) return dz(HEDGE_Z);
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
    '#e2dbcb',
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
    '#5a8a46',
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
    /* 街区 */
    fill(1);
    for (let x = -100; x < 420; x += 44) for (let y = -80; y < 260; y += 36) g.fillRect(x + 4, y + 4, 36, 28);
    /* 川 */
    strokeC(3, 13);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-100, 150);
    g.bezierCurveTo(40, 110, 120, 190, 220, 140);
    g.bezierCurveTo(300, 100, 360, 150, 420, 130);
    g.stroke();
    /* 道: 縁をすべて描いてから白を重ね、交差点で道どうしをつなげる。最後の 1 本は大通り */
    const ROADS: [number[], number, number, number][] = [];
    for (let x = -100; x < 420; x += 44) ROADS.push([[x + 2, -80, x + 2, 260], 3.2, 5, 4]);
    for (let y = -80; y < 260; y += 36) ROADS.push([[-100, y + 2, 420, y + 2], 3.2, 5, 4]);
    ROADS.push([[-80, 250, 400, -40], 6, 7, 6]);
    g.lineCap = 'butt';
    for (const [pts, w, cs] of ROADS) {
      strokeC(cs, w + 1.6);
      line(pts);
    }
    for (const [pts, w, , cf] of ROADS.slice(0, -1)) {
      strokeC(cf, w);
      line(pts);
    }
    /* 公園: 街区 4 つ分（中の道はない） */
    fill(5);
    g.fillRect(122.6, -6.6, 88.8, 73.2);
    fill(2);
    g.fillRect(124.4, -4.8, 85.2, 69.6);
    fill(13);
    for (const [x, y] of [
      [134, 30],
      [150, 40],
      [168, 28],
      [184, 46],
      [200, 30],
      [156, 56],
      [186, 58],
      [200, 50],
      [136, 52],
    ]) {
      g.beginPath();
      g.arc(x, y, 2.4, 0, TAU);
      g.fill();
    }
    {
      const [pts, w, , cf] = ROADS[ROADS.length - 1];
      strokeC(cf, w);
      line(pts);
    }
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
    /* 駅 */
    fill(11);
    g.beginPath();
    g.roundRect(126, 78, 18, 11, 2);
    g.fill();
    const txt = (s: string, x: number, y: number, size: number, c: number, ang = 0, bold = false) => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      fill(c);
      g.font = `${bold ? 700 : 500} ${size}px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",Meiryo,sans-serif`;
      g.textBaseline = 'middle';
      g.fillText(s, 0, 0);
      g.restore();
    };
    txt('駅', 130.5, 83.8, 8, 4, 0, true);
    txt('中央駅', 122, 70, 10, 9, 0, true);
    txt('市役所', 40, 54, 8.5, 9);
    txt('みなと公園', 146, 12, 9, 13, 0, true);
    txt('桜川', 250, 112, 10, 10, -0.35, true);
    txt('青葉通り', 182, 104, 8, 9, -0.54);
    txt('1丁目', 42, 84, 7, 12);
    txt('2丁目', 222, 120, 7, 12);
    txt('3丁目', 64, 196, 7, 12);
    txt('4丁目', 176, 172, 7, 12);
    txt('図書館', 60, 120, 7.5, 9);
    txt('郵便局', 238, 88, 7.5, 9);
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
    RZ = 6;
  const yOf = (z: number) => HZ + KZ / z;
  const BR = (F * 0.45) / BZ,
    BY = yOf(BZ) - BR,
    BX = 214;
  const RB = yOf(RZ),
    RT = RB - (F * 1.0) / RZ,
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
  /** 球に映る周り: 上は壁と灯り、下は床 */
  function env(R: V3): RGB {
    if (R[1] > 0) {
      if (Math.abs(R[1] - 0.42) < 0.014 || Math.abs(R[1] - 0.55) < 0.012) return [1.4, 1.4, 1.3];
      return mix([0.78, 0.8, 0.84], [0.3, 0.33, 0.4], clamp01(R[1] * 1.6));
    }
    const s = Math.cos((R[0] / -R[1]) * 40) > 0 ? 0.55 : 0.38;
    return [s, s * 1.04, s * 1.1];
  }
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
      let id = sy < HZ ? I.WALL : I.FLOOR;
      /* 天井の灯り: 細い光る管 2 本 */
      if ((Math.abs(sy - 20) < 0.7 && sx > 30 && sx < 150) || (Math.abs(sy - 30) < 0.7 && sx > 170 && sx < 300))
        id = I.TUBE;
      if (Math.abs(sy - RT) < RTH || Math.abs(sy - RM) < RTH) id = I.RAIL;
      const px = sx - sh(RZ, st);
      if (sy > RT - RTH && sy < RB && Math.abs(px - 56 * Math.round(px / 56)) < PW) id = I.POST;
      if (Math.hypot(sx - BX - sh(BZ, st), sy - BY) < BR) id = I.BALL;
      return id;
    },
    shade(id, sx, sy, st) {
      switch (id) {
        case I.WALL:
          return mix([0.12, 0.13, 0.17], [0.3, 0.32, 0.37], sy / HZ);
        case I.TUBE:
          return [1, 0.98, 0.9];
        case I.FLOOR: {
          /* 波板: 0.2 m ごとの山。山の傾きで法線が傾く */
          const z = KZ / (sy - HZ),
            X = ((sx - 160) * z) / F + st.cx,
            s = 0.9 * Math.cos((X * TAU) / 0.2);
          return lit([X, 0, z], norm([-s, 1, 0]), [0.42, 0.44, 0.47], 90, 1.6, st);
        }
        case I.BALL: {
          const bx = BX + sh(BZ, st),
            nx = (sx - bx) / BR,
            ny = -(sy - BY) / BR,
            nz = -Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
          const n: V3 = [nx, ny, nz],
            R: V3 = [-2 * nz * nx, -2 * nz * ny, 1 - 2 * nz * nz];
          const P: V3 = [
            ((bx - 160) * BZ) / F + st.cx + nx * 0.55,
            1.2 - ((BY - HZ) * BZ) / F + ny * 0.55,
            BZ + nz * 0.55,
          ];
          const e = env(R),
            l = lit(P, n, [0.05, 0.05, 0.05], 2400, 4, st);
          return [e[0] * 0.85 + l[0], e[1] * 0.85 + l[1], e[2] * 0.85 + l[2]];
        }
        case I.RAIL: {
          const cy = Math.abs(sy - RT) < RTH ? RT : RM,
            u = (sy - cy) / RTH,
            n: V3 = [0, -u, -Math.sqrt(Math.max(0, 1 - u * u))];
          return lit([((sx - 160) * RZ) / F + st.cx, 1, RZ], n, [0.5, 0.52, 0.55], 500, 3, st);
        }
        case I.POST: {
          const px = sx - sh(RZ, st),
            u = (px - 56 * Math.round(px / 56)) / PW,
            n: V3 = [u, 0, -Math.sqrt(Math.max(0, 1 - u * u))];
          return lit([((sx - 160) * RZ) / F + st.cx, 0.6, RZ], n, [0.5, 0.52, 0.55], 500, 3, st);
        }
      }
      return [1, 0, 1];
    },
    prev(id, sx, sy, st, ps) {
      const d = (z: number): [number, number] => [sx + (F * (st.cx - ps.cx)) / z, sy];
      if (id === I.WALL || id === I.TUBE) return [sx, sy];
      if (id === I.FLOOR) return d(KZ / (sy - HZ));
      if (id === I.BALL) return d(BZ);
      return d(RZ);
    },
  };
}

export type SceneKey = 'hill' | 'map' | 'metal';
// biome-ignore lint/suspicious/noExplicitAny: 場面ごとに状態の型が違う
export const SCENES: Record<SceneKey, Scene<any>> = { hill: hill(), map: map(), metal: metal() };
