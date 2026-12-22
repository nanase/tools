/**
 * 音源と聞き手の動き。音源の通る線を y = 0 とし、x は右向き、聞き手の側を正の y とする [m]。
 * 位置は時刻だけで決まるので、描画の間隔がばらついても図と音の動きは乱れない
 */
import { clamp } from '@lib/num/clamp';
import { DIST } from './params';
import type { PosMsg } from './worklet';

export type Who = 'src' | 'ear';
/** 音へ送る動きの節目。t は図の時計の時刻 [s] */
export type KeyPos = Omit<PosMsg, 'type'>;

/** 時刻 t0 [s] に x0 にいて、速度 v で進む */
interface Law {
  x0: number;
  t0: number;
  v: number;
}
interface Past {
  t: number;
  x: number;
  v: number;
}
/** 波面: 中心 x・半径 r [m]、濃さ a、出したときの音源の速さ v [m/s] */
export interface Wave {
  x: number;
  r: number;
  a: number;
  v: number;
}

/** 波面の本数と、ストロボで 1 間隔ぶん広がるのにかかる時間 [s] */
const N = 9,
  PERIOD = 2;
/** 折り返しを音へ先に送っておく時間 [s] */
const AHEAD = 0.5;

const wrap = (x: number, a: number, b: number): number => a + ((((x - a) % (b - a)) + (b - a)) % (b - a));

export class Motion {
  /** 今の位置 [m] と時刻 [s] */
  xs = 0;
  lx = 0;
  ly: number;
  t = 0;
  /** 図の左右の端 [m] */
  half = 160;
  /** つかんで動かしている間は、その速さを 0 とみなす */
  held: Who | null = null;
  running = true;
  /** 音源が右の端で折り返す所と、左で現れる所 [m]（どちらも図の外） */
  private right = 184;
  private left = -184;
  private s: Law;
  private l: Law;
  /** 送った折り返しの時刻（同じ節目を 2 度送らない） */
  private sentS = 0;
  private sentL = 0;
  private past: Past[] = [];

  /**
   * @param now 図の時計 [s]
   * @param speed 音源と聞き手の設定の速さ [m/s]
   * @param send 動きの節目を音へ送る
   */
  constructor(
    private readonly now: () => number,
    private readonly speed: () => { v: number; u: number },
    private readonly send: (k: KeyPos) => void,
    dist: number,
  ) {
    this.ly = dist;
    this.s = { x0: -100, t0: now(), v: 0 };
    this.l = { x0: 0, t0: now(), v: 0 };
  }

  /** 音源・聞き手の今の速さ [m/s] */
  get v(): number {
    return this.running && this.held !== 'src' ? this.speed().v : 0;
  }
  get u(): number {
    return this.held === 'ear' ? 0 : this.speed().u;
  }

  private sAt(t: number): number {
    const { x0, t0, v } = this.s;
    return v ? wrap(x0 + v * (t - t0), this.left, this.right) : x0;
  }
  private lAt(t: number): number {
    const { x0, t0, v } = this.l;
    return v ? wrap(x0 + v * (t - t0), -this.half, this.half) : x0;
  }
  private key(t: number, o: Partial<KeyPos> = {}): void {
    this.send({ t, sx: this.sAt(t), sy: 0, lx: this.lAt(t), ly: this.ly, v: this.s.v, u: this.l.v, ...o });
  }

