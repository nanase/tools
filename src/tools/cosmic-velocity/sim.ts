/** 打ち出してからの時刻と縮尺を進める。画面がなくても動くので、テストでも使う */
import { Camera } from './camera';
import { AU, KPC, LY, R_E } from './space';
import type { Site, Track } from './track';
import { add, len, smooth, smoothLog, type V } from './vec';

/** 弾が 1 秒に、図の短い辺の半分の何倍進むか。[縮尺の常用対数, 倍率] */
const PACE: readonly [number, number][] = [
  [-1.8, 1.2],
  [-1, 3],
  [1.5, 3.8],
  [2.6, 2.3],
  [3.4, 1.05],
  [4.2, 0.8],
  [5.3, 1.5],
  [6.3, 2.8],
  [7.5, 2.8],
  [8.4, 1.5],
  [10, 1.9],
  [13, 3],
  [16.2, 2.4],
  [17.4, 1.3],
];
function pace(scale: number): number {
  const x = Math.log10(scale);
  let i = 0;
  while (i < PACE.length - 2 && x > PACE[i + 1][0]) i++;
  const [a, p] = PACE[i],
    [b, q] = PACE[i + 1];
  return p + (q - p) * smooth(x, a, b);
}

/** 大砲の絵の 1 目盛りの長さ [km] と、砲耳から砲口までの目盛りの数 */
const UNIT = 0.081e-3;
export const BARREL = 31;
/** 引ける縮尺の範囲 [km] */
export const RANGE: readonly [number, number] = [0.008, 3e18];

export class Sim {
  readonly cam = new Camera();
  track: Track | null = null;
  /** 打ち出してからの時刻 [秒] */
  t = 0;
  /** 打ち出す前の縮尺 */
  home = 0.011;
  /** 利用者が選んだ縮尺。0 なら弾に合わせて自動で引く */
  zoom = 0;
  /** 道の終わりに着いた */
  done = false;
  /** 動きを減らす */
  calm = false;
  /** 砲身の角度 [度] */
  angle = 30;
  /** 打ち出す前の地球の位置 */
  earth0: V = [0, 0, 0];
  private wait = 0;
  private growth = 0;
  /** 太陽系・銀河系の全体を見せるために引き始めてからの時間 */
  private widen = 0;
  /** 打ち出す前の縮尺へ戻る途中なら、戻り始めたときの縮尺 */
  private from = 0;
  private back = 0;
  private hurry = false;

  constructor(site: Site) {
    this.cam.site = site;
  }

  get returning(): boolean {
    return this.from > 0;
  }

  /** 大砲の絵の倍率。近くでは実物の大きさにし、離れても見える大きさに留める */
  gun(): number {
    const { cam } = this,
      s = cam.scale,
      least = (cam.w < 620 ? 0.95 : 1.15) * (1 - 0.5 * cam.fly * smoothLog(s, 0.03, 20));
    return Math.max((UNIT / s) * cam.half, least) * (1 - 0.35 * smoothLog(s, 2 * R_E, 6 * R_E));
  }

  launch(track: Track): void {
    this.track = track;
    this.t = 0;
    this.wait = 0.05;
    this.done = false;
    this.growth = 0;
    this.widen = 0;
    this.from = 0;
    /* 縮尺を選んでいたら、そこから引き始める */
    if (!this.zoom) this.cam.scale = this.home;
    this.zoom = 0;
  }
  /** 打ち出す前に戻す */
  reset(): void {
    if (!this.track) return;
    this.track = null;
    this.from = this.cam.scale;
    this.back = 0;
    this.zoom = 0;
    this.done = false;
  }
  /** 戻る途中なら、早く戻す */
  rush(): void {
    this.hurry = this.returning;
  }
  /** 縮尺を選ぶ。0 なら自動に戻す */
  pick(scale: number): void {
    this.from = 0;
    this.zoom = scale && Math.max(RANGE[0], Math.min(RANGE[1], scale));
  }

  earth(): V {
    return this.track ? this.track.earth(this.t) : this.earth0;
  }
  sun(): V {
    return this.track ? this.track.sun(this.t) : [0, 0, 0];
  }

  /** 遅い端末でも縮尺が弾に追いつくように、細かく分けて進める */
  advance(dt: number): void {
    const n = Math.max(1, Math.ceil(dt * 130));
    for (let i = 0; i < n; i++) this.step(dt / n);
  }

