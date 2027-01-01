/** 楽器の音。叩いた場所と強さから波形を選んで鳴らす。波形は別スレッドで計算してため、まだない波形は近いもので先に鳴らす */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut, SETTLE } from '@lib/audio/master-out';
import { dbToAmp } from '@lib/num/db';
import { lcgNr } from '@lib/num/rng';
import type { PieceId } from './pieces';
import { RATE } from './syn/fourier';
import { PLAIN, type SoundId, type Tune, type Wave } from './syn/kit';
import type { Scan } from './syn/scan';
import type { Ask } from './syn/worker';

/** 音の番号ごとの、楽器と、波形を作る場所（中心からの割合） */
const DRUM = [0.08, 0.35, 0.62, 0.86],
  HAT = [0.55, 0.9];
export const SPOTS: Record<SoundId, { own: PieceId; at: readonly number[] }> = {
  k22: { own: 'kick', at: [0.055] },
  sn: { own: 'snare', at: DRUM },
  sno: { own: 'snare', at: DRUM },
  t1: { own: 'tom1', at: DRUM },
  t2: { own: 'tom2', at: DRUM },
  fl: { own: 'floor', at: DRUM },
  hc: { own: 'hat', at: HAT },
  hh: { own: 'hat', at: HAT },
  ho: { own: 'hat', at: HAT },
  hp: { own: 'hat', at: [0.7] },
  cr: { own: 'crash', at: [0.2, 0.6, 0.94] },
  rd: { own: 'ride', at: [0.2, 0.62, 0.92] },
};
const IDS = Object.keys(SPOTS) as SoundId[];
/** 初めに作っておく場所の番号 */
const MAIN: Partial<Record<SoundId, number>> = { hc: 1, hh: 1, ho: 1, cr: 2, rd: 1 };
/** 左右の位置 */
const PAN: Record<PieceId, number> = {
  kick: 0,
  snare: -0.05,
  tom1: -0.15,
  tom2: 0.12,
  floor: 0.35,
  hat: -0.4,
  crash: -0.3,
  ride: 0.4,
};
/** 波形を作る強さと、強さの差 1 あたりの音量の差 [dB] */
export const LEVELS = [0, 0.5, 1] as const;
const SLOPE = 12;
/** 強さ v（0〜1）に使う波形の番号 */
export const levelOf = (v: number): number => (v < 0.3 ? 0 : v < 0.75 ? 1 : 2);
/** 弱い・普通の波形のバスドラムに足す音量 [dB]。録音では、スネアとの差が計算より 2 dB 小さい */
const KICK_UP = 2;
/** リミッタの後で下げる音量 [dB]。強い音が重なってもフルスケールを超えないようにする。同じ分を手前で足す */
const TRIM = -1;
/** 音 id を強さ v で鳴らすときに、波形にかける音量 [dB] */
export function gainOf(id: SoundId, v: number): number {
  const s = levelOf(v);
  return (v - LEVELS[s]) * SLOPE + (id === 'k22' && s < 2 ? KICK_UP : 0);
}
/** 場所 r に最も近い、波形を作る場所の番号 */
export function spotOf(id: SoundId, r: number): number {
  const { at } = SPOTS[id];
  return at.reduce((b, x, i) => (Math.abs(x - r) < Math.abs(at[b] - r) ? i : b), 0);
}
/** 打ごとの違いの数。順に使い、同じ音の連続を避ける */
const TURNS = 3;
/** ビートの打の波形がこれより遅れてできたら、拍から外れるので鳴らさない [s] */
const LATE = 0.05;
/** 同じ楽器を叩いたときに、前の音が消える速さ [s] */
const fadeOf = (own: PieceId): number => (own === 'hat' ? 0.018 : own === 'crash' || own === 'ride' ? 0.3 : 0.05);

interface Job {
  /** 小さいほど急ぐ */
  pri: number;
  own: PieceId;
  key: string;
  ask: Omit<Ask, 'id'>;
  done: (r: Wave | null) => void;
}
interface Snd {
  b: AudioBuffer;
  wet: number;
}
interface Voice {
  own: PieceId;
  g: GainNode;
  src: AudioBufferSourceNode;
  at: number;
}

