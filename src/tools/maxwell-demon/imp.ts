/**
 * 悪魔の姿。足もとを原点にした高さ 36 の絵で、丸い顔・小さな角・点の目だけからなる。
 * 図形の一覧を 1 つだけ持ち、部屋の図（Canvas）と段の図（SVG）の両方で使う
 */

export interface Pose {
  /** 見ている向き。長さ 1 まで */
  gx: number;
  gy: number;
  /** 分子を見ている */
  look: boolean;
  /** 休んでいる（目を閉じる） */
  sleep: boolean;
  /** 扉を開けている度合い 0〜1。開けている間は少しはねる */
  pull: number;
  /** まばたき 0（開く）〜1（閉じる） */
  blink: number;
  /** 記録を消した直後の赤み 0〜1 */
  hot: number;
}
const CALM: Pose = { gx: 0, gy: 0, look: false, sleep: false, pull: 0, blink: 0, hot: 0 };

/** 塗る形（fill）か、線（line と太さ w） */
interface Part {
  d: string;
  fill?: string;
  line?: string;
  w?: number;
  /** 顔の部品。外の縁を付けない */
  inner?: boolean;
}
const BODY = [139, 92, 230],
  HEAT = [255, 111, 140],
  HORN = '#cdb4ff',
  INK = '#241243',
  FLUSH = '#ff7f9c',
  /** 姿のまわりの細い縁。壁や扉、明るい部屋の色から角を浮かせる */
  EDGE = '#2b1650',
  EDGE_W = 2.4;

/** 角の先の高さと顔の半径。置き場所を決めるのに使う */
export const TALL = 36;
export const HEAD = 13.5;
/** 目の高さ */
export const EYE_Y = -15;
const EYE_DX = 5,
  EYE_R = 2.3;

const n = (v: number): string => String(Math.round(v * 100) / 100);
const disc = (x: number, y: number, rx: number, ry = rx): string =>
  `M${n(x - rx)} ${n(y)}a${n(rx)} ${n(ry)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2 * rx)} 0Z`;
const SIDES = [-1, 1] as const;

/** 顔の動き: 見ている向きへ、顔の部品をまとめて寄せる */
const shift = (p: Pose): [number, number] => [p.gx * 4.2, p.gy * 3.4];
const hop = (p: Pose): number => -3.6 * p.pull;

/** 外へふくらんで、先が上を向く角 */
const HORNS: Part[] = SIDES.map((s) => ({
  d: `M${s * 4.2}-25Q${s * 8.4}-28.46 ${s * 7.6}-34.6Q${s * 13.4}-29.99 ${s * 9}-21.6Z`,
  fill: HORN,
  line: HORN,
  w: 1,
}));

/** 目・ほお・口 */
function face(p: Pose): Part[] {
  const [sx, sy] = shift(p),
    y = EYE_Y + sy,
    out: Part[] = [];
  for (const s of SIDES) {
    const x = s * EYE_DX + sx,
      r = EYE_R * (p.look ? 1.2 : 1);
    out.push(
      p.sleep
        ? { d: `M${n(x - 2.6)} ${n(y)}q2.6 2.6 5.2 0`, line: INK, w: 1.5 }
        : { d: disc(x, y, r, r * 1.18 * Math.max(0.16, 1 - p.blink)), fill: INK },
    );
  }
  /* 記録を消した熱で、ほおが赤くなる。薄く残ると汚れに見えるので、途中で消す */
  if (p.hot > 0.25)
    for (const s of SIDES) {
      const r = 2.9 * Math.min(1, p.hot * 1.6);
      out.push({ d: disc(s * (EYE_DX + 3.4) + sx * 0.8, y + 4, r, r * 0.72), fill: FLUSH });
    }
  const w = p.sleep ? 1.6 : 3.1;
  out.push({
    d: `M${n(sx - w)} ${n(y + 5.6)}Q${n(sx)} ${n(y + (p.sleep ? 6.2 : 8.3))} ${n(sx + w)} ${n(y + 5.6)}`,
    line: INK,
    w: 1.5,
  });
  return out.map((q) => ({ ...q, inner: true }));
}

/** 顔の色。記録を消した直後は少し赤い */
const skin = (hot: number): string =>
  `rgb(${BODY.map((v, i) => Math.round(v + (HEAT[i] - v) * hot * 0.12)).join(' ')})`;

/** 奥から手前の順に並べた形 */
const parts = (p: Pose): Part[] => [...HORNS, { d: disc(0, -14, HEAD), fill: skin(p.hot) }, ...face(p)];

/** (x, y) に足もとを置き、k 倍で描く */
export function imp(g: CanvasRenderingContext2D, x: number, y: number, k: number, p: Pose): void {
  g.save();
  g.translate(x, y + hop(p) * k);
  g.scale(k, k);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const list = parts(p).map((q) => ({ ...q, path: new Path2D(q.d) }));
  g.strokeStyle = EDGE;
  for (const q of list) {
    if (q.inner) continue;
    g.lineWidth = (q.w ?? 0) + EDGE_W;
    g.stroke(q.path);
  }
  for (const q of list) {
    if (q.fill) {
      g.fillStyle = q.fill;
      g.fill(q.path);
    }
    if (q.line) {
      g.strokeStyle = q.line;
      g.lineWidth = q.w ?? 1;
      g.stroke(q.path);
    }
  }
  g.restore();
}
/** 段の図に置く悪魔 */
export function impSvg(x: number, y: number, k: number, over: Partial<Pose> = {}): string {
  const p = { ...CALM, ...over },
    list = parts(p),
    path = (d: string, fill: string, line = '', w = 0) =>
      `<path d="${d}" fill="${fill}"${line ? ` stroke="${line}" stroke-width="${n(w)}"` : ''}/>`;
  return `<g transform="translate(${x} ${n(y + hop(p) * k)}) scale(${k})" stroke-linecap="round" stroke-linejoin="round">${list
    .filter((q) => !q.inner)
    .map((q) => path(q.d, 'none', EDGE, (q.w ?? 0) + EDGE_W))
    .join('')}${list.map((q) => path(q.d, q.fill ?? 'none', q.line, q.w)).join('')}</g>`;
}
/** 見ている側の目の位置 */
export function eyeAt(p: Pose): [number, number] {
  const [sx, sy] = shift(p);
  return [sx + Math.sign(p.gx) * EYE_DX, EYE_Y + sy + hop(p)];
}
