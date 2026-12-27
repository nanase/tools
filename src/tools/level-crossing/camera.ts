/** カメラ。決めた視点の間をなめらかに移り、手でも回せる。手で回した視点は、建物・木・列車の中へ入れない */
import type { DragTo } from './drag';
import type { Cam } from './gfx';
import { add, clamp, ease, mix, scl, sub, TAU, type V3 } from './math';
import type { Solid } from './town';

/** at を中心にした向き a・見下ろす角度 e・距離 d */
interface Orbit {
  a: number;
  e: number;
  d: number;
  at: V3;
  fov: number;
}
const wayOf = (o: Orbit): V3 => {
  const c = Math.cos(o.e);
  return [Math.cos(o.a) * c, Math.sin(o.a) * c, Math.sin(o.e)];
};
const camOf = (o: Orbit, d = o.d): Cam => ({ eye: add(o.at, scl(wayOf(o), d)), at: o.at, fov: o.fov });
const orbitOf = (c: Cam): Orbit => {
  const v = sub(c.eye, c.at),
    d = Math.hypot(...v);
  return { a: Math.atan2(v[1], v[0]), e: Math.asin(clamp(v[2] / d, -1, 1)), d, at: c.at, fov: c.fov };
};
function between(a: Cam, b: Cam, t: number): Cam {
  const p = orbitOf(a),
    q = orbitOf(b),
    turn = ((((q.a - p.a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return camOf({
    a: p.a + turn * t,
    e: mix(p.e, q.e, t),
    d: Math.exp(mix(Math.log(p.d), Math.log(q.d), t)),
    at: add(scl(a.at, 1 - t), scl(b.at, t)),
    fov: mix(a.fov, b.fov, t),
  });
}
/** 建物と木から離しておく距離 */
const GAP = 0.6;
/** at から向き u へ d だけ離れるまでに、最初に物へ当たる距離。at を中に含む物は無視する */
export function clearTo(at: V3, u: V3, d: number, solids: readonly Solid[]): number {
  let best = d;
  for (const s of solids) {
    const p = sub(at, s.at);
    if (s.r) {
      const r = s.r + GAP,
        b = p[0] * u[0] + p[1] * u[1] + p[2] * u[2],
        c = p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - r * r,
        q = b * b - c;
      if (c > 0 && b < 0 && q > 0) best = Math.min(best, -b - Math.sqrt(q));
      continue;
    }
    let t0 = -Infinity,
      t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      const h = s.half[i] + GAP;
      if (Math.abs(u[i]) < 1e-6) {
        if (Math.abs(p[i]) > h) t0 = Infinity;
        continue;
      }
      const a = (-h - p[i]) / u[i],
        b = (h - p[i]) / u[i];
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 > 0 && t0 < t1) best = Math.min(best, t0);
  }
  return best;
}
/** 線路の上では、列車の屋根と架線の間より上まで目の高さを上げる */
export function overTrack([x, y, z]: V3): V3 {
  const k = clamp((5.4 - Math.abs(y)) / 1.7);
  return [x, y, Math.max(z, 4.6 * k * k * (3 - 2 * k))];
}

export class Camera implements DragTo {
  cam: Cam = { eye: [-10, -17, 4], at: [0, 0, 1.5], fov: 0.7 };
  private orbit: Orbit | null = null;
  /** 物に当たらないように縮めた距離 */
  private reach = 0;
  private from: Cam | null = null;
  private k = 1;
  private key = '';
  /** 次の視点へは、移らずに切り替える */
  jump = false;

  constructor(
    private readonly solids: readonly Solid[],
    /** 動きを減らす設定 */
    public calm: boolean,
  ) {}
  /** 手で動かしたか */
  get free(): boolean {
    return !!this.orbit;
  }
  /** 手で動かした視点を、決めた視点へ戻す */
  release(): void {
    this.orbit = null;
  }
  /** 決めた視点に着いたか */
  get settled(): boolean {
    return !this.from;
  }
  /** key が変わったら今の視点から移る。離れた場所へは切り替える。戻り値は切り替えたか */
  aim(key: string, want: Cam, dt: number): boolean {
    const { jump } = this;
    let cut = false;
    this.jump = false;
    if (jump || key !== this.key) {
      const far =
        jump || Math.hypot(...sub(want.at, this.cam.at)) > 34 || Math.hypot(...sub(want.eye, this.cam.eye)) > 60;
      cut = far && this.key !== '';
      this.from = this.calm || far || !this.key ? null : this.cam;
      this.k = 0;
      this.key = key;
      this.orbit = null;
    }
    if (this.orbit) {
      this.cam = this.hand(this.orbit, dt);
      return false;
    }
    if (this.from) {
      this.k += dt / 1.05;
      if (this.k >= 1) this.from = null;
    }
    this.cam = this.from ? between(this.from, want, ease(this.k)) : want;
    return cut;
  }
  /** 物に当たるときはすぐに縮め、離れたらゆっくり戻す */
  private hand(o: Orbit, dt: number): Cam {
    const to = Math.max(0.8, clearTo(o.at, wayOf(o), o.d, this.solids));
    this.reach = to < this.reach || this.calm ? to : mix(this.reach, to, 1 - Math.exp(-5 * dt));
    const c = camOf(o, this.reach);
    return { ...c, eye: overTrack(c.eye) };
  }
  private take(): Orbit {
    if (!this.orbit) {
      this.orbit = orbitOf(this.cam);
      this.reach = this.orbit.d;
    }
    this.from = null;
    return this.orbit;
  }
  turn(a: number, e: number): void {
    const o = this.take();
    o.a += a;
    o.e = clamp(o.e + e, Math.min(0.02, o.e), 1.4);
  }
  zoom(k: number): void {
    const o = this.take();
    o.d = clamp(o.d * k, 1.6, 90);
    /* 引く操作では、縮めた距離から戻るのを待たせない */
    this.reach *= k;
  }
}
