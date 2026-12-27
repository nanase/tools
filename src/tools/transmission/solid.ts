/**
 * 変速機のページの図: 立体を描く道具。前半は斜め右から見た展開図、終わりの slab から後は真横から見る図に使う。
 * 軸の向きを x（右）、下を y、手前を z とし、画面の横は x − K·z で決める。z = 0 の面は真横から見た図と同じ位置になる。
 * 円筒の面の明るさは上下の位置だけで決まるので、歯の山・側面・谷をそれぞれ 1 つの縦のグラデーションで塗る
 */

import type { Colors, Fit, Trace } from './fig';
import { TAU } from './fig';

/** 手前へ 1 進むと画面で左へずれる量 */
export const K = 0.27;
export type Rgb = readonly [number, number, number];

const cache = new Map<string, Rgb>();
function rgb(col: string): Rgb {
  const hit = cache.get(col);
  if (hit) return hit;
  const h = col.trim().replace('#', ''),
    f = h.length === 3 ? [...h].map((c) => c + c).join('') : h,
    v = [0, 2, 4].map((i) => Number.parseInt(f.slice(i, i + 2), 16) || 0) as unknown as Rgb;
  cache.set(col, v);
  return v;
}
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** 影の側の持ち上げ。明るいテーマでは影を浅くする（mats が決める） */
let amb = 0;
/** 停止中の色。明るいテーマでは影をさらに浅くして、動いている部品より引っ込める */
let still: Rgb | null = null;
/** 作った色の文字列。色ごとに、明るさを 1/256 きざみで覚える（毎フレーム作り直すと重い） */
let memo = new WeakMap<Rgb, (string | undefined)[]>();
/** 明るさ l（1 で元の色、0 で黒、1 を超えると白へ寄せる） */
export function lit(c: Rgb, l: number): string {
  let m = memo.get(c);
  if (!m) {
    m = [];
    memo.set(c, m);
  }
  const q = Math.round(Math.max(0, Math.min(2, l)) * 256);
  m[q] ??= mixLit(c, q / 256);
  return m[q];
}
function mixLit(c: Rgb, l0: number): string {
  const a = c === still ? 0.5 : amb,
    l = l0 < 1 ? a + (1 - a) * l0 : l0,
    v = l <= 1 ? c.map((x) => x * l) : c.map((x) => x + (255 - x) * Math.min(1, l - 1));
  return `rgb(${v.map((x) => Math.round(x)).join(' ')})`;
}
export interface Mats {
  dark: boolean;
  bg: Rgb;
  pow: Rgb;
  spin: Rgb;
  stop: Rgb;
  fric: Rgb;
  slip: Rgb;
  pin: Rgb;
}
let last: { C: Colors; m: Mats } | null = null;
/** 状態ごとの基本の色。伝達は彩度の高い赤、空転は明るい鋼、停止は背景に近い鋼 */
export function mats(C: Colors): Mats {
  if (last?.C === C) return last.m;
  const bg = rgb(C.surface),
    dark = bg[0] + bg[1] + bg[2] < 380;
  const m: Mats = {
    dark,
    bg,
    pow: rgb(C.mPow),
    spin: rgb(C.mSpin),
    stop: rgb(C.mStop),
    fric: rgb(C.mFric),
    slip: rgb(C.slip),
    pin: dark ? [226, 230, 226] : [64, 74, 86],
  };
  last = { C, m };
  amb = dark ? 0 : 0.2;
  still = dark ? null : m.stop;
  memo = new WeakMap();
  return m;
}

