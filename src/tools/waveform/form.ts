/**
 * 波形の形と、地図の座標。
 * 地図の上は四角で、上の辺がパルス波（右端が矩形波）、下の辺がのこぎり波から三角波。その下は 1 点へすぼまり、先が正弦波。
 * 横に裏返した波形は倍音の大きさが同じで、同じ音に聞こえる。どの場所も違う音になるように、片側だけを置く
 */

/** 1 周期の波形。x は 0〜1、値は −1〜1 */
export type Fn = (x: number) => number;

export interface Form {
  /** 地図の横（0〜1）。右ほど左右の対称な形になる */
  x: number;
  /** 地図の縦。1 がパルス波、0 がのこぎり波から三角波、−1 が正弦波 */
  y: number;
  /** 階段の段の数。0 は階段にしない */
  steps: number;
}

/** 正弦波とみなす y の境目 */
const SINE_Y = -0.999;

/** パルス波の、高い側の時間の割合。50 % を超えると裏返しで同じ音になるので、そこまでにする */
export const dutyOf = (x: number): number => 0.05 + 0.45 * x;

/** 角の丸み（0〜1）。下へ行くほど高い倍音を減らす */
export const roundOf = (s: Form): number => (s.y <= SINE_Y ? 0 : Math.max(0, -s.y) ** 2);

/** 上り r・上の水平 h・下り f（割合。残りは下の水平）でできた台形。上りの始まりが x = 0 */
const trapezoid =
  (r: number, h: number, f: number): Fn =>
  (x0) => {
    const x = x0 - Math.floor(x0);
    if (x < r) return -1 + (2 * x) / r;
    if (x < r + h) return 1;
    if (x < r + h + f) return 1 - (2 * (x - r - h)) / f;
    return -1;
  };

/** 角を丸める前、段をつける前の形 */
export function baseOf(s: Form): Fn {
  if (s.y <= SINE_Y) return (x) => Math.sin(2 * Math.PI * x);
  const flat = Math.max(0, s.y),
    r = (1 - flat) * (1 - s.x / 2),
    t = trapezoid(r, flat * dutyOf(s.x), ((1 - flat) * s.x) / 2);
  return (x) => t(x + r / 2);
}

export const sameForm = (a: Form, b: Form): boolean =>
  (a.y < -0.99 && b.y < -0.99 ? 0 : Math.abs(a.x - b.x)) + Math.abs(a.y - b.y) < 0.004 && a.steps === b.steps;

export interface Preset extends Form {
  k: string;
  name: string;
}
const preset = (k: string, name: string, x: number, y: number, steps = 0): Preset => ({ k, name, x, y, steps });

/** 名前のある波形 */
export const PRESETS: readonly Preset[] = [
  preset('sine', '正弦波', 1, -1),
  preset('tri', '三角波', 1, 0),
  preset('saw', 'のこぎり波', 0, 0),
  preset('square', '矩形波', 1, 1),
  preset('p25', 'パルス波 25 %', 0.2 / 0.45, 1),
  preset('p12', 'パルス波 12.5 %', 0.075 / 0.45, 1),
  preset('trap', '台形波', 1, 0.5),
  preset('st', '階段状の三角波', 1, 0, 8),
  preset('ss', '階段状ののこぎり波', 0, 0, 6),
];

export function presetOf(k: string): Form {
  const p = PRESETS.find((q) => q.k === k);
  if (!p) throw new Error(`unknown preset: ${k}`);
  return { x: p.x, y: p.y, steps: p.steps };
}

/** 段をつける前の形の名前。名前のない形は空 */
function plainName({ x, y }: Form): string {
  if (y < -0.97) return '正弦波';
  if (y > 0.98) return x > 0.98 ? '矩形波' : `パルス波 ${(dutyOf(x) * 100).toFixed(0)} %`;
  const side = x > 0.98 ? '三角波' : x < 0.02 ? 'のこぎり波' : '';
  if (y > 0.02) return x > 0.98 ? '台形波' : '';
  if (y > -0.02) return side;
  return `角の丸い${side || '形'}`;
}

/** 画面に出す形の名前 */
export function nameOf(s: Form): string {
  const p = PRESETS.find((q) => sameForm(q, s));
  if (p) return p.name;
  const n = plainName(s);
  /* 上の辺の波形は水平な線だけでできているので、段をつけても変わらない */
  if (s.steps && s.y <= 0.98) return `階段状の${n || '形'}`;
  return n || '中間の形';
}

/* ---------- 地図の座標（図の viewBox） ---------- */

export const VW = 660;
export const VH = 526;
const MX = 84,
  MY = 70,
  MW = VW - MX * 2,
  MH = VH - MY * 2,
  /** 四角の部分の高さの割合 */
  TOP = 0.6;

export type Place = Pick<Form, 'x' | 'y'>;

export const pos = (s: Place): [number, number] =>
  s.y >= 0
    ? [MX + s.x * MW, MY + (1 - s.y) * TOP * MH]
    : [MX + (0.5 + (s.x - 0.5) * (1 + s.y)) * MW, MY + (TOP - s.y * (1 - TOP)) * MH];

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** pos の逆。地図の外は、いちばん近い高さと端に寄せる */
export function placeAt(px: number, py: number): Place {
  const u = (px - MX) / MW,
    v = clamp((py - MY) / MH, 0, 1),
    y = v <= TOP ? 1 - v / TOP : -(v - TOP) / (1 - TOP);
  if (y < -0.97) return { x: 1, y: -1 };
  return { x: clamp(y < 0 ? 0.5 + (u - 0.5) / (1 + y) : u, 0, 1), y };
}

/** 近くを押したら、ちょうどその形にする所 */
const SNAPS: readonly Place[] = [
  { x: 0, y: 1 },
  { x: 1, y: 1 },
  { x: 1, y: 0.5 },
  { x: 0, y: 0 },
  { x: 1, y: 0 },
];
/** placeAt に、名前のある形への吸い付きを加えたもの */
export function pickPlace(px: number, py: number): Place {
  for (const s of SNAPS) {
    const [x, y] = pos(s);
    if (Math.hypot(px - x, py - y) < 13) return s;
  }
  return placeAt(px, py);
}

/** 地図に波形の絵を置く所 */
export const NODES: readonly Place[] = [
  ...[1, 2 / 3, 1 / 3, 0].flatMap((y) => [0, 0.25, 0.5, 0.75, 1].map((x) => ({ x, y }))),
  ...[0, 0.5, 1].map((x) => ({ x, y: -0.5 })),
  { x: 1, y: -1 },
];

/** 地図の輪郭の角（右回り） */
export const CORNERS: readonly Place[] = [
  { x: 0, y: 1 },
  { x: 1, y: 1 },
  { x: 1, y: 0 },
  { x: 1, y: -1 },
  { x: 0, y: 0 },
];
