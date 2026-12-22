/**
 * 振り子時計の図の塗り: 真ちゅう（時計の輪列）・銅色（時打ちの輪列）・銀色（表輪列）・鋼（かな・レバー・振り子の竿）。
 * 形と動きは fig-train.ts・fig-escape.ts・fig-strike.ts が決め、ここは渡された道や点を金属の質感で塗るだけにする。
 * 光は左上に固定するので、部品が回っても明るい向きは変わらない
 */

import { circ, type Fit } from './fig';
import { type Pt, TAU, type Train } from './model';

type G = CanvasRenderingContext2D;
/** 暗い所・中間・明るい所・縁の線 */
export type Metal = readonly [lo: string, mid: string, hi: string, edge: string];
export const BRASS: Metal = ['#96712a', '#cfa548', '#fbeebc', '#5b4212'],
  ROSE: Metal = ['#8b4b2e', '#cb8159', '#fbd9c2', '#54270f'],
  STEEL: Metal = ['#4a525b', '#8b959f', '#f1f5f8', '#22272c'],
  SILVER: Metal = ['#8d95a6', '#c5ccd8', '#ffffff', '#4b5163'],
  BLUED: Metal = ['#1b2c66', '#3357ab', '#9dbcf5', '#0e1838'];
const LIFT: Metal = ['#6f7686', '#dfe4ee', '#ffffff', '#262b38'],
  WIRE: Metal = ['#2c3238', '#5b646d', '#c3ccd4', '#14181b'],
  SPRING_WIRE: Metal = ['#5c6b86', '#93a5c4', '#f4f8ff', '#000000'];
/** 輪列ごとの金属 */
export const metalOf = (tr: Train): Metal => (tr === 'st' ? ROSE : tr === 'mw' ? SILVER : BRASS);

const hex = (h: string): number[] => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
/** 2 つの色（#rrggbb）を t（0〜1）で混ぜる */
export const mix = (a: string, b: string, t: number): string => {
  const q = hex(b);
  return `rgb(${hex(a)
    .map((v, i) => Math.round(v + (q[i] - v) * t))
    .join(' ')})`;
};

/** 影。depth は板からの浮き [mm]。影のぼけとずれは拡大縮小の変換を受けないので、画素比を掛ける */
export function shadow(ctx: G, s: number, depth: number, alpha = 0.42): void {
  const k = depth * s * (ctx.getTransform().a || 1);
  ctx.shadowColor = `rgb(0 0 0 / ${alpha})`;
  ctx.shadowBlur = 0.55 * k;
  ctx.shadowOffsetX = 0.16 * k;
  ctx.shadowOffsetY = 0.34 * k;
}
export const noShadow = (ctx: G): void => {
  ctx.shadowColor = 'transparent';
};
const stops = (g: CanvasGradient, list: readonly (readonly [number, string])[]): CanvasGradient => {
  for (const [t, c] of list) g.addColorStop(t, c);
  return g;
};
/** 旋盤で削った面の光り方。(x, y) は中心（画面の座標） */
export const turned = (ctx: G, x: number, y: number, m: Metal): CanvasGradient =>
  stops(ctx.createConicGradient(-2.3, x, y), [
    [0, m[2]],
    [0.07, m[1]],
    [0.2, m[0]],
    [0.33, m[1]],
    [0.43, m[1]],
    [0.5, m[2]],
    [0.57, m[1]],
    [0.7, m[0]],
    [0.86, m[1]],
    [0.93, m[1]],
    [1, m[2]],
  ]);
/** 平らに磨いた面 */
const flat = (ctx: G, x: number, y: number, r: number, m: Metal): CanvasGradient =>
  stops(ctx.createLinearGradient(x - r * 0.6, y - r, x + r * 0.6, y + r), [
    [0, m[2]],
    [0.35, m[1]],
    [1, m[0]],
  ]);
/** 球や丸い頭 */
const ball = (ctx: G, x: number, y: number, r: number, c: readonly [string, string, string]): CanvasGradient =>
  stops(ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r), [
    [0, c[0]],
    [0.45, c[1]],
    [1, c[2]],
  ]);
const edge = (ctx: G, col: string, w = 0.8): void => {
  ctx.strokeStyle = col;
  ctx.lineWidth = w;
  ctx.stroke();
};
/** 面取り: 縁の内側を明るくしてから、縁の線を引く。縁が今の道と違うときは、縁の道を引く関数を outline に渡す */
function bevel(ctx: G, m: Metal, w: number, rule: CanvasFillRule = 'nonzero', outline?: () => void): void {
  ctx.save();
  ctx.clip(rule);
  if (outline) {
    ctx.beginPath();
    outline();
  }
  ctx.globalAlpha *= 0.6;
  edge(ctx, m[2], w);
  ctx.restore();
  edge(ctx, m[3]);
}
/** 今の道を、depth だけ浮いた面として塗る */
function plate(ctx: G, s: number, fill: CanvasGradient, depth: number, rule: CanvasFillRule = 'nonzero'): void {
  shadow(ctx, s, depth);
  ctx.fillStyle = fill;
  ctx.fill(rule);
  noShadow(ctx);
}

