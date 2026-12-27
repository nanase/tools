/**
 * 多数の天体の計算の進め方（ふだんは Worker で動かす。Worker が使えないときはメインスレッドで動かす）。
 * 'T': 質量のある天体（100 以下）は少数のときと同じ Bulirsch–Stoer で進め、質量 0 の星（試験粒子）はその動きに従わせる。
 *      星は相手に力を返さないので、元の天体の動きは星を足しても変わらない。星の分は手伝いの Worker で分担する
 * 'L': 質量のある天体が 100 を超えるとき。すべてを Leapfrog（KDK）と八分木で進める。
 *      星の雲・円盤の質量のある粒子があるときは、刻みを毎段 0.1 √(ε / |a|) まで縮める。
 *      軟化のない天体どうしの接近でも縮め、ぶつかれば合体させる
 * 補助の Worker（helper）は、木を作って担当のまとまりの加速度を返す（'a'）か、担当の星を進めて返す（'t'）
 */
import {
  bsInit,
  bsStep,
  directAcc,
  dynTime,
  energy,
  massIdx,
  mergePass,
  mkSys,
  type Seg,
  type Sys,
  segCoef,
  tpAdvance,
  treeAcc,
  treeBuild,
  treeWalk,
} from './phys';

/** 計算の方式。p は少数（メインスレッドで精密に）、T は試験粒子、L は木 */
export type Mode = 'p' | 'T' | 'L';

/** 計算役へ送る状態 */
export interface Payload {
  n: number;
  x: Float64Array;
  v: Float64Array;
  m: Float64Array;
  fx: Uint8Array;
  sf: Float64Array;
  id: Int32Array;
  G: number;
  eps2: number;
  theta: number;
  rcol: number;
  dtMax: number;
  dtBase: number;
  adapt: boolean;
  etaT: number;
  t: number;
  steps: number;
}

/** 手伝いとの口（MessagePort と同じ形） */
export interface PortLike {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  onmessage: ((ev: MessageEvent) => void) | null;
}

/** 手伝いへの依頼 */
export type HelperJob =
  | {
      job: 'a';
      sid: number;
      k: number;
      K: number;
      X: Float64Array | null;
      meta: {
        n: number;
        m: Float64Array;
        fx: Uint8Array;
        sf: Float64Array;
        G: number;
        eps2: number;
        theta: number;
      } | null;
    }
  | {
      job: 't';
      segs: Seg[];
      M: { m: Float64Array; sf: Float64Array };
      x: Float64Array;
      v: Float64Array;
      sf: Float64Array;
      fx: Uint8Array;
      G: number;
      E2: number;
      eta: number;
    };

/** 計算役の状態（Sys に、方式ごとの作業域を足したもの） */
interface ESys extends Sys {
  /** 'T' の質量のある天体だけの状態と、試験粒子の番号 */
  M: Sys | null;
  tl: Int32Array;
  /** 試験粒子を 1 区間進めるのにかかった時間 [ms]（平均） */
  tpSeg: number;
  /** 'L' で刻みを縮める軟化のない天体（64 個まで） */
  nb: number[] | null;
  hitL: boolean;
  E: number;
  E0: number;
  E0t: number;
  /** 1 段の計算時間 [ms] */
  ms: number;
  /** 合体で消えた天体の id（送るまでためる） */
  rmIds: number[];
}

/** 少数と多数の境目: 質量のある天体が 100 を超えたら 'L'。100 以下で、精密な計算の手間（組の数）が小さければ 'p'、大きければ 'T' */
export const P_MAX_MASSIVE = 100,
  P_MAX_ALL = 400,
  P_COST = 12000;

/** 今の天体の構成から方式を決める */
export function chooseMode(S: Sys): Mode {
  massIdx(S);
  const nm = S.nm,
    nt = S.n - nm;
  if (nm > P_MAX_MASSIVE) return 'L';
  return S.n <= P_MAX_ALL && (nm * (nm - 1)) / 2 + nt * nm <= P_COST ? 'p' : 'T';
}

