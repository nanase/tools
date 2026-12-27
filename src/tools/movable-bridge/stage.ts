/** 選んだ橋の場面を動かして描く */
import { type Bridge, CAR_KINDS, type CarKind } from './bridge';
import { Camera } from './camera';
import type { BridgeId } from './catalog';
import { LOAD } from './catalog';
import { listen } from './drag';
import { Ferry, type FerrySpec } from './ferry';
import { DAY, type Gfx, type Look, type Part, type Wake } from './gfx';
import { add, chain, clamp, cross, ease, type M4, norm, R, RZ, scl, T, type V3 } from './math';
import { GLOW, METAL, Mesh } from './mesh';
import type { Ship } from './ships';
import { type Phase, Sim } from './sim';
import { CARS, car, person, WEAR } from './traffic-kit';
import { XrayParts } from './xray';

/** 進み方の 1 回の上限 [s] */
const STEP = 0.05;
/** 「しくみ」の白い景色へ入れ替わる長さ [s] */
const FADE = 0.6;
/** 渡り終えるのを待つ間、近づく船を映す長さ [s] */
const SEA = 2.8;
/** 形を残しておく橋の数。古い物から捨てる */
const KEEP = 3;
/** 歩く人の足の形の数、自転車をこぐ形の数 */
const STRIDE = [-1, -0.5, 0, 0.5, 1],
  PEDAL = [-1, 0, 1];

interface Scene {
  id: BridgeId;
  b: Bridge;
  sim: Sim;
  still: Part;
  shell: Part;
  parts: Record<string, Part>;
  pose: (o: number, s: Sim) => Record<string, M4[]>;
  ships: Ship[];
  hulls: Part[];
  booms: Part[];
  posts: Part;
  bulbs: Part[];
  boat: Part | null;
  xray: () => XrayParts;
  drop: () => void;
}
const isFerry = (b: Bridge): b is Bridge & { spec: FerrySpec } => 'dock' in b.spec;
export const simOf = (b: Bridge): Sim => {
  const s = isFerry(b) ? new Ferry(b.spec) : new Sim(b.spec);
  s.side = b.views.shore.eye[1] < 0 ? 1 : -1;
  return s;
};
const place = (p: V3, a: number): M4 => chain(T(p[0], p[1], p[2]), RZ(a));

/** 遮断機の竿。橋によっては、たるんだロープ */
function boom(len: number, rope: boolean): Mesh {
  const m = new Mesh(),
    n = Math.ceil(len / 0.8);
  m.as(METAL, () => {
    for (let i = 0; i < n; i++)
      if (rope) {
        const at = (j: number): V3 => [(len * j) / n, 0, -0.32 * Math.sin((Math.PI * j) / n)];
        m.rod(at(i), at(i + 1), 0.035, i % 2 ? '#2b2a24' : '#e0b528', 6);
      } else m.box(i * 0.8, Math.min(len, (i + 1) * 0.8), -0.05, 0.05, -0.08, 0.08, i % 2 ? '#f1f1ec' : '#c3261f');
    if (!rope) m.box(-0.8, 0, -0.12, 0.12, -0.16, 0.16, '#4a5257');
  });
  return m;
}
/** 遮断機の柱と信号機。灯は 2 つに分けて、交互に光らせる */
function signs(b: Bridge): { posts: Mesh; bulbs: [Mesh, Mesh] } {
  const posts = new Mesh(),
    bulbs: [Mesh, Mesh] = [new Mesh(), new Mesh()];
  for (const { at, face } of b.lights) {
    const m = place(at, Math.atan2(face[1], face[0]));
    posts.in(m, () => {
      posts.rod([0, 0, 0], [0, 0, 3.4], 0.07, '#5d666b', 8);
      posts.box(-0.06, 0.1, -0.52, 0.52, 2.55, 3.05, '#1f2529');
      posts.box(-0.05, 0.07, -0.62, 0.62, 2.45, 3.15, '#e8e8e2');
    });
    bulbs.forEach((k, i) => {
      const y = i ? 0.27 : -0.27;
      k.in(m, () => k.as(GLOW, () => k.rod([0.1, y, 2.8], [0.17, y, 2.8], 0.16, '#d8221a', 12, 0.16, true)));
    });
  }
  for (const { at } of b.gates)
    posts.box(
      at[0] - 0.2,
      at[0] + 0.2,
      at[1] - 0.2,
      at[1] + 0.2,
      at[2],
      at[2] + (b.rope ? 0.95 : 1.15),
      b.rope ? '#8c2f26' : '#e2b52c',
    );
  return { posts, bulbs };
}
/** 次のコマまで待つ。形を作る仕事を分けて、画面を止めない */
const breath = (): Promise<void> => new Promise((r) => setTimeout(r));

