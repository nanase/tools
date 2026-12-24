/** 粒の絵を 1 枚に並べた図。上の 2 段がハロゲン化銀の結晶 16 種、下の 2 段が現像でできた糸状の銀 16 種 */
import { mulberry32 } from '@lib/num/rng';

export const COLS = 8,
  ROWS = 4;
/** 1 つの絵の大きさ [px] */
const CELL = 128;
type Pt = [number, number];
type Rand = () => number;

/** 立方体・八面体・その角を落とした形を投影した輪郭の、角の数 */
const CORNERS = [6, 6, 4, 8, 6, 5, 6, 8];
/** 上の面の大きさ（輪郭に対する比）と、光の来る向き [rad] */
const TOP = 0.52,
  LIGHT = -2.2;

function trace(g: CanvasRenderingContext2D, p: readonly Pt[]): void {
  g.beginPath();
  for (const q of p) g.lineTo(...q);
  g.closePath();
}
function crystal(g: CanvasRenderingContext2D, r: Rand, kind: number): void {
  const n = CORNERS[kind % CORNERS.length],
    flat = 0.82 + r() * 0.18;
  const rim = Array.from({ length: n }, (_, i): Pt => {
    const a = (i / n) * 2 * Math.PI + (r() - 0.5) * 0.22,
      q = 50 * (0.9 + r() * 0.12);
    return [Math.cos(a) * q, Math.sin(a) * q * flat];
  });
  const c: Pt = [(r() - 0.5) * 18, (r() - 0.5) * 18],
    top = rim.map(([x, y]): Pt => [c[0] + (x - c[0]) * TOP, c[1] + (y - c[1]) * TOP]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      way = Math.atan2(rim[i][1] + rim[j][1], rim[i][0] + rim[j][0]),
      v = Math.round(104 + 64 * (1 + Math.cos(way - LIGHT)));
    trace(g, [rim[i], rim[j], top[j], top[i]]);
    g.fillStyle = `rgba(${v},${v + 2},${v - 10},.72)`;
    g.fill();
    g.strokeStyle = 'rgba(255,255,250,.35)';
    g.lineWidth = 1.4;
    g.stroke();
  }
  trace(g, top);
  g.fillStyle = 'rgba(214,217,202,.78)';
  g.fill();
  trace(g, rim);
  g.strokeStyle = 'rgba(52,58,56,.9)';
  g.lineWidth = 3.4;
  g.stroke();
}

/** 絡み合った糸 */
function silver(g: CanvasRenderingContext2D, r: Rand): void {
  const core = g.createRadialGradient(0, 0, 4, 0, 0, 44);
  core.addColorStop(0, 'rgba(12,12,14,.95)');
  core.addColorStop(0.62, 'rgba(12,12,14,.78)');
  core.addColorStop(1, 'rgba(12,12,14,0)');
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, 44, 0, 2 * Math.PI);
  g.fill();
  for (let k = 0; k < 34; k++) {
    let a = r() * 2 * Math.PI,
      x = (r() - 0.5) * 34,
      y = (r() - 0.5) * 34;
    g.beginPath();
    g.moveTo(x, y);
    const n = 7 + Math.floor(r() * 8);
    for (let i = 0; i < n; i++) {
      a += (r() - 0.5) * 2.3;
      /* 外へ出たら内へ折り返す */
      if (Math.hypot(x, y) > 46) a = Math.atan2(-y, -x) + (r() - 0.5);
      const to: Pt = [x + Math.cos(a) * 9, y + Math.sin(a) * 9];
      g.quadraticCurveTo(x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, ...to);
      [x, y] = to;
    }
    const v = Math.round(10 + r() * 34);
    g.strokeStyle = `rgba(${v},${v},${v + 3},.95)`;
    g.lineWidth = 2.6 + r() * 2.6;
    g.stroke();
    if (r() < 0.4) {
      g.strokeStyle = 'rgba(150,152,158,.35)';
      g.lineWidth = 0.9;
      g.stroke();
    }
  }
}

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2d');
  return [cv, g];
}
export function grainAtlas(): HTMLCanvasElement {
  const [cv, g] = sheet(CELL * COLS, CELL * ROWS);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (let i = 0; i < COLS * ROWS; i++) {
    const x = (i % COLS) * CELL,
      y = Math.floor(i / COLS) * CELL,
      r = mulberry32(i * 7919 + 5);
    g.save();
    g.beginPath();
    g.rect(x, y, CELL, CELL);
    g.clip();
    g.translate(x + CELL / 2, y + CELL / 2);
    if (i < COLS * 2) crystal(g, r, i);
    else silver(g, r);
    g.restore();
  }
  return cv;
}

/** フィルムの縁に焼き込まれたコマ番号と矢印。横は 38 mm、縦は上の縁と下の縁の 5.4 mm ずつを表す */
export const EDGE = { wide: 38000, high: 5400 } as const;
export function edgeMarks(): HTMLCanvasElement {
  const [cv, g] = sheet(2048, 512),
    k = cv.width / EDGE.wide;
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#fff';
  g.font = `700 ${1150 * k}px ui-monospace, monospace`;
  for (const [t, x, y] of [
    ['8', 9000, 80],
    ['8A', 27500, 80],
    ['▷ 8', 8200, 496],
    ['▷ 8A', 26500, 496],
  ] as const) {
    /* 縦と横で縮尺が違うので、文字を縦に合わせて伸ばす */
    g.setTransform(1, 0, 0, cv.height / 2 / EDGE.high / k, x * k, y);
    g.fillText(t, 0, 0);
  }
  return cv;
}
