/** 水琴窟の動き: かめの響きの計算・しずくの順番・音・図に渡す値をまとめる */
import { mulberry32 } from '@lib/num/rng';
import { latestWorker } from '@lib/ui/latest-worker';
import { C0, gain, type Modes, modes } from './cavity';
import type { Job } from './cavity-worker';
import CavityWorker from './cavity-worker?worker';
import { BEADS, type Bubble, bubbleDecay, type Drop, fallTime, G, makeDrop } from './drops';
import { airOf, CEIL, type Jar, wallOf } from './shapes';
import type { Sound } from './sound';

/** 音の揺れは速すぎて見えないので、図では実際の 1/SLOW の速さで動かす */
export const SLOW = 900;
/** しずくの乱数のシード */
const SEED = 20261224;
/** 図に残す揺れの長さ [s] */
const KEEP_S = 4;
/** 「水を流す」を押した直後の、しずくの速まりと、戻るまでの時間 [s] */
const RUSH = 6,
  RUSH_S = 11;
/** 地上の音の並びの点の数と、端までの距離 [m] */
export const SIG_N = 64;
const SIG_M = 1;

/** 泡 1 つが起こした、かめの空気の揺れ */
export interface Strike {
  /** 泡が離れた時刻 [s] */
  t: number;
  /** 振動ごとの強さ（水面の中央での形を掛けた値） */
  amp: Float32Array;
}
export interface Hit {
  /** しずくが水面に着く時刻 [s] */
  t: number;
  drop: Drop;
}
/** 図に出すしずく [x, y, z, 半径]。長さは cm */
type Bead = [number, number, number, number];

export class Engine {
  /** 動き始めてからの時間 [s] */
  t = 0;
  jar: Jar;
  modes: Modes | null = null;
  /** しずくを自動で落とすか */
  auto = true;
  /** 水面に着いたしずく（新しいものが後ろ） */
  readonly hits: Hit[] = [];
  onHit: ((h: Hit) => void) | null = null;
  onModes: ((m: Modes) => void) | null = null;
  /** しずくの間隔 [s] */
  private gap = 2;
  private strikes: Strike[] = [];
  private pend: Strike[] = [];
  /** これから水面に着くしずく */
  private readonly falling: Hit[] = [];
  private readonly rng = mulberry32(SEED);
  /** 次に自動で落ちるしずくが着く時刻と、もう用意したしずくの時刻 [s] */
  private next = 0.9;
  private made = -1;
  /** しずくの速まり（1 で変わりなし） */
  private rush = 1;
  /** 形を変えて、響きを計算し直している */
  private stale = true;
  /** 響きの計算が済んだら 1 滴落とす */
  private booked = false;
  private readonly calc = latestWorker<Modes>({
    spawn: () => new CavityWorker(),
    onReply: (m) => this.got(m),
    onFail: () => this.solve(),
  });

  constructor(
    jar: Jar,
    private readonly sound: Sound,
  ) {
    this.jar = jar;
  }

  get waiting(): boolean {
    return this.stale;
  }
  /** しずくの落ちる高さ [m] */
  get fall(): number {
    return airOf(this.jar);
  }

  set(j: Jar): void {
    this.jar = j;
    this.solve();
  }

  private solve(): void {
    this.stale = true;
    this.calc.request(
      (): Job => {
        const j = this.jar,
          size = Math.sqrt((j.a * (j.h - j.w)) / 1e4);
        /* 大きなかめは振動の数が多いので、計算する範囲を狭め、三角形を大きくする */
        return { wall: wallOf(j), fmax: size > 0.34 ? 3900 : 4500, h: Math.max(0.0075, size * 0.031) };
      },
      (q) => this.got(modes(q.wall, q.fmax, q.h)),
    );
  }

  private got(m: Modes): void {
    const again = this.calc.settle();
    this.stale = again;
    this.modes = m;
    this.strikes = [];
    this.pend = [];
    this.sound.tune({ f: m.f, d: m.d, g: Float64Array.from({ length: m.n }, (_, i) => gain(m, i)) });
    this.onModes?.(m);
    if (again) this.solve();
    else if (this.booked) this.drip();
  }

  /** 泡が起こす、振動ごとの揺れの強さ */
  private excite(m: Modes, b: Bubble): Float32Array {
    const k = bubbleDecay(b.r),
      w = 2 * Math.PI * b.f,
      n = m.mesh.nu * m.mesh.nv;
    return Float32Array.from({ length: m.n }, (_, i) => {
      const W = 2 * Math.PI * m.f[i];
      return ((b.a * w) / Math.hypot(k * k + w * w - W * W, 2 * k * W)) * m.phi[i * n];
    });
  }

  /** i 番目の振動だけを鳴らす。どの振動も、聞こえる大きさと図の濃さがそろうように強さを決める */
  pluck(i: number): void {
    const m = this.modes;
    if (!m) return;
    const amp = new Float32Array(m.n);
    amp[i] = 0.5 / Math.max(4, Math.abs(this.mouth(i)));
    this.strikes.push({ t: this.t, amp });
    this.sound.hit(0, m.f[i], 45, Math.min(1.2, 0.22 / Math.max(0.12, Math.abs(gain(m, i)) / 12)));
  }

  /** 1 滴落とす。響きを計算している間は、済むのを待ってから落とす */
  drip(): void {
    this.booked = this.stale;
    if (this.stale) return;
    this.falling.push({ t: this.t + fallTime(this.fall) + 0.05, drop: makeDrop(this.rng, this.fall) });
  }