/** 分担を始める天体の数（'L'）と、試験粒子の数（'T'） */
const PAR_MIN = 2500,
  TP_PAR_MIN = 3000,
  TOL = 1e-12;

const now = (): number => performance.now();

/** 送られた状態から計算役の状態を作る */
function fromPayload(d: Payload): ESys {
  const S = mkSys(d.n, d.G, d.rcol, d.dtMax) as ESys;
  S.x = d.x;
  S.v = d.v;
  S.m = d.m;
  S.fx = d.fx;
  S.sf = d.sf;
  S.id = d.id;
  S.eps2 = d.eps2;
  S.theta = d.theta;
  S.dtBase = d.dtBase;
  S.adapt = d.adapt;
  S.etaT = d.etaT;
  S.t = d.t;
  S.steps = d.steps;
  S.M = null;
  S.tl = new Int32Array(0);
  S.tpSeg = 0;
  S.nb = null;
  S.hitL = false;
  S.E = Number.NaN;
  S.E0 = Number.NaN;
  S.E0t = 0;
  S.ms = Number.NaN;
  S.rmIds = [];
  return S;
}

/** 計算役。load で状態を受け、to で目標の時刻まで進める */
export class Engine {
  S: ESys | null = null;
  mode: Mode = 'L';
  private ports: PortLike[] = [];
  private waits: (((d: unknown) => void) | null)[] = [];
  private sid = 0;
  /** 質量・固定・軟化を変えた回数（手伝いへ送り直す合図） */
  private ver = 0;
  private readonly sent: number[] = [];
  private readonly sentVer: number[] = [];

  /** 手伝いの口 */
  setPorts(ps: PortLike[]): void {
    this.ports = ps;
    ps.forEach((p, t) => {
      p.onmessage = (ev) => {
        const w = this.waits[t];
        this.waits[t] = null;
        w?.(ev.data);
      };
    });
  }
  get threads(): number {
    return this.ports.length;
  }

  private call(t: number, msg: HelperJob, tr: Transferable[] = []): Promise<unknown> {
    return new Promise((r) => {
      this.waits[t] = r;
      this.ports[t].postMessage(msg, tr);
    });
  }

  /** 仕事を K 個に切り、空いた手伝いから順に渡す（速い芯と遅い芯が混ざっても待ちが少ない） */
  private farm(
    K: number,
    mk: (t: number, k: number) => [HelperJob, Transferable[]?],
    got: (r: unknown, k: number) => void,
  ): Promise<void> {
    const T = Math.min(this.ports.length, K);
    let next = 0,
      done = 0;
    return new Promise((res) => {
      const give = (t: number): void => {
        if (next >= K) return;
        const k = next++,
          [msg, tr] = mk(t, k);
        void this.call(t, msg, tr).then((r) => {
          got(r, k);
          if (++done === K) res();
          else give(t);
        });
      };
      for (let t = 0; t < T; t++) give(t);
    });
  }

  /* --- 'L' --- */
  private async accL(X: Float64Array, A: Float64Array): Promise<void> {
    const S = this.S;
    if (!S) return;
    if (S.nm <= 1000 || !(S.theta > 0)) {
      directAcc(S, X, A);
      return;
    }
    if (!this.ports.length || S.n < PAR_MIN) {
      treeAcc(S, X, A);
      return;
    }
    /* 位置は段ごとに 1 回、質量・固定・軟化は変わったときだけ送る。木は手伝いがそれぞれ作る */
    const sid = ++this.sid,
      K = Math.min(96, this.ports.length * 6);
    await this.farm(
      K,
      (t, k) => {
        const first = this.sent[t] !== sid,
          mv = this.sentVer[t] !== this.ver;
        this.sent[t] = sid;
        this.sentVer[t] = this.ver;
        return [
          {
            job: 'a',
            sid,
            k,
            K,
            X: first ? X : null,
            meta: mv ? { n: S.n, m: S.m, fx: S.fx, sf: S.sf, G: S.G, eps2: S.eps2, theta: S.theta } : null,
          },
        ];
      },
      (r) => {
        const { i: oi, a } = r as { i: Int32Array; a: Float64Array };
        for (let w = 0; w < oi.length; w++) {
          const i = oi[w];
          A[3 * i] = a[3 * w];
          A[3 * i + 1] = a[3 * w + 1];
          A[3 * i + 2] = a[3 * w + 2];
        }
      },
    );
  }

