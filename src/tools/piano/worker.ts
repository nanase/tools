/** 表示用の音（1 回の打鍵の音圧の波形）を、音と同じ計算でメインスレッドの外で作る（残響なし、左の音） */
import { BoardSound } from '@lib/acoustics/piano/board';
import type { BoardData } from '@lib/acoustics/piano/board-data';
import { Engine } from '@lib/acoustics/piano/engine';
import type { PianoSpec } from '@lib/acoustics/piano/model';
import { type Blow, Rig } from '@lib/acoustics/piano/rig';
import { KEY_LO, KEYS } from '@lib/acoustics/piano/strings';
import { serveRender } from '@lib/acoustics/wave-job';

export interface Job extends Omit<Blow, 'free'> {
  id: number;
  fs: number;
  spec: PianoSpec;
  /** 響板（spec の種類・厚さ・木材のもの） */
  board: BoardData;
  /** 長さ [s] */
  dur: number;
}

/** 前に作った響板とピアノ（同じ設定で続けて頼まれることが多い） */
let board: { id: string; b: BoardSound } | null = null,
  rig: { id: string; r: Rig } | null = null;

/** 1 回の打鍵の音（呼び出し側で Worker を使えないときにも使う）。鍵は押したまま */
export function renderStrike(j: Job): Float32Array {
  const bid = `${j.spec.type.v}|${JSON.stringify(j.spec.board)}|${j.fs}`,
    id = `${j.fs}|${JSON.stringify(j.spec)}`;
  if (board?.id !== bid) board = { id: bid, b: new BoardSound(j.board, j.fs) };
  if (rig?.id !== id) rig = { id, r: new Rig(j.spec, board.b, 1) };
  const e = new Engine(),
    y = new Float32Array(Math.round(j.dur * j.fs)),
    free = new Uint8Array(KEYS);
  free[j.key - KEY_LO] = 1;
  e.setSpec(rig.r.engine);
  e.strike(rig.r.strike({ ...j, free }).hit, 1);
  e.render(y, 0, y.length);
  return y;
}

/* Worker の中でだけ、依頼を受けて計算する（メインスレッドで読み込んだときは何もしない） */
serveRender(renderStrike);
