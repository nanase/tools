/** 踏切の場面を組み立てて描く。進行（sim.ts）の状態を、形・ランプの光・「しくみ」の線に置き換える */
import { AXLE, BOGIE, cab, coach } from './coach';
import { DIM, END, LEN, START, TRAIN } from './dims';
import { CARS, car, driver, drop, hazard, person, type Shape, staff, WEAR } from './folk';
import {
  arm,
  gateBox,
  INNER_AT,
  type InnerKey,
  inner,
  JOINT,
  POLE_LAMPS,
  pole,
  poleLamps,
  poleM,
  SIDE,
  swing,
  weight,
  weightAt,
} from './gate';
import type { Cam, Gfx, Halo, Inset, Line, Part, Tint, Xray } from './gfx';
import { cabinet, land, sensor, track, trackside, wires } from './ground';
import { add, apply, clamp, type M4, mul, RZ, T, type V3 } from './math';
import { edges, FL, type Mesh } from './mesh';
import {
  BEAMS,
  CABINET,
  CABLES,
  type Cable,
  coachAt,
  type Dev,
  EYE_AT,
  FLASHERS,
  GATES,
  POSTS,
  SENSORS,
  trackAt,
  turned,
} from './places';
import {
  ARROW_Z,
  arrow,
  BUTTON_Z,
  CROSS_Z,
  eye,
  FLASH_Z,
  flashAt,
  flasher,
  flashLamp,
  HORN_Z,
  knob,
  LAMP_X,
  LAMP_Z,
  lens,
  post,
} from './post';
import { type Actor, isCar, type Sim, type Train } from './sim';
import { ridge, type Solid, town } from './town';

/** 「しくみ」の色。橙が力を出して伝える部品、青がブレーキとおもり、緑が検知と警報 */
const ORANGE: V3 = [0.85, 0.28, 0.06],
  AMBER: V3 = [0.93, 0.56, 0.08],
  BROWN: V3 = [0.5, 0.16, 0.1],
  BLUE: V3 = [0.08, 0.39, 0.68],
  TEAL: V3 = [0.03, 0.5, 0.45],
  GRAY: V3 = [0.36, 0.4, 0.43],
  INK: V3 = [0.24, 0.29, 0.33];
const INNER_COL: Readonly<Record<InnerKey, V3>> = {
  motor: ORANGE,
  gear: AMBER,
  clutch: BROWN,
  sector: ORANGE,
  brake: BLUE,
  frame: GRAY,
};
/** 警笛の弧を見せる時間 [s] */
const BLOW = 2.3;
/** 足の運びの 1 周で使う形の番号。0 はそろえた足、1 と 2 は左右に開いた足 */
const STEPS = [0, 1, 0, 2],
  RUSH = [1, 1, 2, 2];
const stride = (order: readonly number[], phase: number): number => {
  const k = Math.floor((phase / Math.PI) * 2) % 4;
  return order[(k + 4) % 4];
};

/** 図の一部に重ねる拡大図の、位置と大きさ [px]・視点 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  cam: Cam;
}
export interface Shot {
  cam: Cam;
  /** 「しくみ」の見せ方の進み（0〜1）と、白の明るさ */
  w: number;
  paper: number;
  /** 選んだ設備と、縁取りの濃さ */
  sel: Dev | null;
  ring: number;
  time: number;
  /** 運転台から見ている列車の番号。ほかの視点では -1 */
  driver: number;
  /** 警報灯と発光機が光り始めてからの時間。消えていれば -1 */
  sig: { alarm: number; flash: number };
  /** 遮断機の中の拡大図 */
  inside: Box | null;
  /** 発光機の拡大図 */
  lamp: Box | null;
}
type Named = Record<string, Part>;
type Walks = Record<string, readonly Part[]>;
/** 列車の車両の行列。先頭・中間・最後尾に分ける */
type Coaches = Record<'lead' | 'mid' | 'tail', M4[]>;

const strip = (ps: readonly V3[]): Float32Array => {
  const o: number[] = [];
  let l = 0;
  for (let i = 1; i < ps.length; i++) {
    const [p, q] = [ps[i - 1], ps[i]];
    o.push(...p, ...q, l);
    l += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  }
  return new Float32Array(o);
};
/** 長さ 1 の線を、p から q への線に変える行列 */
const span = (p: V3, q: V3): M4 =>
  new Float32Array([q[0] - p[0], q[1] - p[1], q[2] - p[2], 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0], p[1], p[2], 1]);
