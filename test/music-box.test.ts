import { describe, expect, it } from 'vitest';
import { ART } from '../src/data/card-art';
import type { FNote } from '../src/lib/music/midi-file';
import { noteHz } from '../src/lib/music/note';
import type { Smf } from '../src/lib/music/smf';
import { Deck } from '../src/tools/music-box/deck';
import { FULL, Machine } from '../src/tools/music-box/machine';
import { cleanName, defaultName, dropMine, MAX_MINE, type Mine, putMine, readMine } from '../src/tools/music-box/mine';
import { BAR_RATIO, FAN_RATIO } from '../src/tools/music-box/shapes';
import { SONGS } from '../src/tools/music-box/songs';
import { barsIn, seconds, shiftFor, take } from '../src/tools/music-box/take';
import { modes, render, TONE, type Tone, type Tooth, toothFor } from '../src/tools/music-box/tooth';
import {
  beside,
  COUNT,
  copy,
  dead,
  HIGH,
  LOW,
  NEED,
  type Pin,
  pack,
  preset,
  retune,
  same,
  samePins,
  snap,
  unpack,
  type Work,
} from '../src/tools/music-box/work';

const at = (k: number, ...us: number[]): Pin[] => us.map((u) => ({ k, u }));
const blank = (pins: Pin[] = []): Work => ({ ...preset('none'), pins });

describe('歯の振動', () => {
  const beam = (mu: number): Tooth => {
    const t = { L: 0.0178, h: 3.5e-4, b: 8.2e-4, m: 0 };
    return { ...t, m: mu * 7850 * t.L * t.h * t.b };
  };
  it('おもりのない梁の最も低い振動数は、教科書の式と合う', () => {
    const t = beam(0),
      k = t.h * Math.sqrt(2.06e11 / (12 * 7850));
    expect(modes(t)[0].f).toBeCloseTo((3.516 * k) / (2 * Math.PI * t.L ** 2), 0);
  });
  it.each([
    [0, 6.27, 17.55],
    [0.2, 6.97, 20.5],
    [1, 10.4, 32.7],
  ])('おもりの割合 %s で、高い振動の比が文献の値と合う', (mu, second, third) => {
    const [a, b, c] = modes(beam(mu));
    expect(Math.abs(b.f / a.f / second - 1)).toBeLessThan(0.01);
    expect(Math.abs(c.f / a.f / third - 1)).toBeLessThan(0.01);
  });
  it('どの高さの歯も、決めた高さで鳴る', () => {
    for (let n = LOW; n <= HIGH; n++) {
      const t = toothFor(noteHz(n));
      expect(Math.abs(1200 * Math.log2(modes(t, 1)[0].f / noteHz(n)))).toBeLessThan(0.1);
      expect(t.L).toBeLessThan(0.021);
    }
  });
});