  /** 'L' の刻み */
  private dtL(S: ESys): number {
    let dt = S.dtBase;
    if (S.adapt) {
      const { a, sf, m, fx } = S;
      let best = Infinity;
      for (let i = 0; i < S.n; i++) {
        if (!(sf[i] > 0) || !(m[i] > 0) || fx[i]) continue;
        const a2 = a[3 * i] * a[3 * i] + a[3 * i + 1] * a[3 * i + 1] + a[3 * i + 2] * a[3 * i + 2];
        if (a2 > 0) {
          const c = (sf[i] * sf[i]) / a2;
          if (c < best) best = c;
        }
      }
      if (best < Infinity) dt = Math.max(Math.min(dt, 0.1 * Math.sqrt(Math.sqrt(best))), S.dtBase / 1024);
    }
    /* 軟化のない天体（64 個まで）どうしは、組の力学的な時間の 0.01 倍まで縮める。合体の半径に入ったら知らせる */
    const nb = S.nb;
    S.hitL = false;
    if (nb) {
      const { x, m, eps2: E2, G } = S;
      let tmin = Infinity;
      for (let p = 0; p < nb.length; p++) {
        const i = nb[p];
        for (let q = p + 1; q < nb.length; q++) {
          const k = nb[q],
            dx = x[3 * k] - x[3 * i],
            dy = x[3 * k + 1] - x[3 * i + 1],
            dz = x[3 * k + 2] - x[3 * i + 2],
            r2 = dx * dx + dy * dy + dz * dz,
            rr = S.rcol * (Math.cbrt(m[i]) + Math.cbrt(m[k]));
          if (r2 <= rr * rr) S.hitL = true;
          const s2 = r2 + E2;
          if (s2 > 0) tmin = Math.min(tmin, Math.sqrt((s2 * Math.sqrt(s2)) / (G * (m[i] + m[k]))));
        }
      }
      if (tmin < Infinity) dt = Math.min(dt, Math.max(0.01 * tmin, S.dtBase * 1e-7));
    }
    return dt;
  }

  /** 軟化のない質量のある天体（2〜64 個のときだけ。ほかは null） */
  private namedL(S: ESys): number[] | null {
    massIdx(S);
    const nb: number[] = [];
    for (let q = 0; q < S.nm; q++) {
      const i = S.mi[q];
      if (!(S.sf[i] > 0)) {
        nb.push(i);
        if (nb.length > 64) return null;
      }
    }
    return nb.length > 1 ? nb : null;
  }

  private async stepL(S: ESys): Promise<void> {
    const n = S.n,
      dt = this.dtL(S),
      h = dt / 2,
      { x, v, a, fx } = S;
    for (let i = 0; i < n; i++) {
      if (fx[i]) continue;
      const b = 3 * i;
      v[b] += a[b] * h;
      v[b + 1] += a[b + 1] * h;
      v[b + 2] += a[b + 2] * h;
      x[b] += v[b] * dt;
      x[b + 1] += v[b + 1] * dt;
      x[b + 2] += v[b + 2] * dt;
    }
    await this.accL(x, a);
    for (let i = 0; i < n; i++) {
      if (fx[i]) continue;
      const b = 3 * i;
      v[b] += a[b] * h;
      v[b + 1] += a[b + 1] * h;
      v[b + 2] += a[b + 2] * h;
    }
    S.t += dt;
    S.steps++;
    S.dt = dt;
    if (S.hitL) {
      S.rm = [];
      const c = mergePass(S);
      if (c) {
        S.rmIds.push(...S.rm);
        this.ver++;
        S.nb = this.namedL(S);
        S.a = new Float64Array(3 * S.n);
        await this.accL(S.x, S.a);
      }
    }
  }