/** 車軸の位置 */
const axles = (s: number): number[] =>
  Array.from({ length: TRAIN.cars }, (_, c) =>
    [BOGIE, -BOGIE].flatMap((b) => [AXLE / 2, -AXLE / 2].map((w) => s - TRAIN.car / 2 - c * TRAIN.car + b + w)),
  ).flat();
const zoneOf = (sim: Sim): Train[] => sim.trains.filter((q) => q.s > -START && q.s - LEN < END);

export class Stage {
  /** 視点が中へ入ってはいけない建物と木 */
  readonly solids: Solid[];
  private readonly p: Named;
  private readonly cars: Named = {};
  private readonly walks: Walks;
  private readonly lens: Part[];
  private readonly arrows: Part[];
  private readonly flash: Part[];
  private readonly wire: Line;
  private readonly unit: Line;
  private readonly cables: { c: Cable; line: Line }[];
  private readonly beams: Line[];
  private readonly wave: Line[];
  private readonly inn: { key: InnerKey; fill: Tint; line: Line; at: (th: number) => M4 }[];
  /** 遮断機の、外で動く部品。at は手前と奥の遮断機の行列に掛ける */
  private readonly outer: { fill: Tint; line: Line; at: (th: number) => M4 }[];
  private readonly outline: Record<string, Line> = {};

  constructor(private readonly g: Gfx) {
    const P = (m: Mesh): Part => g.part(m.d),
      three = (f: (step: number) => Mesh): Part[] => [0, 1, -1].map((s) => P(f(s))),
      city = town();
    this.solids = city.solids;
    this.p = {
      land: P(land()),
      track: P(track()),
      side: P(trackside()),
      town: P(city.mesh),
      ridge: P(ridge()),
      post: P(post()),
      knob: P(knob()),
      box: P(gateBox()),
      arm: P(arm()),
      weight: P(weight()),
      pole: P(pole()),
      poleLamps: P(poleLamps()),
      eye: P(eye()),
      sensor: P(sensor()),
      cabinet: P(cabinet()),
      flasher: P(flasher()),
      lead: P(coach(true, false, false)),
      mid: P(coach(false, false, true)),
      tail: P(coach(false, true, false)),
      cab: P(cab()),
      drop: P(drop()),
      hazard: P(hazard()),
    };
    this.lens = [P(lens(-1)), P(lens(1))];
    this.arrows = [P(arrow(-1)), P(arrow(1))];
    this.flash = Array.from({ length: 5 }, (_, i) => P(flashLamp(i)));
    for (const k of ['car', 'van', 'taxi'] as const)
      CARS.forEach((c, i) => {
        this.cars[k + i] = P(car(k === 'taxi' ? '#2f3b45' : c, k));
      });
    const crew = (pose?: Shape): Part[] => three((s) => staff(s, pose)),
      him = (pose?: Shape): Part[] => three((s) => driver(s, pose));
    this.walks = {
      ...Object.fromEntries(
        WEAR.flatMap((c, i) => [
          [`walk${i}`, three((s) => person(c, s))],
          [`bike${i}`, three((s) => person(c, s, true))],
        ]),
      ),
      staff: crew(),
      talk: crew('talk'),
      push: crew('push'),
      hold: crew('hold'),
      driver: him(),
      rush: him('rush'),
      tell: him('talk'),
      press: him('press'),
      ready: him('ready'),
    };
    this.wire = g.lines(wires(), { col: [0.2, 0.22, 0.24], width: 1, alpha: 0.75 });
    this.wave = [1.9, 2.5, 3.1].map((r) => this.arc(r));

    this.inn = inner().map((q) => {
      const c = INNER_COL[q.key];
      return {
        key: q.key,
        at: q.at,
        fill: { ...P(q.mesh), col: c, a: q.key === 'frame' ? 0.25 : 0.62 },
        line: g.lines(edges(q.mesh.d, 40), {
          col: [c[0] * 0.62, c[1] * 0.62, c[2] * 0.62],
          width: 1.2,
          alpha: 0.95,
        }),
      };
    });
    const move = (m: Mesh, col: V3, a: number, width: number, at: (th: number) => M4) => ({
      fill: { ...P(m), col, a },
      line: g.lines(edges(m.d, 35), { col, width, alpha: 0.95 }),
      at,
    });
    this.outer = [
      move(arm(), ORANGE, 0.55, 1.3, swing),
      move(weight(), BLUE, 0.75, 1.4, swing),
      move(pole(), ORANGE, 0.7, 1.1, (th) => poleM(th, 0)),
    ];
    for (const [k, m, width, alpha, col] of [
      ['box', gateBox(), 0.9, 0.8, INK],
      ['post', post(), 0.9, 0.7, INK],
      ['eye', eye(), 0.9, 0.7, INK],
      ['sensor', sensor(), 1.2, 0.95, TEAL],
      ['cabinet', cabinet(), 1.1, 0.9, TEAL],
      ['flasher', flasher(), 0.9, 0.7, INK],
      ['arm', arm(), 1, 1, INK],
      ['pole', pole(), 1, 1, INK],
      ['lead', coach(true, false, false), 0.8, 0.42, INK],
      ['mid', coach(false, false, true), 0.8, 0.42, INK],
      ['tail', coach(false, true, false), 0.8, 0.42, INK],
    ] as const)
      this.outline[k] = g.lines(edges(m.d, 35), { col, width, alpha, late: true });
    this.unit = g.lines(
      strip([
        [0, 0, 0],
        [1, 0, 0],
      ]),
      { col: ORANGE, width: 4, alpha: 1, late: true, top: true },
    );
    this.cables = CABLES.map((c) => ({
      c,
      line: g.lines(strip(c.path), {
        col: c.on === 'power' ? ORANGE : TEAL,
        width: 2.6,
        alpha: 1,
        late: true,
        top: true,
      }),
    }));
    this.beams = BEAMS.map((q) => g.lines(strip(q), { col: [0.86, 0.12, 0.2], width: 2, alpha: 1, late: true }));
  }
  /** 警笛の音を表す、左右 1 組の弧 */
  private arc(r: number): Line {
    const o: number[] = [],
      at = (s: number, i: number): number[] => {
        const a = -0.5 + i / 10;
        return [s * r * Math.cos(a), 0, r * Math.sin(a)];
      };
    for (let i = 0; i < 10; i++) for (const s of [-1, 1]) o.push(...at(s, i), ...at(s, i + 1), 0);
    return this.g.lines(new Float32Array(o), { col: [1, 1, 1], width: 3, alpha: 1, top: true });
  }

