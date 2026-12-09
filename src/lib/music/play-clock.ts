/**
 * 楽器のページ（ピアノ・オルガン・ギター・FM 音源の 2 ページ）の曲の演奏の予約。
 * 拍と AudioContext の時刻の対応を持ち、タイマ（40 ms ごと）で呼ぶ tick で、先の時間までの出来事を予約する。
 * 拍は τ（テンポの変化を織り込み、標準のテンポの拍の長さに直した時間。lib/music/tempo.ts）を通して時刻にする。
 * 演奏中にテンポを変えたら、その時点の拍を基準に付け直す
 */
import { perfNow } from '../num/clock';
import { lookahead } from './auto-pause';

export interface PlayClockOptions<E> {
  /** 予約する出来事（拍の順） */
  ev: E[];
  /** 最初に予約する出来事の番号（既定は 0） */
  i?: number;
  /** 拍 → τ */
  tauOf: (b: number) => number;
  /** 弾き始める τ */
  tau0: number;
  /** 今の AudioContext の時刻 [s] */
  now: number;
  /** 鳴り始めるまでの待ち [s] */
  lead: number;
  /** 先に予約する時間 [s]（画面が見えている間の値） */
  ahead: number;
  /** 1 拍の秒数（τ の 1 の長さ） */
  spb: number;
  /** 出来事の時刻を、拍の時刻からずらす量 [s]（人の弾く揺らぎ。既定はずらさない） */
  jit?: (e: E) => number;
  /** ずらした時刻で、予約する時と消音で巻き戻す範囲も決めるか（既定は拍の時刻で決める） */
  jitDue?: boolean;
}

export class PlayClock<E extends { b: number }> {
  readonly ev: E[];
  /** 次に予約する出来事の番号 */
  i: number;
  /** 拍と AudioContext の時刻の対応: 時刻 at0 [s] に τ0 を鳴らす */
  at0: number;
  tau0: number;
  spb: number;
  /** 予約を済ませた先の AudioContext の時刻 */
  until: number;
  private readonly tauOf: (b: number) => number;
  private readonly ahead: number;
  private readonly jit: ((e: E) => number) | undefined;
  private readonly jitDue: boolean;

  constructor(o: PlayClockOptions<E>) {
    this.ev = o.ev;
    this.i = o.i ?? 0;
    this.tauOf = o.tauOf;
    this.at0 = o.now + o.lead;
    this.tau0 = o.tau0;
    this.spb = o.spb;
    this.until = o.now + o.ahead;
    this.ahead = o.ahead;
    this.jit = o.jit;
    this.jitDue = o.jitDue ?? false;
  }

  /** 拍 b の AudioContext の時刻 */
  at(b: number): number {
    return this.at0 + (this.tauOf(b) - this.tau0) * this.spb;
  }

  /** AudioContext の時刻 an での τ（鳴り始める前は、弾き始める τ） */
  tau(an: number): number {
    return this.tau0 + Math.max(0, an - this.at0) / this.spb;
  }

  /** 出来事をすべて予約したか */
  get done(): boolean {
    return this.i >= this.ev.length;
  }

  /** 出来事 e を鳴らす時刻（揺らぎを足す。過ぎているかは見ない） */
  private when(e: E): number {
    const j = this.jit;
    return j ? this.at(e.b) + j(e) : this.at(e.b);
  }

  /** 予約する時と巻き戻す範囲を決める時刻 */
  private due(e: E): number {
    return this.jitDue ? this.when(e) : this.at(e.b);
  }

  /**
   * 今の時刻 an から先に予約する時間までの出来事を、fire に渡す。spb は今のテンポの 1 拍の秒数。
   * fire の at は鳴らす時刻（過ぎていれば今）、toPerf は AudioContext の時刻を表示の時計の秒へ直す
   */
  tick(an: number, spb: number, fire: (e: E, at: number, toPerf: (a: number) => number) => void): void {
    /* 画面が隠れている間は、タイマが間引かれるぶん先まで予約する */
    const ahead = lookahead(this.ahead);
    /* タイマが止まっていた間（スリープ、重い処理）に過ぎた分は、後ろへずらして続きから弾く（遅れた音をまとめて鳴らさない） */
    if (an > this.until) this.at0 += an - this.until;
    this.until = Math.max(this.until, an + ahead);
    /* テンポが変わったら、今の拍を基準に付け直す */
    if (spb !== this.spb) {
      this.tau0 += Math.max(0, an - this.at0) / this.spb;
      this.at0 = Math.max(an, this.at0);
      this.spb = spb;
    }
    const toPerf = (a: number) => perfNow() / 1000 + (a - an);
    while (this.i < this.ev.length && this.due(this.ev[this.i]) < an + ahead) {
      const e = this.ev[this.i++];
      fire(e, Math.max(an, this.when(e)), toPerf);
    }
  }

  /**
   * 消音: 時刻 an より後に予約した出来事を、次の tick で予約し直す。undo には巻き戻す出来事を後ろから順に渡す
   */
  rewind(an: number, undo?: (e: E) => void): void {
    while (this.i > 0 && this.due(this.ev[this.i - 1]) >= an) {
      const e = this.ev[--this.i];
      undo?.(e);
    }
    this.until = an;
  }
}
