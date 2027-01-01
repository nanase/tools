/**
 * 打鍵の計算をする Worker。ピアノ 1 台（rig.ts）を持ち、打鍵ごとに音を出すスレッド（worklet.ts）へ渡す値を求めて、
 * MessagePort で直接送る。弦の振動の表示に使う成分は主スレッドへ返す
 */
import { hitBuffers } from './attack';
import { BoardSound } from './board';
import type { BoardData } from './board-data';
import type { PianoSpec, StringView } from './model';
import { type Blow, Rig } from './rig';
import { sendSpec } from './send';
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
    });
/** 主スレッドへ返すもの */
export type SynthOut = { type: 'view'; id: number; view: StringView };

let rig: Rig | null = null,
  board: BoardSound | null = null,
  port: MessagePort | null = null,
  made = 0;

/** 手の空いた間に、すべての鍵の初めての打鍵の計算を済ませる（中央の鍵から） */
function warm(r: Rig, i = 0): void {
  if (rig !== r || i >= Rig.keys) return;
  const mid = Rig.keys >> 1;
  r.warm(mid + (i % 2 ? -((i + 1) >> 1) : i >> 1));
  setTimeout(() => warm(r, i + 1), 0);
}

if (typeof document === 'undefined')
  self.onmessage = (e: MessageEvent<SynthIn>) => {
    const m = e.data;
    /* 例外は外へ出さない（出すと Worker が壊れたとみなされる）。失敗した打鍵だけを鳴らさない */
    try {
      if (m.type === 'port') port = m.port;
      else if (m.type === 'spec') {
        if (m.board) board = new BoardSound(m.board, m.fs);
        if (!board) return;
        rig = new Rig(m.spec, board, ++made);
        port?.postMessage({ type: 'spec', q: rig.engine, send: sendSpec(board.d.send, m.fs) } satisfies PnMsg);
        warm(rig);
      } else if (rig) {
        const { strike, hit } = rig.strike(m);
        port?.postMessage(
          { type: 'strike', at: m.at, h: hit, id: made, gen: m.gen, n: m.id } satisfies PnMsg,
          hitBuffers(hit),
        );
        postMessage({ type: 'view', id: m.id, view: strike.view } satisfies SynthOut);
      }
    } catch (err) {
      console.error(err);
    }
  };