describe('音色', () => {
  const SR = 24000,
    F = 880;
  const wave = (o: Partial<Tone> = {}): Float32Array => {
    const t = { ...TONE, ...o };
    return render(modes(toothFor(F, t.thick), 4, t.at / 1000), SR, t);
  };
  const power = (d: Float32Array, a: number, b: number): number =>
    d.subarray(Math.round(a * SR), Math.round(b * SR)).reduce((s, v) => s + v * v, 0) / ((b - a) * SR);
  /** 周波数 f の成分の大きさ */
  const level = (d: Float32Array, f: number, a = 0.005, b = 0.045): number => {
    let re = 0,
      im = 0;
    for (let i = Math.round(a * SR); i < b * SR; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i / SR - a)) / (b - a));
      re += w * d[i] * Math.cos((2 * Math.PI * f * i) / SR);
      im += w * d[i] * Math.sin((2 * Math.PI * f * i) / SR);
    }
    return Math.hypot(re, im);
  };
  const second = (o: Partial<Tone> = {}): number => {
    const t = { ...TONE, ...o },
      [a, b] = modes(toothFor(F, t.thick), 4, t.at / 1000),
      d = wave(o);
    return level(d, b.f) / level(d, a.f);
  };
  it.each([0.25, 0.35, 0.5])('厚み %s mm でも、どの歯も決めた高さで鳴る', (thick) => {
    for (let n = LOW; n <= HIGH; n += 4)
      expect(Math.abs(modes(toothFor(noteHz(n), thick), 1)[0].f / noteHz(n) - 1)).toBeLessThan(1e-4);
  });
  it('厚い歯ほどおもりが重く、高い振動の比が大きい', () => {
    const at = (thick: number): [number, number] => {
        const t = toothFor(F, thick),
          [a, b] = modes(t, 2);
        return [t.m, b.f / a.f];
      },
      [thin, thickOne] = [at(0.35), at(0.5)];
    expect(thickOne[0]).toBeGreaterThan(thin[0]);
    expect(thickOne[1]).toBeGreaterThan(thin[1]);
  });
  it('高い振動の強さは、その振動だけを dB の値のとおりに変える', () => {
    expect(20 * Math.log10(second({ high: -12, click: -40 }) / second({ click: -40 }))).toBeCloseTo(-12, 0);
  });
  it('ピンが当たる位置を変えると、高い振動の割合が変わる', () => {
    expect(second({ at: 2 }) / second()).toBeLessThan(0.7);
  });
  it('余韻の長さを延ばすと、音が長く残る', () => {
    const rest = (ring: number): number => {
      const d = wave({ ring, beat: 0 });
      return power(d, 0.6, 0.7) / power(d, 0.1, 0.2);
    };
    expect(rest(200)).toBeGreaterThan(rest(100) * 2);
    expect(rest(50)).toBeLessThan(rest(100) / 2);
  });
  it('うなりは、決めた速さで音を弱めて戻す', () => {
    /* 880 Hz で 1 秒に 5 × 0.88 回。半周期で最も弱く、1 周期で戻る */
    const T = 1 / (5 * 0.88),
      gain = (t: number): number =>
        power(wave({ beat: 100, rate: 5 }), t - 0.01, t + 0.01) / power(wave({ beat: 0 }), t - 0.01, t + 0.01);
    expect(gain(T / 2)).toBeLessThan(0.05);
    expect(gain(T)).toBeGreaterThan(0.8);
  });
  it('箱の響きの強さを 0 % にすると、箱なしと同じ音になる', () => {
    expect(wave({ body: 0 })).toEqual(wave({ box: 'none' }));
  });
  it('どの端の値でも、波形が数のまま終わりで消える', () => {
    for (const o of [
      { ring: 250, thick: 0.25 },
      { ring: 20, at: 3 },
      { size: 200, body: 150, high: 40, click: 18 },
      { box: 'none' as const, size: 50, body: 0 },
    ]) {
      const t = { ...TONE, ...o },
        d = render(modes(toothFor(noteHz(LOW), t.thick), 4, t.at / 1000), SR, t);
      expect(d.every(Number.isFinite)).toBe(true);
      expect(d.length).toBeLessThanOrEqual(8 * SR);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-3);
    }
  });
});

describe('内蔵の曲', () => {
  it.each(SONGS.map((s) => s.id))('%s は 23 本の歯で、すべてのピンが鳴る', (id) => {
    const w = preset(id);
    expect(w.teeth).toHaveLength(COUNT);
    expect(w.teeth).toEqual([...w.teeth].sort((a, b) => a - b));
    expect(w.pins.length).toBeGreaterThan(40);
    expect(dead(w.pins).size).toBe(0);
    expect(unpack(pack(w))).not.toBeNull();
  });
});

