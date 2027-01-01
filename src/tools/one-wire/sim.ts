/** 設定から 1 回の通信（温度の測定と読み取り）を計算し、1 µs ごとの記録と、ビット・バイト・区間の並びを作る */
import { clamp } from '@lib/num/clamp';
import { Line, type LineOptions, T_MASTER } from './line';
import {
  bitsOf,
  byteOf,
  CONVERT_T,
  MATCH_ROM,
  READ_SCRATCHPAD,
  romOf,
  Sensor,
  SKIP_ROM,
  T_SENSOR,
  tempBytes,
  tempOf,
} from './sensor';

/** センサの ROM コード。間の番号は架空 */
export const ROMS = [
  [0x3f, 0x1a, 0x92, 7, 0, 0],
  [0x1c, 0x77, 0x92, 7, 0, 0],
].map(romOf);
/** センサの側の時間の個体差。2 台の波形の終わりがずれて見えるように、2 台目を長くする */
const SPREAD = [1, 1.2];

export type Call = 'skip' | '0' | '1';
export interface Config {
  /** センサの数 */
  n: 1 | 2;
  /** 読み取るセンサの指定 */
  call: Call;
  /** センサ 1・2 の温度 */
  temp: readonly [number, number];
  /** ケーブルの長さ [m] */
  len: number;
}

/** 1 ビット、またはリセット・測定。時刻は µs */
export interface Slot {
  t: number;
  end: number;
  kind: 'reset' | 'write' | 'read' | 'convert';
  /** マイコンが送信・受信した値。リセットは、プレゼンスパルスを読み取れたら 0、読み取れなければ 1 */
  bit: number;
  /** センサごとの、読み取った値と送信した値。なければ null */
  took: (number | null)[];
  sent: (number | null)[];
  /** バイトの番号と、その中の順番（0 が最下位） */
  byte: number;
  j: number;
  /** 普通の速度で続けて再生したときの、始まりの秒数 */
  at: number;
}
/** 送る側。x はリセットと測定 */
export type Side = 'm' | 's' | 'x';
export type Name =
  | 'リセット'
  | '温度の測定'
  | 'Skip ROM'
  | 'Match ROM'
  | 'ROM コード'
  | 'Convert T'
  | 'Read Scratchpad'
  | '温度（下位）'
  | '温度（上位）';
export interface Byte {
  name: Name;
  value: number;
  side: Side;
  /** 最初のビットの番号と、ビットの数 */
  from: number;
  n: number;
  /** 最下位のビットの重み [°C]。温度のバイトだけ */
  unit: number;
}
/** 通信の区間。ROM コードの 8 バイトは 1 つにまとめる */
export interface Group {
  name: Name;
  /** 16 進の表記。リセットと測定は空 */
  code: string;
  side: Side;
  from: number;
  to: number;
}
export interface Rec {
  c: Config;
  /** 全長 [µs] */
  dur: number;
  /** 1 ビットの時間 [µs] */
  T: number;
  /** 1 µs ごとの線の電圧と、センサのコンデンサの電圧 */
  v: Float32Array;
  vc: Float32Array[];
  /** 1 µs ごとのマイコンの状態。1 は Low を出力、2 は強いプルアップ */
  master: Uint8Array;
  /** 1 µs ごとの、Low を出力しているセンサと、通信に加わっているセンサ（ビットごと） */
  low: Uint8Array;
  awake: Uint8Array;
  slots: Slot[];
  bytes: Byte[];
  groups: Group[];
  /** 2 回目のリセットの次のビット */
  second: number;
  /** 受信した温度 [°C] */
  temp: number;
  /** センサが温度を測定したか */
  measured: boolean[];
}

/** 普通の速度に対する、待ち時間を縮める倍率 */
export const SPEED = { reset: 8.5, convert: 24, write: 1, read: 1 } as const;
export const hex2 = (v: number): string => v.toString(16).toUpperCase().padStart(2, '0');

