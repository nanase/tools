/**
 * リズムマシンの演奏の時刻（DOM に触れない）。打点は AudioContext の時刻で少し先まで予約する（先読み）。
 * 画面のタイマは 24 ms ごとに schedule を呼び、先読みの範囲に入った刻みを予約する。
 * 予約した刻みはまだ鳴っていなければ取り消せるので、打点・並び・フィル・テンポを変えたら、まだ鳴っていない刻みから予約し直す。
 * 時計（now）・音（voice）・曲（song）はページが渡す。試験では偽の時計と音を渡す
 */
import { first, type Hit, hitsAt, next, type Pos, type Song, stepSec } from './song';

/** 予約した音。cancel でまだ鳴っていない音を取り消す。hat は開いたハイハットの音（次の閉じたハイハットで止める） */
export interface Note {
  hat: unknown;
  cancel(): void;
}

export interface Voice {
  /** 時刻 t に打点を鳴らす。prior は前に鳴らした開いたハイハット */
  emit(hits: readonly Hit[], t: number, prior: unknown): Note;
}

export interface SequencerHooks {
  song(): Song;
  /** AudioContext の時刻 [s] */
  now(): number;
  voice(): Voice;
  /** 先に予約する時間 [s]（画面が隠れている間は長くする） */
  ahead(): number;
}

/** 予約した刻み */
interface Booked {
  pos: Pos;
  t: number;
  dt: number;
  /** この刻みの前に鳴っていた開いたハイハット */
  before: unknown;
  note: Note;
}

/** 弾き始めるまでの余裕 [s] */
const LEAD = 0.022;
/** これより遅れた刻みは鳴らさずに飛ばす [s]（タイマが遅れたとき） */
const LATE = 0.025;

export class Sequencer {
  /** 今の位置（演奏中は鳴っている刻み、止まっていれば次に弾く刻み） */
  pos: Pos = first();
  playing = false;
  /** 止めたときの刻みの中の進み（0〜1） */
  pausedPart = 0;
  /** 今の位置の刻みを鳴らしたか（一時停止のあとの再開で、同じ刻みを 2 度予約しない） */
  sounded = false;
  /** 弾き始めた小節（演奏の通算）。小節の番号で移ると、移った小節になる。その前の小節のフィルは聞いていないので、クラッシュを鳴らさない */
  from = 0;
  /** 鳴っている刻み */
  private active: Pick<Booked, 'pos' | 't' | 'dt'> | null = null;
  /** 次に予約する刻みと時刻 */
  private cursor: Pos = first();
  private at = 0;
  /** 最後に予約した開いたハイハット */
  private tail: unknown = null;
  private queue: Booked[] = [];

  constructor(private readonly h: SequencerHooks) {}

  private get s(): Song {
    return this.h.song();
  }

  /** 弾き始めているか（曲の先頭で止まっていれば false） */
  get started(): boolean {
    return this.playing || this.pos.bar > 0 || this.pos.i > 0 || this.pausedPart > 0;
  }

  /** 鳴っている刻みの中の進み（0〜1）。止まっていれば止めた所 */
  progress(): number {
    if (!this.playing || !this.active) return this.pausedPart;
    return Math.min(1, Math.max(0, (this.h.now() - this.active.t) / this.active.dt));
  }

  /** 時刻が来た刻みを鳴った刻みにする */
  advance(): void {
    const now = this.h.now(),
      s = this.s;
    while (this.queue.length && this.queue[0].t <= now) {
      const b = this.queue.shift() as Booked;
      this.active = b;
      this.pos = b.pos;
      this.sounded = true;
      /* 直前の小節の分は、先頭のクラッシュを決めるために残す */
      if (s.cues.some((a) => a < this.pos.abs - 1)) s.cues = s.cues.filter((a) => a >= this.pos.abs - 1);
    }
  }

  /** 先読みの範囲の刻みを予約する */
  schedule(): void {
    if (!this.playing) return;
    this.advance();
    const now = this.h.now(),
      s = this.s,
      voice = this.h.voice();
    while (this.at < now + this.h.ahead()) {
      const dt = stepSec(s);
      if (this.at < now - LATE) {
        this.pos = this.cursor;
        this.sounded = true;
        this.cursor = next(s, this.cursor);
        this.at += dt;
        continue;
      }
      const note = voice.emit(hitsAt(s, this.cursor, this.from), this.at, this.tail);
      this.queue.push({ pos: this.cursor, t: this.at, dt, before: this.tail, note });
      this.tail = note.hat;
      this.cursor = next(s, this.cursor);
      this.at += dt;
    }
  }

