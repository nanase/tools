/** 文や 1 拍の声を鳴らす。Worker が作った音を、作る速さに合わせて途中から順につなぐ */
import type { VoiceAudio } from './audio';
import type { Mora } from './kana';
import { Plan, type Voicing } from './plan';
import type { Ask, Part } from './say.worker';
import { Speaker } from './speaker';

/** 文の声の大きさ */
const GAIN = 0.17,
  FS = 48000;
export class Sayer {
  plan: Plan | null = null;
  private id = 0;
  /** 音を作る依頼の番号 */
  private job = 0;
  private ask: Ask | null = null;
  /** Worker を使えない */
  private alone = false;
  private w: Worker | null = null;
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private list: AudioBufferSourceNode[] = [];
  private t0 = -1;
  private y = new Float32Array(0);
  private have = 0;
  private sent = 0;
  private began = 0;
  private key = '';
  /** 作っている拍の並び */
  private src: readonly Mora[] | null = null;
  /** 音が to 番のサンプルまでできたとき */
  onData: ((y: Float32Array, to: number, fs: number) => void) | null = null;
  /** 終わりまで鳴ったとき（途中で止めたときは呼ばない） */
  onEnd: (() => void) | null = null;
  constructor(private readonly audio: VoiceAudio) {}
  /** いまの音が、この並びから作ったものか */
  of(list: readonly Mora[]): boolean {
    return this.src === list;
  }
  /** 鳴っている所 [秒]。鳴る前は −1 */
  get time(): number {
    if (this.t0 < 0 || !this.ac) return -1;
    return Math.max(0, this.ac.currentTime - this.t0 - (this.ac.outputLatency || 0));
  }
  /** 音を作っておく（鳴らさない）。前と同じ内容なら、作った音を使い回す */
  make(moras: readonly Mora[], o: Voicing): void {
    this.src = moras;
    const key = JSON.stringify([moras, o]);
    if (key === this.key) {
      if (this.have) this.onData?.(this.y, this.have, FS);
      return;
    }
    this.key = key;
    this.have = 0;
    this.y = new Float32Array(0);
    this.began = performance.now();
    const ask: Ask = { id: ++this.job, list: moras, o, fs: FS };
    this.ask = ask;
    if (this.alone) {
      this.here(ask);
      return;
    }
    try {
      this.w ??= this.spawn();
      this.w.postMessage(ask);
    } catch {
      this.here(ask);
    }
  }
  /** 鳴らす。できた所までで足りれば、作りながら鳴らす。gain は大きさの倍率 */
  async play(moras: readonly Mora[], o: Voicing, gain = 1): Promise<boolean> {
    this.stop();
    const id = ++this.id;
    this.plan = new Plan(moras, o);
    this.make(moras, o);
    const ac = await this.audio.open();
    if (id !== this.id) return true;
    if (!ac || !this.audio.bus) {
      this.stop();
      return false;
    }
    this.ac = ac;
    this.out = ac.createGain();
    this.out.gain.value = GAIN * gain * (o.whisper ? 1.9 : 1);
    this.out.connect(this.audio.bus);
    this.sent = 0;
    this.feed();
    return true;
  }
  private spawn(): Worker {
    const w = new Worker(new URL('./say.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Part>) => this.take(e.data);
    w.onerror = () => {
      this.alone = true;
      if (this.ask) this.here(this.ask);
    };
    return w;
  }
  /** Worker を使えないとき */
  private here(a: Ask): void {
    const s = new Speaker(new Plan(a.list, a.o), a.fs),
      go = (): void => {
        if (a.id !== this.job) return;
        const from = s.done;
        this.take({ id: a.id, from, y: s.run(2400).slice(), total: s.length });
        if (s.done < s.length) setTimeout(go);
      };
    go();
  }
  private take(p: Part): void {
    if (p.id !== this.job) return;
    if (this.y.length !== p.total) this.y = new Float32Array(p.total);
    this.y.set(p.y, p.from);
    this.have = p.from + p.y.length;
    this.onData?.(this.y, this.have, FS);
    this.feed();
  }
  /** 途中で足りなくならない分がたまったら鳴らし始め、続きをつなぐ */
  private feed(): void {
    const { ac, out, y, have } = this,
      fs = FS;
    if (!ac || !out || !have) return;
    if (this.t0 < 0) {
      const rate = ((have / fs) * 1000) / Math.max(1, performance.now() - this.began);
      if (have < y.length && (have < fs * 0.2 || have < y.length * (1 - rate * 0.6))) return;
      this.t0 = ac.currentTime + 0.03;
    }
    if (this.sent >= have) return;
    const b = ac.createBuffer(1, have - this.sent, fs),
      s = ac.createBufferSource();
    b.copyToChannel(y.subarray(this.sent, have) as Float32Array<ArrayBuffer>, 0);
    s.buffer = b;
    s.connect(out);
    const late = ac.currentTime + 0.005 - (this.t0 + this.sent / fs);
    if (late > 0) this.t0 += late;
    s.start(this.t0 + this.sent / fs);
    this.list.push(s);
    this.sent = have;
    if (have === y.length) {
      const { id } = this;
      s.onended = () => {
        if (id !== this.id) return;
        this.stop();
        this.onEnd?.();
      };
    }
  }
  stop(): void {
    this.id++;
    const { ac, out, list } = this;
    if (ac && out) {
      out.gain.setTargetAtTime(0, ac.currentTime, 0.006);
      for (const s of list) {
        s.onended = null;
        try {
          s.stop(ac.currentTime + 0.05);
        } catch {}
      }
      setTimeout(() => out.disconnect(), 120);
    }
    this.out = null;
    this.list = [];
    this.t0 = -1;
    this.plan = null;
    this.audio.done();
  }
}