export function simulate(c: Config, o: Partial<LineOptions> = {}): Rec {
  const sensors = Array.from({ length: c.n }, (_, i) => new Sensor(ROMS[i], c.temp[i], SPREAD[i])),
    v: number[] = [],
    vc: number[][] = sensors.map(() => []),
    master: number[] = [],
    low: number[] = [],
    awake: number[] = [],
    slots: Slot[] = [],
    bytes: Byte[] = [],
    groups: Group[] = [];
  const mask = (f: (s: Sensor) => boolean) => sensors.reduce((a, s, i) => a | (f(s) ? 1 << i : 0), 0);
  let tick = 0;
  const line = new Line({ ...o, len: c.len }, sensors, () => {
    if (tick++ % 2) return;
    v.push(line.v);
    sensors.forEach((s, i) => void vc[i].push(s.vc));
    master.push(line.low ? 1 : line.strong ? 2 : 0);
    low.push(mask((s) => s.low));
    awake.push(mask((s) => s.awake));
  });

  let at = 0;
  const slot = (kind: Slot['kind'], j: number, run: () => number): number => {
    const t = line.t;
    for (const s of sensors) s.begin();
    const bit = run();
    slots.push({
      t,
      end: line.t,
      kind,
      bit,
      took: sensors.map((s) => s.took),
      sent: sensors.map((s) => s.sent),
      byte: bytes.length,
      j,
      at,
    });
    at += (line.t - t) / T_MASTER.slot / SPEED[kind];
    return bit;
  };
  const add = (name: Name, value: number, side: Side, from: number, unit = Number.NaN): void => {
    bytes.push({ name, value, side, from, n: slots.length - from, unit });
  };
  const close = (name: Name, code: string, side: Side, from: number): void => {
    groups.push({ name, code, side, from, to: slots.length - 1 });
  };
  let measured: boolean[] = [];
  const wait = (kind: 'reset' | 'convert', name: Name): void => {
    const from = slots.length;
    slot(kind, 0, () => {
      if (kind === 'reset') return line.reset() ? 0 : 1;
      measured = line.convert();
      return 0;
    });
    add(name, 0, 'x', from);
    close(name, '', 'x', from);
  };
  const send = (name: Name, values: readonly number[]): void => {
    const g = slots.length;
    for (const x of values) {
      const from = slots.length;
      bitsOf([x]).forEach((b, j) => {
        slot('write', j, () => {
          line.write(b);
          return b;
        });
      });
      add(name, x, 'm', from);
    }
    close(name, values.map(hex2).join(' '), 'm', g);
  };
  const receive = (name: Name, unit: number): number => {
    const from = slots.length,
      x = byteOf(Array.from({ length: 8 }, (_, j) => slot('read', j, () => line.read())));
    add(name, x, 's', from, unit);
    close(name, hex2(x), 's', from);
    return x;
  };

  line.run(60);
  wait('reset', 'リセット');
  send('Skip ROM', [SKIP_ROM]);
  send('Convert T', [CONVERT_T]);
  wait('convert', '温度の測定');
  wait('reset', 'リセット');
  const second = slots.length;
  if (single(c)) {
    send('Match ROM', [MATCH_ROM]);
    send('ROM コード', ROMS[target(c)]);
  } else send('Skip ROM', [SKIP_ROM]);
  send('Read Scratchpad', [READ_SCRATCHPAD]);
  const lo = receive('温度（下位）', 1 / 16),
    hi = receive('温度（上位）', 16);

  return {
    c: { ...c },
    dur: line.t,
    T: T_MASTER.slot,
    v: Float32Array.from(v),
    vc: vc.map((x) => Float32Array.from(x)),
    master: Uint8Array.from(master),
    low: Uint8Array.from(low),
    awake: Uint8Array.from(awake),
    slots,
    bytes,
    groups,
    second,
    temp: tempOf(lo, hi),
    measured,
  };
}

/** 2 台のうち 1 台を指定しているか */
export const single = (c: Config): boolean => c.n === 2 && c.call !== 'skip';
/** 2 台が同時に送信する設定か */
export const mixed = (c: Config): boolean => c.n === 2 && c.call === 'skip';
/** 読み取るセンサの番号 */
export const target = (c: Config): 0 | 1 => (c.n === 2 && c.call === '1' ? 1 : 0);