describe('ピンの編集', () => {
  it('同じ歯の近すぎるピンは鳴らず、ほかの歯のピンとは関係しない', () => {
    const near = at(3, 0.2, 0.2 + NEED * 0.5, 0.2 + NEED * 1.1),
      other = at(4, 0.2 + NEED * 0.5);
    expect([...dead([...near, ...other])]).toEqual([near[1]]);
  });
  it('円筒の継ぎ目をまたいで近いピンも鳴らない', () => {
    const [a, b] = at(0, 0.5, 0.999),
      c = { k: 0, u: 0.002 };
    expect([...dead([a, b, c])]).toEqual([c]);
  });
  it('拍を等分した所へ寄せる', () => {
    const { grid } = blank(),
      half = (grid[3].u + grid[4].u) / 2;
    expect(snap(grid, half + 0.002, 2)).toBeCloseTo(half, 9);
    expect(snap(grid, half + 0.002, 0)).toBeCloseTo(half + 0.002, 9);
    expect(snap(grid, -1, 4)).toBeGreaterThanOrEqual(0);
    expect(snap(grid, 2, 4)).toBeLessThan(1);
  });
  it('図の左端に打ったピンも、頭から演奏した 1 周目に鳴る', () => {
    const got: number[] = [],
      m = new Machine({ pluck: (k) => got.push(k), damp: () => undefined });
    m.load(blank(at(7, snap(blank().grid, 0, 1))), true);
    m.play(true);
    for (let i = 0; i < 60; i++) m.advance(1 / 60);
    expect(got).toEqual([7]);
  });
  it('拍の長さが途中で変わっても、次と前の刻みへ順に進む', () => {
    const grid = [0.02, 0.05, 0.08, 0.28, 0.98].map((u) => ({ u, bar: 0 })),
      go = (from: number, dir: 1 | -1): number[] => {
        const out = [from];
        for (let i = 0; i < 30; i++) {
          const v = beside(grid, out[out.length - 1], 2, dir);
          if (v === out[out.length - 1]) break;
          out.push(v);
        }
        return out.map((v) => Math.round(v * 1e6) / 1e6);
      },
      all = [0.02, 0.035, 0.05, 0.065, 0.08, 0.18, 0.28, 0.63, 0.98];
    expect(go(0.02, 1)).toEqual(all);
    expect(go(0.98, -1)).toEqual([...all].reverse());
  });
  it('歯の音を変えると、低い順に並べ直してピンも付いていく', () => {
    const w = blank(at(0, 0.1).concat(at(1, 0.2)));
    w.teeth = [60, 61, ...w.teeth.slice(2)];
    expect(retune(w, 0, 2)).toBe(1);
    expect(w.teeth.slice(0, 2)).toEqual([61, 62]);
    expect(w.pins.map((p) => p.k)).toEqual([1, 0]);
    expect(retune({ ...w, teeth: Array(COUNT).fill(LOW) }, 0, -1)).toBe(0);
  });
});

describe('保存の形', () => {
  const good = pack(preset('joy'));
  it('書いて読むと元に戻る', () => {
    const w = unpack(JSON.parse(JSON.stringify(good)));
    expect(w && same(w, preset('joy'))).toBe(true);
  });
  it.each([
    ['空', null],
    ['歯が足りない', { ...good, teeth: good.teeth.slice(1) }],
    ['歯が音域の外', { ...good, teeth: [LOW - 1, ...good.teeth.slice(1)] }],
    ['ない歯のピン', { ...good, pins: [[COUNT, 0]] }],
    ['1 周を超えるピン', { ...good, pins: [[0, 1e6]] }],
    [
      '線の順が逆',
      {
        ...good,
        grid: [
          [9, 0],
          [3, 0],
        ],
      },
    ],
    ['1 周の時間が範囲の外', { ...good, rev: 5 }],
    ['数でない時間', { ...good, rev: Number.NaN }],
    ['知らない刻み', { ...good, div: 7 }],
  ])('%s なら読まない', (_, v) => {
    expect(unpack(v)).toBeNull();
  });
});

describe('自分の曲', () => {
  const w = preset('star');
  it('名前を整え、使っていない番号を付ける', () => {
    expect(cleanName('  朝の  曲 ')).toBe('朝の 曲');
    expect([...cleanName('🎵'.repeat(40))]).toHaveLength(24);
    expect(defaultName([{ name: '曲 1', work: pack(w) }])).toBe('曲 2');
  });
  it('同じ名前は上書きし、いっぱいなら新しい名前を断る', () => {
    let list: Mine[] = [];
    for (let i = 0; i < MAX_MINE; i++) list = putMine(list, `${i}`, w) ?? [];
    expect(list).toHaveLength(MAX_MINE);
    expect(putMine(list, '新しい', w)).toBeNull();
    expect(putMine(list, '3', preset('joy'))).toHaveLength(MAX_MINE);
    expect(dropMine(list, '3')).toHaveLength(MAX_MINE - 1);
  });
  it('壊れた曲だけを飛ばして読む', () => {
    const ok = { name: '残る', work: pack(w) };
    expect(readMine([null, { name: '壊れた', work: {} }, ok, ok, { name: ' ', work: pack(w) }])).toEqual([ok]);
  });
});

