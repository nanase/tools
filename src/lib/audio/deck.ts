/**
 * 聴き比べの再生: 選んだ音を同じ時刻から繰り返して鳴らす。音を替えるときは位置を保ったまま 12 ms で入れ替えるので、
 * 値をドラッグしている間も音が途切れない。1 つの音は 1 本の列か、チャンネルごとの列の配列。
 * wavelet-denoise の deck.ts は、全部の列を同時に鳴らして音量だけを切り替える別のもの
 */

import { dbToAmp } from '@lib/num/db';
import { mod } from '@lib/num/mod';
import { makeContext } from './context';

export type Track = Float32Array | readonly Float32Array[];
const first = (t: Track | undefined): Float32Array | null =>
  !t ? null : t instanceof Float32Array ? t : (t[0] ?? null);

/** 鳴らし始めるまでの余裕と、入れ替えの時間 [s] */
const LEAD = 0.012,
  FADE = 0.012;

export class Deck {
  private a: AudioContext | null = null;
  private master: GainNode | null = null;
  private src: AudioBufferSourceNode | null = null;
  private g: GainNode | null = null;
  private tracks: Track[] = [];
  private fs = 48000;
  private t0 = 0;
  private off = 0;
  private vol = 0.1;
  sel = 3;
  playing = false;
  /** pause を呼んだ回数。再生を予約している側（play-on-pick.ts）が、予約の後に止められたかを見る */
  pauses = 0;
  /** 鳴らし始めを待っている回の ID。待っていないときと、取り消したときは null */
  private pending: object | null = null;
  onState: () => void = () => {};
  /** 鳴らしてはいけない間は真を返す。録音のあるページが、録音中とマイクの準備中を入れる */
  blocked: () => boolean = () => false;

  ctx(): AudioContext | null {
    this.a ??= makeContext();
    return this.a;
  }
  /** 1 周の長さ [s] */
  get dur(): number {
    const t = first(this.tracks[0]);
    return t ? t.length / this.fs : 0;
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
    return mod(a.currentTime - this.t0, d);
  }
  /** 今鳴らす列 */
  get cur(): Float32Array | null {
    return first(this.tracks[this.sel]);
  }
  /** 鳴らす音を入れ替える。空にしたら、前の音を止めて再生を終える */
  set(tracks: Track[], fs: number): void {
    if (!tracks.length) this.pause();
    const p = this.pos();
    this.tracks = tracks;
    this.fs = fs;
    this.off = Math.min(p, this.dur);
    if (this.playing) this.voice();
    this.onState();
  }
  volume(db: number): void {
    this.vol = dbToAmp(db);
    if (this.a && this.master) this.master.gain.setTargetAtTime(this.vol, this.a.currentTime, 0.01);
  }
  /** 今の列の音を鳴らし始め、前の音と入れ替える */
  private voice(): void {
    const a = this.a,
      x = this.tracks[this.sel],
      ch = x instanceof Float32Array ? [x] : x;
    if (!a || !ch?.length || !this.master) return;
    const b = a.createBuffer(ch.length, ch[0].length, this.fs);
    ch.forEach((c, i) => {
      b.copyToChannel(c as Float32Array<ArrayBuffer>, i);
    });
    const s = a.createBufferSource(),
      g = a.createGain(),
      t = a.currentTime + LEAD;
    s.buffer = b;
    s.loop = true;
    s.connect(g).connect(this.master);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + FADE);
    s.start(t, mod(t - this.t0, this.dur));
    this.fadeOut(t);
    this.src = s;
    this.g = g;
  }
  private fadeOut(t: number): void {
    if (!this.src || !this.g) return;
    this.g.gain.setValueAtTime(1, t);
    this.g.gain.linearRampToValueAtTime(0, t + FADE);
    this.src.stop(t + FADE * 2);
    this.src = null;
    this.g = null;
  }
  async play(): Promise<void> {
    const a = this.ctx();
    if (!a || !this.tracks.length || this.blocked()) return;
    if (!this.master) {
      this.master = a.createGain();
      this.master.gain.value = this.vol;
      this.master.connect(a.destination);
    }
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
    this.t0 = a.currentTime - this.off;
    this.playing = true;
    this.voice();
    this.onState();
  }
  /** 止める。鳴らし始めを待っていれば取り消す */
  pause(): void {
    this.pauses++;
    const waiting = this.starting;
    this.pending = null;
    if (this.playing) {
      this.off = this.pos();
      this.playing = false;
      if (this.a) this.fadeOut(this.a.currentTime);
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
      this.t0 = this.a.currentTime - this.off;
      this.voice();
    }
    this.onState();
  }
  select(i: number): void {
    this.sel = i;
    if (this.playing) this.voice();
    this.onState();
  }
  /** 画面が隠れたとき（スマートフォン）: 止めて AudioContext も休ませる */
  suspend(): void {
    this.pause();
    void this.a?.suspend().catch(() => {});
  }
}