  /** 遮断かんの上の、根元から k [m] の点。side は 0 が手前、1 が奥 */
  poleAt(sim: Sim, side: 0 | 1, k: number): V3 {
    return apply(mul(GATES[side], poleM(sim.th, sim.bend[side])), [k - JOINT, SIDE, 0]);
  }
  /** 遮断機の中の部品の、名前を付ける位置 */
  innerAt(key: Exclude<InnerKey, 'frame'> | 'weight', th: number): V3 {
    const a = (-134 * Math.PI) / 180 + th;
    return apply(
      GATES[0],
      key === 'weight'
        ? weightAt(th)
        : key === 'sector'
          ? [0.1 * Math.cos(a), -0.105, DIM.hingeZ + 0.1 * Math.sin(a)]
          : INNER_AT[key],
    );
  }

  /** 1 フレーム描く */
  draw(sim: Sim, o: Shot, ratio: number): void {
    const { p } = this,
      { cam } = o,
      halos: Halo[] = [],
      gates = GATES.map((m) => mul(m, swing(sim.th))),
      poles = GATES.map((m, i) => mul(m, poleM(sim.th, sim.bend[i])));
    const at: Coaches = { lead: [], mid: [], tail: [] },
      trains = this.trains(sim, o, at, halos),
      folk = this.folk(sim, cam),
      lit = this.lights(sim, o.sig, cam, poles, halos),
      put = (q: Part, m: readonly M4[]): Part => ({ ...q, m: [...m] });
    const dev = [
        put(p.post, POSTS),
        put(p.box, GATES),
        put(p.eye, EYE_AT),
        put(p.sensor, SENSORS),
        put(p.cabinet, [T(...CABINET)]),
        put(p.flasher, FLASHERS),
      ],
      move = [put(p.arm, gates), put(p.weight, gates), put(p.pole, poles)],
      ground = [p.land, p.track, p.ridge],
      back = [p.town, p.side];
    let parts: Part[] = [...ground, ...back, ...dev, ...move, ...lit, ...trains, ...folk],
      xray: Xray | null = null;
    const over: Line[] = [this.wire],
      lines: Line[] = [],
      /* 「しくみ」の線は、透かした面の後に描く */
      top = o.w > 0 ? lines : over;
    if (o.w > 0) {
      parts = [...ground, ...lit];
      lines.push(...this.wiring(sim, o.time), ...this.short(sim), ...this.shells(at));
      const { fill, lines: ls } = this.works(GATES, sim);
      lines.push(...ls);
      xray = {
        w: o.w,
        paper: o.paper,
        a: 0.3,
        shell: [...dev, ...trains],
        fade: [...back, ...folk, ...move],
        fill,
        lines,
      };
    }
    if (o.sel === 'eye') top.push(...this.beams);
    if (o.sel && o.ring > 0)
      top.push(...this.ring(o.sel, gates, poles).map((l) => ({ ...l, alpha: l.alpha * o.ring })));
    over.push(...this.blow(sim, cam));

    const inset = o.inside
      ? this.inside(sim, o, o.inside)
      : o.lamp && {
          ...o.lamp,
          parts,
          xray: null,
          halos: halos.filter((h) => Math.abs(h.at[0] + DIM.flashX) < 2),
        };
    this.g.draw(
      { parts, cam, time: o.time, shade: shadeOf(cam, o.driver >= 0), wires: over, halos, xray },
      ratio,
      inset,
    );
  }

