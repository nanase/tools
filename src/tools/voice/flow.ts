/** 息の流れの粒: 狭い所で生まれて、口の外へ流れる */
import { random } from '@lib/num/rng';
import type { Head } from './head';

interface Dot {
  i: number;
  off: number;
  v: number;
  t: number;
  r: number;
}
export class Flow {
  private list: Dot[] = [];
  private owe = 0;
  get live(): boolean {
    return this.list.length > 0;
  }
  clear(): void {
    this.list = [];
  }
  /** src 番から、1 秒に rate 個 */
  step(dt: number, src: number, rate: number): void {
    this.owe += Math.min(240, rate) * dt;
    while (this.owe > 1) {
      this.owe--;
      this.add(src, 1);
    }
    for (const d of this.list) {
      d.i += d.v * dt * (d.i > 44 ? 0.8 : 1);
      d.t += dt;
    }
    this.list = this.list.filter((d) => d.t < 0.2 && d.i < 62);
  }
  add(src: number, n: number): void {
    for (let k = 0; k < n; k++)
      this.list.push({
        i: src + random() * 3,
        off: random() * 1.6 - 0.8,
        v: 62 + random() * 50,
        t: 0,
        r: 0.6 + random() * 0.7,
      });
  }
  /** g は cm の座標（y は上） */
  draw(g: CanvasRenderingContext2D, h: Head, color: string, edge: string): void {
    for (const d of this.list) {
      const at = (i: number): [number, number] => {
          const j = Math.min(43, Math.floor(Math.min(44, i))),
            f = Math.min(1, i - j),
            m = (k: number): [number, number] => [
              (h.out[k][0] + h.inn[k][0]) / 2 + ((h.out[k][0] - h.inn[k][0]) * d.off) / 2,
              (h.out[k][1] + h.inn[k][1]) / 2 + ((h.out[k][1] - h.inn[k][1]) * d.off) / 2,
            ],
            a = m(j),
            b = m(j + 1);
          if (i <= 44) return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          const o = i - 44;
          return [b[0] + o * 0.2, b[1] + d.off * o * 0.1 - o * 0.02];
        },
        p = at(d.i),
        q = at(Math.max(0, d.i - 2.2 * d.r));
      g.globalAlpha = Math.min(1, (0.2 - d.t) * 9);
      for (const [c, w] of [
        [edge, 0.24],
        [color, 0.15],
      ] as const) {
        g.strokeStyle = c;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(q[0], q[1]);
        g.lineTo(p[0], p[1]);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }
}
