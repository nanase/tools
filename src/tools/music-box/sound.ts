/** 振動弁の音を鳴らす。歯ごとの波形を先に作り、ダンパーに触れたら短く消す */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { ReverbSpec } from '@lib/audio/reverb';
import { roomTail, tailKey } from '@lib/audio/room-tail';
import { noteHz } from '@lib/music/note';
import { nowS } from '@lib/num/clock';
import { modes, render, TONE, type Tone, toothFor } from './tooth';
import { COUNT } from './work';

interface Voice {
  src: AudioBufferSourceNode;
  g: GainNode;
}
/** 画面の動きより遅らせて鳴らす時間 [s]。1 コマの間に起きた音を、起きた順の間隔のまま鳴らすための余裕 */
const LATE = 0.025;
/** 歯の波形の標本化周波数。AudioContext を開く前に作るので、端末の値によらない */
const RATE = 48000;
/** 部屋を替えるときに、響きが入れ替わる速さ [s] */
const SWAP = 0.02;
/** 歯ごとの、調律のずれの割合（−1〜1）。同じ歯はいつも同じだけずれる */
const SKEW = Array.from({ length: COUNT }, (_, k) => 2 * (((k + 1) * 0.618034) % 1) - 1);

export class Sound {
  ac: AudioContext | null = null;
  private bus: GainNode | null = null;
  private out: MasterOut | null = null;
  /** 直接音の大きさと、残響音を足す所 */
  private dry: GainNode | null = null;
  private sum: GainNode | null = null;
  private room: ReverbSpec | null = null;
  private tail: { key: string; g: GainNode; conv: ConvolverNode } | null = null;
  /** 作っている途中の応答 */
  private making: ReturnType<typeof setTimeout> | undefined;
  private makingKey = '';
  /** 音の番号 → 波形と、それを作ったときの音色のバージョン */
  private readonly bank = new Map<number, { ver: number; b: AudioBuffer }>();
  private ver = 0;
  private tone: Tone = TONE;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly live = new Map<number, Voice>();
  /** performance.now と AudioContext の時計の差 [s] */
  private off = Number.POSITIVE_INFINITY;

