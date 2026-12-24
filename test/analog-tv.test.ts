/** アナログテレビのページ: 信号、受像機、条件の行と「もしも」、映像の持ち方 */
import { describe, expect, it } from 'vitest';
import { STEPS } from '../src/tools/analog-tv/how';
import {
  ACT,
  BURST,
  BURST_END,
  FIELD,
  FRAME,
  FS,
  LINES,
  type Picture,
  PW,
  RING,
  rowOf,
  Signal,
  SPL,
  SYNC,
  syncFrame,
} from '../src/tools/analog-tv/ntsc';
import {
  ALL,
  CASES,
  type CaseId,
  caseOf,
  condOf,
  DEFAULTS,
  isGood,
  type Key,
  matchCase,
} from '../src/tools/analog-tv/params';
import { PICS } from '../src/tools/analog-tv/pictures';
import { delayOf, type Line, snOf } from '../src/tools/analog-tv/receiver';
import { Tv, VIEW } from '../src/tools/analog-tv/tv';
import { Clip, stillPicture, VR, VW } from '../src/tools/analog-tv/video';

const PH = 484;
/** 1 色の絵の画素 */
const solid = (w: number, h: number, [r, g, b]: readonly number[]): Uint8ClampedArray => {
  const o = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < o.length; i += 4) o.set([r, g, b, 255], i);
  return o;
};
/** 真ん中に白い縦線のある黒い絵 */
const bar = (): Uint8ClampedArray => {
  const o = solid(PW, PH, [0, 0, 0]);
  for (let y = 0; y < PH; y++) for (let x = 370; x < 384; x++) o.set([255, 255, 255, 255], (y * PW + x) * 4);
  return o;
};
const at = (id: CaseId) => condOf({ ...DEFAULTS, ...caseOf(id).set }, id === 'none');
/** 絵を映して何画面か進め、選んだ走査線を返す */
function watch(pic: Picture, id: CaseId = 'good', fields = 8): { tv: Tv; line: Line } {
  const tv = new Tv();
  tv.show(pic);
  tv.set(at(id));
  tv.advance(FIELD * fields);
  return { tv, line: tv.held as Line };
}
/** 絵の範囲の平均の色 */
function mean(l: Line): number[] {
  const s = [0, 0, 0];
  for (let x = 200; x < 850; x++) for (let k = 0; k < 3; k++) s[k] += l.rgb[x * 4 + k] / 650;
  return s;
}
/** 明るさの分散 */
function spread(l: Line): number {
  const v = Array.from(l.y.subarray(200, 850));
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
}
/** 表の行 row の、赤の成分が最も明るい所 */
const peak = (tv: Tv, row: number): number => {
  let best = 0;
  for (let x = 0; x < SPL; x++) if (tv.ras[(row * SPL + x) * 4] > tv.ras[(row * SPL + best) * 4]) best = x;
  return best;
};