export class KitSound {
  ac: AudioContext | null = null;
  /** ブラウザが音を止めたとき（autoPause が使う） */
  onLost: (() => void) | null = null;
  /** 演奏中か。止まって 30 秒たったら AudioContext を休ませる */
  busy: () => boolean = () => false;
  private out: MasterOut | null = null;
  /** 音を鳴らし始めてよい時刻。出口を作った直後は、大きな音がリミッタで抑えられない */
  private from = 0;
  private bus: GainNode | null = null;
  private send: GainNode | null = null;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.busy() });
  private readonly voices = new Set<Voice>();
  private turn = 0;
  /** 楽器ごとに、手で最後に叩いた打の番号。波形ができるのを待っている打は、これだけを鳴らす */
  private readonly waiting = new Map<PieceId, number>();
  /** 楽器ごとの、予約を取り消した回数。取り消す前に予約した打は、後から波形ができても鳴らさない */
  private readonly cuts = new Map<PieceId, number>();

  /* 計算の係と、待っている計算 */
  private readonly free: Worker[] = [];
  /** 使える係の数 */
  private alive = 0;
  private started = false;
  private queue: Job[] = [];
  private looker: Worker | null = null;
  private asked = 0;
  private readonly bank = new Map<string, Snd>();
  private readonly making = new Map<string, Promise<Snd | null>>();

  private readonly tunes = new Map<PieceId, Tune>();
  /** 今の設定の波形がまだないときに鳴らす、1 つ前の設定 */
  private readonly before = new Map<PieceId, string>();

  constructor(
    private db: number,
    private readonly spawn: () => Worker,
  ) {}

  /* ---------- 出口 ---------- */

  /** AudioContext と出口を、まだなければ作る。使えなければ null */
  private create(): AudioContext | null {
    if (this.ac) return this.ac;
    try {
      const ac = makeContext({ sampleRate: RATE, latencyHint: 'interactive' });
      if (ac) this.connect(ac);
      return ac;
    } catch {
      return null;
    }
  }
  /**
   * 手の空いた時間に呼ぶ。作るのにも動き出すのにも 0.1 秒ほどかかる。最初の 1 打が遅れないように、止めたまま用意しておき、
   * 叩く前にページのどこかを押したら、そこで動かす
   */
  prepare(): void {
    if (this.ac) return;
    const ac = this.create();
    if (!ac) return;
    void ac.suspend().catch(() => undefined);
    wakeOnRelease(ac);
  }
  /** 押した操作の中で呼ぶ。使えなければ null */
  open(): AudioContext | null {
    const ac = this.create();
    if (!ac) return null;
    if (ac.state !== 'running') void ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    this.idle.keep();
    return ac;
  }
  private connect(ac: AudioContext): void {
    const sum = ac.createGain(),
      conv = ac.createConvolver(),
      /* 48 kHz を選べない環境では、残響も AudioContext の標本化周波数に合わせないと例外になる */
      { sampleRate } = ac,
      ir = ac.createBuffer(2, Math.round(TAIL * sampleRate), sampleRate);
    for (const c of [0, 1]) ir.copyToChannel(tail(c, sampleRate), c);
    sum.gain.value = dbToAmp(-TRIM);
    conv.normalize = false;
    conv.buffer = ir;
    this.ac = ac;
    this.bus = ac.createGain();
    this.send = ac.createGain();
    this.bus.connect(sum);
    this.send.connect(conv).connect(sum);
    this.out = new MasterOut(ac, sum, this.db, TRIM);
    this.from = ac.currentTime + SETTLE;
    ac.addEventListener('statechange', () => {
      /* 自分で休ませたときは、busy() が偽なので演奏に影響しない */
      if (ac.state === 'running') this.idle.keep();
      else if (this.busy()) this.onLost?.();
    });
  }
  /** 音の時計が動き出すまで待つ。動かなければ null */
  async ready(): Promise<AudioContext | null> {
    const ac = this.open();
    if (!ac) return null;
    if (ac.state !== 'running')
      await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 1500))]).catch(() => 0);
    return (ac.state as string) === 'running' ? ac : null;
  }
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend().catch(() => undefined);
  }
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
  get now(): number {
    return this.ac?.currentTime ?? 0;
  }

  /* ---------- 波形 ---------- */

  /** 計算を始める。設定を戻したあとに 1 回だけ呼ぶ */
  start(): void {
    const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
    for (let i = 0; i < n; i++) this.free.push(this.spawn());
    this.alive = n;
    this.started = true;
    void this.warm();
  }
  /** 急ぐものから順に、空いた係へ 1 つずつ渡す */
  private pump(): void {
    while (this.free.length && this.queue.length) {
      const q = this.queue.reduce((a, b) => (b.pri < a.pri ? b : a)),
        w = this.free.pop();
      if (!w) return;
      this.queue = this.queue.filter((x) => x !== q);
      w.onmessage = (e: MessageEvent<Wave>) => {
        this.free.push(w);
        q.done(e.data);
        this.pump();
      };
      /* 読み込めなかった係に渡した計算は返らないので、その係は使わない */
      w.onerror = (e) => {
        e.preventDefault();
        w.terminate();
        this.alive--;
        q.done(null);
        if (this.alive) return;
        for (const x of this.queue.splice(0)) x.done(null);
      };
      w.postMessage({ id: this.asked++, ...q.ask } satisfies Ask);
    }
  }
  private tuneOf(own: PieceId): Tune {
    return this.tunes.get(own) ?? PLAIN;
  }
  private tag(own: PieceId): string {
    const { ten, dur, wire } = this.tuneOf(own);
    return `${ten},${dur},${wire}`;
  }
  private key(id: SoundId, a: number, s: number, seed: number, tag = this.tag(SPOTS[id].own)): string {
    return [id, tag, a, s, seed].join('/');
  }
  /** 波形を作る。できていれば、それを返す。設定が変わってやめたか、計算できなければ null */
  private make(id: SoundId, a: number, s: number, seed: number, pri: number): Promise<Snd | null> {
    const { own, at } = SPOTS[id],
      key = this.key(id, a, s, seed),
      had = this.bank.get(key);
    if (had) return Promise.resolve(had);
    const going = this.making.get(key);
    if (going) {
      for (const q of this.queue) if (q.key === key) q.pri = Math.min(q.pri, pri);
      return going;
    }
    if (this.started && !this.alive) return Promise.resolve(null);
    const job = new Promise<Wave | null>((done) => {
      this.queue.push({
        pri,
        own,
        key,
        done,
        ask: { sound: id, at: at[a], s: LEVELS[s], seed, tune: this.tuneOf(own) },
      });
    }).then((r) => {
      this.making.delete(key);
      if (!r) return null;
      const b = new AudioBuffer({ length: r.x.length, sampleRate: RATE }),
        snd = { b, wet: r.wet };
      b.copyToChannel(r.x as Float32Array<ArrayBuffer>, 0);
      this.bank.set(key, snd);
      return snd;
    });
    this.making.set(key, job);
    this.pump();
    return job;
  }
  /** よく使う波形から順に作っておく */
  private async warm(): Promise<void> {
    const all = (list: readonly SoundId[], f: (id: SoundId) => Promise<unknown>[]) => Promise.all(list.flatMap(f));
    for (const s of [1, 2, 0]) await all(IDS, (id) => [this.make(id, MAIN[id] ?? 0, s, 0, 9)]);
    for (const s of [1, 2]) await all(IDS, (id) => SPOTS[id].at.map((_, a) => this.make(id, a, s, 0, 9)));
    await all(['hc', 'sn', 'rd'], (id) =>
      [1, 2].flatMap((seed) => [0, 1].map((s) => this.make(id, MAIN[id] ?? 0, s, seed, 9))),
    );
  }

  /** 保存した設定に戻す。波形はまだ作らない */
  restore(own: PieceId, t: Tune): void {
    this.tunes.set(own, t);
  }
  /**
   * 楽器の設定を変える。音 id を場所 r・強さ v で叩いた波形ができたら true。
   * 待つ間に設定がまた変わったら false
   */
  async retune(own: PieceId, t: Tune, id: SoundId, r: number, v: number): Promise<boolean> {
    const was = this.tag(own);
    this.tunes.set(own, t);
    const tag = this.tag(own);
    if (tag === was) return true;
    if ([...this.bank.keys()].some((k) => k.startsWith(`${id}/${was}/`))) this.before.set(own, was);
    /* 前の設定で頼んだ計算は、始まっていなければやめる */
    const stale = this.queue.filter((q) => q.own === own);
    this.queue = this.queue.filter((q) => q.own !== own);
    for (const q of stale) q.done(null);
    const a0 = spotOf(id, r),
      s0 = levelOf(v),
      first = this.make(id, a0, s0, 0, 0);
    for (const q of IDS) {
      if (SPOTS[q].own !== own) continue;
      for (const s of [0, 1, 2])
        for (const a of SPOTS[q].at.keys())
          void this.make(q, a, s, 0, 1 + (q === id ? 0 : 3) + Math.abs(s - s0) + (a === a0 ? 0 : 1));
    }
    if (!(await first) || this.tag(own) !== tag) return false;
    this.forget(own, tag);
    return true;
  }
  /** 使わなくなった設定の波形を捨てる。初めの設定は、戻したときにすぐ鳴るよう残す */
  private forget(own: PieceId, tag: string): void {
    const keep = [tag, this.before.get(own), '1,1,1'];
    for (const k of this.bank.keys()) {
      const [id, t] = k.split('/');
      if (SPOTS[id as SoundId].own === own && !keep.includes(t)) this.bank.delete(k);
    }
  }
  /** 今ある波形のうち、設定・場所・強さが最も近いもの */
  private closest(id: SoundId, a: number, s: number): Snd | undefined {
    const { own } = SPOTS[id],
      now = this.tag(own),
      old = this.before.get(own) ?? '1,1,1';
    let best = Number.POSITIVE_INFINITY,
      found: Snd | undefined;
    for (const [k, snd] of this.bank) {
      const [kid, t, ka, ks] = k.split('/');
      if (kid !== id) continue;
      const far = (t === now ? 0 : t === old ? 1.5 : 8) + Math.abs(Number(ka) - a) + 2 * Math.abs(Number(ks) - s);
      if (far < best) {
        best = far;
        found = snd;
      }
    }
    return found;
  }

  /** 面の動きを計算する。hole は面の中心の穴の割合。計算できなければ null */
  scan(id: SoundId, at: number, v: number, hole: number): Promise<Scan | null> {
    this.looker ??= this.spawn();
    const w = this.looker,
      n = this.asked++,
      { own } = SPOTS[id];
    return new Promise((done) => {
      const off = new AbortController(),
        { signal } = off,
        end = (r: Scan | null) => {
          off.abort();
          done(r);
        };
      w.addEventListener('message', (e: MessageEvent<Scan & { id: number }>) => e.data.id === n && end(e.data), {
        signal,
      });
      w.addEventListener('error', () => end(null), { signal });
      w.postMessage({ id: n, sound: id, at, s: LEVELS[levelOf(v)], hole, tune: this.tuneOf(own) } satisfies Ask);
    });
  }

  /* ---------- 鳴らす ---------- */

  /**
   * 音 id を、場所 r・強さ v（0〜1）で鳴らす。at はビートで予約する AudioContext の時刻で、手で叩いたときは省く。
   * db は、波形を変えずに加える音量。音を出せなければ false
   */
  hit(id: SoundId, r: number, v: number, at?: number, db = 0): boolean {
    const ac = this.open();
    if (!ac) return false;
    const t = Math.max(at ?? 0, this.from, ac.currentTime),
      a = spotOf(id, r),
      s = levelOf(v),
      gain = gainOf(id, v) + db,
      seed = this.turn++ % TURNS,
      { turn } = this,
      ready = this.bank.get(this.key(id, a, s, seed));
    if (at === undefined) this.waiting.set(SPOTS[id].own, turn);
    if (ready) {
      this.fire(ac, id, ready, t, gain);
      return true;
    }
    const near = this.closest(id, a, s),
      made = this.make(id, a, s, seed, near && seed ? 6 : 0);
    if (near) {
      this.fire(ac, id, near, t, gain);
      return true;
    }
    if (this.started && !this.alive) return false;
    const { own } = SPOTS[id],
      cuts = this.cuts.get(own);
    void made.then((x) => {
      const now = ac.currentTime;
      if (!x || (at === undefined ? this.waiting.get(own) !== turn : cuts !== this.cuts.get(own) || now > at + LATE))
        return;
      this.fire(ac, id, x, Math.max(t, now), gain);
    });
    return true;
  }
  private fire(ac: AudioContext, id: SoundId, d: Snd, at: number, db: number): void {
    const { bus, send } = this;
    if (!bus || !send) return;
    const { own } = SPOTS[id],
      src = ac.createBufferSource(),
      g = ac.createGain(),
      pan = ac.createStereoPanner(),
      wet = ac.createGain(),
      voice: Voice = { own, g, src, at };
    src.buffer = d.b;
    g.gain.value = dbToAmp(db);
    pan.pan.value = PAN[own];
    wet.gain.value = d.wet;
    src.connect(g).connect(pan).connect(bus);
    g.connect(wet).connect(send);
    /* 音の時計が動き出す前に続けて叩くと、同じ時刻に重なる。最後の 1 打だけを鳴らす */
    for (const v of this.voices)
      if (v.own === own && v.at === at) {
        v.src.stop();
        this.voices.delete(v);
      }
    this.damp(own, at, fadeOf(own));
    this.voices.add(voice);
    src.onended = () => {
      pan.disconnect();
      wet.disconnect();
      this.voices.delete(voice);
    };
    src.start(at);
    this.idle.keep();
  }
  /** 楽器 own の鳴っている音を、時刻 at から消す。tau は消える速さ [s] */
  damp(own: PieceId, at: number, tau: number): void {
    const t = Math.max(at, this.now);
    for (const v of this.voices) {
      /* 遅れて届いた「閉じる」で、その後に鳴り始めた音を消さない */
      if (v.own !== own || v.at > at) continue;
      v.g.gain.setTargetAtTime(0, t, tau);
      v.src.stop(t + tau * 8);
    }
  }
  /** まだ鳴り始めていない音を取り消す。own があれば、その楽器だけ */
  cut(own?: PieceId): void {
    const t = this.now;
    for (const k of own ? [own] : (Object.keys(PAN) as PieceId[])) this.cuts.set(k, (this.cuts.get(k) ?? 0) + 1);
    for (const v of this.voices) if (v.at > t && (!own || v.own === own)) v.src.stop();
  }
}

/** 残響の長さ [s] */
const TAIL = 0.55;
/** 短い残響の応答。左右で違う雑音を使い、高い音ほど早く消す */
function tail(side: number, rate: number): Float32Array<ArrayBuffer> {
  const r = lcgNr(9 + side * 77),
    o = new Float32Array(Math.round(TAIL * rate)),
    kl = 1 - 0.65 ** (RATE / rate),
    km = 1 - 0.94 ** (RATE / rate);
  let l = 0,
    m = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / rate,
      n = 2 * r() - 1;
    l += kl * (n - l);
    m += km * (n - m);
    if (t < 0.004) continue;
    const low = 0.02 * ((l - m) * 1.3 + 2 * m) * Math.exp((-6.91 * t) / 0.5),
      high = 0.012 * (n - l) * Math.exp((-6.91 * t) / 0.34);
    o[i] = (low + high) * (1 - Math.exp(-(t - 0.004) / 0.004));
  }
  return o;
}
