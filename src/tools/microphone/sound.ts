/**
 * 音の出力。音源は 1 つで、処理を 3 組並べておく。図を切り替えても音源は止めず、組どうしをなめらかに入れ替える。
 *   音源 ─┬─ 元の音
 *         ├─ 種類の特性（外観と断面）
 *         └─ 向き・距離・近接効果・部屋の響き（音の位置）─ スピーカの音楽も同じ処理を通る
 */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import { parkMiller } from '@lib/num/rng';
import { bendOf, kind, type MicId, taps } from './kinds';
import { type Mix, ROOM, W0 } from './pickup';

export const SRC = [
  ['voice', '朗読'],
  ['jazz', 'ビッグバンド'],
  ['techno', '電子音楽'],
  ['tone', '正弦波'],
] as const;
export type SrcId = (typeof SRC)[number][0];
type SongId = Exclude<SrcId, 'tone'>;
export type SceneId = 'mic' | 'room';

/** 特性と図の計算はサンプル数で長さを決めているので、機器によらずこのサンプリング周波数で動かす [Hz] */
const RATE = 48000,
  /** 種類の特性の応答の長さ [サンプル] */
  SPAN = 2048,
  /** 組・種類を入れ替える速さ、位置に合わせて変える速さ、鳴らし始めと止めるときの速さ [s] */
  ROUTE = 0.03,
  SWAP = 0.02,
  MOVE = 0.04,
  FADE = 0.015,
  /** 種類を替えてから、新しい応答が落ち着くまで待つ時間 [s] */
  SETTLE = 0.08,
  /** ブラウザが音を動かし始めるのを待つ長さ [ms] */
  WAKE = 2000,
  /** 音源の大きさ */
  SONG = 0.9,
  TONE = 0.3;
/** 種類ごとに聞こえる大きさをそろえる。A 特性をかけた大きさから決めた */
const TRIM: Record<MicId, number> = { dyn: 0.9, con: 1, rib: 1.05, mems: 1, car: 1.2 };

/** 音の位置の処理 1 組。口からの音と、スピーカの音楽に 1 組ずつ使う */
interface Lane {
  bus: GainNode;
  /** 種類の特性の畳み込みと同じだけ遅らせた音。遅れをそろえないと、入れ替えの途中で波が打ち消し合う */
  late: DelayNode;
  direct: GainNode;
  near: GainNode;
  far: GainNode;
  meter: AnalyserNode;
}
/** 種類の特性 1 組 */
interface Tint {
  out: GainNode;
  all: AudioNode[];
}
interface Voice {
  id: SrcId;
  node: AudioScheduledSourceNode;
  g: GainNode;
  /** 鳴らし始めた時刻 [s] */
  from: number;
}
/** AudioContext と、作った後は変わらない配線 */
interface Rig {
  ac: AudioContext;
  /** 口からの音・スピーカの音楽 */
  lanes: readonly [Lane, Lane];
  /** 組ごとの出口 */
  dry: GainNode;
  mic: GainNode;
  room: GainNode;
  out: MasterOut;
}

export class Sound {
  on = false;
  /** ブラウザや OS が音を止めたとき */
  onLost: (() => void) | null = null;
  readonly rate = RATE;
  private rig: Rig | null = null;
  private tint: Tint | null = null;
  private main: Voice | null = null;
  private side: Voice | null = null;
  private mix: Mix | null = null;
  private scene: SceneId = 'mic';
  private raw = false;
  /** 最後に頼んだ再生。読み込みを待つ間に別の操作があれば、古いほうを捨てる */
  private turn = 0;
  private starting = false;
  private readonly songs = new Map<SongId, AudioBuffer>();
  private readonly irs = new Map<MicId, AudioBuffer>();
  private readonly recent = new Float32Array(1024);
  private readonly idle = new IdleSuspend({ ac: () => this.rig?.ac ?? null, busy: () => this.on });