  private trains(sim: Sim, o: Shot, at: Coaches, halos: Halo[]): Part[] {
    const { p } = this,
      parts: Part[] = [],
      a = o.w > 0.5 ? 0 : 0.5;
    sim.trains.forEach((q, i) => {
      if (o.driver === i) parts.push({ ...p.cab, m: [trackAt(q.d, q.s)] });
      else {
        at.lead.push(coachAt(q.d, q.s, 0));
        for (const y of [-0.88, 0.88])
          halos.push({
            at: apply(trackAt(q.d, q.s), [-0.1, y, 1.38]),
            dir: [q.d, 0, 0],
            r: 0.75,
            col: [1, 0.95, 0.8],
            a,
            least: 2.6,
          });
      }
      at.mid.push(coachAt(q.d, q.s, 1), mul(coachAt(q.d, q.s, 2), RZ(Math.PI)));
      at.tail.push(coachAt(q.d, q.s, 3));
      for (const y of [-1.11, 1.11])
        halos.push({
          at: apply(trackAt(q.d, q.s - LEN + 0.1), [0, y, 1.38]),
          dir: [-q.d, 0, 0],
          r: 0.4,
          col: [1, 0.2, 0.12],
          a,
          least: 1.6,
        });
    });
    return [{ ...p.lead, m: at.lead }, { ...p.mid, m: at.mid }, { ...p.tail, m: at.tail }, ...parts];
  }
  /** 車・人・自転車と、「もしも」に出る人 */
  private folk(sim: Sim, cam: Cam): Part[] {
    const { p } = this,
      by = new Map<Part, M4[]>(),
      drops: M4[] = [],
      put = (q: Part, m: M4): void => {
        const list = by.get(q);
        if (list) list.push(m);
        else by.set(q, [m]);
      };
    for (const m of sim.movers) {
      const turn = RZ((m.d * Math.PI) / 2);
      if (!isCar(m.kind)) {
        const f = m.v < 0.15 ? 0 : stride(STEPS, m.phase);
        put(this.walks[m.kind + (m.look % WEAR.length)][f], mul(T(m.x, m.d * m.s, 0), turn));
        continue;
      }
      const at = mul(T(m.x, m.d * (m.s - m.len / 2), 0), turn);
      put(this.cars[m.kind + (m.look % CARS.length)], at);
      /* 動けなくなった車はハザードランプを点滅させる */
      if (m === sim.hero && sim.story === 'button' && sim.st > 5.5 && sim.st % 0.8 < 0.42 && !sim.done)
        put(p.hazard, at);
    }
    for (const a of sim.actors) {
      const f = a.moving ? stride(a.pose === 'rush' ? RUSH : STEPS, a.phase) : 0;
      put(this.walks[a.pose ?? 'driver'][f], mul(T(...a.at), RZ(a.dir)));
      if (a.sweat) drops.push(...sweat(a, cam, sim.st));
    }
    const list: Part[] = [...by].map(([q, m]) => ({ ...q, m }));
    if (drops.length) list.push({ ...p.drop, m: drops, glow: 0.12 });
    return list;
  }
  /** 警報灯・進行方向の矢印・非常ボタン・発光機・遮断かんの反射灯 */
  private lights(sim: Sim, { alarm, flash }: Shot['sig'], cam: Cam, poles: M4[], halos: Halo[]): Part[] {
    const lit: Part[] = [],
      blink = alarm < 0 ? -1 : Math.floor(alarm / 0.5) % 2;
    this.lens.forEach((q, i) => {
      const on = blink === i;
      lit.push({ ...q, m: [...POSTS], glow: on ? 3.6 : 0 });
      if (!on) return;
      for (const m of POSTS)
        for (const f of [-1, 1])
          halos.push({
            at: apply(m, [(i ? 1 : -1) * LAMP_X, f * 0.2, LAMP_Z]),
            dir: turned(m, [0, f, 0]),
            hood: true,
            r: 0.55,
            col: [1, 0.16, 0.1],
            a: 0.75,
            least: 3,
          });
    });
    const zone = sim.alarm < 0 ? [] : zoneOf(sim);
    this.arrows.forEach((q, s) => {
      POSTS.forEach((m, i) => {
        /* 奥の警報機は裏返して置くので、矢印の左右も逆になる */
        const on = zone.some((t) => (t.d > 0 === (s === 1)) !== (i === 1));
        lit.push({ ...q, m: [m], glow: on ? 8 : 0 });
      });
    });
    lit.push({ ...this.p.knob, m: [mul(POSTS[0], T(0, sim.sos ? 0.02 : 0, 0)), POSTS[1]] });
    const five = Math.floor(flash / 0.09) % 5;
    this.flash.forEach((q, i) => {
      const on = flash >= 0 && (i === five || i === (five + 1) % 5);
      lit.push({ ...q, m: [...FLASHERS], glow: on ? 3.6 : 0 });
      if (!on) return;
      for (const m of FLASHERS)
        halos.push({
          at: apply(m, add(flashAt(i), [-0.06, 0, 0])),
          dir: turned(m, [-1, 0, 0]),
          r: 0.5,
          col: [1, 0.14, 0.1],
          a: 0.8,
          least: 3.4,
        });
    });
    /* 遠くの発光機は小さくて見えないので、光を 1 つにまとめて大きく描く */
    if (flash >= 0 && flash % 0.5 < 0.32)
      for (const m of FLASHERS) {
        const at = apply(m, [-0.25, 0, FLASH_Z]);
        if (Math.hypot(at[0] - cam.eye[0], at[1] - cam.eye[1]) > 120)
          halos.push({ at, dir: turned(m, [-1, 0, 0]), r: 0.6, col: [1, 0.1, 0.06], a: 0.95, least: 8 });
      }
    const on = alarm >= 0 && alarm % 1 < 0.5;
    lit.push({ ...this.p.poleLamps, m: poles, glow: on ? 2.6 : 0 });
    if (on)
      for (const m of poles)
        for (const x of POLE_LAMPS)
          halos.push({ at: apply(m, [x, SIDE, 0.08]), r: 0.22, col: [1, 0.2, 0.12], a: 0.7, least: 2 });
    return lit;
  }

