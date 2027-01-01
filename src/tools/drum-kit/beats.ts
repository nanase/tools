/** ビートの再生。先の分を予約しながら小節をつなぎ、頼まれた小節の終わりにフィルを入れる */
import { lookahead } from '@lib/music/auto-pause';
import { FILLS } from './patterns';
import { type Beat, barsOf, type Fill, fillOf, fits, type Stroke, type Timed } from './score';

/** 始めるまでの間・先に予約する時間・予約を足す間隔・ハイハットの表示を先に替える時間 [s] */
const LEAD = 0.35,
  AHEAD = 0.45,
  EVERY = 0.06,
  EARLY = 0.06;
/** 始めるときと、フィルの後のクラッシュの強さ */
const CRASH = { start: 0.6, back: 0.85 };
/** フィルのボタンの状態: 何もない・次のフィルを待っている・フィルを叩いている */
export type FillState = 'off' | 'wait' | 'on';

export interface BeatHooks {
  /** AudioContext の時刻 [s] */
  now: () => number;
  /** 時刻 at に鳴らす */
  strike: (s: Stroke, at: number) => void;
  /** ハイハットの開き具合が、時刻 at に替わる */
  open: (k: number, at: number) => void;
  /** フィルの状態が変わった */
  fill: (s: FillState) => void;
  /** フィルだけを叩き終えた */
  end: () => void;
}
interface Bar {
  /** 始まりの時刻 [s] */
  t0: number;
  list: Timed[];
  i: number;
  fill?: { from: number; to: number };
}
/** 1 拍目の右手をクラッシュに替え、バスドラムを重ねる */
function accent(list: readonly Timed[], v: number): Timed[] {
  const rest = list
      .filter(({ t, s }) => t > 0 || s.hand !== 1)
      .map((x): Timed => (x.t > 0 || x.s.foot || x.s.id === 'kick' ? x : { t: 0, s: { ...x.s, hand: 0 } })),
    kick = rest.some(({ t, s }) => t === 0 && s.id === 'kick');
  return [
    { t: 0, s: { id: 'crash', r: 0.93, v, hand: 1 } },
    ...(kick ? [] : [{ t: 0, s: { id: 'kick', r: 0.06, v } } as const]),
    ...rest,
  ];
}

export class BeatPlayer {
  private timer: ReturnType<typeof setInterval> | undefined;
  private beat: Beat | null = null;
  private bars: Timed[][] = [];
  private sec = 1;
  private bar: Bar | null = null;
  /** 今の小節が、始めてから何小節目か */
  private n = 0;
  /** 予約し終えた時刻 [s] */
  private until = 0;
  private hats: { at: number; open: number }[] = [];
  /** 最後に予約したハイハットの開き具合 */
  private hat = 0;
  /** 次の小節の 1 拍目でクラッシュを叩く強さ。叩かなければ 0 */
  private crash = 0;
  /** フィルを頼まれていて、まだ入れる小節を決めていない */
  private asked = false;
  /** 頼まれて入れる場所の決まったフィルと、叩いているフィルの時間 */
  private booked: { from: number; to: number; manual: boolean }[] = [];
  private last: Fill | null = null;
  private state: FillState = 'off';
  /** フィルだけを叩いているときの、叩き終わる時刻 [s] */
  private once = 0;
  playing = false;
  /** 自動でフィルを入れる間隔 [小節]。0 なら入れない */
  every = 0;

  constructor(
    private readonly hooks: BeatHooks,
    private readonly rnd: () => number = Math.random,
  ) {}

