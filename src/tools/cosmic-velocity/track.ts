/**
 * 1 発の弾の道。地球・太陽・銀河系の 3 つの区間を、打ち出してからの時刻だけで引ける 1 本の道につなぐ。
 * 位置は、打ち出したときの太陽を原点にした黄道座標 [km]。地球の自転は計算に入れない
 */
import { galaxyPath, sunAt, toWorld } from './galaxy';
import { kepler } from './kepler';
import { at, type Path, speedAt } from './path';
import {
  AU,
  CENTER,
  earthAt,
  earthSpeed,
  fromGal,
  GM_E,
  GM_S,
  KPC,
  PIVOT,
  R_E,
  R_S,
  S_OUT,
  SOI,
  SUN_V,
  toGal,
  V1,
} from './space';
import { add, cross, dot, len, mul, smoothLog, unit, type V } from './vec';

const DEG = Math.PI / 180;

/** 弾の行き先。地面に落ちる・地球を回る・太陽を回る・太陽に落ちる・銀河系を回る・銀河系を離れる */
export type End = 'fall' | 'orbit' | 'sun' | 'sunfall' | 'galaxy' | 'free';
/** 弾が主に受けている重力。0 地球・1 太陽・2 銀河系 */
export type Stage = 0 | 1 | 2;

/** 大砲を置く場所（地球の中心から見た向き）と、そこでの水平の向き */
export interface Site {
  up: V;
  side: V;
}

/** 7.9 は第一宇宙速度を丸めた値なので、丸める前の値で打つ */
const exact = (v: number): number => (Math.abs(v - V1) < 0.05 ? Math.max(v, V1) : v);
/** 真上から少しだけ傾ける。ちょうど真上では、道の面が決まらないため */
const lean = (angle: number): number => Math.min(angle, 89.97) * DEG;

/** 砲身の向き。角度は水平が 0、真上が 90 */
export const barrel = (site: Site, angle: number): V =>
  add(mul(site.side, Math.cos(lean(angle))), site.up, Math.sin(lean(angle)));

/** 地球を離れた後の向きが dir になる場所を選ぶ。どこから打っても、太陽系の図で右へ進むようにそろえる */
export function siteFor(dir: V, angle: number, v: number, alt: number): Site {
  const r = R_E + alt,
    w = Math.max(v, Math.sqrt((2 * GM_E) / r) * 1.03),
    north = unit([-dot(dir, [0, 0, 1]) * dir[0], -dot(dir, [0, 0, 1]) * dir[1], 1 - dir[2] * dir[2]]);
  /* 道の面の中だけで解く。上を y、水平を x とし、双曲線の開く角度から、離れた後の向き (s, c) を求める */
  const p: V = [0, r, 0],
    u: V = [w * Math.cos(lean(angle)), w * Math.sin(lean(angle)), 0],
    ev = add(mul(cross(u, cross(p, u)), 1 / GM_E), [0, 1, 0], -1),
    open = Math.acos(-1 / len(ev)),
    near = unit(ev),
    [s, c] = add(mul(near, Math.cos(open)), unit(cross([0, 0, -1], near)), Math.sin(open));
  return { up: add(mul(dir, c), north, s), side: add(mul(dir, s), north, -c) };
}

export class Track {
  readonly end: End;
  /** 打ち出しの速さ（丸める前） */
  readonly speed: number;
  /** 地球の重力圏を出る時刻と、太陽の重力だけの道へ移り終わる時刻 */
  readonly leaveEarth: number = Infinity;
  private readonly mixed: number = Infinity;
  /** 太陽から離れて、銀河系の重力に替わる時刻 */
  readonly leaveSun: number = Infinity;
  /** 道が終わる時刻。回り続けるなら Infinity */
  readonly finish: number = Infinity;
  /** 1 周の時間 */
  readonly period: number = 0;
  /** 測る中心から最も離れた距離。地球・太陽なら km、銀河系なら kpc */
  readonly far: number;
  /** 地面に落ちるまでに進んだ、地面に沿った距離 */
  readonly range: number = 0;
  /** 線を引くための時刻と位置 */
  readonly t: number[];
  readonly p: V[];
  private readonly nearEarth: Path;
  private readonly nearSun?: Path;
  private readonly inGalaxy?: Path;
  /** 太陽から離れた所の位置 */
  private readonly exit: V = [0, 0, 0];