export class Stage {
  readonly cam: Camera;
  /** 進む速さの倍率 */
  speed = 1;
  playing = true;
  /** 「しくみ」を見ているか */
  xray = false;
  /** 白い景色の明るさ */
  paper = 1;
  onPhase: (p: Phase) => void = () => {};
  onShot: () => void = () => {};
  /** 「しくみ」の白い景色への入れ替わり 0〜1 */
  private white = 0;
  private scene: Scene | null = null;
  private readonly kept = new Map<BridgeId, Scene>();
  /** 形を作っている途中の橋 */
  private readonly making = new Map<BridgeId, Promise<Scene | null>>();
  private want: BridgeId | null = null;
  /** 橋を選んだ回数 */
  private asked = 0;
  private phase: Phase = 'free';
  /** この「渡り終えるのを待つ」場面で、時間を省いたか */
  private skipped = false;
  private ghost: HTMLCanvasElement | null = null;
  private readonly cars: Record<CarKind, Part[]>;
  private readonly folk: Part[][];
  private readonly bikes: Part[][];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gfx: Gfx,
    calm: boolean,
  ) {
    const send = (m: Mesh): Part => gfx.part(m.d, []);
    this.cam = new Camera(calm, () => this.onShot());
    const paint: Record<CarKind, readonly string[]> = { car: CARS, van: CARS, bus: ['#b3261e'], taxi: ['#1d2226'] };
    this.cars = { car: [], van: [], bus: [], taxi: [] };
    for (const k of CAR_KINDS) this.cars[k] = paint[k].map((c) => send(car(c, k)));
    this.folk = WEAR.map((w) => STRIDE.map((s) => send(person(w, s))));
    this.bikes = WEAR.slice(0, 4).map((w) => PEDAL.map((s) => send(person(w, s, true))));
    listen(canvas, {
      turn: (a, e) => this.cam.turn(a, e),
      zoom: (k) => {
        if (this.scene) this.cam.zoom(k, this.scene.b.span, this.xray);
      },
    });
  }

  get id(): BridgeId | null {
    return this.scene?.id ?? null;
  }
  get bridge(): Bridge | null {
    return this.scene?.b ?? null;
  }
  get sim(): Sim | null {
    return this.scene?.sim ?? null;
  }

  /* ---------- 橋の入れ替え ---------- */
  /** 橋を読んで場面を替える。間に別の橋が選ばれたら、何もせず false を返す */
  async load(id: BridgeId): Promise<boolean> {
    this.want = id;
    const n = ++this.asked,
      s = this.kept.get(id) ?? (await this.make(id));
    if (!s || n !== this.asked) return false;
    this.kept.delete(id);
    this.kept.set(id, s);
    this.scene = s;
    for (const [k, old] of this.kept) {
      if (this.kept.size <= KEEP) break;
      old.drop();
      this.kept.delete(k);
    }
    this.phase = s.sim.phase;
    this.skipped = false;
    this.ghost?.remove();
    this.cam.reset(this.xray);
    this.onPhase(this.phase);
    return true;
  }
  /** 橋の形を作って残す。同じ橋を続けて選んでも、作るのは 1 回だけ。作る前に別の橋へ替わったら null を返す */
  private make(id: BridgeId): Promise<Scene | null> {
    const run = async (): Promise<Scene | null> => {
      try {
        const b = await LOAD[id]();
        await breath();
        if (this.want !== id) return null;
        const s = await this.build(id, b);
        this.kept.set(id, s);
        return s;
      } finally {
        this.making.delete(id);
      }
    };
    let p = this.making.get(id);
    if (!p) {
      p = run();
      this.making.set(id, p);
    }
    return p;
  }
  private async build(id: BridgeId, b: Bridge): Promise<Scene> {
    const g = this.gfx,
      q = b.build();
    await breath();
    const ships = b.ships(),
      { posts, bulbs } = signs(b);
    await breath();
    const parts = Object.fromEntries(Object.entries(q.parts).map(([k, m]) => [k, g.part(m.d)])),
      hulls = ships.map((s) => g.part(s.mesh.d, [])),
      booms = b.gates.map((k) => g.part(boom(k.len, !!b.rope).d)),
      still = g.part(q.still.d),
      shell = g.part(q.still.sh),
      post = g.part(posts.d),
      lamps = bulbs.map((m) => g.part(m.d)),
      boat = b.boat ? g.part(b.boat().d, []) : null;
    let x: XrayParts | null = null;
    return {
      id,
      b,
      sim: simOf(b),
      still,
      shell,
      parts,
      pose: q.pose,
      ships,
      hulls,
      booms,
      posts: post,
      bulbs: lamps,
      boat,
      xray: () => {
        x ??= new XrayParts(g, q);
        return x;
      },
      drop: () => {
        g.free([still, shell, post, ...Object.values(parts), ...hulls, ...booms, ...lamps, ...(boat ? [boat] : [])]);
        x?.free();
      },
    };
  }

  /** 「しくみ」の切り替え */
  setXray(on: boolean): void {
    if (on === this.xray) return;
    this.xray = on;
    this.ghost?.remove();
    this.cam.xray(on);
  }

  /* ---------- 進行 ---------- */
  step(dt: number): void {
    const s = this.scene;
    if (!s) return;
    this.white = this.cam.calm ? Number(this.xray) : clamp(this.white + (this.xray ? dt : -dt) / FADE);
    if (this.playing) {
      const n = Math.max(1, Math.ceil((dt * this.speed) / STEP));
      for (let i = 0; i < n; i++) s.sim.step((dt * this.speed) / n);
    }
    const p = s.sim.phase;
    if (p !== this.phase) {
      this.phase = p;
      this.skipped = false;
      this.cam.sea = null;
      s.sim.clearMin = 0;
      const o = s.sim.boat;
      if (p === 'clear' && this.cam.pick === 'auto' && o) {
        this.cam.toShip(s.b, o.y, o.dir, s.ships[o.kind]);
        s.sim.clearMin = SEA * this.speed;
      }
      this.cam.phase(p, this.speed > 1, s.sim.passed);
      this.onPhase(p);
    }
    this.cam.step(dt, this.playing, s.sim);
  }

  /* ---------- 描く ---------- */
  /** 白い景色へ入れ替わる途中か、入れ替わったか（ラベルを表示する目安） */
  get clearView(): boolean {
    return this.white > 0.6;
  }
  project(p: V3): [number, number] | null {
    return this.gfx.project(p);
  }
  size(): readonly [number, number] {
    return [this.gfx.w, this.gfx.h];
  }
  /** 今いる船の位置と大きさ */
  boatBox(): { x: number; y: number; len: number; wid: number; top: number } | null {
    const s = this.scene,
      o = s?.sim.boat;
    if (!s || !o) return null;
    const { len, wid, top } = s.ships[o.kind];
    return { x: s.b.shipX ?? 0, y: o.y, len, wid, top };
  }
  draw(ratio: number): void {
    const s = this.scene;
    if (!s) return;
    const { sim, b } = s,
      clear = this.white > 0,
      list: Part[] = [s.still, s.posts],
      pose = s.pose(sim.openness, sim);
    if (!clear) list.push(s.shell);
    for (const [k, p] of Object.entries(s.parts)) {
      p.m = pose[k] ?? [];
      if (!clear) list.push(p);
    }
    this.placeGates(s, list);
    this.placeTraffic(s, list);
    const wakes = this.placeShip(s, list),
      look: Look = { ...DAY, ...b.look },
      cam = this.cam.frame(b, this.canvas.clientWidth, this.canvas.clientHeight, sim.time),
      xray = clear ? s.xray().frame(ease(this.white), this.paper, sim.openness, s.shell, s.parts) : null;
    this.gfx.draw({ parts: list, cam, look, time: sim.time, wakes, shade: b.shade, xray }, ratio);
    this.cutTime(s);
  }
  private placeGates({ b, sim, booms, bulbs }: Scene, list: Part[]): void {
    b.gates.forEach((g, i) => {
      const x = norm(g.dir),
        y = cross([0, 0, 1], x),
        /* 竿は立てた形から倒し、ロープは長さを延ばす */
        a = b.rope ? 0 : (1 - sim.gate) * 1.45,
        u0 = add(scl(x, Math.cos(a)), [0, 0, Math.sin(a)]),
        w = cross(u0, y),
        u = b.rope ? scl(u0, Math.max(0.001, sim.gate)) : u0,
        z = g.at[2] + (b.rope ? 0.85 : 1.05);
      booms[i].m = [new Float32Array([...u, 0, ...y, 0, ...w, 0, g.at[0], g.at[1], z, 1])];
      list.push(booms[i]);
    });
    const on = sim.phase !== 'free' && !(sim.phase === 'lift' && sim.gate < 0.5),
      blink = Math.floor(sim.time * 2.2) % 2;
    bulbs.forEach((p, i) => {
      p.glow = on && blink === i ? 1.6 : -0.28;
      list.push(p);
    });
  }
  private placeTraffic({ b, sim, boat }: Scene, list: Part[]): void {
    const all = [...Object.values(this.cars), ...this.folk, ...this.bikes].flat();
    if (boat) all.push(boat);
    for (const p of all) p.m = [];
    for (const m of sim.movers) {
      const l = b.spec.lanes[m.lane],
        q = b.path(l.dir, m.s, l.off),
        at = place(q.p, q.a);
      if (l.kind === 'car') {
        const k = this.cars[b.cars[m.look % b.cars.length]];
        k[(m.look >> 3) % k.length].m.push(at);
      } else if (l.kind === 'walk') {
        const step = Math.sin(m.gait * 4.2) * clamp(m.v);
        this.folk[m.look % 8][Math.round((step + 1) * 2)].m.push(chain(at, T(0, ((m.look % 7) - 3) * 0.13, 0)));
      } else if (l.kind === 'bike')
        this.bikes[m.look % 4][Math.round(Math.sin(m.gait * 2.2) * clamp(m.v) + 1)].m.push(at);
      else boat?.m.push(at);
    }
    for (const p of all) if (p.m.length) list.push(p);
  }
  private placeShip({ b, sim, ships, hulls }: Scene, list: Part[]): Wake[] {
    for (const h of hulls) h.m = [];
    const o = sim.boat;
    if (!o) return [];
    const { len, wid } = ships[o.kind],
      x = b.shipX ?? 0,
      bob = Math.sin(sim.time * 1.1) * 0.05,
      roll = R([1, 0, 0], Math.sin(sim.time * 0.9) * 0.012);
    hulls[o.kind].m = [chain(place([x, o.y, bob], (o.dir * Math.PI) / 2), roll)];
    list.push(hulls[o.kind]);
    return [{ x, y: o.y, dir: o.dir, len, wid, v: clamp(o.v / b.spec.shipV) }];
  }

  /* ---------- 時間を省く ---------- */
  /** 長い橋で渡り終えるのを待つ時間を省く。橋の上の人と車が図に映っていなければそのまま、映っていれば前の絵から溶け替える */
  private cutTime({ b, sim }: Scene): void {
    if (sim.phase !== 'clear' || this.skipped || sim.remain() <= 2.5) return;
    const edge = b.spec.gate + 3,
      { w, h } = this.gfx,
      seen = sim.movers.some((m) => {
        if (Math.abs(m.s) > edge) return false;
        const l = b.spec.lanes[m.lane],
          [x, y, z] = b.path(l.dir, m.s, l.off).p,
          p = this.gfx.project([x, y, z + 1]);
        return !!p && p[0] > -20 && p[0] < w + 20 && p[1] > -20 && p[1] < h + 20;
      });
    if (seen && sim.t <= 5) return;
    this.skipped = true;
    if (seen) this.dissolve();
    sim.skip();
  }
  private dissolve(): void {
    this.ghost?.remove();
    const c = document.createElement('canvas'),
      k = this.canvas;
    c.className = 'mvb-ghost';
    c.width = k.width;
    c.height = k.height;
    c.getContext('2d')?.drawImage(k, 0, 0);
    k.after(c);
    this.ghost = c;
    c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1100, easing: 'ease-in-out', fill: 'forwards' }).onfinish =
      () => c.remove();
  }
}