describe('NTSC の信号', () => {
  it('走査線とフィールドの速さが規格の値になる', () => {
    expect(FS / SPL).toBeCloseTo(15734.27, 1);
    expect(FS / FIELD).toBeCloseTo(59.94, 2);
    expect((SYNC / FS) * 1e6).toBeCloseTo(4.7, 1);
    expect((BURST - 0) / 4).toBe(19);
    expect((BURST_END - BURST) / 4).toBe(9);
  });
  it('水平同期は 1 本ごとに、垂直同期は長い合図で入る', () => {
    const s = syncFrame();
    const low = (line: number): number => s.subarray(line * SPL, (line + 1) * SPL).filter((v) => v < -0.2).length;
    expect(low(100)).toBe(SYNC);
    expect(low(0)).toBe(66);
    expect(low(4)).toBeGreaterThan(700);
    expect(s).toHaveLength(FRAME);
  });
  it('絵の 484 行を 2 つのフィールドに 1 行おきに割り当てる', () => {
    const rows = [new Set<number>(), new Set<number>()];
    for (let l = 0; l < LINES; l++) {
      const r = rowOf(l);
      if (r) rows[r.odd].add(r.row);
    }
    expect(rows[0].size).toBe(242);
    expect(rows[1].size).toBe(241);
  });
  it('色の副搬送波は 1 フレームごとに逆向きになる', () => {
    const s = new Signal();
    s.ensure(RING);
    const o = 100 * SPL + BURST + 5;
    expect(Math.abs(s.ring[o])).toBeCloseTo(0.2, 5);
    expect(s.ring[o + FRAME]).toBeCloseTo(-s.ring[o], 5);
  });
  it('動く映像はフィールドごとに進み、止めている間は同じ組を送る', () => {
    const seen: number[] = [];
    const s = new Signal();
    s.show({
      fields: 6,
      row(f, r) {
        if (r === 100) seen.push(f);
      },
    });
    s.ensure(FRAME * 4);
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 0, 1]);
    seen.length = 0;
    s.freeze = true;
    s.ensure(FRAME * 6);
    expect(seen).toEqual([0, 1, 0, 1]);
    seen.length = 0;
    s.freeze = false;
    s.skip();
    s.ensure(FRAME * 8);
    expect(seen).toEqual([4, 5]);
  });
});

describe('受像機', () => {
  it.each([[[200, 60, 50]], [[60, 160, 80]], [[60, 90, 200]], [[128, 128, 128]]])(
    'よく映る条件では %j が元の色に戻る',
    (rgb) => {
      const got = mean(watch(stillPicture(solid(PW, PH, rgb))).line);
      for (let k = 0; k < 3; k++) expect(Math.abs(got[k] - rgb[k])).toBeLessThan(8);
    },
  );
  it('電波が弱いと雑音が増え、電波がないと色が消える', () => {
    const pic = stillPicture(solid(PW, PH, [120, 120, 120]));
    const good = spread(watch(pic).line);
    const weak = spread(watch(pic, 'weak').line);
    expect(good).toBeLessThan(0.01);
    expect(weak).toBeGreaterThan(good * 5);
    expect(watch(pic, 'none').line.mono).toBe(true);
    expect(snOf(0) - snOf(-42)).toBeCloseTo(42, 6);
  });
  it('反射波は経路差のぶんだけ右にずれた薄い像になる', () => {
    const pic = stillPicture(bar());
    const y = watch(pic, 'ghost').line.y;
    const d = delayOf(750);
    expect(d).toBe(36);
    const main = ACT + 377;
    expect(y[main]).toBeGreaterThan(0.6);
    expect(y[main + d]).toBeGreaterThan(0.12);
    expect(y[main + d]).toBeLessThan(y[main] * 0.7);
    expect(Math.abs(y[main - d])).toBeLessThan(0.08);
  });
  it('水平同期が外れると縦の線がそろわず、合っていればそろう', () => {
    const pic = stillPicture(bar());
    const range = (id: CaseId): number => {
      const { tv } = watch(pic, id);
      const x = Array.from({ length: 60 }, (_, i) => peak(tv, VIEW.r0 + 100 + i));
      return Math.max(...x) - Math.min(...x);
    };
    /* 線の幅は 14 点 */
    expect(range('good')).toBeLessThan(14);
    expect(range('horiz')).toBeGreaterThan(200);
  });
  it('砂嵐のあとでよく映る条件に戻すと、すぐに同期が合う', () => {
    const { tv } = watch(stillPicture(bar()), 'none', 20);
    tv.set(at('good'), true);
    tv.advance(FIELD * 4);
    expect(Math.abs(peak(tv, VIEW.r0 + 200) - ACT - 377)).toBeLessThan(8);
  });
  it('垂直の周期が長い側では、行の端の値まで同期が合う', () => {
    const { max } = ALL.find((d) => d.k === 'vh') as (typeof ALL)[number];
    const drift = (vh: number): number => {
      const { tv } = watch(stillPicture(bar()));
      tv.set({ vh });
      tv.advance(FIELD * 4);
      const { row } = tv.beam;
      tv.advance(FIELD * 4);
      return Math.abs(tv.beam.row - row);
    };
    expect(drift(max)).toBeLessThanOrEqual(1);
    expect(drift(-9)).toBeGreaterThan(20);
  });
  it('白黒の理由を、カラーバーストを読めないときと色の濃さが 0 のときで分ける', () => {
    const { tv } = watch(stillPicture(solid(PW, PH, [200, 60, 50])));
    tv.set({ sat: 0 });
    tv.advance(FIELD * 2);
    const l = tv.held as Line;
    expect([l.mono, l.lost]).toEqual([true, false]);
    /* 濃さが 0 なら、色の細かい波は明るさに残らない */
    expect(spread(l)).toBeLessThan(0.01);
    expect(watch(stillPicture(bar()), 'none').line.lost).toBe(true);
  });
  it('フレームを飛ばしても色が変わらない', () => {
    const rgb = [200, 60, 50];
    const { tv } = watch(stillPicture(solid(PW, PH, rgb)));
    tv.skip();
    tv.advance(FIELD * 2);
    const got = mean(tv.held as Line);
    for (let k = 0; k < 3; k++) expect(Math.abs(got[k] - rgb[k])).toBeLessThan(6);
  });
  it('選んだ走査線へビームを移せる', () => {
    const { tv } = watch(stillPicture(bar()));
    tv.seek(300, 0.5);
    expect(Math.abs(tv.beam.row - 300)).toBeLessThanOrEqual(1);
    expect(tv.beam.x).toBeCloseTo(0.5, 2);
  });
});

