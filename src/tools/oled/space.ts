/**
 * 素子の立体の座標と、それを見るカメラ。
 * 原点は選んだ副画素の中心で、画面を見る人の側を +u とする。広い画面では u を右、狭い画面では u を上に置く。
 * ほかの 2 つは v（画面の中の 1 方向）と k（奥行き。手前が正）。k > 0 の側を切り取り、切り口を見せる
 */
import { look, type M4, mul, persp, type V3 } from '@lib/gfx/rods';
import { clamp } from '@lib/num/clamp';
import { mix, smooth } from '@lib/num/mix';
import type { Area, Pt } from '@lib/ui/figure-notes';
import { Cell } from './cell';
import { STEP } from './device';
import { type P2, PITCH, subOf } from './pixel';

/** 投影の行列と図の大きさを持ち、立体の点を図の点にするもの（lib/gfx/rods.ts の Stack） */
export interface Lens {
  vp: M4;
  eye: V3;
  w: number;
  h: number;
  px(p: V3): [number, number, number];
}
/** 直方体の面。face は手前、end は見る人の側、lid は上（狭い画面では右）、back と foot はそれぞれの反対側 */
export interface Box {
  face: P2[];
  end: P2[];
  lid: P2[];
  back: P2[];
  foot: P2[];
}
/** カメラまでの距離の、写る高さに対する比 */
const FAR = 2.8;
/** 見る向きの初め [rad]。横と縦で同じ */
const VIEW = 0.2;
/** 見る向きを変えられる範囲 [rad] */
const TURN = { az: [-0.6, 0.9], el: [-0.5, 0.7] } as const;
/** 奥行きの 1 目盛り */
const DEPTH = 1.2;
const { lo: LO, e0: E0, e1: E1, hi: HI } = Cell.EDGE;

export class Space {
  /** 狭い画面の置き方か */
  tall = false;
  /** 拡大の位置 */
  z = 0;
  /** 見る向きの、初めからの差 [rad] */
  az = 0;
  el = 0;
  /** 1 目盛りの大きさ [px] と、写る高さ */
  scale = 1;
  vis = 1;
  private ahead: V3 = [0, 0, -1];

  constructor(
    readonly cell: Cell,
    readonly lens: Lens,
  ) {}

  /** 陽極から陰極への向きが +u なら 1。スマートフォンは陰極、テレビは陽極が見る人の側にある */
  get dir(): 1 | -1 {
    return this.cell.kind === 'phone' ? 1 : -1;
  }
  /** 1 段の厚さと、分子の間隔 */
  get unit(): number {
    return this.tall ? 1.02 : 1.24;
  }
  get wide(): number {
    return this.tall ? 1.55 : 1.22;
  }
  /** 立体の 1 目盛りの長さ [nm] */
  get nm(): number {
    return STEP / this.unit;
  }
  /** 1 画素の幅を立体の長さにしたもの */
  get pitch(): number {
    return (PITCH[this.cell.kind] * 1e6) / this.nm;
  }
  /** u の入っている座標の番号 */
  get axis(): 0 | 1 {
    return this.tall ? 1 : 0;
  }
  at(u: number, v: number, k: number): V3 {
    return this.tall ? [v, u, k] : [u, v, k];
  }
  /** 段 q の u */
  deep(q: number): number {
    return this.cell.deep(q) * this.unit * this.dir;
  }
  px(p: V3): P2 {
    const q = this.lens.px(p);
    return [q[0], q[1]];
  }
  /** 分子 f（full の番号）の位置。外した輸送層の分子は、散らばりながら離れていく */
  place(f: number): V3 {
    const { cell, wide } = this;
    const { full, jit, dirs } = cell;
    const { nx, ny } = full.o;
    const p = full.pos;
    const o = cell.openOf(f);
    const away = (1 - o) * (this.tall ? 16 : 18) * (0.6 + (dirs[f * 3] + 1) * 0.5);
    return this.at(
      (cell.deep(p[f * 3 + 2]) + jit[f * 3 + 2] * 0.85 * o) * this.unit * this.dir,
      (p[f * 3] + jit[f * 3] * 0.9 - (nx - 1) / 2) * wide + away,
      (p[f * 3 + 1] + jit[f * 3 + 1] * 0.7 - (ny - 1) / 2) * DEPTH,
    );
  }
  /** 立体の多角形を、カメラより手前の部分を切り取ってから図に写す */
  on(p: readonly V3[]): P2[] {
    const { eye } = this.lens;
    const a = this.ahead;
    const near = FAR * this.vis * 0.06;
    const d = p.map((q) => (q[0] - eye[0]) * a[0] + (q[1] - eye[1]) * a[1] + (q[2] - eye[2]) * a[2] - near);
    const out: P2[] = [];
    p.forEach((q, i) => {
      const j = (i + 1) % p.length;
      const r = p[j];
      if (d[i] >= 0) out.push(this.px(q));
      if (d[i] * d[j] < 0) {
        const t = d[i] / (d[i] - d[j]);
        out.push(this.px([mix(q[0], r[0], t), mix(q[1], r[1], t), mix(q[2], r[2], t)]));
      }
    });
    return out;
  }
  /** 段 a〜b（端数と負の値も可）の直方体。m は分子の並びの外側へ広げる幅 */
  box(a: number, b: number, m = 0.6): Box {
    const { nx, ny } = this.cell.full.o;
    const X = (nx / 2) * this.wide + m;
    const K = (ny / 2) * DEPTH + m;
    const [u0, u1] = [a * this.dir, b * this.dir].sort((x, y) => x - y).map((x) => x * this.unit);
    const p = (u: number, v: number, k: number): P2 => this.px(this.at(u, v, k));
    return {
      face: [p(u0, -X, K), p(u1, -X, K), p(u1, X, K), p(u0, X, K)],
      end: [p(u1, -X, K), p(u1, -X, -K), p(u1, X, -K), p(u1, X, K)],
      lid: [p(u0, X, K), p(u1, X, K), p(u1, X, -K), p(u0, X, -K)],
      back: [p(u0, -X, K), p(u0, -X, -K), p(u0, X, -K), p(u0, X, K)],
      foot: [p(u0, -X, K), p(u1, -X, K), p(u1, -X, -K), p(u0, -X, -K)],
    };
  }

