/**
 * 地点ごとの受信の様子。地形と送信・受信の条件から、直接波・反射波・B 局の電界強度と CNR を求める。
 * 地図・聞こえる範囲のバー・受信点の表示・音の計算が、すべて同じ式を使う
 */
import { TAU } from './dsp';
import type { LinkParams, Path } from './link';
import { ANTENNAS, type AreaKind, C, cnrOf, freeSpace, groundLoss, knifeEdge, pattern, toPaths } from './propagation';
import { quality } from './quality';
import type { Setup, Station } from './scenes';
import type { Building, Edge, Terrain } from './terrain';

/** A 局の周波数 [MHz] と波長 [m] */
export const CARRIER_MHZ = 80.4;
export const LAMBDA = C / CARRIER_MHZ;

/** 屋内で弱まる量 [dB] */
const INDOOR_LOSS = 14;
/** 反射する振幅の割合。ビルの壁と、山の斜面 */
export const WALL_GAMMA = 0.75;
const SLOPE_GAMMA = 0.04;
/** 飛行機のレーダー断面積 [m²] と速さ [m/s] */
const PLANE_RCS = 100;
export const PLANE_SPEED = 80;
/** いちばん強い経路よりこれだけ弱いと、音の計算に入れない [dB] */
const PATH_FLOOR = 40;
/** 音の計算に入れる経路の数の上限 */
const MAX_USED = 8;
/** 音の計算へ渡す CNR の下限 [dB]。雑音の計算の桁を抑える */
const MIN_CNR = -60;
/** この SINAD に届かなければ、どちらの局も聞き取れない [dB] */
const LOST_Q = 8;

/** 越える頂と、そこで弱まる量 [dB] */
export interface Crossing {
  edge: Edge;
  loss: number;
}
interface Shade {
  loss: number;
  over: readonly Crossing[];
}
/** 送信アンテナ。top は海抜 [m] */
export interface Mast {
  x: number;
  top: number;
  erp: number;
}
export interface Field {
  /** 電界強度 [dBµV/m] */
  E: number;
  /** 距離 [m] */
  d: number;
  shade: Shade;
}

export type RayKind = 'direct' | 'building' | 'slope' | 'plane';
/** 受信点に届く電波の経路 */
export interface Ray {
  /** 経路の番号。地形の中で決まっていて、塔や人を動かしても変わらない */
  id: number;
  kind: RayKind;
  E: number;
  d: number;
  /** 直接波からの遅れ [µs] */
  us: number;
  /** 受信アンテナの向きで弱まる量 [dB] */
  g: number;
  /** 届く向きの、横の成分（右から届けば +） */
  cos: number;
  /** アンテナの指向性を含めた強さ（E + g） */
  R: number;
  /** 位相の回る速さ [回/秒] */
  rate: number;
  /** 搬送波の位相 [rad]。受信点の表示と音の計算に使う経路だけに入る */
  ph0: number;
  /** 反射する所の位置 [km] と海抜 [m]（直接波は NaN） */
  x: number;
  h: number;
  /** 送信から反射（直接波は受信）まで、反射から受信までに越える頂 */
  over1: readonly Crossing[];
  over2: readonly Crossing[];
  building: Building | null;
}

/** 地点の受信の様子（位相を含まない） */
export interface Point {
  rays: Ray[];
  /** いちばん強い経路 */
  best: Ray;
  cnr: number;
  area: AreaKind;
  /** A 局までの距離 [m] */
  d: number;
  /** 受信アンテナの海抜 [m] */
  top: number;
  /** B 局。E は電界強度、R は指向性を含めた強さ、du は A 局（いちばん強い経路）に対する強さ [dB] */
  b: { E: number; R: number; du: number; over: readonly Crossing[]; loss: number } | null;
}
/** 人のいる地点の受信の様子。経路を位相も含めて足してある */
export interface Reading extends Point {
  /** 音の計算に使う経路（強い順に 8 本まで）と、最も強い経路を 1 とした振幅 */
  used: Ray[];
  amp: number[];
  /** 経路を足す前の、いちばん強い経路の CNR */
  ref: number;
  /** どちらの局も聞き取れない */
  lost: boolean;
  /** B 局が聞こえている */
  own: boolean;
  /** 聞こえている局の電界強度と CNR */
  shownE: number;
  shownCnr: number;
  paths: Path[];
}

