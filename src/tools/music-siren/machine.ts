/** 機械の状態: 回転・ふた・曲の進み。図と音の両方がここを読む */
import { clamp } from '@lib/num/clamp';
import { type Kind, pitch, type Setup } from './core';
import { SONGS, type Song } from './songs';
import { HOLES, RPS, setup, TONES } from './spec';

/** 先に音へ送っておく時間 [s] */
export const AHEAD = 0.25;
/** 同じ音が続くときに切れ目が出るよう、早く閉じる時間 [s] */
const GAP = 0.07;
/** 手回しを 1 回分、自動で回す長さ [s] */
const TURN = 4.2;
/** 霧笛を鳴らす長さと間隔 [s] */
const BLAST = 3,
  EVERY = 12;
/** 手回しの筒がこれより遅ければ、止まっているとみなす [回/秒] */
const STILL = 0.3;

/** 音を出す側。時刻は AudioContext の時計 [s] */
export interface Voicer {
  readonly now: number;
  /** 耳に届いている音の時刻 */
  readonly heard: number;
  set(s: Setup): void;
  rps(v: number): void;
  open(i: number, v: number, at: number): void;
  /** 手で押している音のふた。曲の開け閉めとは別に持つ */
  hold(i: number, on: boolean): void;
  /** open で送った分をすべて取り消して閉じる */
  clear(): void;
}
/** 変えた値の保存の形 */
export interface Saved {
  holes: readonly number[];
  one: Record<string, number>;
  rate: Record<string, number>;
}

export class Machine {
  kind: Kind = 'music';
  song: Song = SONGS[0];
  /** 音ごとの穴の数。1 つだけ鳴らす機械は one */
  readonly holes = TONES.map((t) => t.n);
  readonly one = { ...HOLES };
  /** 機械ごとに決めた回転数 [回/秒] */
  readonly rate: Record<Kind, number> = { ...RPS };
  /** 今の回転数 [回/秒] */
  rps = RPS.music;
  /** ふたの開き 0〜1 */
  readonly open: number[] = TONES.map(() => 0);
  private readonly want: number[] = TONES.map(() => 0);
  private readonly held = new Set<number>();
  /** 選んでいる音。穴の数を変える相手 */
  pick = 2;
  /** 断面に映す音。曲を追う間は pick と違う */
  view = 2;
  playing = false;
  /** 先に音へ送る時間 [s]。画面が隠れて間引かれる間は長くする */
  ahead = AHEAD;
  /** 曲の位置 [拍] */
  beat = 0;
  /** 手でハンドルを回している */
  crank = false;
  /** 曲の先頭の時刻と、送り終えた拍 */
  private t0 = 0;
  private sent = 0;
  /** 鳴らし始めてからの時間 [s] */
  private run = 0;
  /** 1 つだけ鳴らす機械で、最後に送ったふたの開き */
  private last = 0;
  constructor(private readonly snd: Voicer) {
    this.send();
  }

