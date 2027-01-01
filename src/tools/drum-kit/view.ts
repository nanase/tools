/** 奏者の位置から見た立体のドラムセット。「演奏」では叩いた面を揺らし、「面の振動」では 1 つの面に近づいて、音と同じ計算の振動を遅くして見せる */
import { pixelRatio } from '@lib/gfx/canvas';
import { ident, type M4, norm, type P3 } from '@lib/gfx/solid';
import { Camera, type Spot } from './camera';
import { Disc, HOLE, NR, NT } from './disc';
import { beater, build, ground, PEDAL, pedal, pedalAt, type Rod, shaft, stick } from './geometry';
import { beaterAt, Hands, insert, stickAt } from './hands';
import { frame, isPlate, onFace, PIECES, type Piece, type PieceId, pieceOf } from './pieces';
import { Plate } from './plate';
import { fillFace, type Run } from './run';
import { GROUND, type Mat, type Part, StageGL } from './stage-gl';

const MAT = {
  shell: { c: [0.36, 0.035, 0.045], metal: 0.1, rough: 0.16, kind: 1 },
  chrome: { c: [0.86, 0.88, 0.92], metal: 1, rough: 0.2, kind: 2 },
  black: { c: [0.035, 0.037, 0.042], metal: 0.1, rough: 0.5, kind: 0 },
  white: { c: [0.5, 0.5, 0.5], metal: 0, rough: 0.6, kind: 0 },
  felt: { c: [0.5, 0.06, 0.05], metal: 0, rough: 0.9, kind: 0 },
  head: { c: [0.56, 0.555, 0.53], metal: 0, rough: 0.55, kind: 3 },
  bronze: { c: [0.92, 0.66, 0.25], metal: 1, rough: 0.3, kind: 4 },
  wood: { c: [0.62, 0.42, 0.22], metal: 0, rough: 0.4, kind: 5 },
  board: { c: [0.55, 0.57, 0.6], metal: 0.55, rough: 0.42, kind: 0 },
  ground: { c: [0.05, 0.046, 0.042], metal: 0, rough: 0.85, kind: 6 },
} as const satisfies Record<string, Mat>;

/** 「面の振動」で時間を遅くする倍率 */
export const SLOW = 260;
/** 「面の振動」の 1 回分の長さの範囲（実際の時間）と、始める前・終わった後の間 [s] */
const SPAN = { min: 0.03, max: 0.07 },
  LEAD = 0.25,
  REST = 0.5;
/** 動きを減らす設定で、止めて見せる時刻（実際の時間）[s] */
const STILL = 0.003;
/** 面の揺れの見た目の大きさ [mm]。「面の振動」では半径に対する割合 */
const SWELL = { drum: 11, plate: 7, slowDrum: 0.3, slowPlate: 0.2 };
/** 動きを減らす設定での、揺れの大きさの倍率 */
const CALM = 0.3;
/** ハイハットの 2 枚の間の隙間 [mm]: 閉じたときと、開き具合 1 段ごと */
const GAP = { shut: 7, step: 14 };
/** ペダルの踏み板が上がっている角度: 踏んだときと、そこから上がる量 */
const TILT = { down: 0.04, hat: 0.1, kick: 0.16 };
/** ペダルを押せる範囲の、画面での最小の幅と高さ [px] */
export const PRESS = 48;

interface Hit {
  r: number;
  th: number;
  v: number;
  /** 当たる時刻 [s] */
  at: number;
  /** 減り方の速さの倍率 */
  damp: number;
}
interface Face {
  p: Piece;
  disc: Disc;
  plate: Plate;
  /** 面の高さ */
  f: Float32Array;
  /** 揺れている */
  live: boolean;
  hits: Hit[];
  part: Part;
}
/** 「面の振動」で見ている打 */
export interface Slow {
  run: Run;
  /** 始めた時刻。止めている間は、止めた時点までの経過 held を使う */
  at: number;
  held: number;
  paused: boolean;
}

export class KitView {
  readonly cam = new Camera();
  readonly rods: readonly Rod[];
  readonly hands = new Hands();
  /** ハイハットの開き具合（0〜2） */
  open = 0;
  /** 近づいた面の打。「演奏」では null */
  slow: Slow | null = null;
  /** 面への近づき方（0〜1）。戻るときのために、近づいた面を覚えておく */
  zoom = 0;
  private near: Piece | null = null;
  private openNow = 0;
  /** バスドラムを叩く時刻 [s] */
  private kicks: number[] = [];
  private readonly gl: StageGL;
  private readonly fixed: Part[] = [];
  private readonly faces: Face[];
  private readonly solids: ReturnType<typeof build>['mesh'];

  constructor(cv: HTMLCanvasElement) {
    this.gl = new StageGL(cv);
    this.faces = PIECES.map((p) => {
      const plate = isPlate(p);
      return {
        p,
        disc: new Disc(p),
        plate: new Plate(p),
        f: new Float32Array((NR + 1) * NT),
        live: false,
        hits: [],
        part: {
          mesh: p.id,
          mat: plate ? MAT.bronze : MAT.head,
          at: frame(p.c, p.n),
          ring: plate ? 0 : p.R * 0.94,
        },
      };
    });
    const { mesh, rods } = build();
    this.rods = rods;
    this.solids = mesh;
  }

