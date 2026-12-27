/** 曲の演奏。音を少し先まで予約し、叩く時刻を知らせる */
import { lookahead } from '@lib/music/auto-pause';
import type { Note, Song } from './songs';

/** 先に予約する時間 [s] と、予約を見直す間隔 [ms] */
const AHEAD = 0.24,
  EVERY = 50;
/** 弾き始める前の間 [s]。ばちが最初の板へ届く時間 */
const LEAD = 0.3;
export interface PlayerHooks {
  /** 音の時計 [s] */
  now: () => number;
  /** 音 n を時刻 at に叩く。long は音符の長さ [s] */
  strike: (n: Note, at: number, long: number) => void;
  /** 曲の終わりまで弾いた */
  ended: () => void;
}
export class Player {
  private song: Song | null = null;
  private next = 0;
  /** 拍 0 に当たる時刻と、1 拍の長さ [s] */
  private zero = 0;
  private beat = 1;
  /** 弾き始めた拍。間を置いて始めるので、それまでは時計がこれより前を指す */
  private from = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  constructor(private readonly on: PlayerHooks) {}
  get active(): boolean {
    return this.song !== null;
  }
  /** 今の拍 */
  get pos(): number {
    const { song } = this;
    return song ? Math.min(song.line.end, Math.max(this.from, (this.on.now() - this.zero) / this.beat)) : 0;
  }
  /** 拍 from から弾く。tempo は標準の速さに対する割合 */
  start(song: Song, from: number, tempo: number): void {
    this.stop();
    const b = from < song.line.end - 1e-6 ? from : 0;
    this.song = song;
    this.beat = 60 / (song.bpm * tempo);
    this.zero = this.on.now() + LEAD - b * this.beat;
    this.seek(b);
    this.timer = setInterval(() => this.pump(), EVERY);
    this.pump();
  }
  /** 今の位置のまま速さを替える。予約した音は、呼ぶ側で先に取り消す */
  retime(tempo: number): void {
    const { song, pos } = this;
    if (!song) return;
    this.beat = 60 / (song.bpm * tempo);
    this.zero = this.on.now() - pos * this.beat;
    this.seek(pos);
    this.pump();
  }
  /** 次に叩く音を、拍 b から後の最初の音にする */
  private seek(b: number): void {
    const { notes } = this.song ?? { notes: [] },
      i = notes.findIndex((n) => n.t >= b - 1e-6);
    this.from = b;
    this.next = i < 0 ? notes.length : i;
  }
  stop(): void {
    clearInterval(this.timer);
    this.song = null;
  }
  /** 今から少し先までの音を予約する */
  pump(): void {
    const { song, zero, beat, on } = this;
    if (!song) return;
    const now = on.now(),
      until = now + lookahead(AHEAD);
    while (this.next < song.notes.length) {
      const n = song.notes[this.next],
        /* 前打音は曲の先頭より前に出ることがある */
        at = Math.max(now, zero + n.t * beat);
      if (at >= until) break;
      this.next++;
      on.strike(n, at, n.d * beat);
    }
    if (now > zero + song.line.end * beat) {
      this.stop();
      on.ended();
    }
  }
  /** 今から beats 拍のうちに叩く音の番号 */
  soon(beats: number): number[] {
    const { song } = this;
    if (!song) return [];
    const p = this.pos;
    return song.notes.filter((n) => n.t >= p && n.t < p + beats).map((n) => n.n);
  }
}
