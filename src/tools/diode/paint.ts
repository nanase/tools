/** 図に重ねて描く火花の光 */
import type { G } from '@lib/circuit/carrier';

/** 火花のまわりの光。k は明るさ（0〜1） */
export function glowAt(g: G, x: number, y: number, r: number, k: number): void {
  if (k < 0.01) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const R = r * 5.2,
    q = g.createRadialGradient(x, y, r * 0.1, x, y, R);
  q.addColorStop(0, `rgba(255,214,130,${Math.min(0.95, 0.9 * k + 0.05)})`);
  q.addColorStop(0.16, `rgba(255,190,96,${Math.min(0.8, 0.5 * k)})`);
  q.addColorStop(0.4, `rgba(255,160,70,${0.13 * k})`);
  q.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = q;
  g.fillRect(x - R, y - R, R * 2, R * 2);
  g.restore();
}
