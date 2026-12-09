/** 表示用の音（1 回の打鍵の音圧の波形）を、音と同じ計算でメインスレッドの外で作る（残響なし、モノラル） */
import { type BoardDesc, Engine } from '@lib/acoustics/piano/engine';
import type { StrikeMsg } from '@lib/acoustics/piano/model';
import { serveRender } from '@lib/acoustics/wave-job';

export interface Job {
  id: number;
  board: BoardDesc;
  p: StrikeMsg;
  fs: number;
  /** 長さ [s] */
  dur: number;
}

/** 1 回の打鍵の音（呼び出し側で Worker を使えないときにも使う）。鍵は押したまま */
export function renderStrike(j: Job): Float32Array {
  const e = new Engine(j.fs),
    y = new Float32Array(Math.round(j.dur * j.fs));
  e.setBoard(j.board);
  e.strike(j.p);
  for (let i = 0; i < y.length; i += 128) e.render(y, i, Math.min(128, y.length - i));
  return y;
}

/* Worker の中でだけ、依頼を受けて計算する（メインスレッドで読み込んだときは何もしない） */
serveRender(renderStrike);
