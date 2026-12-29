/** UART のページの 1 回の通信の計算。文字の列を送り、受信側が読み取った結果と照らし合わせる */
import type { BusSim } from '@lib/bus/player';
import { type Fmt, Line, type Read, type RxFrame, receive, type TxFrame, transmit } from './line';

export interface Config {
  text: string;
  /** 通信速度 [bps] */
  baud: number;
  /** 受信側の速さのずれ [%]。+ は受信側が速い */
  err: number;
  /** 線に雑音を加える */
  noise: boolean;
  f: Fmt;
}
/** 受信した 1 文字に、送った文字との照合を添えたもの */
export interface Got extends RxFrame {
  /** 同じ時に送られた文字。スタートビットを取り違えたときはない */
  src?: TxFrame;
  /** 送った文字を正しく受信した */
  ok: boolean;
}
export interface Sim extends BusSim {
  c: Config;
  /** 受信側の 1 ビットの長さ [s] */
  Tr: number;
  line: Line;
  tx: TxFrame[];
  rx: Got[];
  /** 7 ビットの設定で、上の 1 ビットを送れなかったバイトの数 */
  cut: number;
  /** すべての文字を正しく受信した */
  ok: boolean;
}

export const utf8 = (s: string): number[] => [...new TextEncoder().encode(s)];

/** 雑音の長さ（ビットの長さに対する割合）。短い雑音は 3 回の読み取りの 1 回にしか当たらず、長い雑音は 3 回とも覆う */
const LONG = 0.4,
  SHORT = 0.05;

export function simulate(c: Config): Sim {
  const T = 1 / c.baud,
    Tr = T / (1 + c.err / 100),
    line = new Line(),
    /* 最初のスタートビットの前に 1 ビット分の待機を置く */
    bytes = utf8(c.text),
    tx = transmit(line, bytes, c.f, T, T),
    cut = tx.filter((x, i) => x.byte !== bytes[i]).length;
  if (c.noise)
    tx.forEach((x, n) => {
      /* 文字ごとに違うデータのビットの真ん中に、長い雑音と短い雑音を交互に置く */
      const mid = x.t0 + (1.5 + ((x.byte * 5 + n * 3) % c.f.data)) * T,
        half = ((n % 2 ? SHORT : LONG) * T) / 2;
      line.noise.push([mid - half, mid + half]);
    });
  const end = tx.at(-1)?.end ?? T,
    rx = receive(line, c.f, Tr, end + T).map((r): Got => {
      const src = tx.find((x) => Math.abs(x.t0 - r.t0) < T / 2);
      return { ...r, src, ok: !!src && src.byte === r.byte && !r.fe && !r.pe };
    });
  return {
    c,
    T,
    Tr,
    line,
    tx,
    rx,
    cut,
    ok: !cut && rx.length === tx.length && rx.every((r) => r.ok),
    /* 受信側が遅いと、送り終えた後もしばらく読み取りが続く */
    dur: Math.max(end, rx.at(-1)?.end ?? 0) + T,
  };
}

/** 読み取った値が、送った値と違うか、その位置にあるはずの値と違う */
export const misread = (r: Got, q: Read): boolean => {
  const b = r.src?.bits.find((x) => x.k === q.k && x.i === q.i);
  return q.k === 'stop' ? !q.v : !!b && b.v !== q.v;
};
/** pt で受信中か、最後に受信した文字 */
export const rxAt = (s: Sim, pt: number): Got | undefined => s.rx.findLast((r) => r.t0 <= pt);
/** pt で送信中か、最後に送った文字 */
export const txAt = (s: Sim, pt: number): TxFrame | undefined => s.tx.findLast((x) => x.t0 <= pt);
/** 受信した文字のうち、フレーミングエラー・パリティエラー・どちらのエラーも出ない誤りの数 */
export const errorCounts = (s: Sim): { fe: number; pe: number; missed: number } => ({
  fe: s.rx.filter((r) => r.fe).length,
  pe: s.rx.filter((r) => r.pe && !r.fe).length,
  missed: s.rx.filter((r) => !r.ok && !r.fe && !r.pe).length,
});
