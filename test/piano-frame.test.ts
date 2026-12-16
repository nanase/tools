import { describe, expect, it } from 'vitest';
import { strikeRatio } from '../src/lib/acoustics/piano/model';
import { KEY_HI, KEY_LO, lengthOf, PIANO_TYPES } from '../src/lib/acoustics/piano/strings';
import { FRONT_Y, PIN_GAP, sceneSvg, TUNE_Y } from '../src/tools/piano/frame';
import { drawLens, stringSpan, stringX } from '../src/tools/piano/keys';

const KEYS = Array.from({ length: KEY_HI - KEY_LO + 1 }, (_, i) => i + KEY_LO);

/** 大きさ t のピアノの、弦の図の寸法（keys.ts と同じ作り方） */
function geoOf(t: (typeof PIANO_TYPES)[number]) {
  const Ls = KEYS.map((k) => lengthOf(k, t)),
    len = drawLens(Ls);
  return {
    x: KEYS.map(stringX),
    bridge: KEYS.map((_, i) => FRONT_Y - len[i]),
    hit: KEYS.map((k, i) => FRONT_Y - strikeRatio(k) * len[i]),
  };
}

/** SVG の属性 d・cx・cy の座標（path は絶対座標の点だけを拾う。響板の形で切る木目は除く） */
function coords(svg: string): { xs: number[]; ys: number[] } {
  const xs: number[] = [],
    ys: number[] = [];
  for (const [, d] of svg.replace(/<path class="pno-grain"[^>]*>/, '').matchAll(/ d="([^"]*)"/g))
    for (const [, x, y] of d.matchAll(/[MLQ](-?[\d.]+) (-?[\d.]+)/g)) {
      xs.push(Number(x));
      ys.push(Number(y));
    }
  for (const [, a, v] of svg.matchAll(/ (cx|cy)="([^"]*)"/g)) (a === 'cx' ? xs : ys).push(Number(v));
  return { xs, ys };
}

describe('弦の図の動かない部分', () => {
  for (const t of PIANO_TYPES)
    it(`${t.v}: ケース・鉄骨・ピンが図の中に収まり、数の欠けがない`, () => {
      const { back, front } = sceneSvg(geoOf(t)),
        svg = back + front,
        { xs, ys } = coords(svg);
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      expect(xs.length).toBeGreaterThan(1000);
      /* ケースの左右の辺（響板の外周から外へ 5.4）は、図の左右の端に 1 未満だけかかる */
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(-1);
      expect(Math.max(...xs)).toBeLessThanOrEqual(1001);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
      /* ケースは鍵盤（y 268）の手前まで */
      expect(Math.max(...ys)).toBeLessThanOrEqual(266);
    });
  it('弦を描く長さは、長い弦ほど長く、最も長い弦で 212', () => {
    const len = drawLens(KEYS.map((k) => lengthOf(k, PIANO_TYPES[0])));
    expect(len[0]).toBeCloseTo(212, 9);
    for (let i = 1; i < len.length; i++) expect(len[i]).toBeLessThan(len[i - 1]);
  });
  it('弦は半音ごとに等間隔で、鍵盤の左右の端の内側', () => {
    expect(stringX(KEY_LO)).toBeCloseTo(6 + 988 / 88 / 2, 9);
    expect(stringX(KEY_HI) - stringX(KEY_HI - 1)).toBeCloseTo(988 / 88, 9);
  });
  for (const t of PIANO_TYPES)
    it(`${t.v}: 描いた弦の全長（ヒッチピン〜チューニングピン）を押すと打鍵になり、鍵盤とは重ならない`, () => {
      for (const y of geoOf(t).bridge) {
        const [y0, y1] = stringSpan(y);
        expect(y0).toBeLessThanOrEqual(y - PIN_GAP);
        expect(y0).toBeGreaterThanOrEqual(0);
        for (const ty of TUNE_Y) expect(y1).toBeGreaterThanOrEqual(ty);
        /* 鍵盤の上端は y 268 */
        expect(y1).toBeLessThan(268);
      }
    });
});
