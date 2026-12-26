/** 視点。決めた視点・おまかせの切り替え・手での向き・「しくみ」へ寄せる動きを 1 つにまとめる */
import type { Bridge, View } from './bridge';
import type { Cam } from './gfx';
import { add, clamp, ease, mix, scl, sub, TAU, type V3 } from './math';
import type { Phase, Sim } from './sim';
import { skyCam, turned } from './sky';

export type Shot = 'sky' | 'shore' | 'ship' | 'deck';
export type Pick = Shot | 'auto' | 'free';

interface Orbit {
  a: number;
  e: number;
  d: number;
  at: V3;
  fov: number;
}
/** 視点を移す動きの長さ [s] */
const MOVE = 0.95;
/** おまかせで、段階ごとに見せる視点 */
const DIRECT: Record<Phase, Shot> = {
  free: 'shore',
  warn: 'deck',
  clear: 'deck',
  gate: 'deck',
  open: 'shore',
  pass: 'ship',
  close: 'sky',
  lift: 'deck',
};

/** 2 つの視点のあいだを、見ている所のまわりを回るように動く */
function between(a: Cam, b: Cam, t: number): Cam {
  const at = add(scl(a.at, 1 - t), scl(b.at, t)),
    polar = (c: Cam) => {
      const v = sub(c.eye, c.at),
        d = Math.hypot(...v);
      return { a: Math.atan2(v[1], v[0]), e: Math.asin(clamp(v[2] / d, -1, 1)), d };
    },
    p = polar(a),
    q = polar(b),
    turn = ((((q.a - p.a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return fromOrbit({
    a: p.a + turn * t,
    e: mix(p.e, q.e, t),
    d: Math.exp(mix(Math.log(p.d), Math.log(q.d), t)),
    at,
    fov: mix(a.fov, b.fov, t),
  });
}
function fromOrbit(o: Orbit): Cam {
  const c = Math.cos(o.e);
  return {
    eye: add(o.at, [Math.cos(o.a) * c * o.d, Math.sin(o.a) * c * o.d, Math.sin(o.e) * o.d]),
    at: o.at,
    fov: o.fov,
  };
}
const widen = (fov: number, k: number): number => 2 * Math.atan(Math.tan(fov / 2) * k);

export class Camera {
  cam: Cam = { eye: [0, -50, 20], at: [0, 0, 0], fov: 0.7 };
  pick: Pick = 'sky';
  /** 今の決めた視点（おまかせでは、段階で替わる） */
  live: Shot = 'sky';
  /** 「しくみ」の駆動部へ寄せた視点か */
  mech = false;
  /** 渡り終えるのを待つ間、近づく船を映す視点 */
  sea: Cam | null = null;
  /** 切り替わってからの時間 [s] */
  private since = 0;
  private orbit: Orbit = { a: 0, e: 0, d: 0, at: [0, 0, 0], fov: 0.7 };
  private from: Cam | null = null;
  private moved = 0;
  private back: { pick: Pick; orbit: Orbit } | null = null;
  private w = 1;
  private h = 1;

  /** @param calm 動きを減らす設定か */
  constructor(
    public calm: boolean,
    private readonly changed: () => void,
  ) {}

  private to(s: Shot): void {
    if (this.live === s) return;
    this.live = s;
    this.since = 0;
    this.changed();
  }
  choose(p: Pick): void {
    this.mech = false;
    this.back = null;
    this.from = null;
    this.sea = null;
    this.pick = p;
    if (p !== 'auto' && p !== 'free') this.live = p;
    this.since = 0;
    this.changed();
  }
  /** 別の橋に替わった。手で決めた向きは捨て、空からの視点に戻す */
  reset(xray: boolean): void {
    if (this.pick === 'free') this.pick = 'sky';
    this.live = this.pick === 'auto' ? 'shore' : (this.pick as Shot);
    this.since = 0;
    this.from = null;
    this.sea = null;
    if (xray) {
      this.back = { pick: this.pick, orbit: { ...this.orbit } };
      this.mech = true;
    }
    this.changed();
  }
  /** 段階が変わった。倍速では短い場面を岸の全景にまとめ、切り替わりを減らす */
  phase(p: Phase, fast: boolean, passed: number): void {
    if (this.pick !== 'auto') return;
    if (fast && (p === 'warn' || p === 'clear' || p === 'gate')) this.to('shore');
    else if (p === 'free' && passed) this.to('deck');
    else this.to(DIRECT[p]);
  }
  /** 「しくみ」の切り替え。駆動部へ寄せ、押し直すと元の視点へ戻す */
  xray(on: boolean): void {
    const move = (): void => {
      this.from = this.calm ? null : this.cam;
      this.moved = 0;
    };
    if (on) {
      this.back = { pick: this.pick, orbit: { ...this.orbit } };
      this.mech = true;
      move();
    } else if (this.back) {
      this.mech = false;
      this.pick = this.back.pick;
      this.orbit = this.back.orbit;
      if (this.pick !== 'auto' && this.pick !== 'free') this.live = this.pick;
      this.back = null;
      move();
    }
    this.changed();
  }
  step(dt: number, playing: boolean, sim: Sim): void {
    if (playing) this.since += dt;
    if (this.from) {
      this.moved += dt / MOVE;
      if (this.moved >= 1) this.from = null;
    }
    /* 通行の再開を見届けてから、岸の全景へ戻す */
    if (this.pick === 'auto' && sim.phase === 'free' && this.live === 'deck' && sim.t > 4) this.to('shore');
  }

  /** 決めた視点。ゆっくり回し、縦長の画面では横に入る範囲が狭くならないよう画角を広げる */
  private fixed(v: View): Cam {
    const turn = this.calm ? 0 : Math.min(this.since, 16) * 0.004;
    return { eye: turned(v.eye, v.at, turn), at: v.at, fov: widen(v.fov, clamp((1.5 * this.h) / this.w, 1, 2.05)) };
  }
  private toMech(b: Bridge): Cam {
    const tall = this.w < this.h,
      v = (tall && b.mech.tall) || b.mech,
      asp = this.w / this.h;
    return { eye: v.eye, at: v.at, fov: widen(v.fov, tall ? clamp(0.75 / asp, 1, 1.6) : clamp(1.5 / asp, 1, 2.05)) };
  }
  /** 近づく船を斜め前から映す */
  toShip(b: Bridge, y: number, dir: number, size: { len: number; top: number }): void {
    const d = size.len * 0.9 + 22,
      x = b.shipX ?? 0,
      side = b.views.shore.eye[0] < 0 ? -1 : 1,
      ahead = dir * b.spec.shipV * 1.5;
    this.sea = {
      eye: [x + side * d, y + ahead + dir * d * 0.5, d * 0.36 + 7],
      at: [x, y + ahead, Math.min(size.top * 0.35, 9)],
      fov: widen(0.66, clamp((1.5 * this.h) / this.w, 1, 2.05)),
    };
  }
  /** 今のコマの視点を決める。w・h は画面の大きさ [px] */
  frame(b: Bridge, w: number, h: number, time: number): Cam {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    const want = this.want(b, time);
    this.cam = this.from ? between(this.from, want, ease(this.moved)) : want;
    return this.cam;
  }
  private want(b: Bridge, time: number): Cam {
    if (this.mech) return this.toMech(b);
    if (this.pick === 'free') return fromOrbit(this.orbit);
    if (this.sea) return this.sea;
    if (this.live === 'sky') return skyCam(b, this.w, this.h, this.calm ? 0 : Math.sin(time * 0.05) * 0.05);
    return this.fixed(b.views[this.live]);
  }

  /* ---------- 手で回す ---------- */
  private take(): void {
    if (this.pick === 'free' && !this.mech) return;
    const { eye, at, fov } = this.cam,
      v = sub(eye, at),
      d = Math.hypot(...v);
    this.mech = false;
    this.from = null;
    this.orbit = { a: Math.atan2(v[1], v[0]), e: Math.asin(v[2] / d), d, at, fov };
    this.pick = 'free';
    this.changed();
  }
  zoom(k: number, span: number, xray: boolean): void {
    this.take();
    /* 決めた視点から引き継いだ距離が範囲の外でも、跳ばずにそこから動かす */
    const { d } = this.orbit;
    this.orbit.d = clamp(d * k, Math.min(d, span * (xray ? 0.2 : 0.4)), Math.max(d, span * 5.2));
  }
  turn(a: number, e: number): void {
    this.take();
    this.orbit.a += a;
    this.orbit.e = clamp(this.orbit.e + e, Math.min(0.03, this.orbit.e), 1.45);
  }
}