  /* ---------- しくみ ---------- */
  /** 信号と電気が流れている配線 */
  private wiring(sim: Sim, time: number): Line[] {
    const o: Line[] = [];
    for (const { c, line } of this.cables) {
      if ((c.on === 'power' && !sim.power) || (c.on === 'sos' && !sim.sos)) continue;
      const at = c.on === 'start' ? -START : END,
        live =
          c.on === 'lamp'
            ? sim.alarm >= 0
            : c.on === 'power'
              ? sim.motor
              : c.on === 'sos' || sim.trains.some((q) => q.d === c.d && q.s > at && q.s - LEN < at);
      o.push({ ...line, ...(live ? { dash: [0.9, 0.55, time * 5] as V3 } : { alpha: 0.28, width: 1.6 }) });
    }
    return o;
  }
  /** 踏切制御子の前で、車軸が左右のレールをつないで流れる電気 */
  private short(sim: Sim): Line[] {
    const o: Line[] = [],
      g = DIM.gauge / 2;
    for (const q of sim.trains)
      for (const at of [-START, END]) {
        const near = axles(q.s)
          .map((s) => s - at)
          .filter((s) => Math.abs(s) < 7)
          .sort((a, b) => Math.abs(a) - Math.abs(b))[0];
        if (near === undefined) continue;
        const m = trackAt(q.d, at),
          p = (x: number, y: number, z = 0.02): V3 => apply(m, [x, y, z]),
          loop = [p(0, 1.4), p(0, -g), p(near, -g), p(near, -g, 0.43), p(near, g, 0.43), p(near, g), p(0, g)];
        for (let i = 1; i < loop.length; i++)
          o.push({ ...this.unit, m: [span(loop[i - 1], loop[i])], width: i === 4 ? 8 : 4 });
      }
    return o;
  }
  /** 透かした設備と列車の輪郭 */
  private shells(at: Coaches): Line[] {
    const { outline: l } = this,
      put = (k: string, m: readonly M4[]): Line => ({ ...l[k], m: [...m] });
    return [
      put('box', GATES),
      put('post', POSTS),
      put('eye', EYE_AT),
      put('sensor', SENSORS),
      put('cabinet', [T(...CABINET)]),
      put('flasher', FLASHERS),
      put('lead', at.lead),
      put('mid', at.mid),
      put('tail', at.tail),
    ];
  }
  /** 遮断機の中と、外で動く部品 */
  private works(gates: readonly M4[], sim: Sim): { fill: Tint[]; lines: Line[] } {
    const fill: Tint[] = [],
      lines: Line[] = [];
    for (const q of this.outer) {
      const m = gates.map((b) => mul(b, q.at(sim.th)));
      fill.push({ ...q.fill, m });
      lines.push({ ...q.line, m });
    }
    for (const q of this.inn) {
      const m = gates.map((b) => mul(b, q.at(sim.th))),
        dead = !sim.power && q.key === 'motor',
        hold = q.key === 'brake' && sim.power && !sim.motor;
      fill.push({ ...q.fill, m, ...(dead ? { col: GRAY, a: 0.3 } : hold ? { a: 0.95 } : {}) });
      lines.push({ ...q.line, m, ...(dead ? { col: GRAY } : {}) });
    }
    return { fill, lines };
  }
  /** 遮断機の中の拡大図 */
  private inside(sim: Sim, o: Shot, box: Box): Inset {
    const { fill, lines } = this.works([GATES[0]], sim),
      power = this.cables.find(({ c }) => c.on === 'power')?.line;
    lines.push({ ...this.outline.box, m: [GATES[0]] });
    if (power)
      lines.push({
        ...power,
        ...(sim.motor ? { dash: [0.18, 0.55, o.time * 1.2] as V3 } : { alpha: sim.power ? 0.3 : 0.08 }),
      });
    return {
      ...box,
      parts: [],
      xray: { w: 1, paper: o.paper, a: 0.28, shell: [{ ...this.p.box, m: [GATES[0]] }], fade: [], fill, lines },
    };
  }