describe('条件の行と「もしも」', () => {
  it('既定値はよく映る条件になる', () => {
    expect(isGood(condOf(DEFAULTS, false))).toBe(true);
  });
  it('「もしも」の値は行の範囲と刻みに収まり、選んだ行から同じ名前が引ける', () => {
    for (const c of CASES) {
      const v: Record<Key, number> = { ...DEFAULTS, ...c.set };
      for (const d of ALL) {
        expect(v[d.k as Key]).toBeGreaterThanOrEqual(d.min);
        expect(v[d.k as Key]).toBeLessThanOrEqual(d.max);
      }
      expect(matchCase(v, c.v === 'none')?.v).toBe(c.v);
    }
  });
  it('どの場面とも違う条件では、名前を付けない', () => {
    expect(matchCase({ ...DEFAULTS, hh: 1 }, false)).toBeNull();
    /* 反射波がなければ、経路差は映りに関わらない */
    expect(matchCase({ ...DEFAULTS, far: 300 }, false)?.v).toBe('good');
  });
});

describe('映像の持ち方', () => {
  it('動く映像は縮めて持っても色がほとんど変わらない', () => {
    const clip = new Clip();
    const px = solid(VW, VR, [200, 60, 50]);
    clip.add(px);
    expect(clip.fields).toBe(0);
    clip.add(px);
    expect(clip.fields).toBe(2);
    const row = [0, 1, 2].map(() => new Float32Array(PW)) as [Float32Array, Float32Array, Float32Array];
    clip.row(1, 100, ...row);
    const want = [0, 1, 2].map(() => new Float32Array(PW)) as [Float32Array, Float32Array, Float32Array];
    stillPicture(solid(PW, PH, [200, 60, 50])).row(1, 100, ...want);
    for (let k = 0; k < 3; k++) expect(row[k][400]).toBeCloseTo(want[k][400], 1.9);
  });
  it('選べる映像の名前が重ならない', () => {
    expect(new Set(PICS.map((p) => p.v)).size).toBe(PICS.length);
  });
});

describe('しくみ', () => {
  it('すべての工程に図があり、文に NaN が入らない', () => {
    for (const s of STEPS) expect(s.fig).toMatch(/^<svg viewBox="0 0 160 86"/);
    expect(STEPS.map((s) => s.fig).join('')).not.toContain('NaN');
  });
});
