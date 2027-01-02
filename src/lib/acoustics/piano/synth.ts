/**
 * 打鍵の計算をする Worker。ピアノ 1 台（rig.ts）を持ち、打鍵ごとに音を出すスレッド（worklet.ts）へ渡す値を求めて、
 * MessagePort で直接送る。弦の振動の表示に使う成分は主スレッドへ返す。
 * ピアノは、音を出すスレッドとつなぐ前（ページを開いてすぐ）から作っておく。つないだときに、作ってあるピアノを渡す
 */
import { hitBuffers } from './attack';
import { BoardSound } from './board';
import type { BoardData } from './board-data';
import type { PianoSpec, StringView } from './model';
import { type Blow, Rig } from './rig';
import { type SendSpec, sendSpec } from './send';
import type { PnMsg } from './worklet';

/** 主スレッドから送るもの */
export type SynthIn =
  | { type: 'port'; port: MessagePort }
  /** ピアノの設定と響板。board を省くと、前の響板のまま */
  | { type: 'spec'; spec: PianoSpec; board?: BoardData; fs: number }
  | (Blow & {
      type: 'strike';
      id: number;
      at: number;
      /** 止めるたびに増やす番号（止めたあとに届いた古い打鍵を鳴らさない） */
      gen: number;
    })
  /** 曲の初めの打鍵。手の空いた間に、鳴らさずに計算しておく（ピアノを作り直したときも） */
  | { type: 'first'; blows: Blow[] }
  /** 曲の初めの打鍵を、鳴らさずにすぐ計算する。終わったら主スレッドへ primed を返し、音を出すスレッドへ sync を送る */
  | { type: 'prime'; id: number; blows: Blow[] };
/** 主スレッドへ返すもの */
export type SynthOut = { type: 'view'; id: number; view: StringView } | { type: 'primed'; id: number };

let rig: Rig | null = null,
  board: BoardSound | null = null,
  port: MessagePort | null = null,
  send: SendSpec | null = null,
  made = 0,
  first: Blow[] = [],
  /** まだ作っていないピアノの設定 */
  next: Extract<SynthIn, { type: 'spec' }> | null = null;

/** 手の空いた間に、ピアノ r の計算 n 回分を 1 回ずつ進める（ピアノを作り直したらやめる） */
function idle(r: Rig, n: number, job: (i: number) => void, done?: () => void, i = 0): void {
  if (rig !== r) return;
  if (i >= n) {
    done?.();
    return;
  }
  guard(() => job(i));
  setTimeout(() => idle(r, n, job, done, i + 1), 0);
}
/** 曲の初めの打鍵を計算しておく */
function early(r: Rig, done?: () => void): void {
  const blows = first;
  idle(r, blows.length, (i) => r.strike(blows[i]), done);
}
/** 曲の初めの打鍵と、すべての鍵の初めての打鍵の計算（中央の鍵から）を済ませる */
function warm(r: Rig): void {
  const mid = Rig.keys >> 1;
  early(r, () => idle(r, Rig.keys, (i) => r.warm(mid + (i % 2 ? -((i + 1) >> 1) : i >> 1))));
}

/** 作ったピアノを、音を出すスレッドへ渡す */
function tell(): void {
  if (rig && send) port?.postMessage({ type: 'spec', q: rig.engine, send } satisfies PnMsg);
}
/** 頼まれているピアノを作る */
function make(): void {
  const m = next;
  next = null;
  if (!m) return;
  if (m.board) board = new BoardSound(m.board, m.fs);
  if (!board) return;
  rig = new Rig(m.spec, board, ++made);
  send = sendSpec(board.d.send, m.fs);
  tell();
  warm(rig);
}
/** 例外は外へ出さない（出すと Worker が壊れたとみなされる）。失敗した計算だけを飛ばす */
function guard(f: () => void): void {
  try {
    f();
  } catch (err) {
    console.error(err);
  }
}

if (typeof document === 'undefined')
  self.onmessage = (e: MessageEvent<SynthIn>) => {
    const m = e.data;
    if (m.type === 'spec') {
      /* 設定を続けて変えたときは、最後のピアノだけを作る。省かれた響板は、まだ作っていない前の設定から引き継ぐ */
      if (!next) setTimeout(() => guard(make), 0);
      next = { ...m, board: m.board ?? next?.board };
      return;
    }
    if (m.type === 'first') {
      first = m.blows;
      if (rig && !next) early(rig);
      return;
    }
    /* ここからは、頼まれているピアノで計算する */
    guard(make);
    if (m.type === 'port') {
      port = m.port;
      tell();
    } else if (m.type === 'prime') {
      for (const b of m.blows) guard(() => rig?.strike(b));
      port?.postMessage({ type: 'sync', id: m.id } satisfies PnMsg);
      postMessage({ type: 'primed', id: m.id } satisfies SynthOut);
    } else
      guard(() => {
        if (!rig) return;
        const { strike, hit } = rig.strike(m);
        port?.postMessage(
          { type: 'strike', at: m.at, h: hit, id: made, gen: m.gen, n: m.id } satisfies PnMsg,
          hitBuffers(hit),
        );
        postMessage({ type: 'view', id: m.id, view: strike.view } satisfies SynthOut);
      });
  };
