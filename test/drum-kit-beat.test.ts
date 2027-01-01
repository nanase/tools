/** ドラムセットのビートとフィル: 譜面が両手両足で叩けること、フィルの入り方、ハイハットの開き具合 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lcgNr } from '../src/lib/num/rng';
import { BeatPlayer, type FillState } from '../src/tools/drum-kit/beats';
import { BEATS, FILLS, GROUPS } from '../src/tools/drum-kit/patterns';
import { type Beat, barsOf, cells, fillOf, fits, type Stroke, type Timed } from '../src/tools/drum-kit/score';

const beatOf = (k: string): Beat => {
  const b = BEATS.find((x) => x.k === k);
  if (!b) throw new Error(k);
  return b;
};
/** 同じ時刻の打をまとめる */
function together(list: readonly Timed[]): Stroke[][] {
  const at = new Map<number, Stroke[]>();
  for (const { t, s } of list) at.set(Math.round(t * 1000), [...(at.get(Math.round(t * 1000)) ?? []), s]);
  return [...at.values()];
}
const onFoot = (s: Stroke): boolean => s.id === 'kick' || !!s.foot;
/** 両手両足で叩けるか: 手は 2 つまでで左右が違い、同じ足と、同じ楽器を 2 度は使わない */
function playable(list: readonly Timed[]): void {
  for (const g of together(list)) {
    const hands = g.filter((s) => !onFoot(s)),
      fixed = hands.map((s) => s.hand).filter((h) => h !== undefined);
    expect(hands.length).toBeLessThanOrEqual(2);
    expect(new Set(fixed).size).toBe(fixed.length);
    expect(new Set(g.map((s) => `${s.id}${s.foot ?? ''}`)).size).toBe(g.length);
    /* ペダルを踏みながら、開いたハイハットは叩けない */
    expect(g.some((s) => s.foot) && g.some((s) => s.open)).toBe(false);
  }
}

describe('ビートの譜面', () => {
  it('16 種類以上あり、保存する名前は重ならない', () => {
    expect(BEATS.length).toBeGreaterThanOrEqual(16);
    expect(new Set(BEATS.map((b) => b.k)).size).toBe(BEATS.length);
    expect(new Set(BEATS.map((b) => b.name)).size).toBe(BEATS.length);
    expect(GROUPS.every((g) => g.beats.length > 0)).toBe(true);
  });
  it.each(BEATS.map((b) => [b.name, b] as const))('%s: どの行も 1 小節の長さで、両手両足で叩ける', (_, b) => {
    for (const rows of b.bars) {
      expect([...cells(rows)]).toEqual([b.beats * b.cut]);
      for (const r of Object.values(rows)) expect(r).toMatch(/^[1-9. ]+$/);
    }
    for (const bar of barsOf(b)) playable(bar);
  });
  it.each(BEATS.map((b) => [b.name, b] as const))('%s: 2〜4 小節の中で変化し、強弱がある', (_, b) => {
    expect(b.bars.length).toBeGreaterThanOrEqual(2);
    expect(b.bars.length).toBeLessThanOrEqual(4);
    expect(new Set(b.bars.map((r) => JSON.stringify(r))).size).toBeGreaterThan(1);
    expect(new Set(barsOf(b).flatMap((l) => l.map((x) => x.s.v))).size).toBeGreaterThanOrEqual(3);
  });
  it('1 つの手で、0.1 秒より短い間隔では叩かない', () => {
    for (const b of BEATS) {
      const last: number[] = [-9, -9];
      barsOf(b)
        .flatMap((l, i) => l.map((x) => ({ ...x, t: ((x.t + i * b.beats) * 60) / b.bpm })))
        .forEach(({ t, s }) => {
          if (onFoot(s) || s.hand === undefined) return;
          expect(t - last[s.hand], `${b.k} ${t}`).toBeGreaterThan(0.1);
          last[s.hand] = t;
        });
    }
  });
  it('ハーフオープン・カップ・フロアタム・ハイハットのペダルも使う', () => {
    const used = new Set(BEATS.flatMap((b) => b.bars.flatMap((r) => Object.keys(r))));
    for (const k of ['half', 'cup', 'high', 'low', 'floor', 'edge', 'foot', 'open', 'ride', 'crash'])
      expect(used).toContain(k);
  });
});

