/** 奏者の位置のカメラ。選んだ面へ近づくときの動きと、画面の点から叩いた面を求める計算 */
import { cross, look, type M4, mul, norm, type P3, persp } from '@lib/gfx/solid';
import { frame, PIECES, type Piece, type PieceId, pieceOf, profile } from './pieces';

/** 奏者の目と、見る先 [mm] */
const EYE: P3 = [0, 1960, 1790],
  TO: P3 = [0, 548, 0];
/** 画角の半分の余接 */
const FOCAL = 1 / Math.tan((17 * Math.PI) / 180);
/** セット全体を映すときに広げる画角の倍率。手前のペダルまで入れる。縦に長い映像では、上下が余るので広げない */
const WIDE = { tall: 1.06, wide: 1.15 };
const mix = (a: P3, b: P3, u: number): P3 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];

export interface Spot {
  id: PieceId;
  /** 中心からの割合と向き */
  r: number;
  th: number;
}
/** バスドラムは、どこを押してもビータの当たる中央を叩く */
export const KICK: Spot = { id: 'kick', r: 0.06, th: 0 };

export class Camera {
  w = 1;
  h = 1;
  vp: M4 = new Float32Array(16);
  eye: P3 = EYE;

  /** 映像の大きさに合わせる。zoom は面 near への近づき方（0〜1）。縦に長い映像では離れて全体を入れる */
  aim(near: Piece | null, zoom: number): void {
    const asp = this.w / this.h,
      wide = Math.max(1, 1.62 / asp),
      back = 0.72 + 0.28 * wide;
    let eye: P3 = [EYE[0], EYE[1] * back, EYE[2] * back + (wide - 1) * 500],
      to: P3 = [TO[0], TO[1] - Math.min(130, (wide - 1) * 150), TO[2]],
      /* 幅 320 px 前後では、左右のシンバルが切れないように画角を広げる */
      fit =
        WIDE.tall +
        (WIDE.wide - WIDE.tall) * Math.min(1, Math.max(0, asp - 0.85) / 0.5) +
        0.4 * Math.max(0, 0.85 / asp - 1);
    if (near && zoom > 0) {
      const [dx, dy, dz] = near.id === 'kick' ? [12, 26, 600] : [near.c[0] < 0 ? 120 : -120, 420, 560],
        s = (near.R / 170) * Math.max(1, 1.25 / asp),
        u = zoom * zoom * (3 - 2 * zoom);
      eye = mix(eye, [near.c[0] + dx * s, near.c[1] + dy * s, near.c[2] + dz * s], u);
      to = mix(to, near.c, u);
      fit += (1 - fit) * u;
    }
    this.vp = mul(persp(FOCAL / fit, asp, 60, 9000), look(eye, to));
    this.eye = eye;
  }

  /** 点を画面の座標 [px] に移す */
  project(p: P3): [number, number] {
    const { vp: m, w, h } = this,
      q = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15],
      x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / q,
      y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / q;
    return [((x + 1) / 2) * w, ((1 - y) / 2) * h];
  }

  /** 画面の点を通る視線の向き */
  private ray(x: number, y: number): P3 {
    const m = this.vp,
      nx = (x / this.w) * 2 - 1,
      ny = 1 - (y / this.h) * 2,
      d = norm(
        cross(
          [m[0] - nx * m[3], m[4] - nx * m[7], m[8] - nx * m[11]],
          [m[1] - ny * m[3], m[5] - ny * m[7], m[9] - ny * m[11]],
        ),
      );
    return m[3] * d[0] + m[7] * d[1] + m[11] * d[2] < 0 ? [-d[0], -d[1], -d[2]] : d;
  }

  /** 画面の点にある面と、その場所。どの面でもなければ null。gap はハイハットを持ち上げている量 [mm] */
  pick(x: number, y: number, gap = 0): Spot | null {
    const e = this.eye,
      d = this.ray(x, y);
    let best: Spot | null = null,
      near = Number.POSITIVE_INFINITY;
    for (const p of PIECES) {
      const f = frame(p.c, p.n),
        [nx, ny, nz] = [f[4], f[5], f[6]],
        k = nx * d[0] + ny * d[1] + nz * d[2];
      if (Math.abs(k) < 1e-4) continue;
      const flat = (nx * (p.c[0] - e[0]) + ny * (p.c[1] - e[1]) + nz * (p.c[2] - e[2])) / k,
        up = profile(p),
        lift = p.id === 'hat' ? gap : 0;
      let t = 0,
        u = 0,
        v = 0,
        r = 1;
      /* 盛り上がりは中心からの距離で決まるので、求めた距離の高さで求め直す */
      for (let i = 0; i < (p.bell === undefined ? 1 : 8); i++) {
        t = flat + (up(Math.min(1, r)) + lift) / k;
        const q = [e[0] + d[0] * t - p.c[0], e[1] + d[1] * t - p.c[1], e[2] + d[2] * t - p.c[2]];
        u = q[0] * f[0] + q[1] * f[1] + q[2] * f[2];
        v = q[0] * f[8] + q[1] * f[9] + q[2] * f[10];
        r = Math.hypot(u, v) / p.R;
      }
      if (t < 0 || t > near || r > 1.06) continue;
      near = t;
      best = { id: p.id, r: Math.min(0.97, r), th: Math.atan2(v, u) };
    }
    if (best?.id === 'kick' || (!best && this.onShell(d))) return KICK;
    return best;
  }
  /** 視線がバスドラムの胴を通るか */
  private onShell(d: P3): boolean {
    const { c, R } = pieceOf('kick'),
      e = this.eye;
    for (let t = 600; t < 3600; t += 30) {
      const z = e[2] + d[2] * t;
      if (z < 40 && z > -480 && Math.hypot(e[0] + d[0] * t - c[0], e[1] + d[1] * t - c[1]) < R) return true;
    }
    return false;
  }
}
