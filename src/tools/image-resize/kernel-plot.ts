/** カーネルの曲線の描き方。位置と目盛りは client.ts の drawKernel が決め、ここは曲線だけを描く */
import { css, rgbOf } from './tint';

export interface KernelPlot {
  c: CanvasRenderingContext2D;
  /** 距離（元の画素）→ 重み。半径の外は 0 */
  k: (x: number) => number;
  /** 横軸の端の距離 */
  range: number;
  X: (x: number) => number;
  Y: (v: number) => number;
  /** 曲線と負の重みの色 */
  a: string;
  n: string;
}

const curve = (p: KernelPlot, n = 560): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = -p.range + (2 * p.range * i) / n;
    return [p.X(x), p.Y(p.k(x))];
  });
/** 曲線と 0 の線の間を塗る。sg が 1 なら正の側、-1 なら負の側 */
function area(p: KernelPlot, pts: readonly [number, number][], sg: number, fill: string | CanvasGradient): void {
  const { c } = p,
    z = p.Y(0);
  c.beginPath();
  c.moveTo(pts[0][0], z);
  for (const [x, y] of pts) c.lineTo(x, sg > 0 ? Math.min(z, y) : Math.max(z, y));
  c.lineTo(pts[pts.length - 1][0], z);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
function line(p: KernelPlot, pts: readonly [number, number][], w: number): void {
  const { c } = p;
  c.beginPath();
  for (const [x, y] of pts) c.lineTo(x, y);
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.stroke();
}

/** 重みの塗り分け: 曲線と 0 の線の間を塗り、負の重みは線も面も色を変える */
export function plotKernel(p: KernelPlot): void {
  const { c } = p,
    A = rgbOf(p.a),
    N = rgbOf(p.n),
    z = p.Y(0),
    pts = curve(p),
    ys = pts.map((v) => v[1]),
    g = c.createLinearGradient(0, Math.min(...ys), 0, z);
  g.addColorStop(0, css(A, 0.62));
  g.addColorStop(1, css(A, 0.12));
  area(p, pts, 1, g);
  area(p, pts, -1, css(N, 0.5));
  c.strokeStyle = p.a;
  line(p, pts, 2.6);
  /* 負の区間だけを上からなぞる */
  c.strokeStyle = p.n;
  let run: [number, number][] = [];
  for (const v of [...pts, null]) {
    if (v && v[1] > z + 0.05) run.push(v);
    else {
      if (run.length > 1) line(p, run, 3);
      run = [];
    }
  }
}