const CLEAR: Shade = { loss: 0, over: [] };
/** 飛行機で反射した電波の、直接届いたときに対する振幅。d1 は送信から、d2 は受信までの距離 [m] */
const planeAmp = (d1: number, d2: number) => Math.min(d1 / (d1 + d2), Math.sqrt(PLANE_RCS / (2 * TAU)) / d2);
/** 壁で反射した電波の、直接届いたときに対する振幅。遠くでは壁の面積で決まる */
export const wallAmp = (b: Building, d1: number, d2: number): number =>
  WALL_GAMMA * Math.min(d1 / (d1 + d2), (b.h * b.w) / (LAMBDA * d2));
const distance = (xa: number, ha: number, xb: number, hb: number) =>
  Math.max(50, Math.hypot((xb - xa) * 1000, hb - ha));

/**
 * 反射した先の電界強度 [dBµV/m]。E は反射する所に届く強さ、amp は反射の振幅、d2・hb・h は反射する所からの距離と
 * 両端の海抜 [m]、loss は反射したあとの回折損失 [dB]
 */
const bounced = (E: number, amp: number, d2: number, hb: number, h: number, loss: number) =>
  E + 20 * Math.log10(amp) + groundLoss(CARRIER_MHZ, d2, hb, h) - loss;

/** 経路の位相を決めるもの（phase.ts） */
export interface PhaseSource {
  /** 経路の位相 [rad] */
  of(ray: Ray): number;
  /** 飛行機の経路の、今の位相 [rad] */
  readonly plane: number;
}

export class Reception {
  /** 送信アンテナから反射する点までの計算結果のキャッシュ。塔を動かすまで同じなので取っておく */
  private readonly hops = new Map<number, Field>();
  private hopX = Number.NaN;
  private hopTop = Number.NaN;
  private hopErp = Number.NaN;

  constructor(
    readonly terrain: Terrain,
    readonly s: Setup,
  ) {}

  mast(t: Station): Mast {
    return { x: t.x, top: this.terrain.height(t.x) + t.h, erp: t.erp };
  }

  /**
   * 2 点の間で、いちばん強く遮る頂と、その回折損失 [dB]。skip の山は数えない。
   * 地球の丸みで持ち上がる分（等価地球半径 8500 km）を頂の高さに足す
   */
  private worst(xa: number, ha: number, xb: number, hb: number, skip?: number): Crossing | null {
    const { edges, km } = this.terrain,
      gap = Math.max(0.04, km * 0.003),
      lo = Math.min(xa, xb) + gap,
      hi = Math.max(xa, xb) - gap,
      D = Math.abs(xb - xa) * 1000;
    let max = -1e9,
      edge: Edge | null = null,
      rise = 0,
      near = 1,
      far = 1;
    for (let i = 0; i < edges.length; i++) {
      const q = edges[i];
      if (q.x <= lo || q.x >= hi || q.g === skip) continue;
      const d1 = Math.abs(q.x - xa) * 1000,
        d2 = D - d1,
        h = q.h + (d1 * d2) / 1.7e7 - (ha + ((hb - ha) * d1) / D),
        v = h * Math.sqrt(1 / d1 + 1 / d2);
      if (v > max) {
        max = v;
        edge = q;
        rise = h;
        near = d1;
        far = d2;
      }
    }
    return edge && { edge, loss: knifeEdge(CARRIER_MHZ, rise, near, far) };
  }

  /** 2 点の間の回折損失。いちばん強く遮る頂と、その前後の別の山を 1 つずつ足す（Deygout の方法） */
  private shade(xa: number, ha: number, xb: number, hb: number): Shade {
    const main = this.worst(xa, ha, xb, hb);
    if (!main || main.loss <= 0) return CLEAR;
    const { edge } = main,
      over = [main];
    let loss = main.loss;
    const before = this.worst(xa, ha, edge.x, edge.h, edge.g);
    if (before && before.loss > 3) {
      loss += before.loss;
      over.unshift(before);
    }
    const after = this.worst(edge.x, edge.h, xb, hb, edge.g);
    if (after && after.loss > 3) {
      loss += after.loss;
      over.push(after);
    }
    return { loss, over };
  }

  /** 送信アンテナ m から届く、x [km]・海抜 h [m] の点の電界強度 */
  field(m: Mast, x: number, h: number): Field {
    const d = distance(m.x, m.top, x, h),
      shade = this.shade(m.x, m.top, x, h);
    return { E: freeSpace(m.erp, d) + groundLoss(CARRIER_MHZ, d, m.top, h) - shade.loss, d, shade };
  }

  private hop(m: Mast, x: number, h: number): Field {
    if (m.x !== this.hopX || m.top !== this.hopTop || m.erp !== this.hopErp) {
      this.hops.clear();
      this.hopX = m.x;
      this.hopTop = m.top;
      this.hopErp = m.erp;
    }
    let f = this.hops.get(x);
    if (!f) {
      f = this.field(m, x, h);
      this.hops.set(x, f);
    }
    return f;
  }