  /** 今の位置から、今の速さで進み直す */
  restart(): void {
    const t = this.now();
    this.s = { x0: this.sAt(t), t0: t, v: this.v };
    this.l = { x0: this.lAt(t), t0: t, v: this.u };
    this.sync();
  }
  /** 今の動きを音へ送り直す */
  sync(): void {
    this.sentS = this.sentL = 0;
    this.key(this.now());
  }
  /** 折り返しの節目を先に送る。鳴らしている間、毎フレーム呼ぶ */
  schedule(): void {
    const t = this.now(),
      { s, l } = this;
    if (s.v > 0) {
      const at = t + (this.right - this.sAt(t)) / s.v;
      if (at - t < AHEAD && Math.abs(at - this.sentS) > 1e-6) {
        this.key(at, { sx: this.left, jump: true, cut: true, pre: true });
        this.sentS = at;
      }
    }
    if (l.v) {
      const side = l.v > 0 ? this.half : -this.half,
        at = t + (side - this.lAt(t)) / l.v;
      if (at - t < AHEAD && Math.abs(at - this.sentL) > 1e-6) {
        this.key(at, { lx: -side, cut: true, pre: true });
        this.sentL = at;
      }
    }
  }

  /** 図の左右の端 [m] を変える。右の端の外は、通り過ぎた音が届き終わるまで音源を 2 秒走らせる所 */
  setHalf(half: number): void {
    const right = Math.max(half * 1.15, half + 2 * this.speed().v);
    if (Math.abs(half - this.half) < 1e-6 && Math.abs(right - this.right) < 1e-6) return;
    const t = this.now();
    this.s = { x0: this.sAt(t), t0: t, v: this.s.v };
    this.l = { x0: clamp(this.lAt(t), -half, half), t0: t, v: this.l.v };
    this.half = half;
    this.right = right;
    this.left = -half * 1.15;
    this.sentS = this.sentL = 0;
    if (this.s.x0 > this.right || this.s.x0 < this.left) {
      this.s.x0 = this.left;
      this.forget();
      this.key(t, { jump: true, cut: true });
    } else this.key(t);
  }

  /** つかんでいるものを動かす。音源は通る線の上だけを動く */
  dragTo(x: number, y: number): void {
    const t = this.now(),
      at: Law = { x0: clamp(x, -this.half * 0.98, this.half * 0.98), t0: t, v: 0 };
    if (this.held === 'ear') {
      this.l = at;
      this.ly = (y < 0 ? -1 : 1) * clamp(Math.abs(y), DIST.min, DIST.max);
    } else if (this.held === 'src') this.s = at;
    this.key(t);
  }

  /** 出した波を消す */
  forget(): void {
    this.past = [];
  }

  /** 今の時刻へ進める。音源が右の端から左へ移ったら true */
  tick(): boolean {
    const t = this.now(),
      x = this.sAt(t),
      jumped = this.s.v > 0 && x < this.xs - 1;
    if (jumped) this.forget();
    this.t = t;
    this.xs = x;
    this.lx = this.lAt(t);
    this.past.push({ t, x, v: this.v });
    return jumped;
  }

  private pastAt(t: number): Past | null {
    const h = this.past;
    for (let i = h.length - 1; i > 0; i--)
      if (h[i - 1].t <= t) {
        const a = h[i - 1],
          b = h[i];
        return { t, x: a.x + (b.x - a.x) * ((t - a.t) / (b.t - a.t || 1)), v: a.v };
      }
    return h.length && t >= h[0].t - 1e-6 ? h[0] : null;
  }

  /**
   * いま見せる波面。ストロボで照らしたように、決まった間隔で出た波面だけを見かけだけゆっくり広げる。
   * 中心と半径はその波面が出た時刻の音源の位置と経過時間で決めるので、ある瞬間の図は実時間のまま正しい
   */
  waves(c: number): Wave[] {
    /* 間隔は図の幅の 1/12（音速を超えたら音源が進む距離で測る） */
    const gap = (2 * this.half) / 12 / Math.max(c, this.v),
      phase = (this.t / PERIOD) % 1,
      out: Wave[] = [];
    while (this.past.length > 2 && this.past[1].t < this.t - (N + 1) * gap) this.past.shift();
    for (let k = 0; k < N; k++) {
      const age = (k + phase) * gap,
        q = (k + phase) / N,
        p = this.pastAt(this.t - age);
      if (p && age > 0) out.push({ x: p.x, r: c * age, a: (1 - q) * Math.min(1, q * 10), v: p.v });
    }
    return out;
  }
}