describe('フィルの譜面', () => {
  it('6 種類以上あり、どれも 1 拍以上の長さで両手両足で叩ける', () => {
    expect(FILLS.length).toBeGreaterThanOrEqual(6);
    for (const f of FILLS) {
      expect([...cells(f.rows)]).toEqual([f.beats * f.cut]);
      playable(fillOf(f, BEATS[0]));
    }
  });
  it('どのビートにも、拍の分け方の合うフィルが 3 つ以上ある', () => {
    for (const b of BEATS) expect(FILLS.filter((f) => fits(b, f)).length, b.k).toBeGreaterThanOrEqual(3);
  });
  it('3 連符と 6/8 のビートには、ほかの分け方のフィルを使わない', () => {
    for (const k of ['shuffle', 'swing', 'six'])
      for (const f of FILLS.filter((x) => fits(beatOf(k), x))) expect(f.cut).toBe(beatOf(k).cut);
  });
});

describe('ビートの再生', () => {
  let now = 0,
    hits: { s: Stroke; at: number }[] = [],
    hats: { k: number; at: number }[] = [],
    fills: { s: FillState; at: number }[] = [],
    ends = 0;
  const make = (seed = 1): BeatPlayer =>
    new BeatPlayer(
      {
        now: () => now,
        strike: (s, at) => hits.push({ s, at }),
        open: (k, at) => hats.push({ k, at }),
        fill: (s) => fills.push({ s, at: now }),
        end: () => ends++,
      },
      lcgNr(seed),
    );
  const go = (sec: number): void => {
    for (const end = now + sec; now < end; now += 0.06) vi.advanceTimersByTime(60);
  };
  const crashes = (): number[] => hits.filter((h) => h.s.id === 'crash').map((h) => h.at);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { hidden: false });
    now = 0;
    hits = [];
    hats = [];
    fills = [];
    ends = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const LEAD = 0.35,
    rock = beatOf('rock'),
    bar = (rock.beats * 60) / rock.bpm;

  it('小節をつないで予約し、1 拍目のクラッシュは始めるときだけ叩く', () => {
    const p = make();
    p.start(rock);
    go(bar * 8);
    expect(crashes()).toEqual([LEAD]);
    expect(hits.every((h, i) => !i || h.at >= hits[i - 1].at - 1e-9)).toBe(true);
    const on = (t: number, id: string) => hits.filter((h) => Math.abs(h.at - t) < 1e-6 && h.s.id === id);
    expect(on(LEAD, 'hat')).toHaveLength(0);
    expect(on(LEAD + bar, 'hat')).toHaveLength(1);
    expect(on(LEAD + bar * 4, 'kick')).toHaveLength(1);
    expect(hats.map((h) => h.k)).toContain(2);
    expect(fills).toEqual([]);
    p.stop();
    const n = hits.length;
    go(1);
    expect(hits).toHaveLength(n);
  });

  it('フィルは今の小節の終わりに入り、次の 1 拍目でクラッシュを打って元のビートに戻る', () => {
    const p = make();
    p.start(rock);
    go(LEAD + bar * 1.1);
    p.fill();
    expect(fills.map((f) => f.s)).toEqual(['wait']);
    go(bar * 2);
    const end = LEAD + bar * 2;
    expect(fills.map((f) => f.s)).toEqual(['wait', 'on', 'off']);
    expect(fills[2].at).toBeGreaterThanOrEqual(end);
    expect(fills[2].at).toBeLessThan(end + 0.13);
    expect(crashes()).toHaveLength(2);
    expect(crashes()[1]).toBeCloseTo(end, 6);
    /* 戻った後は、譜面の次の小節 */
    const third = barsOf(rock)[2].filter((x) => x.t > 0),
      got = hits.filter((h) => h.at > end + 1e-6 && h.at < end + bar - 1e-6);
    expect(got.map((h) => [h.s.id, h.s.v])).toEqual(third.map((x) => [x.s.id, x.s.v]));
  });
  it('小節の残りが短いときは、次の小節の終わりに入れる', () => {
    const p = make();
    p.start(rock);
    go(LEAD + bar * 0.9);
    p.fill();
    go(bar * 1.5);
    expect(crashes()).toHaveLength(2);
    expect(crashes()[1]).toBeCloseTo(LEAD + bar * 2, 6);
  });
  it.each(BEATS.map((b) => [b.name, b] as const))(
    '%s: 小節のどこで頼んでも、フィルは予約済みの打に重ならない',
    (_, b) => {
      const len = (b.beats * 60) / b.bpm;
      for (const part of [0.05, 0.3, 0.55, 0.8]) {
        now = 0;
        hits = [];
        fills = [];
        const p = make(part * 100);
        p.start(b);
        go(LEAD + len * (1 + part));
        p.fill();
        go(len * 2.5);
        p.stop();
        playable(hits.map((h) => ({ t: h.at, s: h.s })));
        expect(hits.every((h, i) => !i || h.at >= hits[i - 1].at - 1e-9)).toBe(true);
        expect(fills.map((f) => f.s).slice(0, 3)).toEqual(['wait', 'on', 'off']);
      }
    },
  );
  it('自動のフィルは 4 小節ごとに入り、続けて同じものを使わない', () => {
    const p = make(),
      b = beatOf('sixteen'),
      len = (b.beats * 60) / b.bpm;
    p.every = 4;
    p.start(b);
    go(LEAD + len * 33);
    const c = crashes();
    expect(c).toHaveLength(9);
    c.slice(1).forEach((t, i) => {
      expect(t).toBeCloseTo(LEAD + len * 4 * (i + 1), 6);
    });
    /* 4 小節目の後ろ半分の打を比べる */
    const shape = (i: number) =>
      JSON.stringify(
        hits
          .filter((h) => h.at > LEAD + len * (4 * i + 3) - 1e-6 && h.at < LEAD + len * 4 * (i + 1) - 1e-6)
          .map((h) => [(h.at - LEAD - len * (4 * i + 3)).toFixed(3), h.s.id, h.s.v]),
      );
    for (let i = 1; i < 8; i++) expect(shape(i)).not.toBe(shape(i - 1));
    /* 頼んでいないので、待っている表示は出さない */
    expect(fills.map((f) => f.s)).not.toContain('wait');
  });
  it('開いたハイハットは、フィルに入るときに閉じる', () => {
    const p = make(),
      b = beatOf('four'),
      len = (b.beats * 60) / b.bpm;
    p.start(b);
    go(LEAD + len * 1.02);
    p.fill();
    go(len * 1.5);
    const from = fills.find((f) => f.s === 'on')?.at ?? 0,
      before = hats.filter((h) => h.at <= from + 0.01).at(-1);
    expect(before?.k).toBe(0);
  });
  it('止まっているときは、フィルとクラッシュだけを叩いて終わる', () => {
    const p = make();
    p.solo(rock);
    expect(p.playing).toBe(true);
    go(6);
    expect(p.playing).toBe(false);
    expect(ends).toBe(1);
    expect(fills.map((f) => f.s)).toEqual(['wait', 'on', 'off']);
    expect(crashes()).toHaveLength(1);
    expect(hits.at(-1)?.at).toBe(crashes()[0]);
    expect(hits.some((h) => h.s.id === 'hat')).toBe(false);
  });
  it('ペダルで閉じたハイハットは、半拍たつと少し開く', () => {
    const p = make(),
      b = beatOf('swing');
    p.start(b);
    go(3);
    const shut = hats.findIndex((h) => h.k === 0);
    expect(hats[shut + 1]).toEqual({ k: 1, at: expect.closeTo(hats[shut].at + 30 / b.bpm, 6) });
  });
});