  /** 飛行機で反射した電波の、地図の点での電界強度。from は飛行機に届く電波 */
  planeField(from: Field, px: number, ph: number, x: number, h: number): number {
    const d = distance(px, ph, x, h);
    return bounced(from.E, planeAmp(from.d, d), d, ph, h, this.shade(px, ph, x, h).loss);
  }

  /**
   * x [km] の地点で受ける電波。top（海抜 [m]）を渡すと、人ではなく屋外のその高さの点の強さになる。
   * その場合、動く飛行機の分は入れない（planeField で別に足す）
   */
  at(x: number, top?: number): Point {
    const { s, terrain } = this,
      onMap = top !== undefined,
      hr = onMap ? top : terrain.height(x) + s.rx.h,
      inside = s.rx.indoor && !onMap ? INDOOR_LOSS : 0,
      ant = ANTENNAS[s.rx.ant],
      m = this.mast(s.tx),
      gain = (dx: number, dh: number) => pattern(ant, (Math.atan2(dh, dx * 1000) * 180) / Math.PI - s.rx.dir),
      direct = this.field(m, x, hr);
    const rays: Ray[] = [
      {
        id: 0,
        kind: 'direct',
        E: direct.E - inside,
        d: direct.d,
        us: 0,
        g: gain(m.x - x || 0.01, m.top - hr),
        cos: Math.sign(m.x - x) || -1,
        R: 0,
        rate: 0,
        ph0: 0,
        x: Number.NaN,
        h: Number.NaN,
        over1: direct.shade.over,
        over2: [],
        building: null,
      },
    ];
    const reflect = (
      id: number,
      kind: RayKind,
      xb: number,
      hb: number,
      amp: (d1: number, d2: number) => number,
      b?: Building,
    ) => {
      const from = kind === 'plane' ? this.field(m, xb, hb) : this.hop(m, xb, hb),
        d2 = distance(xb, hb, x, hr),
        shade = this.shade(xb, hb, x, hr);
      rays.push({
        id,
        kind,
        E: bounced(from.E, amp(from.d, d2), d2, hb, hr, shade.loss) - inside,
        d: from.d + d2,
        us: Math.max(0, (from.d + d2 - direct.d) / C),
        g: gain(xb - x, hb - hr),
        cos: ((xb - x) * 1000) / d2,
        R: 0,
        rate: 0,
        ph0: 0,
        x: xb,
        h: hb,
        over1: from.shade.over,
        over2: shade.over,
        building: b ?? null,
      });
    };
    /* 番号は、直接波が 0、飛行機が 1、続けてビルと斜面 */
    let id = 2;
    for (const b of terrain.def.buildings) {
      /* 塔と同じ側の壁だけが返す。壁の際は数えない */
      const side = Math.sign(m.x - b.x);
      if (side && Math.sign(x - b.x) === side && Math.abs(x - b.x) > terrain.km * 0.002)
        reflect(id, 'building', b.x, b.h * 0.6, (d1, d2) => wallAmp(b, d1, d2), b);
      id++;
    }
    const margin = terrain.km * 0.0075;
    for (const { x: xs, dir } of terrain.slopes) {
      if ((m.x - xs) * dir > margin && (x - xs) * dir > margin)
        reflect(id, 'slope', xs, terrain.height(xs), (d1, d2) => (SLOPE_GAMMA * d1) / (d1 + d2));
      id++;
    }
    if (s.plane.on && !onMap) {
      const px = s.plane.x;
      reflect(1, 'plane', px, terrain.planeHeight(px), planeAmp);
      /* 経路の長さの変わる速さが、位相の回る速さになる */
      const len = (q: number) =>
        distance(m.x, m.top, q, terrain.planeHeight(q)) + distance(q, terrain.planeHeight(q), x, hr);
      rays[rays.length - 1].rate = (-(len(px + 0.001) - len(px)) * PLANE_SPEED) / LAMBDA;
    }
    let best = rays[0];
    for (const p of rays) {
      p.R = p.E + p.g;
      if (p.R > best.R) best = p;
    }
    const area = terrain.area(x),
      point: Point = {
        rays,
        best,
        cnr: cnrOf(best.R, ant.gain, CARRIER_MHZ, area),
        area,
        d: direct.d,
        top: hr,
        b: null,
      };
    if (s.tx2.on) {
      const m2 = this.mast(s.tx2),
        f = this.field(m2, x, hr),
        E = f.E - inside,
        R = E + gain(m2.x - x || 0.01, m2.top - hr);
      point.b = { E, R, du: R - best.R, over: f.shade.over, loss: f.shade.loss };
    }
    return point;
  }