  constructor(
    readonly site: Site,
    angle: number,
    v: number,
    readonly alt: number,
  ) {
    const r = R_E + alt + PIVOT,
      from = mul(site.up, r);
    this.speed = exact(v);
    const start = mul(barrel(site, angle), this.speed),
      e = kepler(GM_E, from, start, { out: SOI, hit: R_E, fine: true }),
      last = e.t.length - 1;
    this.nearEarth = e;
    this.far = Math.max(...e.p.map(len));
    if (!e.out) {
      this.end = e.hit ? 'fall' : 'orbit';
      this.period = e.period;
      if (e.hit) {
        this.finish = e.t[last];
        /* 半周より長く飛ぶこともあるので、向きの変化を足していく */
        if (angle < 90)
          for (let i = 1; i <= last; i++)
            this.range += R_E * Math.atan2(len(cross(e.p[i - 1], e.p[i])), dot(e.p[i - 1], e.p[i]));
      }
      this.t = e.t;
      this.p = this.t.map((t) => this.at(t));
      return;
    }

    /* 太陽の区間。位置はそのまま受け渡し、速さは、重力圏の外を無限に遠い所とみなす教科書の式に合わせる */
    const leave = e.t[last],
      onward = kepler(GM_E, from, start, { out: SOI * 8, fine: true }),
      excess = Math.sqrt(Math.max(0, this.speed ** 2 - (2 * GM_E) / r)),
      q = add(earthAt(leave), e.p[last]),
      w = add(earthSpeed(leave), unit(e.v[last]), excess),
      escape2 = dot(w, w) - (2 * GM_S) / AU,
      s = kepler(GM_S, q, mul(unit(w), Math.sqrt(escape2 + (2 * GM_S) / len(q))), {
        out: S_OUT,
        hit: R_S,
        n: 480,
        fine: true,
      }),
      end = s.t.length - 1;
    this.leaveEarth = leave;
    this.nearEarth = onward;
    this.nearSun = { t: s.t.map((t) => t + leave), p: s.p, v: s.v };
    this.mixed = leave + Math.min(leave * 1.4, s.t[end] * 0.2, onward.t[onward.t.length - 1] - leave);
    this.far = Math.max(...s.p.map(len));
    const times = [
      ...e.t,
      ...Array.from({ length: 60 }, (_, i) => leave + ((this.mixed - leave) * (i + 1)) / 60),
      ...this.nearSun.t.filter((t) => t > this.mixed),
    ];
    if (!s.out) {
      this.end = s.hit ? 'sunfall' : 'sun';
      this.period = s.period;
      if (s.hit) this.finish = this.nearSun.t[end];
      this.t = times;
      this.p = this.t.map((t) => this.at(t));
      return;
    }

    /* 銀河系の区間 */
    const out = this.nearSun.t[end],
      g = galaxyPath(add(SUN_V, toGal(mul(unit(s.v[end]), Math.sqrt(Math.max(0, escape2))))));
    this.leaveSun = out;
    this.exit = s.p[end];
    this.inGalaxy = g;
    this.end = g.free ? 'free' : 'galaxy';
    this.far = g.far;
    this.finish = out + g.t[g.t.length - 1];
    this.t = [
      ...times,
      ...Array.from({ length: 24 }, (_, i) => out + g.t[1] * 0.6 ** (24 - i)),
      ...g.t.slice(1).map((t) => t + out),
    ];
    this.p = this.t.map((t) => this.at(t));
  }

  sun(t: number): V {
    return t > this.leaveSun ? sunAt(t - this.leaveSun) : [0, 0, 0];
  }
  earth(t: number): V {
    return add(this.sun(t), earthAt(t));
  }
  stage(t: number): Stage {
    return t < this.leaveEarth ? 0 : t < this.leaveSun ? 1 : 2;
  }

  /** 時刻 t の位置と、そこでの速度（どちらも動かない座標で見た値） */
  private state(time: number): [V, V] {
    const t = Math.min(time, this.finish),
      { nearSun, inGalaxy } = this;
    if (inGalaxy && t > this.leaveSun) {
      const u = t - this.leaveSun;
      return [add(this.exit, toWorld(at(inGalaxy, u))), mul(fromGal(speedAt(inGalaxy, u)), KPC)];
    }
    const u = this.end === 'orbit' ? t % this.period : t,
      e: [V, V] = [add(earthAt(t), at(this.nearEarth, u)), add(earthSpeed(t), speedAt(this.nearEarth, u))];
    if (!nearSun || t <= this.leaveEarth) return e;
    const turn = this.end === 'sun' ? this.leaveEarth + ((t - this.leaveEarth) % this.period) : t,
      s: [V, V] = [at(nearSun, turn), speedAt(nearSun, turn)];
    if (t >= this.mixed) return s;
    /* 地球の重力だけの道から、太陽の重力だけの道へなめらかに移す */
    const span = this.mixed - this.leaveEarth,
      x = (t - this.leaveEarth) / span,
      k = x * x * x * (10 - 15 * x + 6 * x * x),
      dk = (30 * x * x * (1 - x) ** 2) / span,
      p = add(mul(e[0], 1 - k), s[0], k),
      v = add(add(mul(e[1], 1 - k), s[1], k), add(s[0], e[0], -1), dk);
    return [p, v];
  }
  at(t: number): V {
    return this.state(t)[0];
  }

  /** いま測っている中心から見た、距離 [km] と速さ [km/s] */
  measure(time: number): { r: number; v: number } {
    const t = Math.min(time, this.finish),
      [p, v] = this.state(t),
      z = this.stage(t);
    if (z === 0) return { r: len(add(p, earthAt(t), -1)), v: len(add(v, earthSpeed(t), -1)) };
    return z === 1 ? { r: len(p), v: len(v) } : { r: len(add(p, CENTER, -1)), v: len(v) };
  }

  /**
   * 時刻 t までに通った道を、縮尺 scale の図の中心から見た形で返す。
   * 地球の近くでは地球から、太陽系では太陽から、銀河系では銀河系の中心から見た道になる
   */
  seen(t: number, scale: number): { loop: boolean; p: V[] } {
    const loop = (this.end === 'orbit' && t > this.period) || (this.end === 'sun' && t > this.leaveEarth + this.period),
      byEarth = loop && this.end === 'sun' ? 0 : 1 - smoothLog(scale, 0.12 * AU, 0.9 * AU),
      bySun = t > this.leaveSun ? 1 - smoothLog(scale, 0.8 * KPC, 5 * KPC) : 0,
      e = earthAt(t),
      s = this.sun(t),
      p: V[] = [];
    for (let i = 0; i < this.t.length && (loop || this.t[i] < t); i++) {
      const u = this.t[i];
      let q = this.p[i];
      if (byEarth) q = add(q, add(e, earthAt(u), -1), byEarth);
      if (bySun) q = add(q, add(s, this.sun(u), -1), bySun);
      p.push(q);
    }
    if (!loop) p.push(this.at(t));
    return { loop, p };
  }
}