describe('曲ごとの編集', () => {
  const add = (w: Work): void => {
    w.pins.push({ k: 0, u: 0.5 });
  };
  it('ほかの曲を開いて戻っても、編集と取り消しが残る', () => {
    const d = new Deck<null>(blank());
    d.open('a', () => ({ work: blank() }));
    d.edit(add, 2);
    d.open('b', () => ({ work: blank() }));
    expect(d.changed).toBe(false);
    d.open('a', () => ({ work: preset('joy') }));
    expect(d.changed).toBe(true);
    expect(d.back()?.sel).toBe(2);
    expect(d.changed).toBe(false);
    expect(d.canUndo).toBe(false);
  });
  it('名前を付けて保存しても、残すとした元の曲は変わらない', () => {
    const d = new Deck<null>(blank());
    d.open('midi', () => ({ work: blank() }));
    d.edit(add, 0);
    d.saveAs('mine', true);
    expect(d.changed).toBe(false);
    d.edit(add, 0);
    d.open('midi', () => ({ work: blank() }));
    expect(d.work.pins).toHaveLength(1);
  });
});

describe('MIDI から円筒へ', () => {
  /** 4/4 で bars 小節、テンポ 120（1 小節 2 秒）の曲 */
  const smf = (bars: number, over: Partial<Smf> = {}): Smf => ({
    ev: [],
    bpm: 120,
    tempo: [[0, 1]],
    starts: Array.from({ length: bars }, (_, i) => i * 4),
    end: bars * 4,
    chans: [0],
    names: [''],
    sig: [[0, 4, 4]],
    ...over,
  });
  const notes = (...ns: [t: number, n: number][]): FNote[] => ns.map(([t, n]) => ({ t, d: 0.5, n, v: 90 }));

  it('1 周に入る小節の数と時間を数える', () => {
    expect(seconds(smf(40), 0, 10)).toBeCloseTo(20, 9);
    expect(barsIn(smf(40), 0, 24)).toBe(11);
    expect(barsIn(smf(4), 2, 24)).toBe(2);
    expect(barsIn(smf(40, { bpm: 10 }), 0, 12)).toBe(1);
  });
  it('範囲の中の音だけを、時刻の順に打つ', () => {
    const r = take(smf(20), notes([0, 72], [4, 74], [8, 76], [44, 77]), 0, 1, 10);
    expect(r.all).toBe(2);
    expect(r.work.pins.map((p) => r.work.teeth[p.k])).toEqual([74, 76]);
    expect(r.work.teeth).toHaveLength(COUNT);
    expect(r.work.rev).toBe(21);
    expect(unpack(pack(r.work))).not.toBeNull();
  });
  it('音域の外の音は、オクターブを変えて入れる', () => {
    const low = notes([0, 40], [4, 45], [8, 47]),
      s = shiftFor(smf(10), low, 0, 10);
    expect(s).toBe(24);
    expect(take(smf(10), low, s, 0, 10).folded).toBe(0);
    expect(take(smf(10), low, 0, 0, 10)).toMatchObject({ folded: 3, all: 3 });
  });
  it('同じ音の連打は、歯を増やして打ち分ける', () => {
    const r = take(smf(12), notes(...Array.from({ length: 16 }, (_, i): [number, number] => [i / 4, 79])), 0, 0, 12);
    expect(r.tooClose + r.noTooth).toBe(0);
    expect(new Set(r.work.pins.map((p) => p.k)).size).toBeGreaterThan(1);
    expect(dead(r.work.pins).size).toBe(0);
  });
  it('歯が足りなければ、旋律を残して伴奏を省く', () => {
    const many: [number, number][] = [];
    for (let i = 0; i < 30; i++) many.push([i, 95 - (i % 12)], [i, 57 + i]);
    const r = take(smf(12), notes(...many.filter(([, n]) => n <= HIGH)), 0, 0, 12),
      us = new Set(r.work.pins.filter((p) => r.work.teeth[p.k] >= 84).map((p) => p.u.toFixed(5)));
    expect(us.size).toBe(30);
    expect(r.work.pins.length + r.noTooth + r.tooClose).toBe(r.all);
  });
  it('8 分の 6 では、付点 4 分ごとに線を引く', () => {
    const r = take(smf(4, { sig: [[0, 6, 8]], starts: [0, 3, 6, 9], end: 12 }), notes([0, 72]), 0, 0, 4);
    expect(r.work.grid).toHaveLength(9);
    expect(r.work.div).toBe(3);
  });
});

