/** 図に重ねる振動の矢印と、板の名前 */
import type { E4 } from './light';
/** 立体の点を図の点へ移すもの */
export interface Projector {
  px(p: [number, number, number]): [number, number, number];
}

export const LIGHT = '#ffd45e';
/** 点 (x, y, z) に、振動 e の跡（線か楕円）を大きさ r で描く */
export function swing(
  g: CanvasRenderingContext2D,
  st: Projector,
  x: number,
  y: number,
  z: number,
  e: E4,
  r: number,
  color = LIGHT,
): void {
  const p = Math.hypot(...e);
  if (p < 0.2) return;
  /* 長い軸の向き */
  const [xx, yy, xy] = [e[0] ** 2 + e[1] ** 2, e[2] ** 2 + e[3] ** 2, e[0] * e[2] + e[1] * e[3]];
  const a = 0.5 * Math.atan2(2 * xy, xx - yy);
  const round = Math.abs(e[0] * e[3] - e[1] * e[2]) / (p * p);
  const at = (u: number, v: number): [number, number] => {
    const q = st.px([x + u * r, y + v * r, z]);
    return [q[0], q[1]];
  };
  g.lineCap = g.lineJoin = 'round';
  const line = (w: number, c: string): void => {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    if (round > 0.06) {
      for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * 2 * Math.PI;
        const [c0, s0] = [Math.cos(t), Math.sin(t)];
        const q = at(e[0] * c0 - e[1] * s0, e[2] * c0 - e[3] * s0);
        g[i ? 'lineTo' : 'moveTo'](...q);
      }
    } else {
      const [cx, cy] = [Math.cos(a) * p, Math.sin(a) * p];
      const [A, B] = [at(cx, cy), at(-cx, -cy)];
      g.moveTo(...A);
      g.lineTo(...B);
      const d = Math.hypot(A[0] - B[0], A[1] - B[1]);
      if (d > 14) {
        const t = Math.atan2(A[1] - B[1], A[0] - B[0]);
        for (const [q, s] of [
          [A, 1],
          [B, -1],
        ] as const)
          for (const k of [2.55, -2.55]) {
            g.moveTo(...q);
            g.lineTo(q[0] + s * 6.5 * Math.cos(t + k), q[1] + s * 6.5 * Math.sin(t + k));
          }
      }
    }
    g.stroke();
  };
  line(5.5, 'rgb(8 11 15/.75)');
  line(2.4, color);
}
export function text(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size = 12.5,
  al: CanvasTextAlign = 'center',
  c = '#e6e8e4',
): void {
  g.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(8 11 15/.86)';
  g.lineWidth = 4;
  g.strokeText(s, x, y);
  g.fillStyle = c;
  g.fillText(s, x, y);
}