  /**
   * @param base サイトの置き場所
   * @param note メッセージを表示する
   */
  constructor(
    private mic: MicId,
    public src: SrcId,
    private hz: number,
    private db: number,
    private readonly base: string,
    private readonly note: (s: string) => void,
  ) {}

  /* ---------- 配線 ---------- */
  private open(): Rig | null {
    if (this.rig) return this.rig;
    let ac: AudioContext | null = null;
    try {
      ac = makeContext({ sampleRate: RATE });
    } catch {
      /* 数の上限などで作れない */
    }
    if (!ac) return null;
    const [sum, dry, mic, room] = [1, 0, 0, 0].map((v) => gain(ac, v)),
      low = ac.createBiquadFilter(),
      ir = hall(ac);
    low.type = 'highpass';
    low.frequency.value = 35;
    dry.connect(sum);
    mic.connect(sum);
    room.connect(low).connect(sum);
    const lanes = [lane(ac, room, ir), lane(ac, room, ir)] as const;
    lanes[0].late.connect(dry);
    this.rig = { ac, lanes, dry, mic, room, out: new MasterOut(ac, sum, this.db) };
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.on && !this.starting) this.onLost?.();
    });
    this.dress(0);
    this.apply(0.001);
    this.route(0.001);
    return this.rig;
  }
  /** いまの種類の特性をつなぐ。新しい畳み込みを並べて鳴らし、wait [s] だけ待って中身が埋まってから入れ替える */
  private dress(wait: number): void {
    const { rig, tint: old } = this;
    if (!rig) return;
    const { ac } = rig,
      { bus } = rig.lanes[0],
      now = ac.currentTime,
      cv = ac.createConvolver(),
      out = gain(ac, 0),
      all: AudioNode[] = [cv, ...(this.mic === 'car' ? grains(ac) : []), out];
    let ir = this.irs.get(this.mic);
    if (!ir) {
      ir = ac.createBuffer(1, SPAN, ac.sampleRate);
      ir.copyToChannel(taps(kind(this.mic).curve, ac.sampleRate, SPAN), 0);
      this.irs.set(this.mic, ir);
    }
    cv.normalize = false;
    cv.buffer = ir;
    [bus, ...all, rig.mic].reduce((a, b) => a.connect(b));
    out.gain.setTargetAtTime(TRIM[this.mic], now + wait, SWAP);
    this.tint = { out, all };
    if (!old) return;
    old.out.gain.cancelScheduledValues(now);
    old.out.gain.setTargetAtTime(0, now + wait, SWAP);
    setTimeout(
      () => {
        bus.disconnect(old.all[0]);
        for (const n of old.all) n.disconnect();
      },
      (wait + SWAP * 12) * 1000,
    );
  }
  /** 位置に合わせて、口からの音とスピーカの音楽の倍率を変える */
  private apply(tau = MOVE): void {
    const { rig, mix } = this;
    if (!rig || !mix) return;
    const t = rig.ac.currentTime;
    for (const [i, p] of [mix.voice, mix.noise].entries())
      for (const k of ['direct', 'near', 'far'] as const) rig.lanes[i][k].gain.setTargetAtTime(p[k] * mix.gain, t, tau);
  }
  /** 出す組を選ぶ */
  private route(tau = ROUTE): void {
    const { rig } = this;
    if (!rig) return;
    const to = this.raw ? 'dry' : this.scene;
    for (const k of ['dry', 'mic', 'room'] as const)
      rig[k].gain.setTargetAtTime(k === to ? 1 : 0, rig.ac.currentTime, tau);
  }

  /* ---------- 操作 ---------- */
  setMic(id: MicId): void {
    this.mic = id;
    this.dress(this.on ? SETTLE : 0);
  }
  set(m: Mix): void {
    this.mix = m;
    this.apply();
  }
  show(s: SceneId): void {
    this.scene = s;
    this.route();
    void this.accompany();
  }
  setRaw(raw: boolean): void {
    this.raw = raw;
    this.route();
  }
  volume(db: number): void {
    this.db = db;
    this.rig?.out.vol(db);
  }
  tone(hz: number): void {
    this.hz = hz;
    const node = this.main?.node;
    if (node instanceof OscillatorNode) node.frequency.setTargetAtTime(hz, node.context.currentTime, 0.01);
  }
  /** 鳴らす。押した操作の中で呼ぶ。鳴らし始められなければ false */
  async start(): Promise<boolean> {
    const rig = this.open(),
      turn = ++this.turn;
    if (!rig) {
      this.on = false;
      this.note('このブラウザでは音を鳴らせません。');
      return false;
    }
    const { ac } = rig,
      { src } = this;
    this.on = this.starting = true;
    this.note('');
    /* 操作の外で呼ばれると、いつまでも動き始めないことがある */
    const woke = Promise.race([ac.resume().catch(() => undefined), new Promise((r) => setTimeout(r, WAKE))]);
    wakeOnRelease(ac);
    let song: AudioBuffer | null = null;
    try {
      if (src !== 'tone') song = await this.load(ac, src);
      await woke;
    } catch {
      return turn !== this.turn || this.give('音源を読み込めませんでした。');
    }
    if (turn !== this.turn) return true;
    if (ac.state !== 'running') return this.give('ブラウザが音を止めています。「再生」を押してください。');
    this.starting = false;
    hush(ac, this.main);
    this.main = this.play(rig, 0, src, song);
    this.idle.keep();
    void this.accompany();
    return true;
  }
  /** 鳴らすのをあきらめる */
  private give(why: string): false {
    this.stop();
    this.note(why);
    return false;
  }
  stop(): void {
    this.turn++;
    this.on = this.starting = false;
    const ac = this.rig?.ac;
    if (ac) {
      hush(ac, this.main);
      hush(ac, this.side);
    }
    this.main = this.side = null;
    this.idle.keep();
  }
  /** 画面が隠れたスマートフォンで、音の装置も止める */
  suspend(): void {
    this.idle.stop();
    void this.rig?.ac.suspend();
  }
  /** 「音の位置」を表示している間だけ要る、スピーカの音楽を鳴らす。口からの音と同じ曲にはしない */
  private async accompany(): Promise<void> {
    const want = (): SongId | null =>
        this.on && !this.starting && this.scene === 'room' ? (this.src === 'jazz' ? 'techno' : 'jazz') : null,
      id = want(),
      { rig } = this;
    if (!rig || !id || this.side?.id === id) return;
    let song: AudioBuffer;
    try {
      song = await this.load(rig.ac, id);
    } catch {
      if (want() === id) this.note('スピーカの音楽を読み込めませんでした。');
      return;
    }
    if (want() !== id || this.side?.id === id) return;
    hush(rig.ac, this.side);
    this.side = this.play(rig, 1, id, song);
  }
  private play({ ac, lanes }: Rig, to: 0 | 1, id: SrcId, song: AudioBuffer | null): Voice {
    const g = gain(ac, 0),
      from = ac.currentTime;
    let node: AudioScheduledSourceNode;
    if (song) {
      const s = ac.createBufferSource();
      s.buffer = song;
      s.loop = true;
      node = s;
    } else {
      const o = ac.createOscillator();
      o.frequency.value = this.hz;
      node = o;
    }
    g.gain.setTargetAtTime(song ? SONG : TONE, from, FADE);
    node.connect(g).connect(lanes[to].bus);
    node.start();
    return { id, node, g, from };
  }
  private async load(ac: AudioContext, id: SongId): Promise<AudioBuffer> {
    const hit = this.songs.get(id);
    if (hit) return hit;
    const r = await fetch(`${this.base}speaker/${id}.m4a`);
    if (!r.ok) throw new Error(String(r.status));
    const b = await ac.decodeAudioData(await r.arrayBuffer());
    this.songs.set(id, b);
    return b;
  }

  /* ---------- 図に渡す値 ---------- */
  /** 曲か朗読を鳴らしているか */
  get live(): boolean {
    return this.on && !!this.main && this.main.id !== 'tone';
  }
  /** 鳴っている曲の中身と、いまの位置 [s] */
  get playing(): { id: SrcId; data: Float32Array; rate: number; pos: number } | null {
    const { main, rig } = this,
      b = main && main.id !== 'tone' ? this.songs.get(main.id) : undefined;
    if (!this.on || !main || !rig || !b) return null;
    return {
      id: main.id,
      data: b.getChannelData(0),
      rate: b.sampleRate,
      pos: (rig.ac.currentTime - main.from) % b.duration,
    };
  }
  /** 口からの音（0）とスピーカの音楽（1）の、いまの大きさ（0〜1 の目安） */
  level(i: 0 | 1): number {
    const { rig, recent } = this;
    if (!rig || !this.on) return 0;
    rig.lanes[i].meter.getFloatTimeDomainData(recent);
    let e = 0;
    for (const v of recent) e += v * v;
    return Math.min(1, Math.sqrt(e / recent.length) * 8);
  }
}

