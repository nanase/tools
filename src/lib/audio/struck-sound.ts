/**
 * 叩いて鳴らす楽器（木琴と鉄琴・チューブラーベル）の音。作った波形を覚え、残響と音量を通して出す。
 * 音の番号は、叩く物（板・管）ごとに 1 つで、同じ物を叩き直すと前の音を消す
 */
import { makeContext } from './context';
import { wakeOnRelease } from './gesture';
import { IdleSuspend } from './idle-suspend';
import { MasterOut } from './master-out';
import type { ReverbSpec } from './reverb';
import { roomTail, tailKey } from './room-tail';

interface Voice {
  src: AudioBufferSourceNode;
  g: GainNode;
  /** 鳴り始める時刻 [s] */
  at: number;
}
/** 波形の標本化周波数。AudioContext を開く前にも作れるように、端末の値によらず決める */
export const RATE = 48000;
/** 覚えておく波形の合計の上限 [サンプル]。64 MB になる */
const KEEP = 16e6;
/** 部屋を替えるときに、響きが入れ替わる速さ [s] */
const SWAP = 0.02;
/** 同じ物を叩き直すときに、前の音を消す速さ [s] */
const AGAIN = 0.02;

export class StruckSound {
  ac: AudioContext | null = null;
  /** ブラウザが音を止めたとき（autoPause が使う） */
  onLost: (() => void) | null = null;
  /** 演奏中か。止まって 30 秒たったら AudioContext を休ませる */
  busy: () => boolean = () => false;
  private out: MasterOut | null = null;
  private bus: GainNode | null = null;
  private dry: GainNode | null = null;
  private sum: GainNode | null = null;
  private room: ReverbSpec | null = null;
  private tail: { key: string; g: GainNode; conv: ConvolverNode } | null = null;
  /** 作っている途中の残響 */
  private making: ReturnType<typeof setTimeout> | undefined;
  private makingKey = '';
  /** 波形。古く使ったものから捨てる */
  private readonly bank = new Map<string, AudioBuffer>();
  private kept = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** 予約した音も含めて、終わっていない音 */
  private readonly voices = new Set<Voice>();
  /** 叩く物の番号 → その最後の音 */
  private readonly live = new Map<number, Voice>();
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.busy() });

  constructor(private db: number) {}

  /** 押した操作の中で呼ぶ。使えなければ null */
  open(): AudioContext | null {
    let { ac } = this;
    if (!ac) {
      try {
        ac = makeContext();
      } catch {
        ac = null;
      }
      if (!ac) return null;
      const made = ac,
        sum = ac.createGain();
      this.ac = ac;
      this.bus = ac.createGain();
      this.dry = ac.createGain();
      this.bus.connect(this.dry).connect(sum);
      this.sum = sum;
      this.setRoom(this.room);
      this.out = new MasterOut(ac, sum, this.db);
      ac.addEventListener('statechange', () => {
        /* 自分で休ませたときは、busy() が偽なので演奏に影響しない */
        if (made.state !== 'running' && this.busy()) this.onLost?.();
      });
    }
    if (ac.state !== 'running') void ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    this.idle.keep();
    return ac;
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

  /** 部屋の残響を替える */
  setRoom(r: ReverbSpec | null): void {
    this.room = r;
    const { ac, dry } = this;
    if (!ac || !dry || !r) return;
    const key = tailKey(r);
    dry.gain.setTargetAtTime(r.norm, ac.currentTime, SWAP);
    if (this.tail?.key === key) {
      this.tail.g.gain.setTargetAtTime(r.norm * r.wet, ac.currentTime, SWAP);
      return;
    }
    if (this.makingKey === key) return;
    clearTimeout(this.making);
    this.makingKey = '';
    this.dropTail(ac);
    if (!r.off) this.makeTail(ac, r, key);
  }
  /** 今の響きを絞ってから外す */
  private dropTail(ac: AudioContext): void {
    const old = this.tail;
    if (!old) return;
    this.tail = null;
    old.g.gain.setTargetAtTime(0, ac.currentTime, SWAP);
    setTimeout(() => {
      this.bus?.disconnect(old.conv);
      old.conv.disconnect();
      old.g.disconnect();
    }, SWAP * 12000);
  }
  /** 部屋の応答を少しずつ作り、できたらつなぐ */
  private makeTail(ac: AudioContext, r: ReverbSpec, key: string): void {
    const job = roomTail(ac.sampleRate, r);
    this.makingKey = key;
    const step = (): void => {
      const s = job.next();
      if (!s.done) {
        this.making = setTimeout(step, 0);
        return;
      }
      const { bus, sum } = this;
      if (!bus || !sum) return;
      const conv = ac.createConvolver(),
        g = ac.createGain(),
        b = ac.createBuffer(2, s.value[0].length, ac.sampleRate),
        /* 作る間に聴く位置が変わっていれば、新しい位置の大きさにする */
        now = this.room ?? r;
      for (const [c, d] of s.value.entries()) b.copyToChannel(d, c);
      conv.normalize = false;
      conv.buffer = b;
      g.gain.value = 0;
      g.gain.setTargetAtTime(now.norm * now.wet, ac.currentTime, SWAP);
      bus.connect(conv).connect(g).connect(sum);
      this.tail = { key, g, conv };
      this.makingKey = '';
    };
    step();
  }

  /** key の波形。なければ make で作る */
  wave(key: string, make: () => Float32Array<ArrayBuffer>): AudioBuffer {
    const had = this.bank.get(key);
    if (had) {
      this.bank.delete(key);
      this.bank.set(key, had);
      return had;
    }
    const d = make(),
      b = new AudioBuffer({ length: d.length, sampleRate: RATE });
    b.copyToChannel(d, 0);
    this.bank.set(key, b);
    this.kept += d.length;
    for (const [k, old] of this.bank) {
      if (this.kept <= KEEP || k === key) break;
      this.bank.delete(k);
      this.kept -= old.length;
    }
    return b;
  }
  /** 波形を、操作の合間に 1 つずつ作っておく。まとめて作ると画面が止まるため */
  warm(jobs: readonly (() => void)[]): void {
    clearTimeout(this.timer);
    let i = 0;
    const next = (): void => {
      if (i >= jobs.length) return;
      jobs[i++]();
      this.timer = setTimeout(next, 8);
    };
    this.timer = setTimeout(next, 200);
  }

  /** 番号 id の音を鳴らす。at は AudioContext の時刻、pan は左右（−1〜1） */
  play(id: number, b: AudioBuffer, at: number, v: number, pan: number): void {
    const { ac, bus } = this;
    if (!ac || !bus) return;
    /* 曲の先の音を予約してあれば、それは残し、今の音だけを重ねる */
    const later = (this.live.get(id)?.at ?? 0) > Math.max(at, ac.currentTime);
    if (!later) this.damp(id, at, AGAIN);
    const src = ac.createBufferSource(),
      g = ac.createGain(),
      p = ac.createStereoPanner(),
      voice: Voice = { src, g, at: Math.max(at, ac.currentTime) };
    src.buffer = b;
    g.gain.value = v;
    p.pan.value = pan;
    src.connect(g).connect(p).connect(bus);
    src.start(voice.at);
    src.onended = () => {
      p.disconnect();
      this.voices.delete(voice);
      if (this.live.get(id) === voice) this.live.delete(id);
    };
    this.voices.add(voice);
    if (!later) this.live.set(id, voice);
    this.idle.keep();
  }
  /** 番号 id の音を、時刻 at から消す。tau は消える速さ [s] */
  damp(id: number, at: number, tau: number): void {
    const v = this.live.get(id);
    if (!v || !this.ac) return;
    const t = Math.max(at, this.ac.currentTime);
    v.g.gain.setTargetAtTime(0, t, tau);
    v.src.stop(t + tau * 9);
    this.live.delete(id);
  }
  /** まだ鳴り始めていない音を取り消す。all なら、鳴っている音も消す */
  cut(all = false): void {
    const t = this.now;
    for (const v of this.voices) {
      if (v.at <= t && !all) continue;
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setTargetAtTime(0, t, AGAIN);
      v.src.stop(t + AGAIN * 9);
    }
  }
}