describe('取り消しと編集前の曲', () => {
  const add = (w: Work): void => {
    w.pins.push({ k: 0, u: 0.5 });
  };
  const opened = (w: Work): Deck<number> => {
    const d = new Deck<number>(blank());
    d.open('midi', () => ({ work: w }));
    return d;
  };
  it('名前を付けて保存した曲の取り消しと編集は、元の曲に及ばない', () => {
    const d = opened(blank());
    d.edit(add, 0, 1);
    d.saveAs('mine', true);
    const s = d.back();
    expect(s?.more).toBeNull();
    d.edit(add, 0);
    d.edit(add, 0);
    d.open('midi', () => ({ work: blank() }));
    d.back();
    expect(d.work.pins).toHaveLength(0);
  });
  it('範囲の選び直しを取り消すと、編集前の曲も戻る', () => {
    const first = preset('joy'),
      d = opened(copy(first));
    d.replace(preset('star'), 0, 5);
    expect(d.changed).toBe(false);
    expect(d.back()?.more).toBe(5);
    expect(same(d.base, first)).toBe(true);
    expect(d.changed).toBe(false);
  });
  it('ピンの取り消しでは、後から変えた 1 周の時間を残す', () => {
    const d = opened(blank());
    d.edit(add, 0);
    d.work.rev = 40;
    d.back();
    expect(d.work.pins).toHaveLength(0);
    expect(d.work.rev).toBe(40);
    expect(samePins(d.work, d.base)).toBe(true);
    expect(d.changed).toBe(true);
  });
});

describe('機械の動き', () => {
  const run = (w: Work, sec: number, dt = 1 / 60) => {
    const log: { k: number; t: number; damp: boolean }[] = [];
    let t = 0;
    const m = new Machine({
      pluck: (k, late) => log.push({ k, t: t - late, damp: false }),
      damp: (k, late) => log.push({ k, t: t - late, damp: true }),
    });
    m.rev = w.rev;
    m.spring = FULL;
    m.load(w, true);
    log.length = 0;
    m.play(true);
    while (t < sec) {
      t += dt;
      m.advance(dt);
    }
    return { m, log, plucks: log.filter((x) => !x.damp) };
  };
  it('円筒の 1 周で、打ったピンがすべて 1 回ずつ鳴る', () => {
    const w = preset('elise'),
      { m, plucks } = run(w, 0);
    let t = 0;
    while (m.u < 1 && t++ < 5000) m.advance(1 / 60);
    expect(plucks).toHaveLength(0);
    const again = run(w, t / 60);
    expect(again.m.u).toBeGreaterThanOrEqual(1);
    expect(again.plucks.length).toBeGreaterThanOrEqual(w.pins.length);
    expect(again.plucks.length).toBeLessThanOrEqual(w.pins.length + 2);
  });
  it('コマの間隔が粗くても、鳴る時刻はほとんど変わらない', () => {
    const w = preset('star'),
      fine = run(w, 6, 1 / 240).plucks,
      rough = run(w, 6, 1 / 20).plucks;
    expect(rough.map((x) => x.k)).toEqual(fine.slice(0, rough.length).map((x) => x.k));
    /* 動き始めの加速の違いの分だけ、全体が少しずれる */
    const gap = rough.map((x, i) => x.t - fine[i].t);
    expect(Math.max(...gap) - Math.min(...gap)).toBeLessThan(0.03);
  });
  it('同じ歯をもう一度はじく直前に、音を止める', () => {
    const { log } = run(blank(at(5, 0.1, 0.2)), 6);
    expect(log.map((x) => x.damp)).toEqual([false, true, false]);
    expect(log[2].t - log[1].t).toBeGreaterThan(0);
    expect(log[2].t - log[1].t).toBeLessThan(0.5);
  });
  it('ぜんまいがほどけきると止まり、鳴らない', () => {
    const w = blank();
    const { m } = run(w, 5 * BAR_RATIO * w.rev * 1.4, 0.05);
    expect(m.playing).toBe(false);
    expect(m.spring).toBe(0);
    expect(m.u).toBeCloseTo(FULL * BAR_RATIO, 1);
  });
  it('歯車の比は、文献の歯数から決まる', () => {
    expect(BAR_RATIO).toBe(33 / 12);
    expect(FAN_RATIO).toBe(874);
  });
});

it('カードの動きは 4 秒で元に戻る', () => {
  expect(ART.mbx(4)).toBe(ART.mbx(0));
});
