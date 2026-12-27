/**
 * リズムマシンのページの状態: 開いている曲、格子に出すパターン、演奏中の小節を格子に出すか。
 * 音の出口（audio.ts）・演奏の時刻（sequencer.ts）・取り消しの履歴（history.ts）もここで 1 つずつ持ち、
 * 描画（view.ts）・ドラッグ（drag.ts）・入口（client.ts）が読む
 */
import { lookahead } from '@lib/music/auto-pause';
import { forget, store, stored } from '@lib/ui/store';
import { RmAudio } from './audio';
import { History } from './history';
import { Sequencer } from './sequencer';
import { byId, initial, load, type Pat, type Song, save } from './song';
import { VOL_DEF } from './synth';

/** 先に予約する時間 [s] */
const AHEAD = 0.12;

/** 作業中の曲を保存するキー。MINE_KEY は以前のバージョンが「自分のリズム」を置いたキーで、読み込むときに mine.ts の MINE_STORE へ移す */
const SONG_KEY = 'song';
export const MINE_KEY = 'mine';

const saved = load(stored(SONG_KEY));
if (stored(SONG_KEY) !== undefined && !saved) forget(SONG_KEY);

export const A = {
  s: saved ?? initial(0),
  /** 格子に出しているパターンの id */
  sel: 1,
  /** 演奏中は、鳴っている小節のパターンを格子に出す */
  follow: true,
  /** 格子をなぞって塗っている間（格子の切り替えを待つ） */
  painting: false,
};
A.sel = A.s.pats[0].id;

/** 音量は「演奏」パネルの数値の行（ParamGroup）が開いた直後に保存した値へ合わせる */
export const audio = new RmAudio(VOL_DEF);
export const hist = new History();
export const seq = new Sequencer({
  song: () => A.s,
  now: () => audio.now(),
  voice: () => audio.kit,
  ahead: () => lookahead(AHEAD),
});

/** 格子に出しているパターン */
export const shown = (): Pat => byId(A.s, A.sel) ?? A.s.pats[0];

/** 曲をブラウザに保存する。開いた直後と同じ（最初のプリセットのまま）なら消す */
export function persist(s: Song = A.s): void {
  const v = save(s);
  if (JSON.stringify(v) === JSON.stringify(save(initial(0)))) forget(SONG_KEY);
  else store(SONG_KEY, v);
}
