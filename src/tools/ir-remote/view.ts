/** 部屋を見る位置。画面の点と部屋の点を行き来する */
import { clamp } from '@lib/num/clamp';
import { ROOM } from './room';
import { add, cross, dot, type P3, sub, unit } from './vec';

const NEAR = 0.08;
const FAR = 14;

export class Eye {
  /** 目の位置と、奥・右・上の向き */
  pos: P3 = [0, 0, 0];
  private fw: P3 = [0, 0, -1];
  private rt: P3 = [1, 0, 0];
  private up: P3 = [0, 1, 0];
  /** 画面の半分の広がり（奥行き 1 のとき） */
  private half: [number, number] = [1, 1];
  readonly m = new Float32Array(16);

  /** 幅 w、高さ h の画面で、向きを yaw・pitch だけずらして見る。zoom が大きいほど広く写す */
  set(yaw: number, pitch: number, w: number, h: number, zoom = 1): void {
    const tall = h / w > 0.55;
    const to: P3 = tall ? [2.55, 0.55, 1.75] : [2.8, 0.36, 1.95];
    const r = tall ? 3.9 : 3.55;
    const y = yaw - 0.06;
    const p = pitch + 0.35;
    const at = add(to, [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)], r);
    this.pos = at.map((v, i) => clamp(v, 0.1, ROOM[i] - 0.1)) as P3;
    this.fw = unit(sub(to, this.pos));
    this.rt = unit(cross(this.fw, [0, 1, 0]));
    this.up = cross(this.rt, this.fw);
    const v = (tall ? 0.56 : 0.43) * zoom;
    const u = Math.min((v * w) / h, (tall ? 0.72 : 1) * zoom);
    this.half = [u, (u * h) / w];
    this.matrix();
  }

  private matrix(): void {
    const { m, pos, half } = this;
    for (let i = 0; i < 4; i++) {
      const g = (q: P3): number => (i < 3 ? q[i] : -dot(q, pos));
      const z = g(this.fw);
      m[i * 4] = g(this.rt) / half[0];
      m[i * 4 + 1] = g(this.up) / half[1];
      m[i * 4 + 2] = ((FAR + NEAR) / (FAR - NEAR)) * z - (i === 3 ? (2 * FAR * NEAR) / (FAR - NEAR) : 0);
      m[i * 4 + 3] = z;
    }
  }

  /** 部屋の点 → 0〜1 の画面（y は下向き）と奥行き */
  proj(p: P3): [number, number, number] {
    const v = sub(p, this.pos);
    const z = dot(v, this.fw);
    return [0.5 + dot(v, this.rt) / z / this.half[0] / 2, 0.5 - dot(v, this.up) / z / this.half[1] / 2, z];
  }

  /** 画面の点 → 高さ y の水平な面の x と z */
  floor(u: number, v: number, y: number): [number, number] {
    const d = add(add(this.fw, this.rt, (u * 2 - 1) * this.half[0]), this.up, (1 - v * 2) * this.half[1]);
    const t = Math.max(0.1, (y - this.pos[1]) / Math.min(-0.02, d[1]));
    return [this.pos[0] + d[0] * t, this.pos[2] + d[2] * t];
  }
}