  start(b: Beat): void {
    this.begin(b);
    this.crash = b.crash ? CRASH.start : 0;
    this.load(this.hooks.now() + LEAD);
    this.run();
  }
  /** ビートは流さずに、b に合うフィルを 1 回だけ叩く。次の 1 拍目のクラッシュで終わる */
  solo(b: Beat): void {
    this.begin(b);
    const f = this.choose(b.beats);
    if (!f) return;
    const t0 = this.hooks.now() + LEAD,
      to = t0 + f.beats * this.sec,
      end: Timed[] = accent([], CRASH.back * (b.soft ?? 1)).map(({ s }) => ({ t: f.beats, s }));
    this.bar = { t0, list: [...fillOf(f, b), ...end], i: 0 };
    this.booked = [{ from: t0, to, manual: true }];
    this.once = to + 0.1;
    this.run();
  }
  private begin(b: Beat): void {
    this.stop();
    this.beat = b;
    this.bars = barsOf(b);
    this.sec = 60 / b.bpm;
    this.n = 0;
    this.until = 0;
    this.hat = 0;
    this.crash = 0;
    this.once = 0;
  }
  private run(): void {
    this.playing = true;
    this.pump();
    this.timer = setInterval(() => this.pump(), EVERY * 1000);
  }
  /** フィルを頼む。今の小節の残りに入らなければ、次の小節の終わりに入れる */
  fill(): void {
    if (!this.playing || this.once) return;
    this.asked = true;
    if (this.bar && this.place(this.bar, true)) this.asked = false;
    this.tell();
  }
  /** 長さ room [拍] に入るフィルを 1 つ選ぶ。続けて同じものは選ばない */
  private choose(room: number): Fill | null {
    const { beat, last } = this,
      list = beat ? FILLS.filter((f) => fits(beat, f) && f.beats <= room && f !== last) : [];
    if (!list.length) return null;
    this.last = list[Math.floor(this.rnd() * list.length)];
    return this.last;
  }
  /** 小節の終わりの打を、フィルに替える。予約し終えた所と、1 拍目のクラッシュには重ねない */
  private place(bar: Bar, manual: boolean): boolean {
    const { beat: b, sec } = this;
    if (!b || bar.fill) return false;
    const end = bar.t0 + b.beats * sec,
      crash = bar.list.some(({ t, s }) => t === 0 && s.id === 'crash'),
      f = this.choose(Math.min((end - this.until) / sec - 1e-3, b.beats - (crash ? 1 : 0)));
    if (!f) return false;
    const at = b.beats - f.beats,
      kept = bar.list.filter((x) => x.t < at - 1e-6);
    bar.list = [...kept, ...fillOf(f, b).map(({ t, s }) => ({ t: t + at, s }))];
    bar.fill = { from: bar.t0 + at * sec, to: end };
    this.booked.push({ ...bar.fill, manual });
    return true;
  }
  /** 次の小節を用意する */
  private load(t0: number): void {
    const list = this.bars[this.n % this.bars.length],
      bar: Bar = { t0, list: this.crash ? accent(list, this.crash) : list, i: 0 };
    this.crash = 0;
    this.n++;
    this.bar = bar;
    const due = this.every > 0 && this.n % this.every === 0;
    if ((this.asked || due) && this.place(bar, this.asked)) this.asked = false;
  }
  /** 先の分を予約する */
  pump(): void {
    if (!this.playing || !this.beat) return;
    const now = this.hooks.now(),
      until = now + lookahead(AHEAD);
    while (this.bar) {
      const { bar, sec, beat } = this;
      for (; bar.i < bar.list.length; bar.i++) {
        const { t, s } = bar.list[bar.i],
          at = bar.t0 + t * sec;
        if (at > until) break;
        /* 開いたままのハイハットは、フィルに入るときに閉じる */
        if (bar.fill && at >= bar.fill.from - 1e-6 && this.hat) this.move(0, bar.fill.from);
        this.hooks.strike(s, at);
        if (s.open !== undefined) this.move(s.open, at);
        /* ペダルで閉じたハイハットは、半拍たつと少し開く */
        if (s.foot) this.move(1, at + sec / 2);
      }
      if (bar.i < bar.list.length) break;
      if (this.once) {
        this.bar = null;
        break;
      }
      const next = bar.t0 + beat.beats * sec;
      if (next > until) break;
      if (bar.fill) this.crash = CRASH.back * (beat.soft ?? 1);
      this.load(next);
    }
    this.until = Math.max(this.until, until);
    while (this.hats.length && this.hats[0].at <= now + EARLY) {
      const q = this.hats.shift();
      if (q) this.hooks.open(q.open, q.at);
    }
    this.tell();
    if (this.once && now > this.once) {
      this.stop();
      this.hooks.end();
    }
  }
  private move(open: number, at: number): void {
    this.hat = open;
    this.hats.push({ at, open });
  }
  /** フィルの状態が変わったら知らせる */
  private tell(): void {
    const now = this.hooks.now();
    this.booked = this.booked.filter((b) => b.to > now);
    const s: FillState = this.booked.some((b) => b.from <= now)
      ? 'on'
      : this.asked || this.booked.some((b) => b.manual)
        ? 'wait'
        : 'off';
    if (s === this.state) return;
    this.state = s;
    this.hooks.fill(s);
  }
  stop(): void {
    clearInterval(this.timer);
    this.playing = false;
    this.bar = null;
    this.hats = [];
    this.booked = [];
    this.asked = false;
    this.tell();
  }
}