/** 時刻 t の記録 */
export const at = (a: Float32Array | Uint8Array, t: number): number => a[clamp(Math.floor(t), 0, a.length - 1)];
/** 時刻 t の電圧。1 µs ごとの記録の間は直線でつなぐ */
export const voltAt = (r: Rec, t: number): number => {
  const a = at(r.v, t);
  return a + (at(r.v, t + 1) - a) * (t - Math.floor(t));
};
/** 時刻 t のビットの番号。通信の前は −1 */
export function slotAt(r: Rec, t: number): number {
  if (t < r.slots[0].t) return -1;
  const i = r.slots.findIndex((s) => t < s.end);
  return i < 0 ? r.slots.length - 1 : i;
}
export const byteAt = (r: Rec, i: number): Byte => r.bytes[r.slots[i].byte];
/** 普通の速度で続けて再生したときの、時刻 t までの秒数。粒と湯気の動きに使う */
export function seconds(r: Rec, t: number): number {
  const i = slotAt(r, t);
  if (i < 0) return 0;
  const s = r.slots[i];
  return s.at + (t - s.t) / r.T / SPEED[s.kind];
}

/** 読み取りのビットの重み [°C]。温度のほかは NaN */
export const weight = (r: Rec, i: number): number => byteAt(r, i).unit * 2 ** r.slots[i].j;
/** 符号のビット（上位バイトの上の 5 つ）か */
export const isSign = (w: number): boolean => w >= 128;
/** 値を読み取る時刻（ビットの始まりから）。送信ではセンサごとに 1 つ */
export function readTimes(r: Rec, i: number): number[] {
  switch (r.slots[i].kind) {
    case 'write':
      return r.vc.map((_, k) => T_SENSOR * SPREAD[k]);
    case 'read':
      return [T_MASTER.read];
    case 'reset':
      return [T_MASTER.presence];
    default:
      return [];
  }
}
/** 時刻 t までに、i 番目のビットの値が決まっているか */
export const known = (r: Rec, i: number, t: number): boolean => t >= r.slots[i].t + (readTimes(r, i)[0] ?? 0);
/** 時刻 t までに読み取ったビットの重みの和 [°C]。温度の設定は 0 °C 以上なので、符号のビットは足さない */
export function partial(r: Rec, t: number): number {
  let sum = 0;
  r.slots.forEach((s, i) => {
    const w = weight(r, i);
    if (s.kind === 'read' && s.bit && !isSign(w) && known(r, i, t)) sum += w;
  });
  return sum;
}

/** センサ k が送る、i 番目のビットの値 */
export function sentBit(r: Rec, i: number, k: number): number {
  const s = r.slots[i],
    hi = byteAt(r, i).unit > 1 ? 1 : 0;
  return bitsOf([tempBytes(r.c.temp[k])[hi]])[s.j];
}
/** 線の電圧が十分に上がるときに、マイコンが受信する値。2 台が同時に送ると、どちらかが 0 なら 0 */
export const expected = (r: Rec, i: number): number =>
  mixed(r.c) ? sentBit(r, i, 0) & sentBit(r, i, 1) : sentBit(r, i, target(r.c));
/** 読み取るセンサの温度を正しく受信したか */
export const correct = (r: Rec): boolean => !mixed(r.c) && r.temp === Math.round(r.c.temp[target(r.c)] * 16) / 16;
/** センサ k が次のリセットパルスを待っていて、時刻 t の通信に加わらないか */
export function waiting(r: Rec, k: number, t: number): boolean {
  const i = slotAt(r, t);
  if (i < 0) return false;
  const s = r.slots[i];
  return s.kind !== 'reset' && !(at(r.awake, s.kind === 'convert' ? s.t : t) & (1 << k));
}

/**
 * 設定を変えた後の、同じ種類のビットの時刻。
 * 命令より後ろのビットは終わりから数える。センサの指定で増減する区間にいたときは、その前のリセットへ移る
 */
export function carry(from: Rec, to: Rec, t: number): number {
  const i = slotAt(from, t);
  if (i < 0) return t;
  const tail = from.slots.length - i,
    /* 命令 1 バイトと温度 2 バイト */
    READ_BITS = 24;
  let j = i;
  if (from.slots.length !== to.slots.length)
    j = tail <= READ_BITS ? to.slots.length - tail : Math.min(i, to.second - 1);
  return Math.min(to.slots[j].t + t - from.slots[i].t, to.slots[j].end);
}
