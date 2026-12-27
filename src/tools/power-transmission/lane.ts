/** 1 本の送電（交流か直流）の 3D モデルを描く。計算の結果を、家の灯り・電線の色と熱・電流の点で表す */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { RM } from '@lib/ui/motion';
import { Camera } from './camera';
import type { Line } from './grid';
import { add, clamp, mixv, mmul, move, rotZ, sub, type V3 } from './math';
import { rgb } from './show';
import type { Part, Stage } from './stage';
import { HUB } from './things';
import { build, type World, type WorldOptions } from './world';

/** 電流の点の間隔 */
const DOT_GAP = 1.5;
/** 交流の点が 1 往復する時間 [s]。実際の 50 Hz は速すぎて見えない */
const SWING = 3;
/** 電線の電流を記録する区間の数 */
const PARTS = 20;
const LIGHT: V3 = [1, 0.62, 0.26];

/** 折れ線の道。at は、端からの長さの所の点 */
export class Path {
  readonly len: number;
  private readonly sums: number[] = [0];
  constructor(private readonly ps: readonly V3[]) {
    for (let i = 1; i < ps.length; i++) this.sums.push(this.sums[i - 1] + Math.hypot(...sub(ps[i], ps[i - 1])));
    this.len = this.sums[ps.length - 1];
  }
  at(d: number): V3 {
    const { ps, sums } = this;
    let i = 1;
    while (i < ps.length - 1 && sums[i] < d) i++;
    return mixv(ps[i - 1], ps[i], clamp((d - sums[i - 1]) / (sums[i] - sums[i - 1] || 1), 0, 1));
  }
}
/** 家の灯りの明るさ。家の側の電圧が、送り出した電圧の 3 割を切ると消える */
const lightOf = (f: Line): number => clamp((f.v1 / f.v0 - 0.3) / 0.68, 0, 1) ** 1.6;

export class Lane {
  readonly cam = new Camera();
  /** 視点を決め直す */
  dirty = true;
  w = 0;
  h = 0;
  world: World | null = null;
  /** 2 本の電線の道 */
  wires: readonly Path[] = [];
  private rotor: Part | null = null;
  private key = '';
  private line: Line | null = null;
  /** なめらかに追いかける値: 灯り・失われる割合・電流 */
  private shown = { light: 0, lost: 0, i: 0 };
  /** 電線の位置ごとの電流。長い交流の電線では、風車の側ほど多い */
  private flows: number[] = [];
  private most = 0;
  /** 動かした時間 [s] と、直流の点が進んだ長さ */
  private time = 0;
  private ran = 0;

  constructor(
    readonly cv: HTMLCanvasElement,
    private readonly stage: Stage,
    private readonly dc: boolean,
  ) {}

  /** 3D モデルの形を決める。変わったときだけ組み直す */
  shape(o: Omit<WorldOptions, 'dev'> & { dev: boolean }): void {
    const thick = Math.round(o.thick * 10) / 10,
      key = [o.size, o.cuts, o.dev, thick].join();
    if (key === this.key) return;
    this.key = key;
    const w = build({ ...o, thick, dev: o.dev ? (this.dc ? 'converter' : 'transformer') : 'none' });
    this.stage.clear();
    this.stage.add(w.still);
    this.stage.add(w.wire);
    this.rotor = this.stage.add(w.rotor);
    this.world = w;
    this.wires = w.wires.map((p) => new Path(p));
    this.dirty = true;
  }
  set(f: Line): void {
    const first = !this.line;
    this.line = f;
    this.flows = Array.from({ length: PARTS + 1 }, (_, k) => f.at(k / PARTS).i);
    this.most = Math.max(...this.flows);
    if (first) this.shown = { light: lightOf(f), lost: f.lost, i: f.i0 };
  }
  /** 電線の u（0〜1）の位置の電流 */
  private flow(u: number): number {
    const q = clamp(u * PARTS, 0, PARTS - 0.001),
      k = Math.floor(q);
    return this.flows[k] + (this.flows[k + 1] - this.flows[k]) * (q - k);
  }