  /** 水を流す。しずくが速まり、しだいに戻る */
  pour(): void {
    this.rush = RUSH;
    this.next = Math.min(this.next, this.t + 0.35);
    this.made = -1;
  }

  /** 間隔を変える。次のしずくを待たせすぎない */
  setGap(g: number): void {
    this.gap = g;
    this.next = Math.min(this.next, this.t + g);
    if (this.next < this.t) this.next = this.t + Math.min(0.5, g);
    this.made = -1;
  }

  step(dt: number): void {
    this.t += dt;
    this.rush = 1 + (this.rush - 1) * Math.exp(-dt / RUSH_S);
    const { t } = this;
    if (this.auto) {
      /* 落ち始める前に用意して、落ちる途中も図に出す */
      if (t > this.next - fallTime(this.fall) - 0.12 && this.made !== this.next) {
        const drop = makeDrop(this.rng, this.fall);
        /* 水を流した直後などは、深いかめでは落ちる時間が足りない。穴から落とし始められる時刻まで遅らせる */
        this.next = Math.max(this.next, t + fallTime(this.fall) + 0.05);
        this.falling.push({ t: this.next, drop });
        this.made = this.next;
        this.next += (this.gap / this.rush) * drop.gap;
      }
      if (t > this.next + 1) this.next = t + 0.6;
    } else this.next = t + 0.6;
    for (let i = this.falling.length - 1; i >= 0; i--)
      if (this.falling[i].t <= t + 0.03) this.land(this.falling.splice(i, 1)[0]);
    this.pend = this.pend.filter((s) => {
      if (s.t > t) return true;
      this.strikes.push(s);
      return false;
    });
    this.strikes = this.strikes.filter((s) => t - s.t < KEEP_S);
  }

  private land(h: Hit): void {
    this.hits.push(h);
    if (this.hits.length > 4) this.hits.shift();
    for (const b of h.drop.bubbles) {
      const t = h.t + b.at;
      if (this.modes) this.pend.push({ t, amp: this.excite(this.modes, b) });
      this.sound.hit(t - this.t, b.f, bubbleDecay(b.r), b.a);
    }
    this.onHit?.(h);
  }

  /** 今の、振動ごとの振れ x（遅くした時計での値）と大きさ e */
  now(m: Modes): { x: Float32Array; e: Float32Array } {
    const x = new Float32Array(m.n),
      e = new Float32Array(m.n);
    for (const s of this.strikes) {
      const u = this.t - s.t;
      for (let i = 0; i < m.n; i++) {
        const a = s.amp[i] * Math.exp(-m.d[i] * u);
        x[i] += a * Math.cos(((2 * Math.PI * m.f[i]) / SLOW) * u);
        e[i] += Math.abs(a);
      }
    }
    return { x, e };
  }

  /** 振動ごとの振れ x を重ねた、三角形の点ごとの空気の圧力。out の長さが合えば使い回す */
  field(m: Modes, x: Float32Array, out: Float32Array | null): Float32Array {
    const n = m.mesh.nu * m.mesh.nv,
      o = out?.length === n ? out.fill(0) : new Float32Array(n);
    for (let i = 0; i < m.n; i++) {
      const c = x[i];
      if (Math.abs(c) < 2e-6) continue;
      const k = i * n;
      for (let j = 0; j < n; j++) o[j] += c * m.phi[k + j];
    }
    return o;
  }

  /** i 番目の振動の、穴の口での強さ */
  mouth(i: number): number {
    const m = this.modes;
    return m ? m.phi[i * m.mesh.nu * m.mesh.nv + (m.mesh.nv - 1) * m.mesh.nu] : 0;
  }

  /** 穴から出て地上を広がる音。穴から 1 m までの SIG_N 点の圧力（図と同じ、遅くした時計での値） */
  radiate(m: Modes, o: Float32Array): Float32Array {
    o.fill(0);
    const c = C0 / SLOW,
      g = Float32Array.from({ length: m.n }, (_, i) => this.mouth(i));
    for (const s of this.strikes) {
      const u0 = this.t - s.t,
        loud = [...s.amp.keys()].filter((i) => Math.abs(s.amp[i] * g[i]) * Math.exp(-m.d[i] * u0) > 3e-5);
      for (let k = 0; k < SIG_N; k++) {
        const u = u0 - ((k / (SIG_N - 1)) * SIG_M) / c;
        if (u <= 0) break;
        let x = 0;
        for (const i of loud)
          x += s.amp[i] * g[i] * Math.exp(-m.d[i] * u) * Math.sin(((2 * Math.PI * m.f[i]) / SLOW) * u);
        o[k] += x * Math.min(1, u / 0.12);
      }
    }
    return o;
  }

  /** 図に出すしずく。天井の穴に下がるものと、落ちているもの */
  beads(): Bead[] {
    const o: Bead[] = [],
      f = fallTime(this.fall),
      top = CEIL - 0.2,
      water = CEIL - this.jar.h + this.jar.w,
      bead = (y: number, r = 0.6): number => o.push([0, y, -0.1, r]);
    for (const h of this.falling) {
      const u = this.t - (h.t - f);
      bead(u >= 0 ? Math.max(water, top - 0.5 * G * u * u * 100) : top - 0.3 - Math.max(0, 0.12 + u) * 3);
    }
    /* 次のしずくが、穴の下でふくらむ */
    if (this.auto && !o.some((d) => d[1] > top - 1.2)) {
      const k = 1 - Math.min(1, Math.max(0, (this.next - f - this.t) / (this.gap * 0.85)));
      if (k > 0) bead(top - 0.32 * k, 0.6 * Math.cbrt(k));
    }
    return o.slice(0, BEADS);
  }
}