/* ===== 今の道を塗る。p は部品の中心、r は大きさ [mm] ===== */
/** 車・香箱の歯車の板（スポークの間は抜く） */
export function paintWheel(c: Fit, p: Pt, tr: Train, depth = 2.2): void {
  const m = metalOf(tr);
  c.ctx.save();
  plate(c.ctx, c.s, turned(c.ctx, c.X(p[0]), c.Y(p[1]), m), depth, 'evenodd');
  bevel(c.ctx, m, Math.max(1.4, 0.45 * c.s), 'evenodd');
  c.ctx.restore();
}
/** 香箱の底。ゼンマイの後ろに見える暗い面 */
export function paintBarrelFloor(c: Fit, p: Pt, r: number, tr: Train): void {
  const { ctx, X, Y, s } = c,
    x = X(p[0]),
    y = Y(p[1]),
    m = metalOf(tr);
  ctx.beginPath();
  circ(ctx, X, Y, s, p[0], p[1], r);
  ctx.fillStyle = stops(ctx.createRadialGradient(x, y, r * s * 0.23, x, y, r * s), [
    [0, mix(m[3], '#000000', 0.15)],
    [0.85, mix(m[3], '#000000', 0.45)],
    [1, '#0c0906'],
  ]);
  ctx.fill();
}
/** ゼンマイの鋼（今の道は渦巻きの線） */
export function paintMainspring(c: Fit, p: Pt): void {
  const { ctx, s } = c;
  edge(ctx, '#0b0f16', Math.max(1.1, 0.5 * s));
  ctx.strokeStyle = turned(ctx, c.X(p[0]), c.Y(p[1]), SPRING_WIRE);
  ctx.lineWidth = Math.max(0.7, 0.28 * s);
  ctx.stroke();
}
/** 旋盤で削った鋼: かな・香箱の芯・止め車のカム */
export function paintSteel(c: Fit, p: Pt, depth = 0, rim = false): void {
  const { ctx } = c;
  ctx.save();
  plate(ctx, c.s, turned(ctx, c.X(p[0]), c.Y(p[1]), STEEL), depth);
  if (rim) bevel(ctx, STEEL, 1.6);
  else edge(ctx, STEEL[3]);
  ctx.restore();
}
/** 平らに磨いた部品: アンクル・風切り・ゴングの台・吊り台。いくつかの形を重ねて 1 つに見せるときは、外側の縁だけを引く関数を outline に渡す */
export function paintFlat(c: Fit, p: Pt, r: number, m: Metal, depth: number, rim = 1.6, outline?: () => void): void {
  const { ctx, s } = c;
  ctx.save();
  plate(ctx, s, flat(ctx, c.X(p[0]), c.Y(p[1]), r * s, m), depth);
  bevel(ctx, m, rim, 'nonzero', outline);
  ctx.restore();
}
/** アンクルの爪。歯が当たっている間は赤く光る */
export function paintPallet(c: Fit, on: boolean): void {
  const { ctx } = c;
  ctx.save();
  if (on) {
    ctx.shadowColor = '#ff5a3c';
    ctx.shadowBlur = 3 * c.s * (ctx.getTransform().a || 1);
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
  }
  ctx.fillStyle = on ? '#ff4a30' : '#f4f6f8';
  ctx.fill();
  noShadow(ctx);
  edge(ctx, on ? '#8c1508' : STEEL[3]);
  ctx.restore();
}
/** 表輪列の車。前板の前にあり、後ろの機械が透けて見えるように薄く塗る */
export function paintMotion(c: Fit, p: Pt): void {
  const { ctx } = c;
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = turned(ctx, c.X(p[0]), c.Y(p[1]), SILVER);
  ctx.fill();
  ctx.globalAlpha = 0.95;
  edge(ctx, '#2f3547', 2.2);
  edge(ctx, '#eef1f8', 1.1);
  ctx.restore();
}