  /** 演奏中か。止まって 30 秒たったら AudioContext を休ませる */
  busy: () => boolean = () => false;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.busy() });

  constructor(private db: number) {}

  /** 押した操作の中で呼ぶ */
  open(): boolean {
    if (!this.ac) {
      try {
        this.ac = makeContext();
      } catch {
        this.ac = null;
      }
      const { ac } = this;
      if (!ac) return false;
      this.bus = ac.createGain();
      const sum = ac.createGain();
      this.dry = ac.createGain();
      this.bus.connect(this.dry).connect(sum);
      this.sum = sum;
      this.setRoom(this.room);
      this.out = new MasterOut(ac, sum, this.db);
    }
    const { ac } = this;
    if (!ac) return false;
    if (ac.state !== 'running') void ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    this.idle.keep();
    return true;
  }
  /** 画面を隠したときに止める（スマートフォンとタブレット） */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend().catch(() => undefined);
  }
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
  /** 画面の時刻 t [s]（nowS）に当たる AudioContext の時刻。時計の細かな揺れをならす */
  at(t: number): number {
    const { ac } = this;
    if (!ac) return 0;
    const d = nowS() - ac.currentTime;
    if (Math.abs(d - this.off) > 0.08 || !Number.isFinite(this.off)) this.off = d;
    else this.off += (d - this.off) * 0.02;
    return t - this.off + LATE;
  }
  /** 部屋の残響を替える */
  setRoom(r: ReverbSpec | null): void {
    this.room = r;
    const { ac, dry, sum } = this;
    if (!ac || !dry || !sum || !r) return;
    const key = tailKey(r),
      to = r.norm * r.wet;
    dry.gain.setTargetAtTime(r.norm, ac.currentTime, SWAP);
    if (key === this.tail?.key) {
      this.tail.g.gain.setTargetAtTime(to, ac.currentTime, SWAP);
      return;
    }
    /* 同じ部屋の応答を作っている途中。できたときに、そのときの聴く位置の大きさでつなぐ */
    if (key === this.makingKey) return;
    /* 部屋が替わった。前の響きを絞り、新しい響きができたらつなぐ */
    const old = this.tail;
    this.tail = null;
    clearTimeout(this.making);
    this.makingKey = '';
    if (old) {
      old.g.gain.setTargetAtTime(0, ac.currentTime, SWAP);
      setTimeout(() => {
        this.bus?.disconnect(old.conv);
        old.conv.disconnect();
        old.g.disconnect();
      }, SWAP * 12000);
    }
    if (r.off) return;
    this.makingKey = key;
    const job = roomTail(ac.sampleRate, r),
      step = (): void => {
        const s = job.next();
        if (!s.done) {
          this.making = setTimeout(step, 0);
          return;
        }
        const conv = ac.createConvolver(),
          g = ac.createGain(),
          b = ac.createBuffer(2, s.value[0].length, ac.sampleRate),
          now = this.room ?? r;
        for (const [c, d] of s.value.entries()) b.copyToChannel(d, c);
        conv.normalize = false;
        conv.buffer = b;
        g.gain.value = 0;
        g.gain.setTargetAtTime(now.norm * now.wet, ac.currentTime, SWAP);
        this.bus?.connect(conv).connect(g).connect(sum);
        this.tail = { key, g, conv };
        this.makingKey = '';
      };
    step();
  }
  /** 音色を替える。次にはじく歯から変わる */
  setTone(t: Tone): void {
    this.tone = t;
    this.ver++;
  }
  /** 歯ごとの音の高さのずれの上限 [セント] */
  skew = 0;
  /**
   * 歯の波形を、操作の合間に 1 つずつ作っておく。1 つに数ミリ秒かかり、まとめて作ると画面が止まるため。
   * wait は作り始めるまでの時間 [ms]。音色の行をドラッグしている間は、呼ぶたびに数え直す
   */
  warm(notes: Iterable<number>, wait = 300): void {
    clearTimeout(this.timer);
    const rest = [...new Set(notes)];
    const next = (): void => {
      const n = rest.pop();
      if (n === undefined) return;
      this.make(n);
      this.timer = setTimeout(next, 12);
    };
    this.timer = setTimeout(next, wait);
  }
  /** 今の音色の波形を作る。できていれば何もしない */
  private make(n: number): AudioBuffer {
    const had = this.bank.get(n);
    if (had?.ver === this.ver) return had.b;
    const { tone, ver } = this,
      d = render(modes(toothFor(noteHz(n), tone.thick), 4, tone.at / 1000), RATE, tone),
      b = new AudioBuffer({ length: d.length, sampleRate: RATE });
    b.copyToChannel(d, 0);
    this.bank.set(n, { ver, b });
    return b;
  }
  /** 歯 id で、音の番号 n を鳴らす。at は at() で求めた時刻 */
  pluck(id: number, n: number, at: number, v = 1): void {
    /* 音色を替えた直後は、新しい波形ができるまで前の波形で鳴らす */
    if (this.ac) this.start(id, this.bank.get(n)?.b ?? this.make(n), at, v);
  }
  private start(id: number, b: AudioBuffer, at: number, v: number): void {
    const { ac, bus } = this;
    if (!ac || !bus) return;
    this.damp(id, at, 0.004);
    const src = ac.createBufferSource(),
      g = ac.createGain();
    src.buffer = b;
    src.playbackRate.value = 2 ** ((this.skew * SKEW[id]) / 1200);
    g.gain.value = v;
    src.connect(g).connect(bus);
    src.start(Math.max(at, ac.currentTime));
    this.live.set(id, { src, g });
  }
  /** 鳴っている歯を止める。tau は消える速さ [s] */
  damp(id: number, at: number, tau = 0.012): void {
    const v = this.live.get(id);
    if (!v || !this.ac) return;
    const t = Math.max(at, this.ac.currentTime);
    v.g.gain.setTargetAtTime(0, t, tau);
    v.src.stop(t + tau * 9);
    this.live.delete(id);
  }
}
