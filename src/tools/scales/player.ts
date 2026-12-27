/** 旋律を進め、鳴らす音を音階から決める。音階を替えると次の音から替わる。開いた直後は、音を出さずに動きだけを見せる */
import { nowS } from '@lib/num/clock';
import type { REPEAT } from './params';
import { full, SCALES, type Scale } from './scales';
import { centsOf, type Ev, events, TUNES, type Tune } from './tunes';

/** 音を出す側。時刻はどれも画面の時計（nowS）の目盛り [s] */
export interface Voice {
  note(cents: number, t: number, dur: number): void;
  hush(): void;
  /** 時刻 t [s] より後に鳴り始める音を取り消す */
  cut(t: number): void;
  drone(on: boolean): void;
  /** 鳴らしてから耳に届くまでの遅れ [s] */
  readonly lag: number;
}
export interface Hit extends Ev {
  /** 旋律の何番目の音か。段を押して鳴らした音は −1 */
  k: number;
  /** i と k を数えた音階 */
  of: Scale;
  cents: number;
  /** 鳴り始めと長さ [s] */
  t: number;
  s: number;
}
/** 画面が見えている間に、先に予約する時間 [s] */
export const AHEAD = 0.14;
/** 見本の動きで、1 つの音階を見せる音の数 */
const PEEK = 14;
/** 旋律の繰り返しの間に空ける拍 */
const GAP = 0.6;