  /* ---------- 目印 ---------- */
  /** 警笛を鳴らしている列車の先頭の左右に出す弧。見る人の方へ向ける */
  private blow(sim: Sim, cam: Cam): Line[] {
    const t = sim.st - sim.toot,
      q = sim.trains[0];
    if (!sim.story || !q || t < 0 || t >= BLOW) return [];
    const c = apply(trackAt(q.d, q.s), [0, 0, 2.3]),
      v = [c[0] - cam.eye[0], c[1] - cam.eye[1]],
      l = Math.hypot(v[0], v[1]) || 1,
      m = [new Float32Array([v[1] / l, -v[0] / l, 0, 0, v[0] / l, v[1] / l, 0, 0, 0, 0, 1, 0, c[0], c[1], c[2], 1])];
    return this.wave.flatMap((w, i) => {
      const beat = 0.72 + 0.28 * Math.sin((t * 1.6 - i * 0.2) * 2 * Math.PI),
        a = clamp((t - i * 0.16) / 0.12) * clamp((BLOW - t) / 0.3) * beat;
      return [
        { ...w, m, col: [0.08, 0.1, 0.12] as V3, width: 6, alpha: 0.55 * a },
        { ...w, m, alpha: a },
      ];
    });
  }
  /** 選んだ設備の縁取り */
  private ring(d: Dev, gates: M4[], poles: M4[]): Line[] {
    const { outline: o } = this,
      k = (l: Line, m: readonly M4[]): Line => ({ ...l, m: [...m], col: [1, 0.42, 0.1], width: 2.6, alpha: 0.95 });
    switch (d) {
      case 'gate':
        return [k(o.box, GATES), k(o.arm, gates)];
      case 'pole':
        return [k(o.pole, poles)];
      case 'eye':
        return [k(o.eye, EYE_AT)];
      case 'sensor':
        return [k(o.sensor, SENSORS)];
      case 'box':
        return [k(o.cabinet, [T(...CABINET)])];
      case 'flash':
        return [k(o.flasher, FLASHERS)];
      default:
        o[`post-${d}`] ??= this.piece(d);
        return [k(o[`post-${d}`], POSTS)];
    }
  }
  /** 警報機のうち、1 つの部品だけの輪郭 */
  private piece(d: keyof typeof PIECE): Line {
    const { d: s } = post(),
      [z, low, high, wide] = PIECE[d],
      o: number[] = [];
    for (let i = 0; i < s.length; i += FL * 3) {
      const v = [0, 1, 2].map((k): V3 => [s[i + k * FL], s[i + k * FL + 1], s[i + k * FL + 2]]),
        /* 「非常ボタン」の字は縁取らない */
        glyph = ([, y, h]: V3): boolean => d === 'button' && y < -0.1761 && y > -0.1795 && h > BUTTON_Z;
      if (v.some((q) => q[2] < z - low || q[2] > z + high || Math.abs(q[0]) > wide || glyph(q))) continue;
      if (v.every((q) => Math.hypot(q[0], q[1]) <= 0.062)) continue;
      for (let k = 0; k < FL * 3; k++) o.push(s[i + k]);
    }
    return this.g.lines(edges(o, 40), { col: INK, width: 2, alpha: 1, late: true });
  }
}
/** 警報機の部品の、中心の高さと、下・上・横の範囲 */
const PIECE = {
  lamp: [LAMP_Z, 0.22, 0.22, 0.6],
  horn: [HORN_Z, 0.23, 0.23, 0.6],
  cross: [CROSS_Z, 0.55, 0.55, 0.8],
  arrow: [ARROW_Z, 0.2, 0.2, 0.4],
  button: [BUTTON_Z, 0.22, 0.24, 0.17],
} as const;
/** シャドウマップの範囲。遠くを映す視点では中心を手前に寄せて広く取る */
function shadeOf({ eye: e, at }: Cam, far: boolean): { at: V3; r: number } {
  if (far || Math.abs(at[0]) > 30) return { at: [at[0] * 0.6 + e[0] * 0.4, 0, 0], r: 55 };
  return { at: [at[0] * 0.5, 0, 0], r: Math.hypot(e[0] - at[0], e[1] - at[1]) < 7 ? 16 : 40 };
}
/** 顔の左右へ飛ぶ汗。見る人から見て左右に出す */
function sweat(a: Actor, cam: Cam, t: number): M4[] {
  const f = [a.at[0] - cam.eye[0], a.at[1] - cam.eye[1]],
    l = Math.hypot(f[0], f[1]) || 1,
    r = [f[1] / l, -f[0] / l],
    o: M4[] = [];
  for (let i = 0; i < 4; i++) {
    const k = (t / 0.8 + i * 0.27) % 1,
      s = i % 2 ? 1 : -1,
      up = i > 1 ? 0.9 : 0.35,
      d = 0.22 + 0.13 * k,
      q = 0.034 * clamp(l / 5, 1, 2.3) * Math.sin(Math.PI * Math.min(1, k * 1.1 + 0.05)),
      [c, z] = [Math.cos(up), Math.sin(up)],
      u: V3 = [r[0] * s * c, r[1] * s * c, z];
    if (q <= 0) continue;
    o.push(
      new Float32Array([
        ...u.map((v) => v * q),
        0,
        (f[0] / l) * q,
        (f[1] / l) * q,
        0,
        0,
        -r[0] * s * z * q,
        -r[1] * s * z * q,
        c * q,
        0,
        a.at[0] + Math.cos(a.dir) * 0.12 + u[0] * d,
        a.at[1] + Math.sin(a.dir) * 0.12 + u[1] * d,
        1.66 + u[2] * d,
        1,
      ]),
    );
  }
  return o;
}
