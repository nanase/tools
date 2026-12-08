import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readLy } from '../scripts/score-ly';
import { keyAlt, upperNeighbor } from '../src/lib/music/expression';
import { parse } from '../src/lib/num/parse';
import { BODY_DEFAULT, makeBody, radiation, yTop } from '../src/tools/violin/body';
import { bowAngle, levelAngle } from '../src/tools/violin/figure';
import { LEVELS, levelOf } from '../src/tools/violin/params';
import { chordStrings, OPEN, planFromMarks, stringOf } from '../src/tools/violin/perform';
import { type PNote, touchSpan, untangle } from '../src/tools/violin/player';
import { barOf, PIECES, performPiece, pieceOf } from '../src/tools/violin/score';
import { loadScore } from '../src/tools/violin/scores/load';
import { decodeVoice } from '../src/tools/violin/scores/types';

describe('楽譜（LilyPond）', () => {
  it('相対音高・長さ・付点・タイ・スラー・3 連符を読む', () => {
    const src = "m = \\relative c'' { a4 b8.( c16) d4~ d8 \\times 2/3 { e8 f g } | <a, e' a>2 r2 }";
    const ns = readLy(src, 'm');
    expect(ns.map((x) => x.n[0])).toEqual([69, 71, 72, 74, 76, 77, 79, 69]);
    expect(ns[1].d).toBeCloseTo(0.75);
    expect(ns[1].slurOn).toBe(true);
    expect(ns[2].slurOff).toBe(true);
    /* タイでつながった音は 1 つ（4 分音符 + 8 分音符） */
    expect(ns[3].d).toBeCloseTo(1.5);
    expect(ns[4].d).toBeCloseTo(1 / 3);
    expect(ns[7].n).toEqual([69, 76, 81]);
  });
  it('曲のデータは、どの曲も声部と小節線を持ち、音はヴァイオリンの音域', async () => {
    for (const p of PIECES) {
      const d = await loadScore(p.file);
      expect(d.voices.length).toBeGreaterThan(0);
      expect(d.bars.length).toBeGreaterThan(10);
      const ns = d.voices.flat().flatMap((x) => x.n);
      /* G3 より低い音は、楽譜の誤りと思われる 1 音（アダージョ）だけ */
      expect(ns.filter((n) => n < 55).length).toBeLessThanOrEqual(1);
      expect(Math.max(...ns)).toBeLessThan(100);
      expect(barOf(d, d.bars[0] + 1e-3)).toBe(2);
    }
  });
  it('データの文字列を戻せる（強弱と松葉を含む）', () => {
    const ns = decodeVoice('0,480,65,62 480,960,160,64,69');
    expect(ns[0]).toMatchObject({ t: 0, d: 0.5, n: [62], slurOn: true, dyn: 'ppp' });
    expect(ns[1]).toMatchObject({ t: 0.5, d: 1, n: [64, 69], hair: '>', dyn: 'pp' });
  });
  it('元の .ly から作り直すと、データと同じ音になる（サラバンド）', async () => {
    const src = readFileSync(new URL('../src/tools/violin/scores/bwv1004-3.ly', import.meta.url), 'utf8'),
      ns = readLy(src, 'sarabanda').filter((x) => x.d > 0),
      d = await loadScore(pieceOf('sarabanda').file);
    expect(d.voices[0].length).toBe(ns.length);
    expect(d.voices[0].map((x) => x.n.join())).toEqual(ns.map((x) => x.n.join()));
  });
});