  /** 人のいる地点の受信の様子。経路を位相も含めて足し、聞こえる局を決める */
  read(x: number, phases: PhaseSource): Reading {
    const { s } = this,
      o = this.at(x),
      used = strongest(o.rays, 'R'),
      /* 電界強度はアンテナの場所での値なので、向きや種類で変わらないように、指向性を入れない強さで選ぶ */
      field = strongest(o.rays, 'E');
    for (const p of new Set([...used, ...field])) p.ph0 = phases.of(p);
    const amp = used.map((p) => 10 ** ((p.R - o.best.R) / 20)),
      r: Reading = {
        ...o,
        used,
        amp,
        ref: o.cnr,
        lost: false,
        own: false,
        shownE: 0,
        shownCnr: 0,
        paths: [],
      };
    r.cnr = cnrAt(r, s.fine, phases.plane);
    const maxE = field[0].E,
      E =
        maxE +
        sumDb(
          field,
          field.map((p) => 10 ** ((p.E - maxE) / 20)),
          s.fine,
          phases.plane,
        ),
      q = quality(s, r);
    r.lost = q.q < LOST_Q;
    /* どちらも聞き取れない所では、同調している周波数に近い局で測る */
    r.own = r.b !== null && (r.lost ? Math.abs(s.tune - s.tx2.off) < Math.abs(s.tune) : q.b);
    r.shownE = r.own && r.b ? r.b.E : E;
    r.shownCnr = r.own && r.b ? r.ref + r.b.du : r.cnr;
    r.paths = toPaths(
      used.map((p) => ({
        id: p.id,
        db: p.R,
        us: p.us,
        ph: p.ph0 + (TAU / LAMBDA) * s.fine * p.cos,
        rate: p.rate,
      })),
    );
    return r;
  }
}

/** 足し合わせる経路。強い順に並べる。by は強さの測り方（R はアンテナの指向性を含み、E は含まない） */
function strongest(rays: readonly Ray[], by: 'E' | 'R'): Ray[] {
  const list = [...rays].sort((a, b) => b[by] - a[by]);
  return list.filter((p) => p === list[0] || p[by] > list[0][by] - PATH_FLOOR).slice(0, MAX_USED);
}

/**
 * 経路を位相も含めて足した強さ [dB]。受信する帯域（中心から ± 75 kHz）の平均。x はアンテナの前後 [m]。
 * 飛行機の経路は位相が回り続けるので、今の位相 planePh を使う
 */
function sumDb(rays: readonly Ray[], amp: readonly number[], x: number, planePh: number): number {
  let total = 0;
  for (let k = -6; k <= 6; k++) {
    const w = TAU * k * 0.0125;
    let a = 0,
      b = 0;
    for (let i = 0; i < rays.length; i++) {
      const p = rays[i],
        f = (p.kind === 'plane' ? planePh : p.ph0) + (TAU / LAMBDA) * x * p.cos - w * p.us;
      a += amp[i] * Math.cos(f);
      b += amp[i] * Math.sin(f);
    }
    total += a * a + b * b;
  }
  return 10 * Math.log10(total / 13 + 1e-9);
}

/** アンテナを前後に x [m] 動かした所の CNR [dB] */
export const cnrAt = (r: Pick<Reading, 'ref' | 'used' | 'amp'>, x: number, planePh: number): number =>
  r.ref + sumDb(r.used, r.amp, x, planePh);

/**
 * 受信の様子を、送受信の計算（Link）へ渡す条件にする。A 局が極端に弱いときは、雑音を際限なく強める代わりに、
 * 下限を越えた分だけ両方の局の電波を弱める。雑音だけを下限で止めると、B 局の音が実際より良くなる
 */
export function linkParams(s: Setup, r: Reading): Omit<LinkParams, 'gain' | 'limit'> {
  const weak = Math.min(0, r.ref - MIN_CNR),
    k = 10 ** (weak / 20);
  return {
    dev: s.dev,
    stereo: s.stereo,
    pre: s.pre,
    cnr: Math.min(140, r.ref - weak),
    paths: weak ? r.paths.map((p) => ({ ...p, a: p.a * k })) : r.paths,
    intf: r.b && { a: 10 ** ((r.b.du + weak) / 20), off: s.tx2.off },
    impulse: s.impulse,
    tune: s.tune,
    ifbw: s.ifbw,
    mode: s.mode,
    de: s.de,
    limiter: s.limiter,
  };
}
