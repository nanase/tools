/** 拡大図と波形に出す 1 コマ分のデータ。テープのどこを見せるかを決め、そこの音と磁気をそろえる */
import { dbToAmp } from '@lib/num/db';
import { mod } from '@lib/num/mod';
import { type Cause, type CauseId, causeOf, PASS } from './causes';
import { drift, lift, onTrack, type Spot, spots } from './flaws';
import { FS } from './head';
import { LIMIT, NORMAL } from './magnet';
import type { Sound } from './sound';
import type { Part, Tape } from './tape';

export interface Frame {
  id: CauseId;
  t: Tape;
  /** ヘッドの所の位置 [サンプル]（小数つき）。図の真ん中 */
  at: number;
  /** at を曲の長さで折り返さずに数えたもの [サンプル]。繰り返しの継ぎ目でも途切れさせない模様に使う */
  run: number;
  /** 曲の長さ [サンプル] */
  n: number;
  /** 図に出す長さ [サンプル] と、配列の先頭の位置 */
  span: number;
  from: number;
  /** 元の音・テープの磁気・読んだ音 */
  x: Float32Array;
  m: Float32Array;
  y: Float32Array;
  /** ダビングの途中のテープ */
  steps: Part[];
  /** 図に入る傷み */
  drops: Spot[];
  folds: Spot[];
  /** 磁気の上限にあたる、元の音の大きさ */
  cap: number;
  /** 図に見せるときの倍率。波形と磁気 */
  zoom: number;
  mag: number;
}

/** 図に見せる回転むらの、いちばん速い揺れ [Hz] */
const SEEN = 5;
/** 前後に余分に読む長さ [サンプル] と、窓の平均を引いて高い音だけを残すときの窓の片側 */
const EXTRA = 12,
  WINDOWS = [4, 5];
/** 高い音だけを残す（図に見せるためだけに使う） */
const sharp = (a: Float32Array): Float32Array =>
  WINDOWS.reduce(
    (v, w) =>
      v.map((q, i) => {
        const near = v.subarray(Math.max(0, i - w), i + w + 1);
        return q - near.reduce((s, z) => s + z, 0) / near.length;
      }),
    a,
  );
const peak = (a: Float32Array): number => a.reduce((p, v) => Math.max(p, Math.abs(v)), 1e-4);
/** 図の長さが数秒ある変化か。等速で動かし、波形の代わりに高さや大きさの線を出す */
export const isLong = (id: CauseId): boolean => id === 'wow' || id === 'print';

/** 次の所へ移るまでの時間 [s]: 選んだ直後・その後・引いた後 */
const FIRST = 4.5,
  STAY = 6,
  HOLD = 5;
/** 鳴っている位置へ追いつくために速さを変える割合の上限と、追うのをやめて画面を入れ替えるずれ [s] */
const CHASE = 0.1,
  LOST = 0.12;

/**
 * 図に出す位置。いつも同じ速さで流し、数秒ごとに今鳴っている所へ移る。
 * 移るときは流さず cuts を増やす。画面は前の図から新しい図へ重ねて替える（fade.ts）
 */
export class Look {
  /** 見ている位置 [サンプル] */
  at = 0;
  /** 位置が飛んだ回数 */
  cuts = 0;
  private wait = 0;
  private key = '';
  private f: Frame | null = null;
  constructor(private readonly s: Sound) {}