describe('演奏の規則', () => {
  it('弦の割り当て: 単音は低いポジション、和音は隣り合う弦', () => {
    expect(stringOf(55)).toBe(3);
    expect(stringOf(76)).toBe(0);
    expect(chordStrings([55, 62, 70])).toEqual([3, 2, 1]);
    /* 同じ弦にしか置けない 2 音は重音にできない */
    expect(chordStrings([55, 56])).toBeNull();
    /* 間の弦をとばして弾けないので、G4 と E5 は D 線の開放でなく D 線と A 線で弾く */
    expect(chordStrings([67, 76])).toEqual([2, 1]);
    /* 隣り合う弦に置けない 2 音は重音にできない */
    expect(chordStrings([66, 80])).toBeNull();
  });
  it('間の弦をとばした 2 本の弦には、同時に弓が触れない（どの曲も）', async () => {
    for (const p of PIECES) {
      const ns: PNote[] = performPiece(p, await loadScore(p.file), 'phrase', 1)
        .notes.map((x) => ({ ...x, c0: x.t, c1: x.t + x.d }))
        .sort((a, b) => a.t - b.t);
      untangle(ns);
      for (let j = 0; j < ns.length; j++)
        for (let i = j - 1; i >= Math.max(0, j - 64); i--) {
          if (Math.abs(ns[i].si - ns[j].si) < 2) continue;
          const [a0, a1] = touchSpan(ns[i]),
            [b0, b1] = touchSpan(ns[j]);
          expect(Math.min(a1, b1) - Math.max(a0, b0)).toBeLessThanOrEqual(1e-9);
        }
    }
  });
  it('トリルの上の音は調号に合わせる', () => {
    expect(upperNeighbor(69, keyAlt(1))).toBe(70);
    expect(upperNeighbor(69, keyAlt(-2))).toBe(71);
  });
  it('強弱の記号から予定の折れ線を作る', () => {
    const plan = planFromMarks(decodeVoice('0,960,192,62 960,960,16,64 960,960,384,65'));
    expect(plan.at(-1)?.[1]).toBe(5);
    expect(plan.some(([, v]) => v === -7)).toBe(true);
  });
  it('どの曲も、弦の範囲に収まる音を作る', async () => {
    for (const p of PIECES) {
      const perf = performPiece(p, await loadScore(p.file), 'phrase', 1);
      expect(perf.notes.length).toBeGreaterThan(50);
      for (const r of perf.notes) {
        expect(r.si).toBeGreaterThanOrEqual(0);
        expect(r.si).toBeLessThanOrEqual(3);
        expect(r.n).toBeGreaterThanOrEqual(OPEN[r.si]);
        expect(r.d).toBeGreaterThan(0);
      }
      expect(perf.end).toBeGreaterThan(30);
    }
  });
  it('楽譜どおりは、テンポの揺れがなく標準のテンポで進む', async () => {
    const p = pieceOf('sarabanda'),
      perf = performPiece(p, await loadScore(p.file), 'plain', 1);
    expect(perf.sec(24) - perf.sec(12)).toBeCloseTo((12 * 60) / p.qpm, 6);
  });
});

describe('胴', () => {
  it('シグネチャモードの近くでアドミタンスが大きく、弱音器で駒の山が下がる', () => {
    const b = makeBody(BODY_DEFAULT),
      m = makeBody({ ...BODY_DEFAULT, mute: 0.005 }),
      y = (bb: typeof b, f: number) => Math.hypot(yTop(bb, f).re, yTop(bb, f).im);
    expect(y(b, 541)).toBeGreaterThan(y(b, 350));
    expect(y(m, 2500)).toBeLessThan(y(b, 2500));
    const r = radiation(b, 1000, 0);
    expect(Number.isFinite(r.re) && Number.isFinite(r.im)).toBe(true);
  });
});

describe('図と入力', () => {
  it('弓の傾きは G 線から E 線へ単調に変わる', () => {
    const a = LEVELS.map((_, l) => levelAngle(l));
    for (let l = 1; l < 7; l++) expect(a[l]).toBeGreaterThan(a[l - 1]);
    expect(levelOf(0)).toBe(6);
    expect(bowAngle([0, 0, 0, 0], 0.3)).toBe(0.3);
  });
  it('β の欄は × L を読み飛ばす', () => {
    expect(parse('0.1 × L', '× L')).toBeCloseTo(0.1);
    expect(parse('0.12', '× L')).toBeCloseTo(0.12);
  });
});