function gain(ac: AudioContext, v: number): GainNode {
  const g = ac.createGain();
  g.gain.value = v;
  return g;
}
/** 短く下げて止める */
function hush(ac: AudioContext, v: Voice | null): void {
  if (!v) return;
  v.g.gain.setTargetAtTime(0, ac.currentTime, FADE);
  v.node.stop(ac.currentTime + FADE * 10);
  v.node.onended = () => v.g.disconnect();
}
/** 直接届く音・近接効果で足される低音・部屋の響きの 3 つの通り道 */
function lane(ac: AudioContext, to: AudioNode, ir: AudioBuffer): Lane {
  const [bus, direct, near, far] = [1, 0, 0, 0].map((v) => gain(ac, v)),
    late = ac.createDelay(0.1),
    meter = ac.createAnalyser(),
    cv = ac.createConvolver(),
    q = Math.exp(-W0 / ac.sampleRate),
    /* 角周波数 W0 の 1 次の低域通過。近接効果の 1 / jωr を、下限をつけて作る */
    lag = ac.createIIRFilter([1 - q], [1, -q]);
  late.delayTime.value = SPAN / 2 / ac.sampleRate;
  meter.fftSize = 1024;
  cv.normalize = false;
  cv.buffer = ir;
  bus.connect(meter);
  bus.connect(late);
  late.connect(direct).connect(to);
  late.connect(lag).connect(near).connect(to);
  late.connect(cv).connect(far).connect(to);
  return { bus, late, direct, near, far, meter };
}
/** 部屋の響きの応答。強さを 1 にそろえ、倍率だけで響きの大きさを決める */
function hall(ac: AudioContext): AudioBuffer {
  const n = Math.round(0.6 * ac.sampleRate),
    ir = ac.createBuffer(2, n, ac.sampleRate),
    rnd = parkMiller(11);
  for (const c of [0, 1]) {
    const d = ir.getChannelData(c);
    let e = 0,
      lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ac.sampleRate;
      /* 残響時間で 60 dB 下がる雑音。高い音は部屋の壁で吸われるので弱める */
      lp += ((rnd() * 2 - 1) * 10 ** ((-3 * t) / ROOM.t) - lp) * 0.45;
      d[i] = t < 0.004 ? 0 : lp;
      e += d[i] ** 2;
    }
    for (let i = 0; i < n; i++) d[i] /= Math.sqrt(e);
  }
  return ir;
}
/** カーボン型のひずみと、ひずみで生まれた直流を除くフィルタ */
function grains(ac: AudioContext): AudioNode[] {
  const s = ac.createWaveShaper(),
    b = ac.createBiquadFilter();
  s.curve = Float32Array.from({ length: 1025 }, (_, i) => bendOf((i / 512 - 1) * 1.2) * 0.9);
  b.type = 'highpass';
  b.frequency.value = 100;
  return [gain(ac, 0.9), s, b];
}