  /** その変化がよく見える所を、p の先から探す */
  private spot(c: Cause, t: Tape, p: number): number {
    const x = this.s.src;
    if (c.id === 'drop' || c.id === 'fold') return this.flaw(c.id, t, p);
    if (c.id === 'wow') return p;
    if (c.id === 'print') return this.quiet(p);
    /* 音がいちばん大きい所か、高い音がいちばん強い所 */
    let best = p,
      top = 0;
    for (let i = 0; i < (c.high ? 60 : 200); i++) {
      const q = Math.floor(p + i * FS * 0.012);
      let v = 0;
      for (let j = q; j < q + 288; j += 3) v += (c.high ? x(j) - (x(j - 3) + x(j + 3)) / 2 : x(j)) ** 2;
      if (v > top) [top, best] = [v, q];
    }
    return best;
  }
  /** 図は左のチャンネルなので、その通り道にかかる傷みから選ぶ。止まっているときは、読んだ直後を見せる */
  private flaw(id: 'drop' | 'fold', t: Tape, p: number): number {
    const long = this.s.n / FS,
      now = p / FS + 0.1,
      ideal = id === 'drop' ? 0.024 : 0.05,
      /* 曲は繰り返すので、終わりの先は初めの傷みにつながる */
      all = spots(id, t[id], 0, long)
        .filter((q) => q.at >= 0 && q.at < long && (id === 'fold' || onTrack(q, 0)))
        .map((q) => (q.at < now ? { ...q, at: q.at + long } : q))
        .sort((a, b) => a.at - b.at),
      near = all.filter((q) => q.at < now + 5).sort((a, b) => Math.abs(a.w - ideal) - Math.abs(b.w - ideal)),
      s = near[0] ?? all[0];
    return s ? (s.at + s.w * (this.s.on ? -1.7 : 1.4)) * FS : p;
  }
  /** 静かな所から大きくなる所を探す */
  private quiet(p: number): number {
    const env = (i: number): number => {
      let v = 0;
      for (let k = 0; k < 10; k++) v += this.s.level(i + k * FS * 0.01);
      return v / 10;
    };
    let best = p,
      top = 0;
    for (let i = 0; i < 90; i++) {
      const q = p + i * FS * 0.1,
        v = env(q + FS * 0.1) / (0.002 + env(q - FS * 0.1) + env(q - FS * 0.4));
      if (v > top) [top, best] = [v, q];
    }
    return best - FS * 0.5;
  }
  private to(at: number): void {
    this.at = at;
    this.cuts++;
  }
  /** 変化や音を替えた。よく見える所を出す */
  jump(c: Cause, t: Tape): void {
    this.to(this.spot(c, t, this.s.pos));
    this.wait = FIRST;
  }
  /** 同じ変化の値を替えた。見ている所は動かさず、傷みが図から消えたときだけ探し直す */
  tune(c: Cause, t: Tape): void {
    if (c.id !== 'drop' && c.id !== 'fold') return;
    const f = this.frame(c.id, t),
      seen = (c.id === 'drop' ? f.drops : f.folds).some(
        (q) => Math.abs(q.at * FS - f.at) < f.span / 2 + (q.w * FS) / 2,
      );
    if (!seen) this.jump(c, t);
  }
  /** 鳴っている間に dt [s] だけ進める。pace は動き出しと止まり際の遅さ（0〜1） */
  step(c: Cause, t: Tape, dt: number, pace: number): void {
    const { n, pos } = this.s;
    if (isLong(c.id)) {
      /* 音の位置の通知は細かく揺れるので、同じ速さで進めながら少しずつ合わせる */
      this.at += dt * FS;
      const off = mod(pos - this.at + n / 2, n) - n / 2;
      if (Math.abs(off) > LOST * FS) this.to(pos);
      else this.at += Math.max(-CHASE, Math.min(CHASE, off / FS / LOST)) * dt * FS;
      return;
    }
    /* 止めるときに見ていた所は替えない */
    if (this.s.on) this.wait -= dt;
    if (this.wait <= 0) {
      this.to(this.spot(c, t, pos));
      this.wait = STAY;
    } else this.at += ((c.span * FS) / PASS) * dt * pace;
  }
  /** 図を引いて ds [サンプル] だけ動かす */
  drag(ds: number): void {
    this.at += ds;
    this.wait = HOLD;
  }
  frame(id: CauseId, t: Tape): Frame {
    const c = causeOf(id),
      span = (isLong(id) ? 0.02 : c.span) * FS,
      at = mod(this.at, this.s.n),
      from = Math.floor(at - span / 2) - EXTRA,
      n = Math.ceil(span) + EXTRA * 2 + 2,
      key = `${id},${Object.values(t)},${from},${this.s.song}`;
    if (this.f && key === this.key) {
      this.f.at = at;
      this.f.run = this.at;
      return this.f;
    }
    this.key = key;
    const steps: Part[] = [],
      /* 音の高さのずれで波形が横にずれて見えないように、図では回転むらを除く */
      p = this.s.part({ ...t, wow: 0 }, from - EXTRA, n + EXTRA * 2, id === 'dub' ? steps : undefined),
      cut = (a: Float32Array): Float32Array => (c.high ? sharp(a) : a).slice(EXTRA, EXTRA + n),
      x = cut(p.x),
      m = cut(p.m),
      gain = dbToAmp(t.level),
      t0 = from / FS,
      t1 = (from + n) / FS;
    this.f = {
      id,
      t,
      at,
      run: this.at,
      n: this.s.n,
      span,
      from,
      x,
      m,
      y: cut(p.y),
      steps: steps.map((s) => ({ m: cut(s.m), y: cut(s.y) })),
      drops: spots('drop', t.drop, t0, t1).filter((q) => onTrack(q, 0)),
      folds: spots('fold', t.fold, t0, t1),
      cap: LIMIT / (NORMAL * gain),
      zoom: 1 / Math.max(c.high ? 0.01 : 0.16, peak(x)),
      mag: c.high ? 1 / Math.max(0.03, peak(m)) : id === 'level' ? 1 / 3 : 1.15 * Math.min(1, gain) ** -0.62,
    };
    return this.f;
  }
}

/** 配列 a の、位置 s [サンプル] の値。間は 3 次の曲線でつなぐ */
export const pick = (f: Frame, a: Float32Array, s: number): number => {
  const q = s - f.from,
    i = Math.floor(q);
  if (i < 1 || i + 2 >= a.length) return 0;
  const u = q - i,
    p0 = a[i - 1],
    p1 = a[i],
    p2 = a[i + 1],
    p3 = a[i + 2];
  return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
};
/** 位置 s [サンプル] の、しわで浮く高さの割合（0〜1） */
export const raised = (f: Frame, s: number): number => f.folds.reduce((a, q) => Math.max(a, lift(q, s / FS)), 0);
/** 位置 s [サンプル] の速さのずれ（1 に対する割合）。速すぎて目で追えない揺れは除く */
export const sway = (f: Frame, s: number): number => drift(mod(s, f.n) / FS, f.t.wow, 0, SEEN);