export class Player {
  scale: Scale = SCALES[0];
  tune: Tune = TUNES[0];
  ev: Ev[];
  playing = false;
  /** 音を出さない見本の動き。操作すると終わる */
  demo = false;
  /** 見本の動きで音階を順に替えるか */
  tour = true;
  repeat: (typeof REPEAT)[number][0] = 'same';
  low = false;
  speed = 1;
  /** 今の音と次の音 */
  now: Hit | null = null;
  next: Hit | null = null;
  onScale: () => void = () => undefined;
  onNote: (h: Hit) => void = () => undefined;
  /** 長音階と交互に鳴らすときの相手 */
  private rival: Scale = SCALES[2];
  private queue: Hit[] = [];
  /** 次に予約する音の番号と時刻。時刻が null なら、次の step で決める */
  private i = 0;
  private at: number | null = null;
  /** 次の音を予約する前に、音階を替えるか */
  private turn = false;
  constructor(private readonly voice: Voice) {
    this.ev = events(this.tune, this.scale);
  }
  get moving(): boolean {
    return this.playing || this.demo;
  }
  /** 耳に届いている時刻 [s]。図の動きはこれに合わせる */
  get clock(): number {
    return nowS() - (this.playing ? this.voice.lag : 0);
  }
  private get len(): number {
    const e = this.ev[this.ev.length - 1];
    return e.b + e.d;
  }
  /** 旋律の中の位置（0〜1） */
  get place(): number {
    const h = this.now;
    if (!this.moving || !h || h.k < 0) return (this.ev[this.i]?.b ?? 0) / this.len;
    return Math.min(1, (h.b + Math.min(1, Math.max(0, this.clock - h.t) / h.s) * h.d) / this.len);
  }
  /** 音階を選ぶ。繰り返しの先頭で替える予定より優先する */
  set(s: Scale): void {
    this.turn = false;
    this.change(s);
  }
  private change(s: Scale): void {
    if (s === this.scale) return;
    const b = this.ev[this.i]?.b ?? 0;
    this.scale = s;
    if (s !== SCALES[0]) this.rival = s;
    this.ev = events(this.tune, s);
    /* 上りで飛ばす音のある音階では音の数が違うので、同じ拍の音へ移る */
    this.i = Math.max(
      0,
      this.ev.findIndex((e) => e.b >= b - 1e-6),
    );
    if (this.now) this.now = this.recast(this.now);
    this.onScale();
  }
  /** 別の音階で鳴らした音を、今の音階の同じ拍の音（段を押した音は、いちばん近い高さの音）に読み替える */
  private recast(h: Hit): Hit {
    const { scale, ev } = this;
    if (h.of === scale) return h;
    if (h.k < 0) {
      const f = full(scale),
        far = f.map((c) => Math.abs(c - h.cents));
      return { ...h, of: scale, i: far.indexOf(Math.min(...far)), down: false };
    }
    const k = Math.max(
      0,
      ev.findLastIndex((e) => e.b <= h.b + 1e-6),
    );
    return { ...h, of: scale, k, i: ev[k].i, down: ev[k].down };
  }
  /** 今の旋律で使う音か。一部の音を選んで使う音階だけで見分ける */
  uses(i: number): boolean {
    return !this.scale.pick || this.ev.some((e) => e.i === i);
  }
  pick(t: Tune): void {
    this.tune = t;
    this.ev = events(t, this.scale);
    this.rewind();
  }
  /** 旋律の先頭に戻す */
  rewind(): void {
    this.voice.hush();
    this.i = 0;
    this.now = null;
    this.drop();
  }
  private drop(): void {
    this.queue = [];
    this.at = null;
    this.turn = false;
    this.next = null;
  }
  play(on: boolean): void {
    if (on === this.playing) return;
    if (this.demo) {
      this.demo = false;
      this.rewind();
    }
    this.playing = on;
    if (!on) {
      /* 止めた音から続けられるようにする */
      const h = this.now && this.now.k >= 0 ? this.now : this.queue[0];
      if (h) this.i = this.recast(h).k;
      this.voice.hush();
    }
    this.drop();
    this.voice.drone(on && this.low);
  }
  setLow(on: boolean): void {
    this.low = on;
    this.voice.drone(on && this.playing);
  }
  /** 先まで予約した音を取り消し、次に鳴る音から予約し直す。画面が戻ったときに、操作がすぐ音に出るようにする */
  rebook(): void {
    const t = nowS() + 0.05,
      n = this.queue.findIndex((h) => h.t > t);
    if (!this.playing || n < 0) return;
    const h = this.queue[n];
    this.voice.cut(t);
    this.queue.length = n;
    this.turn = false;
    this.change(h.of);
    this.i = h.k;
    this.at = h.t;
  }
  /** 段を押して 1 つの音だけ鳴らす */
  tap(i: number): void {
    if (this.demo) {
      this.demo = false;
      this.rewind();
    }
    const cents = centsOf(this.scale, { i, down: false }),
      h: Hit = { b: 0, d: 1, k: -1, of: this.scale, i, down: false, cents, t: nowS(), s: 0.7 };
    this.voice.note(cents, h.t + 0.01, 0.9);
    if (!this.playing) this.now = h;
    this.onNote(h);
  }
  /** 繰り返しの先頭で替える音階 */
  private follow(): Scale {
    const { scale, repeat } = this;
    if (this.demo || repeat === 'next') return SCALES[(SCALES.indexOf(scale) + 1) % SCALES.length];
    if (repeat === 'vs') return scale === SCALES[0] ? this.rival : SCALES[0];
    return scale;
  }
  step(ahead = AHEAD): void {
    if (!this.moving) return;
    const t = nowS(),
      beat = 60 / (this.tune.bpm * this.speed);
    /* 描画が長く止まったあとは、遅れた分をまとめて鳴らさずに今から続ける */
    if (this.at === null || t - this.at > 0.6) this.at = t + (this.demo ? 0.8 : 0.12);
    while (this.at < t + ahead) {
      if (this.turn) {
        this.turn = false;
        this.change(this.follow());
      }
      const e = this.ev[this.i],
        h: Hit = { ...e, k: this.i, of: this.scale, cents: centsOf(this.scale, e), t: this.at, s: e.d * beat };
      if (this.playing) this.voice.note(h.cents, h.t, h.s * 0.92);
      this.queue.push(h);
      this.at += h.s;
      this.i++;
      if (this.i >= this.ev.length) {
        this.i = 0;
        this.at += beat * GAP;
        this.turn = !this.demo || this.tour;
      } else if (this.demo && this.tour && this.i % PEEK === 0) this.turn = true;
    }
    const seen = this.clock;
    while (this.queue.length && this.queue[0].t <= seen) {
      this.now = this.recast(this.queue.shift() as Hit);
      this.onNote(this.now);
    }
    const e = this.ev[this.i];
    this.next = (this.queue[0] && this.recast(this.queue[0])) ?? {
      ...e,
      k: this.i,
      of: this.scale,
      cents: centsOf(this.scale, e),
      t: this.at,
      s: 0,
    };
  }
}
