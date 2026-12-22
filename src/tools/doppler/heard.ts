/** いま聞こえる音。同時に 2 つ聞こえることがある（マッハコーンの内側） */
import type { Emission } from './kin';
import { pitchSign } from './palette';
import { emitted, level, num, type Settings } from './state';

export interface Heard {
  e: Emission;
  /** 聞こえる周波数 [Hz]（警笛は 2 つ、低い順）と、音圧レベル [dB] */
  freqs: number[];
  level: number;
  /** 音源が出したときの周波数 [Hz]。警笛は高いほう */
  base: number;
  /** 元の音より高い（1）・同じ（0）・低い（−1） */
  sign: -1 | 0 | 1;
}

/** since は、鳴り始めからの時間 [s]（サイレンのピーとポーの順を決める） */
export function hear(s: Settings, rs: readonly Emission[], since: number): Heard[] {
  return rs.map((e) => {
    const src = emitted(s, since - e.delay),
      k = Math.abs(e.ratio);
    return {
      e,
      freqs: src.map((f) => f * k),
      level: level(s, e),
      base: src[src.length - 1],
      sign: pitchSign(e.ratio),
    };
  });
}

/** 代表の周波数の表記 [Hz] */
export const topFreq = (h: Heard): string => num(h.freqs[h.freqs.length - 1]);

/** 元の音との差を言う文。sign は文の色 */
export function describe(hs: readonly Heard[]): { text: string; sign: -1 | 0 | 1 } {
  const h = hs[0];
  if (!h) return { text: 'まだ届いていない', sign: 0 };
  if (hs[1]) return { text: '2 つの音が重なっている', sign: 0 };
  const d = (Math.abs(h.e.ratio) - 1) * 100,
    a = Math.abs(d);
  if (a < 0.1) return { text: '元の音と同じ高さ', sign: 0 };
  return {
    text: `元の音（${num(h.base)} Hz）より ${a.toFixed(a < 100 ? 1 : 0)} % ${d > 0 ? '高い' : '低い'}`,
    sign: d > 0 ? 1 : -1,
  };
}