/** 円筒の外側の面の明るさ。th は手前を 0、下を +90° とする角 */
const sun = (th: number) => 0.4 + 0.66 * Math.max(0, -0.62 * Math.sin(th) + 0.72 * Math.cos(th));
/** 上下の位置だけで決まる縦のグラデーション。f は角 → 明るさ */
export function vgrad(c: Fit, cy: number, r: number, col: Rgb, f: (th: number) => number): CanvasGradient {
  const g = c.ctx.createLinearGradient(0, c.Y(cy - r), 0, c.Y(cy + r));
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    g.addColorStop(u, lit(col, f(Math.asin(Math.max(-1, Math.min(1, 2 * u - 1))))));
  }
  return g;
}
/** 円筒の外側（手前の半分）の道 */
export function wall(c: Fit, x0: number, x1: number, cy: number, r: number): void {
  const { ctx, X, Y, s, sx } = c;
  ctx.beginPath();
  ctx.ellipse(X(x0), Y(cy), K * r * sx, r * s, 0, Math.PI / 2, Math.PI * 1.5);
  ctx.ellipse(X(x1), Y(cy), K * r * sx, r * s, 0, Math.PI * 1.5, Math.PI / 2, true);
  ctx.closePath();
}
/** 円板の右の面の道。half は手前の半分を切ったとき */
export function disc(c: Fit, x: number, cy: number, r: number, r0 = 0, half = false): void {
  const { ctx, X, Y, s, sx } = c,
    a0 = half ? -Math.PI / 2 : 0,
    a1 = half ? Math.PI / 2 : TAU;
  ctx.beginPath();
  ctx.ellipse(X(x), Y(cy), K * r * sx, r * s, 0, a0, a1);
  if (r0 > 0) {
    if (!half) ctx.moveTo(X(x) + K * r0 * sx, Y(cy));
    ctx.ellipse(X(x), Y(cy), K * r0 * sx, r0 * s, 0, a1, a0, true);
  }
  ctx.closePath();
}
/** 円筒（丸棒）。右の端の面も塗る */
export function rod(c: Fit, x0: number, x1: number, cy: number, r: number, col: Rgb, cap = 0.8): void {
  const { ctx } = c;
  wall(c, x0, x1, cy, r);
  ctx.fillStyle = vgrad(c, cy, r, col, (t) => sun(t));
  ctx.fill();
  disc(c, x1, cy, r);
  ctx.fillStyle = lit(col, cap);
  ctx.fill();
}
/** 手前の半分を切った筒の内側（奥の半分） */
export function bore(c: Fit, x0: number, x1: number, cy: number, r: number, col: Rgb): void {
  const { ctx, X, Y, s, sx } = c;
  ctx.beginPath();
  ctx.ellipse(X(x0), Y(cy), K * r * sx, r * s, 0, -Math.PI / 2, Math.PI / 2);
  ctx.ellipse(X(x1), Y(cy), K * r * sx, r * s, 0, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = vgrad(c, cy, r, col, (t) => 0.34 + 0.3 * (0.5 + 0.5 * Math.sin(t)));
  ctx.fill();
}
/** 切り口（z = 0 の面の長方形） */
export function cutRect(c: Fit, x0: number, y0: number, x1: number, y1: number, col: Rgb, l = 1.12): void {
  const { ctx } = c,
    x = c.X(x0),
    y = c.Y(y0),
    w = c.sx * (x1 - x0),
    h = c.s * (y1 - y0);
  ctx.fillStyle = lit(col, l);
  ctx.fillRect(x, y, w, h);
}
/** 角 a（手前が 0、下が +90°）・半径 r の点の画面の位置 */
export const at3 = (c: Fit, x: number, cy: number, r: number, a: number): [number, number] => [
  c.X(x - K * r * Math.cos(a)),
  c.Y(cy + r * Math.sin(a)),
];

/* ===== 部品の形（名前を出す範囲）。描いた面と同じ輪郭を、今の道に足す。向きはどれも右回りにそろえ、重ねても抜けないようにする ===== */
/** 円筒: 左の端の左半分から右の端の右半分まで */
export const cylP =
  (c: Fit, x0: number, x1: number, cy: number, r: number): Trace =>
  (g) => {
    const { X, Y, s, sx } = c;
    g.moveTo(X(x0), Y(cy + r));
    g.ellipse(X(x0), Y(cy), K * r * sx, r * s, 0, Math.PI / 2, Math.PI * 1.5);
    g.ellipse(X(x1), Y(cy), K * r * sx, r * s, 0, -Math.PI / 2, Math.PI / 2);
    g.closePath();
  };
/** 手前の半分を切った円筒: 切り口から右の端の右半分まで。r0 は中の空いた半径 */
export const halfP =
  (c: Fit, x0: number, x1: number, cy: number, r: number, r0 = 0): Trace =>
  (g) => {
    const { X, Y, s, sx } = c;
    g.moveTo(X(x0), Y(cy - r));
    g.ellipse(X(x1), Y(cy), K * r * sx, r * s, 0, -Math.PI / 2, Math.PI / 2);
    g.lineTo(X(x0), Y(cy + r));
    if (r0) {
      g.lineTo(X(x0), Y(cy + r0));
      g.ellipse(X(x1), Y(cy), K * r0 * sx, r0 * s, 0, Math.PI / 2, -Math.PI / 2, true);
      g.lineTo(X(x0), Y(cy - r0));
    }
    g.closePath();
  };
export const rectP =
  (c: Fit, x0: number, y0: number, x1: number, y1: number): Trace =>
  (g) =>
    g.rect(c.X(x0), c.Y(y0), c.X(x1) - c.X(x0), c.Y(y1) - c.Y(y0));
/** 多角形と円環（画面の座標） */
export const polyP =
  (pts: readonly (readonly [number, number])[]): Trace =>
  (g) => {
    for (const [i, [x, y]] of pts.entries()) i ? g.lineTo(x, y) : g.moveTo(x, y);
    g.closePath();
  };
export const ringP =
  (x: number, y: number, r: number, r0 = 0): Trace =>
  (g) => {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
    g.closePath();
    if (r0 > 0) {
      g.moveTo(x + r0, y);
      g.arc(x, y, r0, 0, TAU, true);
      g.closePath();
    }
  };

/** 回転の残像。draw は角ごとの模様、smear は速すぎるときにぼかした塗り。per は模様の周期の角 */
export function motion(
  ctx: CanvasRenderingContext2D,
  phi: number,
  dphi: number,
  per: number,
  now: number,
  on: boolean,
  draw: (ph: number) => void,
  smear: () => void,
): void {
  const a = Math.abs(dphi);
  if (!on || a < per * 0.18) {
    draw(phi);
    return;
  }
  if (a >= per * 1.5) {
    smear();
    ctx.globalAlpha = 0.5;
    draw(Math.sign(dphi) * now * per * 4);
    ctx.globalAlpha = 1;
    return;
  }
  const N = Math.min(5, Math.ceil(a / (per * 0.14)));
  smear();
  for (let k = 0; k < N; k++) {
    ctx.globalAlpha = Math.min(0.85, ((k + 1) / N) * 0.62);
    draw(phi - (dphi * (N - 1 - k)) / N);
  }
  ctx.globalAlpha = 1;
}

interface GearLook {
  /** 右の面の肉抜きの穴の数（0 はなし） */
  holes?: number;
  /** ドグの入る窓の角（なければ描かない） */
  slots?: number | null;
  slotR?: number;
  /** 影を落とす左隣の面の位置と半径 */
  on?: [number, number];
  /** 面の内側の輪（ハブ）の半径 */
  hub?: number;
  /** 歯の先の出・谷の深さ */
  ad?: number;
  de?: number;
  /** 手前の輪の内側の半径（くぼんだ面の外の縁） */
  rim?: number;
}
/** 歯車。phi は手前を 0、下を +90° とする角 */
export function gear3(
  c: Fit,
  x0: number,
  x1: number,
  cy: number,
  r: number,
  z: number,
  phi: number,
  dphi: number,
  col: Rgb,
  now: number,
  blur: boolean,
  o: GearLook = {},
): void {
  const { ctx, X, Y, s, sx } = c,
    { ad = 1.7, de = 2.2, hub = Math.min(9, r * 0.5), holes = 0, slots = null } = o,
    ra = r + ad,
    rr = r - de,
    pa = TAU / z,
    rim = o.rim ?? rr - Math.max(2.2, r * 0.1);
  const px = (x: number, rad: number, a: number) => X(x - K * rad * Math.cos(a)),
    py = (rad: number, a: number) => Y(cy + rad * Math.sin(a));

  /* 左隣の歯車の面へ落とす影 */
  if (o.on) {
    ctx.save();
    disc(c, o.on[0], cy, o.on[1]);
    ctx.clip();
    ctx.fillStyle = 'rgb(0 0 0 / .26)';
    wall(c, x0 - 3, x0 + 1, cy, ra + 1.4);
    ctx.fill();
    ctx.restore();
  }
  /* 谷と、歯の奥の円板 */
  wall(c, x0, x1, cy, rr);
  ctx.fillStyle = vgrad(c, cy, rr, col, (t) => sun(t) * 0.5);
  ctx.fill();
  const faceL = 0.86,
    face = ctx.createLinearGradient(0, Y(cy - ra), 0, Y(cy + ra));
  face.addColorStop(0, lit(col, faceL * 1.1));
  face.addColorStop(1, lit(col, faceL * 0.82));
  const land = vgrad(c, cy, ra, col, (t) => sun(t) * 1.04),
    flank = vgrad(c, cy, ra, col, (t) => (t < 0 ? 0.36 : 0.62));
  const top = 0.17,
    root = 0.29;
  const teeth = (ph: number) => {
    const k0 = Math.ceil((-Math.PI / 2 - ph) / pa - 0.5),
      k1 = Math.floor((Math.PI / 2 - ph) / pa + 0.5);
    ctx.beginPath();
    for (let k = k0; k <= k1; k++) {
      const a = ph + k * pa,
        sg = a > 0 ? -1 : 1,
        t = a + sg * top * pa,
        u = a + sg * root * pa;
      ctx.moveTo(px(x0, ra, t), py(ra, t));
      ctx.lineTo(px(x1, ra, t), py(ra, t));
      ctx.lineTo(px(x1, rr, u), py(rr, u));
      ctx.lineTo(px(x0, rr, u), py(rr, u));
      ctx.closePath();
    }
    ctx.fillStyle = flank;
    ctx.fill();
    ctx.beginPath();
    for (let k = k0; k <= k1; k++) {
      const a = ph + k * pa,
        t0 = Math.max(-Math.PI / 2, a - top * pa),
        t1 = Math.min(Math.PI / 2, a + top * pa);
      if (t0 >= t1) continue;
      ctx.moveTo(px(x0, ra, t0), py(ra, t0));
      ctx.lineTo(px(x1, ra, t0), py(ra, t0));
      ctx.lineTo(px(x1, ra, t1), py(ra, t1));
      ctx.lineTo(px(x0, ra, t1), py(ra, t1));
      ctx.closePath();
    }
    ctx.fillStyle = land;
    ctx.fill();
    ctx.beginPath();
    for (let k = 0; k < z; k++) {
      const a = ph + k * pa;
      for (const [rad, u] of [
        [rr, -root],
        [ra, -top],
        [ra, top],
        [rr, root],
      ]) {
        const xx = px(x1, rad, a + u * pa),
          yy = py(rad, a + u * pa);
        if (k === 0 && u === -root) ctx.moveTo(xx, yy);
        else ctx.lineTo(xx, yy);
      }
    }
    ctx.closePath();
    ctx.fillStyle = face;
    ctx.fill();
    ctx.strokeStyle = lit(col, 1.16);
    ctx.lineWidth = 0.7;
    ctx.stroke();
  };
  const smear = () => {
    const ga = ctx.globalAlpha;
    ctx.globalAlpha = ga * 0.6;
    wall(c, x0, x1, cy, ra - 0.4);
    ctx.fillStyle = vgrad(c, cy, ra, col, (t) => sun(t) * 0.8);
    ctx.fill();
    disc(c, x1, cy, ra - 0.4, rr);
    ctx.fillStyle = lit(col, faceL * 0.8);
    ctx.fill();
    ctx.globalAlpha = ga;
  };
  motion(ctx, phi, dphi, pa, now, blur, teeth, smear);

  /* 右の面: 輪の内側はくぼんだ面、中央はハブ */
  disc(c, x1, cy, rr);
  ctx.fillStyle = face;
  ctx.fill();
  if (rim > hub + 2.5) {
    const web = x1 - 1.8;
    ctx.save();
    disc(c, x1, cy, rim);
    ctx.clip();
    ctx.fillStyle = lit(col, 0.46);
    ctx.fill();
    disc(c, web, cy, rim);
    ctx.fillStyle = lit(col, 0.68);
    ctx.fill();
    if (holes || slots != null) {
      const n = slots != null ? 4 : holes,
        rm = slots != null ? (o.slotR ?? r * 0.5) : (rim + hub) / 2,
        rh = slots != null ? 0 : Math.min((rim - hub) * 0.32, rm * Math.sin(Math.PI / n) * 0.7),
        ph0 = slots ?? phi;
      const marks = (ph: number) => {
        ctx.beginPath();
        for (let k = 0; k < n; k++) {
          const a = ph + (k * TAU) / n;
          if (slots != null) {
            const w = 0.42;
            for (let i = 0; i <= 11; i++) {
              const q = i < 6 ? i : 11 - i,
                rad = i < 6 ? rm + 2.9 : rm - 2.9,
                t = a - w + (q * w) / 2.5;
              if (i) ctx.lineTo(px(web, rad, t), py(rad, t));
              else ctx.moveTo(px(web, rad, t), py(rad, t));
            }
            ctx.closePath();
          } else {
            const hx = px(web, rm, a),
              hy = py(rm, a);
            ctx.moveTo(hx + K * rh * sx, hy);
            ctx.ellipse(hx, hy, K * rh * sx, rh * s, 0, 0, TAU);
          }
        }
        ctx.fillStyle = lit(col, 0.3);
        ctx.fill();
      };
      motion(ctx, ph0, dphi, TAU / n, now, blur, marks, () => {
        ctx.globalAlpha = 0.45;
        disc(c, web, cy, rm + (rh || 2.9), rm - (rh || 2.9));
        ctx.fillStyle = lit(col, 0.42);
        ctx.fill();
        ctx.globalAlpha = 1;
      });
    }
    ctx.restore();
    rod(c, web, x1, cy, hub, col, faceL * 0.98);
  }
}
/** 軸。手前の面にスプラインの筋を流す */
export function shaft3(
  c: Fit,
  x0: number,
  x1: number,
  cy: number,
  r: number,
  phi: number,
  dphi: number,
  col: Rgb,
  now: number,
  blur: boolean,
): void {
  const { ctx, X, Y } = c;
  rod(c, x0, x1, cy, r, col);

  ctx.strokeStyle = lit(col, 0.42);
  ctx.lineWidth = 1;
  const n = 6,
    pa = TAU / n;
  motion(
    ctx,
    phi,
    dphi,
    pa,
    now,
    blur,
    (ph) => {
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const a = ph + k * pa,
          cs = Math.cos(a);
        if (cs < 0.15) continue;
        ctx.moveTo(X(x0 - K * r * cs), Y(cy + r * Math.sin(a)));
        ctx.lineTo(X(x1 - K * r * cs), Y(cy + r * Math.sin(a)));
      }
      ctx.stroke();
    },
    () => {},
  );
}

