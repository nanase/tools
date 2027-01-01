/** 別スレッド: 1 打の波形か、面の動きを計算して返す */
import { type SoundId, type Tune, wave } from './kit';
import { scan } from './scan';

export interface Ask {
  id: number;
  sound: SoundId;
  at: number;
  s: number;
  tune: Tune;
  /** 打ごとの違いの番号。無ければ面の動きを返す */
  seed?: number;
  hole?: number;
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  const { id, sound, at, s, tune, seed, hole = 0 } = data;
  if (seed === undefined) {
    const r = scan(sound, at, s, hole, tune);
    self.postMessage({ id, ...r }, { transfer: [r.p.buffer] });
  } else {
    const r = wave(sound, at, s, seed, tune);
    self.postMessage({ id, ...r }, { transfer: [r.x.buffer] });
  }
};