  /** WebGL2 を準備する。使えなければ例外にする */
  async init(): Promise<void> {
    const { gl } = this;
    await gl.init();
    for (const k of Object.keys(this.solids) as (keyof typeof this.solids)[]) {
      gl.solid(k, this.solids[k]);
      this.fixed.push({ mesh: k, mat: MAT[k], at: ident() });
    }
    gl.solid('stick', stick());
    gl.solid('beater', beater());
    gl.solid('shaft', shaft());
    gl.solid('pedal', pedal());
    gl.solid(GROUND, ground());
    this.fixed.push({ mesh: GROUND, mat: MAT.ground, at: ident() });
    for (const { p, disc } of this.faces) gl.disc(p.id, disc);
    /* ハイハットの下の 1 枚は、裏返して置く */
    const { c, n } = pieceOf('hat');
    gl.disc('under', new Disc(pieceOf('hat')));
    this.fixed.push({ mesh: 'under', mat: MAT.bronze, at: frame(c, [-n[0], -n[1], -n[2]]) });
  }

  private get gap(): number {
    return GAP.shut + this.openNow * GAP.step;
  }
  private face(id: PieceId): Face {
    const f = this.faces.find((x) => x.p.id === id);
    if (!f) throw new Error(`unknown piece: ${id}`);
    return f;
  }
  /** 面の上の点。ハイハットは、開いている分だけ持ち上げる */
  point(id: PieceId, r: number, th: number): P3 {
    return onFace(pieceOf(id), r, th, id === 'hat' ? this.gap : 0);
  }

  /** 画面の点にある面と、その場所 */
  pick(x: number, y: number): Spot | null {
    return this.cam.pick(x, y, this.gap);
  }

  /** 画面の点に、ハイハットのペダルがあるか。小さく見えるときも指で押せるように、範囲を広げる */
  onPedal(x: number, y: number): boolean {
    const p = PEDAL.map((q) => this.cam.project(q)),
      inside = (v: number, all: number[]): boolean => {
        const lo = Math.min(...all),
          hi = Math.max(...all);
        return Math.abs(v - (lo + hi) / 2) <= Math.max(PRESS, hi - lo) / 2;
      };
    return (
      inside(
        x,
        p.map((q) => q[0]),
      ) &&
      inside(
        y,
        p.map((q) => q[1]),
      )
    );
  }

  /** 時刻 t に叩く様子を加える。foot はハイハットのペダルで、スティックを使わない */
  strike({ id, r, th }: Spot, v: number, t: number, o: { damp: number; foot?: boolean; hand?: number }): void {
    const { hits } = this.face(id);
    insert(hits, { r, th, v: 0.35 + 0.65 * v, at: t, damp: o.damp }, (h) => h.at);
    if (hits.length > 6) hits.shift();
    if (id === 'kick') insert(this.kicks, t, (k) => k);
    else if (!o.foot) this.hands.strike(id, { t, pos: this.point(id, r, th), n: pieceOf(id).n }, o.hand);
  }
  /** 時刻 t より先の打を取り消す */
  cut(t: number): void {
    for (const f of this.faces) f.hits = f.hits.filter((h) => h.at <= t);
    this.kicks = this.kicks.filter((k) => k <= t);
    this.hands.cut(t);
  }
  /** 「面の振動」で、打 run を始めから見せる。still なら、形の見える時刻で止めておく */
  watch(run: Run, now: number, still: boolean): void {
    this.calm();
    this.near = pieceOf(run.id);
    this.slow = { run, at: now, held: still ? LEAD + STILL * SLOW : 0, paused: still };
  }
  /** セット全体へ戻る */
  leave(): void {
    this.calm();
    this.slow = null;
  }
  private calm(): void {
    for (const f of this.faces) f.hits = [];
    this.kicks = [];
    this.hands.clear();
  }
  pause(on: boolean, now: number): void {
    const s = this.slow;
    if (!s || s.paused === on) return;
    if (on) s.held = now - s.at;
    else s.at = now - s.held;
    s.paused = on;
  }
  /** 「面の振動」の今の時刻（叩いてからの実際の時間）[s]。振動が弱まったら始めに戻る。「演奏」では 0 */
  time(now: number): number {
    const s = this.slow;
    if (!s) return 0;
    const span = Math.min(SPAN.max, Math.max(SPAN.min, s.run.data?.end ?? SPAN.max));
    let el = s.paused ? s.held : now - s.at;
    if (!s.paused && el > LEAD + span * SLOW + REST) {
      s.at = now;
      el = 0;
    }
    return Math.min(SPAN.max, Math.max(0, el - LEAD) / SLOW);
  }