/* ===== 真横から見る図の、厚みのある板 ===== */
type G = CanvasRenderingContext2D;
/** 側面の色 */
export const edge = (c: Rgb): string => lit(c, 0.42);
/** 厚み d [px] の側面を描いてから、手前の面を塗る。path は今の変換で道を作る */
export function slab(
  ctx: G,
  path: () => void,
  d: number,
  side: string,
  face: string | CanvasGradient,
  rule: CanvasFillRule = 'nonzero',
): void {
  const n = Math.max(1, Math.round(d / 1.1));
  ctx.fillStyle = side;
  for (let i = n; i > 0; i--) {
    ctx.save();
    ctx.translate((d * 0.55 * i) / n, (d * i) / n);
    path();
    ctx.fill(rule);
    ctx.restore();
  }
  path();
  ctx.fillStyle = face;
  ctx.fill(rule);
}
/** 面のグラデーション（左上が明るい） */
export function sheen(ctx: G, x: number, y: number, r: number, col: Rgb, l = 0.9): CanvasGradient {
  const g = ctx.createLinearGradient(x - r * 0.6, y - r, x + r * 0.6, y + r);
  g.addColorStop(0, lit(col, l * 1.12));
  g.addColorStop(1, lit(col, l * 0.76));
  return g;
}
export const circle = (ctx: G, x: number, y: number, r: number, r0 = 0) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  if (r0) {
    ctx.moveTo(x + r0, y);
    ctx.arc(x, y, r0, 0, TAU, true);
  }
};