  /* --- 'T' --- */
  private tInit(S: ESys): void {
    massIdx(S);
    const { mi, nm } = S;
    const M = mkSys(nm, S.G, S.rcol, S.dtMax);
    M.eps2 = S.eps2;
    M.t = S.t;
    for (let q = 0; q < nm; q++) {
      const k = mi[q];
      for (let c = 0; c < 3; c++) {
        M.x[3 * q + c] = S.x[3 * k + c];
        M.v[3 * q + c] = S.v[3 * k + c];
      }
      M.m[q] = S.m[k];
      M.fx[q] = S.fx[k];
      M.sf[q] = S.sf[k];
    }
    if (nm >= 2) {
      M.alg = 'bs';
      bsInit(M);
    } else {
      M.alg = 'free';
      massIdx(M);
    }
    S.M = M;
    S.tl = S.ti.slice(0, S.nt);
  }

  /** 質量のある天体を 1 区間進め、区間の 3 次の係数を返す */
  private mStep(M: Sys, tEnd: number): Seg {
    const t0 = M.t,
      X0 = M.x.slice(),
      V0 = M.v.slice();
    let cap = tEnd - t0,
      td = Infinity;
    if (M.alg === 'bs') {
      td = dynTime(M, M.x);
      if (td < Infinity) cap = Math.min(cap, td / 16);
    }
    let hit = false;
    const drift = (): void => {
      for (let k = 0; k < M.n; k++) {
        if (M.fx[k]) continue;
        for (let c = 0; c < 3; c++) M.x[3 * k + c] += M.v[3 * k + c] * cap;
      }
    };
    /* 残りがごく短いとき（変数変換した時間では丸めで進まない）は等速で目標に合わせる */
    const snap = M.alg === 'bs' && !(cap > Math.max(1e-9 * td, 1e-12 * Math.abs(t0)));
    if (M.alg === 'bs' && !snap) {
      hit = bsStep(M, Math.max(1e-300, cap * (M.lastU || 1)), TOL);
      if (!(M.t > t0)) {
        drift();
        M.t = t0 + cap;
        M.dt = cap;
      }
    } else {
      drift();
      M.t += cap;
      M.steps++;
      M.dt = cap;
    }
    const h = M.t - t0;
    return { h, C: segCoef(X0, V0, M.x, M.v, h, new Float64Array(12 * M.n)), hit };
  }

  private async tpRun(S: ESys, segs: Seg[]): Promise<void> {
    const tl = S.tl,
      nt = tl.length,
      M = S.M;
    if (!nt || !segs.length || !M) return;
    const Mi = { m: M.m, sf: M.sf },
      eta = S.etaT || 0.0125;
    const gather = (q0: number, q1: number) => {
      const c = q1 - q0,
        x = new Float64Array(3 * c),
        v = new Float64Array(3 * c),
        sf = new Float64Array(c),
        fx = new Uint8Array(c);
      for (let q = q0; q < q1; q++) {
        const i = tl[q],
          o = q - q0;
        for (let k = 0; k < 3; k++) {
          x[3 * o + k] = S.x[3 * i + k];
          v[3 * o + k] = S.v[3 * i + k];
        }
        sf[o] = S.sf[i];
        fx[o] = S.fx[i];
      }
      return { x, v, sf, fx };
    };
    const scatter = (q0: number, x: Float64Array, v: Float64Array): void => {
      for (let o = 0; o < x.length / 3; o++) {
        const i = tl[q0 + o];
        for (let k = 0; k < 3; k++) {
          S.x[3 * i + k] = x[3 * o + k];
          S.v[3 * i + k] = v[3 * o + k];
        }
      }
    };
    if (!this.ports.length || nt < TP_PAR_MIN) {
      const g = gather(0, nt);
      tpAdvance(segs, Mi, g.x, g.v, g.sf, g.fx, S.G, S.eps2, eta);
      scatter(0, g.x, g.v);
      return;
    }
    const K = Math.min(64, this.ports.length * 3),
      cut = (k: number) => Math.round((nt * k) / K);
    await this.farm(
      K,
      (_t, k) => {
        const g = gather(cut(k), cut(k + 1));
        return [
          { job: 't', segs, M: Mi, x: g.x, v: g.v, sf: g.sf, fx: g.fx, G: S.G, E2: S.eps2, eta },
          [g.x.buffer, g.v.buffer],
        ];
      },
      (r, k) => {
        const { x, v } = r as { x: Float64Array; v: Float64Array };
        scatter(cut(k), x, v);
      },
    );
  }

