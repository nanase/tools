/**
 * J. オッフェンバック「地獄のオルフェ」（1858 年）のギャロップの旋律。
 * Bote & Bock 版のピアノ伴奏譜（1880 年ごろ、パブリックドメイン）の右手の上の音を手で写した。出典は SOURCES.md
 */
import type { ScoreNote } from './scores/types';

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/** 'a4:.5 f#5' のような 1 声部を音符にする。長さ [拍] は次に書くまで引き継ぎ、「(g#5)」は前打音 */
export function line(s: string): ScoreNote[] {
  const out: ScoreNote[] = [],
    /** 前打音の長さ [拍]。拍の直前に置く */
    grace = 0.12;
  let t = 0,
    d = 0.5;
  for (const w of s.trim().split(/[\s|]+/)) {
    const m = /^(\(?)([a-g])(#?)(\d)\)?(?::([\d.]+))?$/.exec(w);
    if (!m) throw new Error(`読めない音符です: ${w}`);
    const n = 12 * (Number(m[4]) + 1) + STEP[m[2]] + (m[3] ? 1 : 0);
    if (m[1]) {
      out.push({ t: t - grace, d: grace, n, h: 0 });
      continue;
    }
    if (m[5]) d = Number(m[5]);
    out.push({ t, d, n, h: 0 });
    t += d;
  }
  return out;
}
const A =
    'a4:.5 e5 e5 f#5 | (f#5) e5 d5 d5 f#5 | g5 b5 d6 b5 | b5 a5 a5:1 | b5:.5 c#5 c#5 b5 | a5 d5 d5 f#5 | (g#5) f#5 e5 f#5 e5 |',
  B = 'f#6:1 d6 | b5 a5 | a5:.5 e5 f#5 g5 | f#5 e5 d5:1 | f#6 d6 | b5 a5 | g#5:.5 a5 b5 c#6 |',
  C =
    'g5:2 | a5:.5 c6 b5 a5 | d6:1 d6 | d6:.5 e6 b5 c6 | a5:1 a5 | a5:.5 c6 b5 a5 | g5 g6 f#6 e6 | d6 c6 b5 a5 |' +
    'g5:2 | a5:.5 c6 b5 a5 | d6:1 d6 | d6:.5 e6 b5 c6 | a5:1 a5 | a5:.5 c6 b5 a5 | g5 d6 a5 b5 |',
  /** B から C へのつなぎ */
  JOIN = `${'d6:.5 a5 c#6 a5 |'.repeat(4)} d6:.75 d5:.25 d5:.75 d5:.25 | ${'d5:.75 d5:.25 d5:.75 d5:.25 |'.repeat(3)}`;
export const notes = (): ScoreNote[] =>
  line(`${A} (g#5) f#5 e5 f#5 e5 | ${A} e5 d5 d5:1 | ${B} e6:.5 d6 d6:1 | ${B} ${JOIN} ${C} g5:1 d5 | ${C} g5:1 g5`);
