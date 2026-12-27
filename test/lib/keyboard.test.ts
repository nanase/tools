/**
 * lib/music/keyboard.ts の鍵の並びが、まとめる前のピアノ・オルガンの実装と同じ値を返すことを固定する。
 * 参照の実装は、各ページにあったコピーをそのまま残したもの
 */

import { describe, expect, it } from 'vitest';
import { keySpan } from '../../src/lib/music/keyboard';
import { isBlack } from '../../src/lib/music/note';
import { keyRect } from '../../src/tools/piano/keys';

/* ---------- まとめる前のコピー ---------- */

/** ピアノの鍵の四角（88 鍵、白鍵 52） */
function pianoRect(key: number): [number, number, number, number] {
  const KX0 = 6,
    KX1 = 994,
    KY = 268,
    WH = 78,
    BH = 48;
  let wi = 0;
  for (let k = 21; k < key; k++) if (!isBlack(k)) wi++;
  const nw = 52,
    ww = (KX1 - KX0) / nw;
  if (!isBlack(key)) return [KX0 + wi * ww, KY, ww, WH];
  const bw = ww * 0.58;
  return [KX0 + wi * ww - bw / 2, KY, bw, BH];
}

/** オルガンの鍵の横の位置と幅（鍵盤 lo〜hi。ペダルは黒鍵の比 0.5） */
function organSpan(lo: number, hi: number, key: number, pedal: boolean): [number, number] {
  const KX0 = 46,
    KX1 = 994;
  let n = 0,
    wi = 0;
  for (let k = lo; k <= hi; k++)
    if (!isBlack(k)) {
      n++;
      if (k < key) wi++;
    }
  const ww = (KX1 - KX0) / n;
  if (!isBlack(key)) return [KX0 + wi * ww, ww];
  const bw = ww * (pedal ? 0.5 : 0.58);
  return [KX0 + wi * ww - bw / 2, bw];
}

describe('鍵盤の鍵の並び', () => {
  it('ピアノの 88 鍵の四角が写しと同じ', () => {
    for (let k = 21; k <= 108; k++) expect(keyRect(k)).toEqual(pianoRect(k));
  });

  it('オルガンの手鍵盤とペダルの鍵の位置と幅が写しと同じ', () => {
    for (const [lo, hi, pedal] of [
      [36, 96, false],
      [36, 91, false],
      [36, 67, true],
    ] as const)
      for (let k = lo; k <= hi; k++)
        expect(keySpan(lo, hi, k, 46, 994, pedal ? 0.5 : 0.58)).toEqual(organSpan(lo, hi, k, pedal));
  });

  it('白鍵は隙間なく並び、黒鍵は左の白鍵との境を中心に置く', () => {
    const [x0, w0] = keySpan(60, 72, 60, 0, 80),
      [x2, w2] = keySpan(60, 72, 62, 0, 80),
      [xb, wb] = keySpan(60, 72, 61, 0, 80);
    expect([x0, w0]).toEqual([0, 10]);
    expect([x2, w2]).toEqual([10, 10]);
    expect(xb + wb / 2).toBe(10);
    expect(wb).toBeCloseTo(5.8, 12);
  });
});