  /** tEnd へ向けて区間をまとめて進める（budget ミリ秒が目安）。進めた区間の数を返す */
  private async batchT(S: ESys, tEnd: number, budget: number): Promise<number> {
    const t0 = now(),
      segs: Seg[] = [],
      M = S.M;
    if (!M) return 0;
    let hit = false;
    while (M.t < tEnd && segs.length < 400) {
      const sg = this.mStep(M, tEnd);
      segs.push(sg);
      if (sg.hit) {
        hit = true;
        break;
      }
      if (now() - t0 > budget * 0.25 || segs.length * (S.tl.length ? S.tpSeg || budget : 0) > budget) break;
    }
    const t1 = now();
    await this.tpRun(S, segs);
    if (segs.length && S.tl.length) {
      const c = (now() - t1) / segs.length;
      S.tpSeg = S.tpSeg ? S.tpSeg * 0.5 + c * 0.5 : c;
    }
    const mi = S.mi;
    for (let q = 0; q < M.n; q++) {
      const k = mi[q];
      for (let c = 0; c < 3; c++) {
        S.x[3 * k + c] = M.x[3 * q + c];
        S.v[3 * k + c] = M.v[3 * q + c];
      }
    }
    S.t = M.t;
    S.steps += segs.length;
    /* 表示する刻みは区間のいちばん長いもの（目標に合わせた端の短い区間は除く） */
    let hm = 0;
    for (const sg of segs) if (sg.h > hm) hm = sg.h;
    if (hm > 0) S.dt = hm;
    if (hit) {
      S.rm = [];
      const c = mergePass(S);
      if (c) {
        S.rmIds.push(...S.rm);
        this.ver++;
        this.tInit(S);
        if (S.M) {
          S.E0 = energy(S.M).E;
          S.E0t = S.t;
        }
      }
    }
    return segs.length;
  }

  /** 状態を受ける。E0 があればエネルギーの基準にする */
  async load(mode: Mode, d: Payload, E0?: number, E0t?: number): Promise<void> {
    const S = fromPayload(d);
    this.S = S;
    this.mode = mode;
    this.ver++;
    massIdx(S);
    if (mode === 'T') {
      this.tInit(S);
      S.E = S.M ? energy(S.M).E : Number.NaN;
    } else {
      S.nb = this.namedL(S);
      S.a = new Float64Array(3 * S.n);
      await this.accL(S.x, S.a);
      S.E = Number.NaN;
    }
    if (E0 !== undefined && Number.isFinite(E0)) {
      S.E0 = E0;
      S.E0t = E0t ?? 0;
    } else if (mode === 'T') {
      S.E0 = S.E;
      S.E0t = S.t;
    } else {
      S.E0 = Number.NaN;
      S.E0t = S.t;
    }
    S.ms = Number.NaN;
  }

  /** target まで進める（少なくとも 1 段）。budget ミリ秒を超えたらそこで返す。進めた段の数を返す */
  async to(target: number, budget: number): Promise<number> {
    const S = this.S;
    if (!S) return 0;
    const t0 = now();
    let k = 0;
    if (this.mode === 'T') {
      while (S.t < target) {
        const t1 = S.t;
        k += await this.batchT(S, target, budget);
        if (!(S.t > t1) || now() - t0 > budget) break;
      }
      S.E = S.M ? energy(S.M).E : Number.NaN;
    } else {
      while (S.t < target) {
        const a = now(),
          t1 = S.t;
        await this.stepL(S);
        k++;
        const e = now();
        if (!(S.t > t1) || e - t0 + (e - a) > budget) break;
      }
    }
    if (k) S.ms = (now() - t0) / k;
    return k;
  }