  /** 見る向きを変える */
  turn(da: number, de: number): void {
    this.az = clamp(this.az + da, TURN.az[0], TURN.az[1]);
    this.el = clamp(this.el + de, TURN.el[0], TURN.el[1]);
  }
  /**
   * カメラを決める。画素を正面から見る向き（z = 1）から、素子を横から見る向き（z = 2）へ回しながら拡大する。
   * A は図に使える範囲、mid はその中心、unit は z = 1 での 1 画素の幅 [px]
   */
  camera(w: number, h: number, A: Area, mid: Pt, unit: number): void {
    const { tall, z, lens, cell } = this;
    const nx = cell.full.o.nx;
    const t = clamp((z - 1.1) / 0.9, 0, 1);
    const rot = smooth(0, 0.78, t);
    const P = this.pitch;
    /* 素子の全体が入る高さ */
    const all = tall
      ? Math.max((h / A.h) * (HI * 1.02 + 15), (h / A.h) * (nx * this.wide + 6) * (h / w))
      : Math.max(((HI * 1.24 + 21) * (w / A.w) * h) / w, nx * 1.22 + 9);
    const t0 = clamp((t - 0.08) / 0.92, 0, 1);
    const go = mix(t0, t0 * t0 * (3 - 2 * t0), 0.5);
    const more = z > 2 ? mix(1, tall ? 1.75 : 2.05, smooth(0, 1, z - 2)) : 1;
    this.scale = Math.exp(mix(Math.log(unit / P), Math.log(h / all), go)) * more;
    this.vis = h / this.scale;
    const a = tall ? (VIEW + this.az) * rot : mix(Math.PI / 2, VIEW + this.az, rot);
    const e = tall ? mix(Math.PI / 2, VIEW + this.el, rot) : (VIEW + this.el) * rot;
    const d = FAR * this.vis;
    const sub = subOf(cell.kind, cell.lamp).at;
    const pan = P * (1 - smooth(0, 0.16, t));
    const u = smooth(2, 3, z) * (cell.deep((E0 + E1) / 2) - 0.5) * this.unit * this.dir;
    const c = tall ? this.at(u, -sub[0] * pan, -sub[1] * pan) : this.at(u, sub[1] * pan, sub[0] * pan);
    const [ca, sa, ce, se] = [Math.cos(a), Math.sin(a), Math.cos(e), Math.sin(e)];
    const eye: V3 = [c[0] + d * ce * sa, c[1] + d * se, c[2] + d * ce * ca];
    this.ahead = [(c[0] - eye[0]) / d, (c[1] - eye[1]) / d, (c[2] - eye[2]) / d];
    /* 名前と光を置く場所を空けるため、中心を少しずらす */
    const mx = mid[0] + (tall ? -40 : -30) * rot;
    const my = mid[1] + (tall ? 18 : -18) * rot;
    [lens.w, lens.h] = [w, h];
    lens.eye = eye;
    lens.vp = mul(
      persp(2 * Math.atan(this.vis / 2 / d), w / h, d * 0.2, d * 4, 1 - (mx / w) * 2, (my / h) * 2 - 1),
      look(eye, c, [-se * sa, ce, -se * ca]),
    );
  }

  /** 2 つの電極の内側の面の u。小さい順 */
  private get rims(): readonly [number, number] {
    const a = (this.cell.deep(LO) - 0.45) * this.unit * this.dir;
    const b = (this.cell.deep(HI) - 0.4) * this.unit * this.dir;
    return a < b ? [a, b] : [b, a];
  }
  /**
   * 粒を 2 つの電極の間に収めるための関数を作る。m は粒の半径 [px]。
   * keep は立体の位置で止める。斜めから見ると電極の面が図の上で粒に重なるので、inside で図の上の位置も止める
   */
  gate(): { keep(p: V3, m: number): V3; inside(p: P2, m: number): P2 } {
    const { axis, scale } = this;
    const { nx, ny } = this.cell.full.o;
    const across = axis ? 0 : 1;
    const ends = this.rims;
    const [X, K] = [(nx / 2) * this.wide, (ny / 2) * DEPTH];
    /* 面の奥の辺と手前の辺のうち、内側にあるほうで止める */
    const edges = ends.map((u) => [-K, K].map((k) => [this.px(this.at(u, -X, k)), this.px(this.at(u, X, k))] as const));
    return {
      keep: (p, m) => {
        const q: V3 = [...p];
        q[axis] = clamp(q[axis], ends[0] + m / scale, ends[1] - m / scale);
        return q;
      },
      inside: (p, m) => {
        const lim = edges.map((e) =>
          e.map(([a, b]) => mix(a[axis], b[axis], (p[across] - a[across]) / (b[across] - a[across] || 1))),
        );
        /* 図の上では、u が大きいほど右か上にある */
        const [lo, hi] = axis ? [lim[1], lim[0]] : lim;
        const q: P2 = [...p];
        q[axis] = clamp(q[axis], Math.max(...lo) + m, Math.min(...hi) - m);
        return q;
      },
    };
  }
}
