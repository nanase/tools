/**
 * 大砲の間近から銀河系まで、続けて引けるカメラ。
 * 縮尺 scale は、図の短い辺の半分に当たる長さ [km]。位置は太陽を原点にした黄道座標で受け取る
 */
import { AU, CENTER, E_DIR, E_POS, G_C, G_N, G_R, KPC, PIVOT, R_E } from './space';
import type { Site } from './track';
import { add, cross, dot, mul, smoothLog, unit, type V } from './vec';

/** 画面の右・上・手前の向き */
type Axes = [V, V, V];
type Quat = [number, number, number, number];

/** 目から図の中心までの距離（図の短い辺の半分を 1 とする） */
export const FOCAL = 2.9;

const toQuat = ([a, b, c]: Axes): Quat => {
  const t = a[0] + b[1] + c[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(b[2] - c[1]) / s, (c[0] - a[2]) / s, (a[1] - b[0]) / s, s / 4];
  }
  if (a[0] > b[1] && a[0] > c[2]) {
    const s = Math.sqrt(1 + a[0] - b[1] - c[2]) * 2;
    return [s / 4, (b[0] + a[1]) / s, (c[0] + a[2]) / s, (b[2] - c[1]) / s];
  }
  if (b[1] > c[2]) {
    const s = Math.sqrt(1 + b[1] - a[0] - c[2]) * 2;
    return [(b[0] + a[1]) / s, s / 4, (c[1] + b[2]) / s, (c[0] - a[2]) / s];
  }
  const s = Math.sqrt(1 + c[2] - a[0] - b[1]) * 2;
  return [(c[0] + a[2]) / s, (c[1] + b[2]) / s, s / 4, (a[1] - b[0]) / s];
};
const toAxes = ([x, y, z, w]: Quat): Axes => [
  [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
  [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
  [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
];
/** 向き a から b へ、割合 t だけ回す */
function turn(a: Axes, b: Axes, t: number): Axes {
  const p = toQuat(a),
    q = toQuat(b),
    d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3],
    o = Math.acos(Math.min(1, Math.abs(d))),
    k = Math.sin(o),
    m = k < 1e-4 ? 1 - t : Math.sin((1 - t) * o) / k,
    n = (k < 1e-4 ? t : Math.sin(t * o) / k) * (d < 0 ? -1 : 1);
  return toAxes([p[0] * m + q[0] * n, p[1] * m + q[1] * n, p[2] * m + q[2] * n, p[3] * m + q[3] * n]);
}

/** x・y の面を、方角 yaw・見下ろす角度 pitch から見る向き。z が画面の上になる */
function look(x: V, y: V, z: V, yaw: number, pitch: number): Axes {
  const c = Math.cos(pitch),
    front = add(add(mul(x, c * Math.cos(yaw)), y, c * Math.sin(yaw)), z, Math.sin(pitch)),
    right = unit(cross(z, front));
  return [right, cross(front, right), front];
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** 0 から 1 へなめらかに移る。小さい側は x^1.5 なので、図の中心が弾を追い越さない */
const soft = (x: number): number => x ** 1.5 / (1 + x ** 6) ** 0.25;

export class Camera {
  scale = 1;
  /** 図の大きさと、縮尺の基準になる長さ・図の中心（どれも px） */
  w = 1;
  h = 1;
  half = 1;
  cx = 0;
  cy = 0;
  /** 操作に隠れる幅。中心を寄せる */
  pad = { l: 0, r: 0, t: 0, b: 0 };
  /** 利用者が回した角度 */
  yaw = 0;
  pitch = 0;
  site: Site = { up: E_DIR, side: E_POS };
  /** 大砲の高度 [km] */
  alt = 0;
  /** 砲口から見た砲耳の位置（scale で割った長さ）。砲身を回しても、台が画面で動かないようにする */
  muzzle: [number, number] = [0, 0];
  /** 狙っているときが 0、飛んでいるときが 1。飛ぶ間は大砲を左へ寄せる */
  fly = 0;
  /** 図の中心と、カメラの向き */
  target: V = [0, 0, 0];
  axes: Axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  private solarYaw = 3;
  private galaxyYaw = 0;

  /** 太陽系と銀河系の図を、向き dir へ飛ぶ弾が右へ進む方角から見る */
  face(dir: V, along: boolean): void {
    const f = cross(dir, [0, 0, 1]);
    this.solarYaw = Math.atan2(dot(f, E_DIR), -dot(f, E_POS)) - 0.25;
    this.galaxyYaw = along ? Math.PI - 0.9 : -0.9;
  }

  resize(w: number, h: number, pad: Camera['pad']): void {
    const iw = w - pad.l - pad.r,
      ih = h - pad.t - pad.b;
    Object.assign(this, { w, h, pad, half: Math.min(iw, ih) / 2, cx: pad.l + iw / 2, cy: pad.t + ih / 2 });
  }

  /** 縮尺が scale のときの図の中心。大砲・地球・太陽・銀河系の中心の順に移る */
  center(scale: number, earth: V, sun: V): V {
    const right = this.fly * 0.42 * smoothLog(scale, 0.018, 0.3),
      { up, side } = this.site,
      high = R_E + PIVOT + this.alt * 0.55 + scale * (0.27 - this.muzzle[1]),
      gun = add(mul(up, high), side, scale * (right - this.muzzle[0])),
      nearEarth = add(earth, gun, 1 - soft(scale / (1.55 * R_E))),
      a = soft(scale / (1.2 * AU)),
      b = soft(scale / (11 * KPC));
    return add(mul(add(mul(nearEarth, 1 - a), sun, a), 1 - b), CENTER, b);
  }

  update(earth: V, sun: V): void {
    const s = this.scale,
      { up, side } = this.site,
      ground = 1 - smoothLog(s, 2.2e5, 2.5e7),
      galaxy = smoothLog(s, 2e12, 3 * KPC);
    this.target = this.center(s, earth, sun);
    const solar = look(
      mul(E_POS, -1),
      E_DIR,
      [0, 0, 1],
      this.solarYaw + this.yaw,
      clamp(0.3 + this.pitch + smoothLog(s, 3e6, 2 * AU) * 0.62, -1.5, 1.5),
    );
    if (ground > 0) {
      const round = smoothLog(s, 40, 1.1 * R_E),
        /* 日本の形が分かるように、引くにつれて高い所から見下ろす */
        high = 0.02 + 0.6 * smoothLog(s, 50, 1100),
        low = clamp(high + this.pitch, 0.012 - 1.4 * round, 1.4);
      this.axes = turn(solar, look(cross(side, up), side, up, this.yaw, low), ground);
    } else if (galaxy > 0) {
      const yaw = (0.88 + this.yaw) * 0.6 + 0.35 + this.galaxyYaw;
      this.axes = turn(solar, look(mul(G_C, -1), mul(G_R, -1), G_N, yaw, clamp(0.92 + this.pitch, -1.5, 1.5)), galaxy);
    } else this.axes = solar;
  }

  /** カメラから見た位置（scale で割った長さ） */
  relative(p: V): V {
    const d = mul(add(p, this.target, -1), 1 / this.scale);
    return [dot(d, this.axes[0]), dot(d, this.axes[1]), dot(d, this.axes[2])];
  }
  /** 向きだけをカメラの座標に直す */
  toward(v: V): V {
    return [dot(v, this.axes[0]), dot(v, this.axes[1]), dot(v, this.axes[2])];
  }
  /** カメラから見た位置を、画面の px と手前への近さにする */
  screen(c: V): V {
    const k = (FOCAL / (FOCAL - c[2])) * this.half;
    return [this.cx + c[0] * k, this.cy - c[1] * k, c[2]];
  }
  project(p: V): V {
    return this.screen(this.relative(p));
  }
}

/** カメラから見た点 p が、中心 c・半径 r の球の裏に隠れるか */
export function behind(p: V, c: V, r: number): boolean {
  const eye: V = [0, 0, FOCAL],
    d = add(p, eye, -1),
    dist = Math.hypot(...d),
    o = add(eye, c, -1),
    b = dot(o, d) / dist,
    q = b * b - dot(o, o) + r * r * 0.998,
    hit = -b - Math.sqrt(q);
  return q > 0 && hit > 0 && hit < dist - 1e-4;
}