  /** 質量のある天体の全エネルギー（厳密な対の和） */
  energyNow(): number {
    const S = this.S;
    if (!S) return Number.NaN;
    massIdx(S);
    return energy(S).E;
  }

  /** 'T' の質量のある天体だけの全エネルギー */
  energyT(): number {
    return this.S?.M ? energy(this.S.M).E : Number.NaN;
  }
}

/** 補助の Worker のポートを処理する（Worker の中で呼ぶ） */
export function helper(port: PortLike): void {
  const H = mkSys(0, 1);
  let X: Float64Array = new Float64Array(0);
  port.onmessage = (e) => {
    const d = e.data as HelperJob;
    if (d.job === 'a') {
      if (d.meta) {
        H.n = d.meta.n;
        H.m = d.meta.m;
        H.fx = d.meta.fx;
        H.sf = d.meta.sf;
        H.G = d.meta.G;
        H.eps2 = d.meta.eps2;
        H.theta = d.meta.theta;
        H.tree = null;
        massIdx(H);
      }
      if (d.X) {
        X = d.X;
        treeBuild(H, X);
      }
      const T = H.tree;
      if (!T) return;
      const ng = T.ng,
        g0 = Math.floor((ng * d.k) / d.K),
        g1 = Math.floor((ng * (d.k + 1)) / d.K);
      let c = 0;
      for (let g = g0; g < g1; g++) {
        const k = T.grp[g];
        c += T.hi[k] - T.lo[k];
      }
      const a = new Float64Array(3 * c),
        i = new Int32Array(c);
      treeWalk(H, X, g0, g1, a, i);
      port.postMessage({ a, i }, [a.buffer, i.buffer]);
    } else {
      tpAdvance(d.segs, d.M, d.x, d.v, d.sf, d.fx, d.G, d.E2, d.eta);
      port.postMessage({ x: d.x, v: d.v }, [d.x.buffer, d.v.buffer]);
    }
  };
}

/** 計算役が送る状態 */
export interface Snap {
  gen: number;
  t: number;
  steps: number;
  x: Float64Array;
  v: Float64Array;
  E: number;
  E0: number;
  E0t: number;
  dt: number;
  ms: number;
  T: number;
  /** 合体したとき: 消えた天体の id と、残った天体の id と質量 */
  rm?: number[];
  ids?: Int32Array;
  m?: Float64Array;
  /** 合体したとき: 残った天体の固定（合体した組はどちらかが固定なら固定） */
  fx?: Uint8Array;
}

/** 計算役の今の状態を送る形にする（合体があれば一緒に） */
export function snapOf(E: Engine, gen: number): Snap | null {
  const S = E.S;
  if (!S) return null;
  const msg: Snap = {
    gen,
    t: S.t,
    steps: S.steps,
    x: S.x.slice(),
    v: S.v.slice(),
    E: S.E,
    E0: S.E0,
    E0t: S.E0t,
    dt: S.dt,
    ms: S.ms,
    T: E.threads,
  };
  if (S.rmIds.length) {
    msg.rm = S.rmIds;
    msg.ids = S.id.slice();
    msg.m = S.m.slice();
    msg.fx = S.fx.slice();
    S.rmIds = [];
  }
  return msg;
}

/** 質量のある天体の全エネルギーを数える依頼（'L' の画面の値。別の Worker で数える） */
export interface EnergyJob {
  k: 'E';
  tag: 'base' | 'cur';
  gen: number;
  t: number;
  n: number;
  x: Float64Array;
  v: Float64Array;
  m: Float64Array;
  fx: Uint8Array;
  sf: Float64Array;
  G: number;
  eps2: number;
}

/** 全エネルギーを数える（EnergyJob の答え） */
export function energyOf(d: EnergyJob): number {
  const S = mkSys(0, d.G);
  S.n = d.n;
  S.x = d.x;
  S.v = d.v;
  S.m = d.m;
  S.fx = d.fx;
  S.sf = d.sf;
  S.eps2 = d.eps2;
  massIdx(S);
  return energy(S).E;
}
