/** ボタンを押す → 光の点滅 → 受光部 → 番号 → テレビ、の 1 回分と、その時刻 */
import { type Case, caseOf } from './cases';
import { deviceOf, type Fmt, type Frame, frameOf, HOME, OTHER, PERIOD, POWER } from './code';
import { type Reach, reach } from './room';
import { decode, type End, type Read, type Rx, receive, type Src } from './rx';
import { Tv } from './tv';

/** 点滅の速さ。実際の何倍で進めるか */
export type Pace = 'slow' | 'mid' | 'real';
const RATE: Record<Pace, number> = { slow: 1 / 1000, mid: 1 / 100, real: 1 };
/** 遅くした図で、光が 1 m 進む時間 [信号の µs]。実際は約 3 ns だが、点滅が飛ぶ様子が見える値にする */
export const FLIGHT = 4600;
/** 別のリモコンが送り始める時刻 [µs] と、押すボタン */
const LATE = 9000;
const OTHER_BTN = 7;
/** デモとして順に押すボタンと、その間隔 [s] */
const DEMO = [5, 2, 32, 8, 4];
const REST = 3.4;

export interface Shot {
  n: number;
  f: Frame;
  r: Reach;
  /** 同時に押した別のリモコン */
  second: { f: Frame; r: Reach; at: number } | null;
  rx: Rx;
  read: Read;
}

const FAIL: Record<Exclude<End, 'ok' | 'check'>, string> = {
  none: '光が弱くて点滅を見分けられません。',
  len: '点滅の長さが合わないので読み取りを中止しました。',
  other: '機器の番号が違うので無視しました。',
};
const CHECK: Record<Fmt, string> = {
  nec: '「その反転」と合わないので無視しました。',
  aeha: '「確認」の値と合わないので無視しました。',
};

export function shoot(c: Case, fmt: Fmt, n: number): Shot {
  const f = frameOf(fmt, c.dev ? OTHER : HOME, n);
  const r = reach(c.box, c.me, c.ie);
  const second = c.other && { f: frameOf(fmt, OTHER, OTHER_BTN), r: reach(c.box, c.other, c.ie), at: LATE };
  const srcs: Src[] = [{ on: f.on, e: r.e }];
  if (second) srcs.push({ on: second.f.on, e: second.r.e, at: second.at, ph: 3 });
  const rx = receive(srcs, c, f.end + 9000);
  return { n, f, r, second, rx, read: decode(fmt, deviceOf(fmt, HOME), rx.out) };
}

export class Link {
  readonly tv = new Tv();
  c: Case = caseOf('ok');
  fmt: Fmt = 'nec';
  pace: Pace = 'mid';
  shot: Shot;
  /** 送り始めてからの時間 [µs] */
  t = 0;
  /** 送っている途中か */
  run = false;
  /** 結果のメッセージ */
  said = '';
  /** 押し続けているボタン。0 ならなし */
  held = 0;
  private wait = 0.5;
  private rep = 0;
  private turn = 0;

  /** auto なら、触るまでデモを送り続ける。still なら、動かさずに終わった状態を見せる */
  constructor(
    public auto: boolean,
    readonly still: boolean,
    private readonly on: {
      /** 送る点滅が変わった */
      shot: () => void;
      /** テレビの画面が変わった */
      tv: () => void;
    },
  ) {
    this.shot = shoot(this.c, this.fmt, DEMO[0]);
  }

  get slow(): boolean {
    return this.pace !== 'real';
  }
  /** 受光部に届いている点滅の時刻 [µs]。送っていなければ、すべて届いた後 */
  get rt(): number {
    if (!this.run) return Number.POSITIVE_INFINITY;
    return this.t - (this.slow ? this.shot.r.len * FLIGHT : 0);
  }
  /** 時刻 t [µs] に光を出しているか */
  lit(t: number): boolean {
    return this.shot.f.on.some(([a, b]) => t >= a && t < b);
  }

  private load(n: number): void {
    this.shot = shoot(this.c, this.fmt, n);
    this.on.shot();
  }

  /** ボタン n の点滅を送る */
  press(n: number): void {
    this.load(n);
    this.t = 0;
    this.rep = 0;
    this.run = true;
    this.said = '';
    if (this.still) this.finish();
  }

  /** リモコンを動かしている途中。送らずに、届くかだけを確かめる */
  probe(): void {
    this.auto = false;
    this.run = false;
    this.load(this.shot.n);
    const { end } = this.shot.read;
    this.said = end === 'ok' || end === 'other' ? 'ここから届きます' : 'ここからは読み取れません';
  }

  private act(): void {
    const { read } = this.shot;
    if (read.end === 'check') this.said = CHECK[this.fmt];
    else if (read.end !== 'ok') this.said = FAIL[read.end];
    else {
      this.said = this.tv.apply(read.n);
      this.on.tv();
    }
  }
  private finish(): void {
    this.run = false;
    this.wait = REST;
    this.act();
  }

  /** dt 秒進める。まだ動くものがあれば true */
  step(dt: number): boolean {
    let busy = false;
    const { shot, tv } = this;
    if (this.run) {
      this.t += dt * 1e6 * RATE[this.pace];
      if (this.rt > (shot.read.end === 'ok' ? shot.read.t + 600 : shot.f.end + 3000)) this.finish();
      busy = true;
    } else if (this.held === shot.n && shot.n > POWER && !this.slow && shot.read.end === 'ok') {
      /* 実際の速さで音量のボタンを押し続けると、送り直しの間隔ごとに変わり続ける */
      this.rep += dt * 1e6;
      if (this.rep > PERIOD[this.fmt]) {
        this.rep = 0;
        this.act();
      }
      busy = true;
    } else if (this.auto) {
      this.wait -= dt;
      if (this.wait <= 0) this.press(DEMO[this.turn++ % DEMO.length]);
      busy = true;
    }
    if (tv.osd > 0 && !this.still) {
      tv.osd -= dt;
      if (tv.osd <= 0) this.on.tv();
      busy = true;
    }
    return busy;
  }
}