  get fog(): boolean {
    return this.kind === 'rotor' || this.kind === 'piston';
  }
  /** 鳴っているか、触られて動いている */
  get busy(): boolean {
    return this.playing || this.crank || this.held.size > 0 || (this.kind === 'hand' && this.rps > STILL);
  }
  n(i = this.view): number {
    return this.kind === 'music' ? this.holes[i] : this.one[this.kind];
  }
  ratio(i = this.view): number {
    return this.kind === 'music' ? TONES[i].r : 1;
  }
  hz(i = this.view): number {
    return pitch(this.n(i), this.rps * this.ratio(i));
  }
  setHoles(n: number): void {
    if (this.kind === 'music') this.holes[this.pick] = n;
    else this.one[this.kind] = n;
    this.send();
  }
  /** 標準と違う値だけを持つ。違いがなければ null */
  pack(): Saved | null {
    const same =
      this.holes.every((n, i) => n === TONES[i].n) &&
      Object.entries(HOLES).every(([k, n]) => this.one[k as keyof typeof HOLES] === n) &&
      Object.entries(RPS).every(([k, v]) => this.rate[k as Kind] === v);
    return same ? null : { holes: [...this.holes], one: { ...this.one }, rate: { ...this.rate } };
  }
  /** 保存した値に戻す。読み取れない値は標準のままにする */
  unpack(v: unknown): void {
    if (!v || typeof v !== 'object') return;
    const s = v as Partial<Saved>,
      ok = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && x >= lo && x <= hi;
    this.holes.forEach((_, i) => {
      const n = s.holes?.[i];
      if (ok(n, 1, 40)) this.holes[i] = Math.round(n);
    });
    for (const k of ['hand', 'rotor'] as const) {
      const n = s.one?.[k];
      if (ok(n, 1, 40)) this.one[k] = Math.round(n);
    }
    for (const k of Object.keys(RPS) as Kind[]) {
      const r = s.rate?.[k];
      if (ok(r, 1, k === 'piston' ? 500 : 85)) this.rate[k] = r;
    }
    if (this.kind !== 'hand') this.rps = this.rate[this.kind];
    this.send();
  }
  /** 音の設定を送り直す */
  private send(): void {
    const { kind } = this;
    this.snd.set(
      setup(
        kind,
        kind === 'music' ? TONES.map((t, i) => ({ n: this.holes[i], r: t.r })) : [{ n: this.one[kind], r: 1 }],
      ),
    );
    this.snd.rps(this.rps);
  }
  setKind(k: Kind): void {
    if (k === this.kind) return;
    for (const i of [...this.held]) this.press(i, false);
    this.stop();
    this.kind = k;
    this.crank = false;
    this.want.fill(0);
    this.open.fill(0);
    this.rps = k === 'hand' ? 0 : this.rate[k];
    this.send();
  }
  private get secPerBeat(): number {
    return 60 / this.song.bpm;
  }
  start(): void {
    this.playing = true;
    if (this.beat >= this.song.len) this.beat = 0;
    this.run = 0;
    this.t0 = this.snd.now + 0.15 - this.beat * this.secPerBeat;
    this.sent = this.beat - 1e-6;
    /* 音の途中から始めたら、残りを鳴らす */
    const sb = this.secPerBeat;
    for (const e of this.song.ev) {
      const end = this.t0 + (e.t + e.d) * sb - GAP,
        at = this.t0 + this.beat * sb;
      if (e.t >= this.sent || end <= at) continue;
      this.snd.open(e.i, 1, at);
      this.snd.open(e.i, 0, end);
    }
  }
  stop(): void {
    this.playing = false;
    this.snd.clear();
    this.last = 0;
    this.want.fill(0);
  }
  setSong(s: Song): void {
    this.stop();
    this.song = s;
    this.beat = 0;
  }
  seek(b: number): void {
    this.beat = clamp(b, 0, this.song.len);
    if (!this.playing) return;
    this.stop();
    this.start();
  }
  /** 1 つの音を押している間だけ鳴らす */
  press(i: number, on: boolean): void {
    if (on === this.held.has(i)) return;
    if (on) this.held.add(i);
    else this.held.delete(i);
    this.snd.hold(i, on);
  }
  tick(dt: number): void {
    if (this.kind === 'music') {
      this.music();
      this.spin(this.rate.music, 0.35, dt);
    } else this.single(dt);
    this.snd.rps(this.rps);
    const k = 1 - Math.exp(-dt / 0.03);
    for (let i = 0; i < this.open.length; i++) {
      const v = Math.max(this.want[i], this.held.has(i) ? 1 : 0);
      this.open[i] += (v - this.open[i]) * k;
    }
  }
  /** 回転数を to へ近づける。tau は追い付く速さ [s] */
  private spin(to: number, tau: number, dt: number): void {
    this.rps += (to - this.rps) * (1 - Math.exp(-dt / tau));
    if (Math.abs(to - this.rps) < 1e-3) this.rps = to;
  }
  /** 手回しサイレンと霧笛 */
  private single(dt: number): void {
    const { kind } = this,
      goal = this.rate[kind];
    this.run += dt;
    if (kind === 'hand') {
      const go = this.crank || (this.playing && this.run < TURN);
      this.spin(go ? goal : 0, go ? 0.75 : 1.5, dt);
      if (this.playing && this.run > TURN && this.rps < 2 * STILL) this.stop();
      this.want[0] = this.rps > STILL ? 1 : 0;
    } else {
      const s = this.run % EVERY,
        on = this.playing && s < BLAST,
        piston = kind === 'piston',
        /* ダイアフォンは空気を止めるとピストンが遅くなり、終わりに低い音が残る */
        tail = piston && this.playing && s >= BLAST && s < BLAST + 0.45;
      if (piston) this.spin(on ? goal : goal * 0.3, on ? 0.05 : 0.2, dt);
      else this.spin(goal, 0.35, dt);
      this.want[0] = on || tail ? 1 : 0;
    }
    if (this.want[0] !== this.last) {
      this.last = this.want[0];
      this.snd.open(0, this.last, 0);
    }
  }
  private music(): void {
    this.want.fill(0);
    if (!this.playing) return;
    const { song, snd, secPerBeat: sb } = this,
      upto = (snd.now + this.ahead - this.t0) / sb;
    for (const e of song.ev) {
      if (e.t < this.sent || e.t >= upto) continue;
      const at = this.t0 + e.t * sb;
      snd.open(e.i, 1, at);
      snd.open(e.i, 0, at + e.d * sb - GAP);
    }
    this.sent = Math.max(this.sent, upto);
    this.beat = Math.max(0, (snd.heard - this.t0) / sb);
    for (const e of song.ev) if (this.beat >= e.t && this.beat < e.t + e.d - GAP / sb) this.want[e.i] = 1;
    if (this.beat > song.len + 1.5) {
      this.stop();
      this.beat = 0;
    }
  }
}