  private cancelAhead(): void {
    for (let i = this.queue.length - 1; i >= 0; i--) this.queue[i].note.cancel();
    this.queue.length = 0;
  }

  /** 弾き始める。止めた刻みをもう鳴らしていれば、次の刻みから予約する */
  start(): void {
    this.playing = true;
    this.cursor = this.pos;
    this.tail = null;
    this.active = null;
    this.at = this.h.now() + LEAD;
    if (this.sounded) {
      const dt = stepSec(this.s);
      this.active = { pos: this.pos, t: this.at - this.pausedPart * dt, dt };
      this.cursor = next(this.s, this.pos);
      this.at = this.active.t + dt;
    }
    this.schedule();
  }

  /** 止める（一時停止）。位置と刻みの中の進みを残す */
  stop(): void {
    if (!this.playing) return;
    this.advance();
    this.pausedPart = this.progress();
    this.playing = false;
    this.cancelAhead();
  }

  /** 小節 bar の先頭へ移る。押して入れたフィルは消す。演奏中ならそこから弾き直す */
  seek(bar: number): void {
    const resume = this.playing;
    this.stop();
    this.pausedPart = 0;
    this.s.cues = [];
    this.sounded = false;
    this.pos = first(bar);
    this.from = bar;
    if (resume) this.start();
  }

  /** 曲を替えた（プリセット）。曲の先頭に戻す（演奏中なら止めてから呼ぶ） */
  reset(): void {
    this.pos = first();
    this.pausedPart = 0;
    this.sounded = false;
    this.from = 0;
    this.active = null;
  }

  /** 打点・並び・フィルを変えた。まだ鳴っていない刻みを、同じ時刻から予約し直す */
  rebook(): void {
    const s = this.s;
    if (!this.playing) {
      if (this.pos.bar >= s.song.length) this.reset();
      return;
    }
    this.advance();
    const lead = this.queue[0];
    if (lead) {
      this.cursor = lead.pos;
      this.at = lead.t;
      this.tail = lead.before;
      this.cancelAhead();
    }
    if (this.cursor.bar >= s.song.length) this.cursor = { ...this.cursor, bar: 0 };
    this.schedule();
  }

  /**
   * 並びを変えたあとに位置を合わせる。order は新しい並びの各位置にあった元の位置（差し込んだ所は -1）。
   * まだ何も鳴らしていなければ位置の番号を保つ（曲の先頭に差し込んだ小節から弾く）。
   * 鳴らしたあとは今の小節のブロックを追い、予約した先の小節は新しい並びの次の位置にする
   */
  reorder(order: readonly number[]): void {
    const len = this.s.song.length;
    if (!this.sounded) {
      this.pos = { ...this.pos, bar: Math.min(this.pos.bar, len - 1) };
      return;
    }
    const cur = this.pos.bar;
    let nc = order.indexOf(cur);
    if (nc < 0) nc = (order.filter((x) => x >= 0 && x < cur).length - 1 + len) % len;
    const base = this.pos.abs,
      map = (p: Pos): Pos => ({ ...p, bar: (((nc + p.abs - base) % len) + len) % len });
    this.pos = map(this.pos);
    if (this.active) this.active = { ...this.active, pos: map(this.active.pos) };
    this.cursor = map(this.cursor);
    for (const b of this.queue) b.pos = map(b.pos);
  }

  /** 次の小節にフィルを入れているか */
  get cued(): boolean {
    return this.s.cues.includes(this.pos.abs + 1);
  }

  /** 次の小節にフィルを入れる・入れたのを取り消す */
  cue(): void {
    if (this.playing) this.advance();
    const s = this.s,
      a = this.pos.abs + 1;
    s.cues = s.cues.includes(a) ? s.cues.filter((x) => x !== a) : [...s.cues, a];
    this.rebook();
  }

  /** テンポを変える。鳴っている刻みの残りを新しいテンポで数え直し、次の刻みから新しい間隔で予約する */
  tempo(bpm: number): void {
    const s = this.s,
      old = s.bpm;
    s.bpm = bpm;
    if (this.playing && bpm !== old) this.advance();
    if (!this.playing || bpm === old || !this.active) {
      this.rebook();
      return;
    }
    const now = this.h.now(),
      dt = stepSec(s),
      f = Math.min(1, Math.max(0, (now - this.active.t) / this.active.dt));
    this.active = { ...this.active, t: now - f * dt, dt };
    const lead = this.queue[0];
    if (lead) {
      this.cursor = lead.pos;
      this.tail = lead.before;
      this.cancelAhead();
    }
    this.at = this.active.t + dt;
    this.schedule();
  }
}
