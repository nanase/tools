/**
 * 聴き比べの再生: どの音も同じ時刻から繰り返して鳴らし、音量だけを切り替える。
 * 切り替えても位置は変わらず、10 ms ほどで音量を入れ替える
 */
import { audioCtor } from '@lib/audio/context';
import { dbToAmp } from '@lib/num/db';

const AC = audioCtor();

/** 鳴らし始めるまでの余裕 [s] */
const LEAD = 0.03;
/** 聴いている音に掛ける倍率。ほかのページと同じ聞こえの大きさ（−26 LUFS）に合わせる */
const OUT = dbToAmp(-4);

export class Deck {
  private a: AudioContext | null = null;
  private srcs: AudioBufferSourceNode[] = [];
  private gains: GainNode[] = [];
  private bufs: Float32Array[] = [];
  private fs = 48000;
  private t0 = 0;
  private off = 0;
  /** 聴いている音の番号 */
  sel = 0;
  playing = false;
  /** pause を呼んだ回数。再生を予約している側（lib/audio/play-on-pick.ts）が、予約の後に止められたかを見る */
  pauses = 0;
  /** 鳴らし始めを待っている回の識別子。待っていないときと、取り消したときは null */
  private pending: object | null = null;
  onState: () => void = () => {};
  /** 鳴らしてはいけない間は真を返す。録音のあるページが、録音中とマイクの準備中を入れる */
  blocked: () => boolean = () => false;

  ctx(): AudioContext | null {
    if (!this.a && AC) this.a = new AC();
    return this.a;
  }
  /** 1 周の長さ [s] */
  get dur(): number {
    return this.bufs.length ? this.bufs[0].length / this.fs : 0;
  }
  /** 鳴らし始めを待っている（play を呼んでから、鳴り始めるまで）。画面は再生中と同じにする */
  get starting(): boolean {
    return this.pending !== null;
  }
  /** 今の位置 [s] */
  pos(): number {
    const a = this.a,
      d = this.dur;
    if (!this.playing || !a || !d) return this.off;
    return (((a.currentTime - this.t0) % d) + d) % d;
  }
  /** 鳴らす音を入れ替える（鳴っていれば同じ位置から続ける。空にしたら再生を終える） */
  set(bufs: Float32Array[], fs: number): void {
    if (!bufs.length) this.pause();
    const was = this.playing,
      p = this.pos();
    this.halt();
    this.bufs = bufs;
    this.fs = fs;
    this.off = Math.min(p, this.dur);
    /* 空の間は選んだ番号を残し、音が戻ったら同じ音を聴けるようにする */
    if (bufs.length && this.sel >= bufs.length) this.sel = 0;
    if (was && bufs.length) void this.play(this.off);
    else this.onState();
  }
  async play(from = this.off): Promise<void> {
    const a = this.ctx();
    if (!a || !this.bufs.length || this.blocked()) return;
    const turn = {};
    this.pending = turn;
    this.onState();
    try {
      await a.resume();
    } catch {
      /* 鳴らし始められない環境 */
    }
    /* 待つ間に止められた（空になったときを含む）か、後の呼び出しに代わった */
    if (this.pending !== turn) return;
    this.pending = null;
    this.halt();
    const at = a.currentTime + LEAD;
    this.t0 = at - from;
    this.srcs = this.bufs.map((x, i) => {
      const b = a.createBuffer(1, x.length, this.fs);
      b.copyToChannel(x as Float32Array<ArrayBuffer>, 0);
      const s = a.createBufferSource(),
        g = a.createGain();
      s.buffer = b;
      s.loop = true;
      g.gain.value = i === this.sel ? OUT : 0;
      s.connect(g).connect(a.destination);
      s.start(at, Math.min(from, b.duration));
      this.gains[i] = g;
      return s;
    });
    this.playing = true;
    this.onState();
  }
  private halt(): void {
    for (const s of this.srcs) {
      try {
        s.stop();
      } catch {
        /* 止まっている */
      }
      s.disconnect();
    }
    this.srcs = [];
    this.gains = [];
    this.playing = false;
  }
  /** 止める。鳴らし始めを待っていれば取り消す */
  pause(): void {
    this.pauses++;
    const waiting = this.starting;
    this.pending = null;
    if (this.playing) {
      this.off = this.pos();
      this.halt();
    } else if (!waiting) return;
    this.onState();
  }
  toggle(): void {
    if (this.playing || this.starting) this.pause();
    else void this.play();
  }
  seek(t: number): void {
    this.off = Math.max(0, Math.min(this.dur, t));
    if (this.playing && this.a) {
      /* 鳴らし直すのを待つ間に止めても、移した位置で止まる */
      this.t0 = this.a.currentTime - this.off;
      void this.play(this.off);
    } else this.onState();
  }
  select(i: number): void {
    this.sel = i;
    const a = this.a;
    if (a && this.playing)
      this.gains.forEach((g, j) => {
        g.gain.setTargetAtTime(j === i ? OUT : 0, a.currentTime, 0.003);
      });
    this.onState();
  }
  /** 画面が隠れたとき（スマートフォン）: 止めて AudioContext も休ませる */
  suspend(): void {
    this.pause();
    void this.a?.suspend().catch(() => {});
  }
}