  draw(dt: number): void {
    const { cv, cam, world, line, shown, stage, rotor } = this,
      box = cv.getBoundingClientRect();
    if (box.width !== this.w || box.height !== this.h) this.dirty = true;
    this.w = box.width;
    this.h = box.height;
    if (!box.width || !world || !line || !rotor) return;
    resizeCanvas(cv, box.width, box.height, pixelRatio(2));
    if (this.dirty) {
      cam.pitch = this.h < 320 ? 0.2 : 0.26;
      cam.fit(world.frame, this.w, this.h);
      this.dirty = false;
    }
    const k = RM.matches ? 1 : 1 - Math.exp(-dt * 7);
    shown.light += (lightOf(line) - shown.light) * k;
    shown.lost += (line.lost - shown.lost) * k;
    shown.i += (line.i0 - shown.i) * k;
    if (!RM.matches) {
      this.time += dt;
      this.ran += dt * Math.min(1, Math.sqrt(shown.i / 30)) * 3.4;
    }
    rotor.m = mmul(move(add(HUB, [world.px, 0, 0])), rotZ(-this.time * 1.5));

    const { light } = shown,
      x = world.hx,
      heat = Math.min(1, shown.lost / 0.5) ** 0.7,
      [r, g, b] = rgb(shown.lost),
      hot: V3 = [(r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2];
    stage.hot = hot;
    /* 場所ごとに電流が大きく違う電線では、1 色で光らせず、heat() の粒の濃さで違いを見せる */
    stage.glow = [light, this.flows[PARTS] / this.flows[0] < 0.7 ? heat * 0.35 : heat];
    stage.lamps = [
      { p: [x - 1.4, 1.7, 4.4], c: LIGHT, k: 2 * light },
      { p: [x - 4.2, 2, 1], c: LIGHT, k: 1.3 * light },
      { p: [world.sender[0] + 6, 5.2, 1.6], c: hot, k: 2.2 * heat * heat },
    ];
    /* 窓と戸の灯りのにじみ */
    for (const [p, size] of [
      [[x - 1.45, 1.9, 2.8], 2.3],
      [[x + 1.75, 1.9, 2.8], 1.9],
      [[x - 3.05, 1.9, 0.9], 1.9],
      [[x + 0.95, 2.35, 2.85], 0.7],
    ] as const)
      stage.dot(p, size, [1, 0.66, 0.28], 0.42 * light);
    if (heat > 0.01) this.heat(heat, hot);
    this.currents();
    stage.draw(cam);
  }

  /** 電線の熱。電線のにじみと、上へのぼる粒。電流の多い所ほど濃くする */
  private heat(h: number, hot: V3): void {
    const strength = (u: number): number => h * Math.min(1, this.flow(u) / this.most) ** 2;
    for (const [q, p] of this.wires.entries()) {
      for (let d = 0.3; d < p.len; d += 0.55) {
        const e = strength(d / p.len);
        this.stage.dot(p.at(d), 0.42 + 0.35 * e, hot, 0.24 * e);
      }
      const n = Math.round(p.len * 1.3);
      for (let i = 0; i < n; i++) {
        if (((i * 7919) % 100) / 100 > strength((i + 0.5) / n) * 1.05) continue;
        const seed = Math.abs((Math.sin((i + q * 57) * 91.7) * 4375.85) % 1),
          u = RM.matches ? seed : (this.time * (0.28 + 0.2 * seed) + seed * 7) % 1,
          [x, y, z] = p.at(((i + 0.5) / n) * p.len),
          fade = Math.sin(Math.PI * Math.min(1, u * 1.05)) * Math.sqrt(1 - u);
        this.stage.dot(
          [x + Math.sin(this.time * 1.6 + i) * 0.18 * u, y + 0.15 + u * 2.6, z],
          0.09 + 0.05 * u,
          hot,
          -0.85 * fade,
        );
      }
    }
  }
  /** 電流の点。交流は行き来し、揺れる幅が電流で変わる。直流は 1 周する向きに流れ、速さが電流で変わる */
  private currents(): void {
    const swing = Math.sin((this.time * 2 * Math.PI) / SWING);
    for (const [q, p] of this.wires.entries()) {
      const way = q ? -1 : 1,
        run = (((way * this.ran) % DOT_GAP) + DOT_GAP) % DOT_GAP;
      for (let d = 0; d < p.len - DOT_GAP / 2; d += DOT_GAP) {
        const wide = Math.min(1, Math.sqrt(this.flow(d / p.len) / 30)) * DOT_GAP * 0.46,
          at = p.at(d + (this.dc ? run : DOT_GAP / 2 - way * wide * swing));
        this.stage.dot(at, 0.16, [0.5, 0.9, 1], -0.95);
        this.stage.dot(at, 0.42, [0.2, 0.6, 0.9], 0.35);
      }
    }
  }
}