  private step(dt: number): void {
    const { cam, track } = this,
      size = cam.alt ? (BARREL * this.gun()) / cam.half : 0,
      a = (this.angle * Math.PI) / 180;
    cam.muzzle = [size * Math.cos(a), size * Math.sin(a)];
    if (!track) {
      this.rest(dt);
      cam.update(this.earth0, [0, 0, 0]);
      return;
    }
    if (this.wait > 0) this.wait -= dt;
    else if (!this.done) this.move(track, dt);
    cam.fly += (1 - cam.fly) * (1 - Math.exp(-dt * 3));
    const earth = this.earth(),
      sun = this.sun();
    cam.update(earth, sun);
    if (this.zoom) cam.scale *= (this.zoom / cam.scale) ** (1 - Math.exp(-dt * 9));
    else this.follow(track, dt);
    cam.update(earth, sun);
  }

  /** 打ち出す前。飛んだ後なら、決まった時間で大砲まで戻る */
  private rest(dt: number): void {
    const { cam } = this;
    cam.fly = 0;
    if (!this.from) {
      cam.scale *= ((this.zoom || this.home) / cam.scale) ** (1 - Math.exp(-dt * 7));
      return;
    }
    this.back += dt / (this.calm ? 0.02 : this.hurry ? 0.6 : 1.6);
    const k = smooth(this.back, 0, 1);
    cam.scale = this.from ** (1 - k) * this.home ** k;
    if (this.back >= 1) {
      this.from = 0;
      this.hurry = false;
    }
  }

  /** 弾が画面の上でほぼ同じ速さに見えるように、時刻を進める */
  private move(track: Track, dt: number): void {
    const { cam } = this,
      s = cam.scale,
      h = (4e-3 * s) / Math.max(track.speed, 5),
      from = (t: number): V => add(track.at(t), cam.center(s, track.earth(t), track.sun(t)), -1),
      v = len(add(from(this.t + h), from(this.t), -1)) / h;
    /* 図の中の速さが 0 に近い所で、時刻が進みすぎないようにする下限 [km/s] */
    const slow = 0.3 * track.speed,
      mid = slow + (1.6 - slow) * smoothLog(s, 1e5, 1e7),
      floor = mid + (150 - mid) * smoothLog(s, 2 * LY, 400 * LY),
      gain = track.leaveEarth < Infinity ? 1.4 - 0.4 * smoothLog(s, 3e5, 3e6) : 1;
    this.t += (dt * (this.calm ? 1.5 : 1) * pace(s) * gain * s) / Math.hypot(v, floor);
    if (this.t >= track.finish) {
      this.t = track.finish;
      this.done = true;
    }
  }

  /** 弾が図の余白をどれだけはみ出すか。1 でちょうど端 */
  private spill(track: Track): number {
    const { cam } = this,
      [px, py, depth] = cam.project(track.at(this.t));
    if (depth > 2.6) return 2;
    const x = px - cam.cx,
      y = py - cam.cy,
      { l, r, t, b } = cam.pad,
      wide = x > 0 ? cam.w - r - cam.cx : cam.cx - l,
      tall = y < 0 ? cam.cy - t : cam.h - b - cam.cy;
    return Math.max(Math.abs(x) / (wide * 0.88), Math.abs(y) / (tall * 0.9), 1e-6);
  }

  /** 弾が図から出ないように引く */
  private follow(track: Track, dt: number): void {
    const { cam } = this,
      s = cam.scale,
      stage = track.stage(this.t);
    let g = Math.min(12, 30 * Math.max(0, Math.log(this.spill(track)) + 0.12));
    if (stage === 2) {
      this.widen += dt;
      g = Math.max(g, 3 * smooth(this.widen, 0, 1.4) * (1 - smoothLog(s, 4.5 * KPC, 17 * KPC)));
    } else if (stage === 1 && track.leaveSun === Infinity) {
      this.widen += dt;
      g = Math.max(g, 2.4 * smooth(this.widen, 0, 1.4) * (1 - smoothLog(s, 0.7 * AU, 1.7 * AU)));
    }
    this.growth += (g - this.growth) * (1 - Math.exp(-dt * 40));
    cam.scale *= Math.exp(this.growth * dt);
  }
}