/* ===== 道も自分で引くもの ===== */
/** 振り子のおもり（半径 22 mm）。縁に段があり、中央は 14 mm までくぼむ */
export function paintBob(c: Fit, p: Pt): void {
  const { ctx, X, Y, s } = c,
    x = X(p[0]),
    y = Y(p[1]),
    ring = (r: number) => {
      ctx.beginPath();
      circ(ctx, X, Y, s, p[0], p[1], r);
    };
  ctx.save();
  ring(22);
  plate(ctx, s, turned(ctx, x, y, BRASS), 5);
  bevel(ctx, BRASS, 0.9 * s);
  ring(18.6);
  ctx.globalAlpha = 0.45;
  edge(ctx, BRASS[3], Math.max(1, 0.35 * s));
  ctx.globalAlpha = 1;
  ring(14);
  ctx.fillStyle = stops(ctx.createRadialGradient(x - 4 * s, y - 5 * s, 0, x, y, 14 * s), [
    [0, '#fff6d2'],
    [0.55, '#d9b257'],
    [1, '#a37b2b'],
  ]);
  ctx.fill();
  edge(ctx, BRASS[3]);
  ctx.restore();
}
/** レバーとハンマーの色。止めレバーは銅色、持ち上げレバーは白い鋼、ハンマーとほかのピンは鋼 */
export type Arm = 'lock' | 'lift' | 'ham';
const ARM: Record<Arm, Metal> = { lock: ROSE, lift: LIFT, ham: STEEL };
const trace = (c: Fit, pts: readonly Pt[]): void => {
  c.ctx.beginPath();
  for (const [i, p] of pts.entries()) {
    if (i) c.ctx.lineTo(c.X(p[0]), c.Y(p[1]));
    else c.ctx.moveTo(c.X(p[0]), c.Y(p[1]));
  }
};
/** レバー（幅 w mm の丸い棒） */
export function drawArm(c: Fit, pts: readonly Pt[], w: number, arm: Arm): void {
  const { ctx, s } = c,
    m = ARM[arm];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  trace(c, pts);
  shadow(ctx, s, 2.4);
  edge(ctx, m[3], Math.max(3, w * s + 1.8));
  noShadow(ctx);
  edge(ctx, m[1], Math.max(1.8, w * s));
  ctx.globalAlpha *= 0.75;
  edge(ctx, m[2], Math.max(0.7, w * s * 0.3));
  ctx.restore();
}
/** 丸い頭: ピン・支点の座・ハンマーの頭 */
export function drawKnob(c: Fit, p: Pt, r: number, arm: Arm, depth = 0): void {
  const { ctx, X, Y, s } = c,
    m = ARM[arm];
  ctx.save();
  ctx.beginPath();
  circ(ctx, X, Y, s, p[0], p[1], r);
  plate(
    ctx,
    s,
    ball(ctx, X(p[0]), Y(p[1]), Math.max(0.5, r * s), depth ? [m[2], m[1], m[3]] : [m[2], m[1], m[0]]),
    depth,
  );
  edge(ctx, m[3]);
  ctx.restore();
}
/** 振り子の竿 */
export function drawRod(c: Fit, a: Pt, b: Pt): void {
  const { ctx, s } = c;
  ctx.save();
  ctx.lineCap = 'round';
  trace(c, [a, b]);
  shadow(ctx, s, 3);
  edge(ctx, STEEL[3], Math.max(2.4, 1.44 * s + 1.2));
  noShadow(ctx);
  edge(ctx, '#aab3bd', Math.max(1.4, 1.44 * s));
  edge(ctx, '#ffffff', Math.max(0.6, 0.45 * s));
  ctx.restore();
}
/** ゴングの鋼線（今の道）。hit は打った直後 */
export function paintGong(c: Fit, hit: boolean): void {
  const { ctx, s } = c;
  ctx.save();
  shadow(ctx, s, 3);
  edge(ctx, hit ? '#8c1508' : WIRE[3], Math.max(2, 1.9 * s));
  noShadow(ctx);
  edge(ctx, hit ? '#ff5a3c' : WIRE[1], Math.max(1.3, 1.4 * s));
  edge(ctx, hit ? '#ffd0c4' : WIRE[2], Math.max(0.6, 0.4 * s));
  ctx.restore();
}
/** 香箱の角穴に差した巻き鍵。a は鍵の角（数学の向き） */
export function drawKey(c: Fit, p: Pt, a: number): void {
  const { ctx, X, Y, s } = c;
  ctx.save();
  ctx.translate(X(p[0]), Y(p[1]));
  ctx.rotate(-a);
  shadow(ctx, s, 6);
  ctx.fillStyle = turned(ctx, 0, 0, BRASS);
  for (const k of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(k * 7.2 * s, 0, 5.6 * s, 4.2 * s, 0, 0, TAU);
    ctx.ellipse(k * 7.6 * s, 0, 2.6 * s, 1.8 * s, 0, 0, TAU, true);
    ctx.fill('evenodd');
    edge(ctx, BRASS[3], 0.9);
  }
  ctx.beginPath();
  ctx.arc(0, 0, 3.1 * s, 0, TAU);
  ctx.fill();
  edge(ctx, BRASS[3], 0.9);
  ctx.restore();
}
/** 横から見た丸い物（展開図）。左右の端が暗く、左寄りに光の筋。x0〜x1 は画面の座標 */
export const side = (ctx: G, x0: number, x1: number, m: Metal): CanvasGradient =>
  stops(ctx.createLinearGradient(x0, 0, x1, 0), [
    [0, m[0]],
    [0.28, m[2]],
    [0.55, m[1]],
    [1, mix(m[0], m[3], 0.35)],
  ]);