  /** 面の形を書き替える。揺れが続いていれば true */
  private shake(o: Face, now: number, st: number, calm: boolean): boolean {
    const { p } = o,
      plate = isPlate(p),
      s = this.slow;
    let live = false;
    if (s) {
      const { run } = s;
      live = run.id === p.id && !!run.data;
      if (live && run.data) fillFace(o.f, run, run.data, st, p.R * (plate ? SWELL.slowPlate : SWELL.slowDrum));
    } else {
      const past = o.hits.filter((h) => h.at <= now);
      live = o.plate.field(
        o.f,
        past.map((h) => {
          const age = now - h.at;
          return {
            ...h,
            swing: age / (plate ? 26 : 22),
            fade: (age * h.damp) / (plate ? 1.6 : 1),
          };
        }),
        (plate ? SWELL.plate : SWELL.drum) * (calm ? CALM : 1),
      );
      if (past.length < o.hits.length) live = true;
    }
    if (live || o.live) {
      o.disc.shape(live ? o.f : null);
      this.gl.disc(p.id, o.disc);
    }
    o.live = live;
    if (!plate) return live;
    const { th, k } = this.lean(o, now, st),
      lean = calm ? 0 : k;
    o.part.at = frame(
      p.c,
      norm([p.n[0] + Math.cos(th) * lean, p.n[1], p.n[2] + Math.sin(th) * lean]),
      p.id === 'hat' ? this.gap : 0,
    );
    return live || Math.abs(lean) > 0.001;
  }
  /** シンバルが、叩かれた側へ傾く向きと大きさ */
  private lean({ p, hits }: Face, now: number, st: number): { th: number; k: number } {
    const s = this.slow,
      h = hits.filter((x) => x.at <= now).at(-1),
      q = s
        ? s.run.id === p.id && { r: s.run.r, th: s.run.th, v: 0.35 + 0.65 * s.run.v, age: st }
        : h && { ...h, age: now - h.at };
    if (!q) return { th: 0, k: 0 };
    const size = p.id === 'hat' ? 0.03 : 0.16;
    return { th: q.th, k: q.v * size * q.r * Math.exp(-q.age * 1.5) * Math.sin(q.age * 2 * Math.PI * 1.25) };
  }

  /** ビータの当たり具合（0〜1） */
  private beat(now: number, st: number): number {
    const s = this.slow;
    if (s) return s.run.id === 'kick' ? Math.max(0, 1 - Math.max(0, st - 0.006) / 0.05) : 0;
    while (this.kicks.length > 1 && this.kicks[1] <= now) this.kicks.shift();
    const next = this.kicks.find((t) => t > now),
      past = this.kicks[0] <= now ? this.kicks[0] : Number.NEGATIVE_INFINITY;
    return Math.max(next === undefined ? 0 : 1 - (next - now) / 0.09, 1 - Math.max(0, now - past - 0.02) / 0.16, 0);
  }

  /**
   * 描く。calm は動きを減らす設定。st は「面の振動」の時刻 [s]（「演奏」では 0）。
   * まだ動いていれば busy が true
   */
  draw(now: number, dt: number, calm: boolean): { busy: boolean; st: number } {
    const { cam, slow } = this,
      to = slow ? 1 : 0,
      step = calm ? 1 : dt * 1.6,
      st = this.time(now);
    this.zoom += Math.max(-step, Math.min(step, to - this.zoom));
    this.openNow = calm ? this.open : this.openNow + (this.open - this.openNow) * Math.min(1, dt * 14);
    const moving = this.zoom !== to || Math.abs(this.open - this.openNow) > 0.01;
    let busy = moving;
    for (const o of this.faces) if (this.shake(o, now, st, calm)) busy = true;
    const parts: Part[] = [...this.fixed, ...this.faces.map((o) => o.part)],
      wood = (at: M4): Part => ({ mesh: 'stick', mat: MAT.wood, at });
    if (slow) {
      const { run } = slow,
        ms = st * 1000;
      if (run.id !== 'kick')
        parts.push(wood(stickAt(0, this.point(run.id, run.r, run.th), pieceOf(run.id).n, ms < 4 ? 0 : (ms - 4) * 5)));
    } else {
      const h = this.hands.at(now, calm);
      parts.push(...h.mats.map(wood));
      busy ||= h.busy && !calm;
    }
    const k = calm && !slow ? 0 : this.beat(now, st),
      b = beaterAt(k);
    if (k > 0) busy = true;
    parts.push({ mesh: 'beater', mat: MAT.white, at: b.head }, { mesh: 'shaft', mat: MAT.chrome, at: b.shaft });
    parts.push(
      { mesh: 'pedal', mat: MAT.board, at: pedalAt('hat', TILT.down + TILT.hat * (slow ? 0 : this.openNow)) },
      { mesh: 'pedal', mat: MAT.board, at: pedalAt('kick', TILT.down + TILT.kick * (1 - k)) },
    );
    cam.aim(this.near, this.zoom);
    this.gl.draw(cam.vp, cam.eye, parts, slow ? 0.21 : 0.16, cam.w, cam.h, pixelRatio(2));
    return { busy: slow ? !slow.paused || moving : busy, st };
  }
}
/** 面の中心の穴の割合。面の動きの計算に渡す */
export const holeOf = (id: PieceId): number => (isPlate(pieceOf(id)) ? HOLE : 0);
