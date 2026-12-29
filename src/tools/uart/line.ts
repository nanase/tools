/**
 * UART の信号の計算。送信側が線を High・Low に変え、受信側が自分の時計で読み取る。
 * 受信側は 1 ビットを 16 に刻み、刻み 8・9・10 の多数決で値を決める（ATmega8A の USART と同じ）。
 * 時刻の単位は呼ぶ側に任せる（秒でも、送信側の 1 ビットの長さでもよい）
 */

export interface Fmt {
  data: 7 | 8;
  /** パリティ: なし・偶数・奇数 */
  parity: 'n' | 'e' | 'o';
  stop: 1 | 2;
}
export type Level = 0 | 1;
export type Kind = 'start' | 'data' | 'par' | 'stop';
export interface Bit {
  k: Kind;
  /** 同じ種類の中の番号。データは下のビットから 0 */
  i: number;
  v: Level;
}
/** 送った 1 文字。T は 1 ビットの長さ */
export interface TxFrame {
  t0: number;
  end: number;
  T: number;
  /** 線に出した値。7 ビットの設定では上の 1 ビットを含まない */
  byte: number;
  bits: Bit[];
}
/** 1 ビットの読み取り。t は 3 回のうち真ん中の時刻、raw は 3 回の値 */
export interface Read extends Bit {
  t: number;
  raw: readonly [Level, Level, Level];
}
/** 受信した 1 文字 */
export interface RxFrame {
  /** スタートビットを見つけた時刻 */
  t0: number;
  /** ストップビットを読み終えた時刻 */
  end: number;
  T: number;
  reads: Read[];
  byte: number;
  /** フレーミングエラー（ストップビットの位置が Low） */
  fe: boolean;
  /** パリティエラー */
  pe: boolean;
}

/** 1 ビットの刻みの数と、多数決に使う 3 回の真ん中の刻み */
const TICKS = 16,
  MID = 9;

export const parityBit = (byte: number, f: Fmt): Level => {
  let n = f.parity === 'o' ? 1 : 0;
  for (let i = 0; i < f.data; i++) n ^= (byte >> i) & 1;
  return n as Level;
};
/** 1 文字のビットの並び（線に出る順） */
export function frameBits(byte: number, f: Fmt): Bit[] {
  const o: Bit[] = [{ k: 'start', i: 0, v: 0 }];
  for (let i = 0; i < f.data; i++) o.push({ k: 'data', i, v: ((byte >> i) & 1) as Level });
  if (f.parity !== 'n') o.push({ k: 'par', i: 0, v: parityBit(byte, f) });
  for (let i = 0; i < f.stop; i++) o.push({ k: 'stop', i, v: 1 });
  return o;
}
/** 1 文字のビット数（スタートとストップを含む） */
export const frameLen = (f: Fmt): number => 1 + f.data + (f.parity === 'n' ? 0 : 1) + f.stop;

/** 線の状態の記録。待機中は High。雑音は、その間だけ値を反対にする */
export class Line {
  private readonly ch: [number, Level][] = [[-Infinity, 1]];
  readonly noise: (readonly [number, number])[] = [];

  /** t から後の値を v にする。時刻の順に呼ぶ */
  set(t: number, v: Level): void {
    if (this.ch[this.ch.length - 1][1] !== v) this.ch.push([t, v]);
  }
  private idx(t: number): number {
    let a = 0,
      b = this.ch.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (this.ch[m][0] <= t) a = m;
      else b = m - 1;
    }
    return a;
  }
  at(t: number): Level {
    const v = this.ch[this.idx(t)][1];
    return this.noise.some(([a, b]) => t >= a && t < b) ? ((1 - v) as Level) : v;
  }
  /** a より後、b までの変わり目の時刻（雑音の端を含む。昇順） */
  edges(a: number, b: number): number[] {
    const o: number[] = [];
    for (let i = this.idx(a) + 1; i < this.ch.length && this.ch[i][0] <= b; i++) o.push(this.ch[i][0]);
    for (const n of this.noise) for (const t of n) if (t > a && t <= b) o.push(t);
    return this.noise.length ? o.sort((x, y) => x - y) : o;
  }
}

/** 文字を t0 からすき間なく送り、線に書き込む */
export function transmit(line: Line, bytes: readonly number[], f: Fmt, T: number, t0: number): TxFrame[] {
  const len = frameLen(f) * T;
  return bytes.map((byte, n) => {
    const t = t0 + n * len,
      bits = frameBits(byte, f);
    bits.forEach((b, i) => {
      line.set(t + i * T, b.v);
    });
    return { t0: t, end: t + len, T, byte: byte & ((1 << f.data) - 1), bits };
  });
}

/** 線を until まで読む。phase は、受信側の刻みが時刻 0 から何刻みずれているか（0〜1） */
export function receive(line: Line, f: Fmt, T: number, until: number, phase = 0.5): RxFrame[] {
  const d = T / TICKS,
    plan = frameBits(0, { ...f, stop: 1 }),
    out: RxFrame[] = [];
  /** t 以後で初めの刻みの時刻 */
  const tick = (t: number) => (Math.ceil(t / d - phase - 1e-9) + phase) * d;
  /** from より後で、High から Low に変わったと分かる刻み */
  const findStart = (from: number): number | undefined => {
    for (const e of line.edges(from - d, until)) {
      const k = tick(e);
      if (k > from && line.at(k) === 0 && line.at(k - d) === 1) return k;
    }
    return undefined;
  };
  let from = 0;
  for (;;) {
    const t0 = findStart(from);
    if (t0 === undefined) return out;
    const r: RxFrame = { t0, end: 0, T, reads: [], byte: 0, fe: false, pe: false };
    let noise = false;
    for (const [n, b] of plan.entries()) {
      /* スタートビットを見つけた刻みが 1 番 */
      const t = t0 + (TICKS * n + MID - 1) * d,
        raw = [line.at(t - d), line.at(t), line.at(t + d)] as const,
        v: Level = raw[0] + raw[1] + raw[2] >= 2 ? 1 : 0;
      from = t + d;
      if (b.k === 'start' && v) {
        /* スタートビットの真ん中が High なら雑音とみなし、次の変わり目を待つ */
        noise = true;
        break;
      }
      r.reads.push({ ...b, v, t, raw });
      r.end = t + d;
      if (b.k === 'data') r.byte |= v << b.i;
      if (b.k === 'par') r.pe = v !== parityBit(r.byte, f);
      if (b.k === 'stop') {
        r.fe = !v;
        /* 次のスタートビットは、ストップビットの 3 回目の読み取りと重なっていてもよい */
        if (v) from = t;
      }
    }
    if (!noise) out.push(r);
  }
}

/**
 * どの文字も、時計の刻みがどうずれていても読み取れる、受信側の速さのずれの範囲 [下限, 上限]（割合）。
 * 求め方は design/pages/uart.md にある
 */
export function driftLimits(f: Fmt): readonly [number, number] {
  /* スタートとストップを除くビット数と、ストップビットの番号 */
  const D = f.data + (f.parity === 'n' ? 0 : 1),
    s = D + 1;
  return [
    Math.max((TICKS * s + MID) / (TICKS * (s + f.stop)), (TICKS * D + MID) / (TICKS * s)) - 1,
    (TICKS * s + MID - 1) / (TICKS * s) - 1,
  ];
}
