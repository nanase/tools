import { describe, expect, it } from 'vitest';
import { AirFilter, absorption, airPole } from '../src/lib/audio/air';
import * as art from '../src/lib/cards/arts/sr';
import { ampDb } from '../src/lib/num/db';
import { HS, harm, LEN, overlap, pitch, type Setup, tables } from '../src/tools/music-siren/core';
import { AHEAD, Machine, type Voicer } from '../src/tools/music-siren/machine';
import { SONGS } from '../src/tools/music-siren/songs';
import { HOLES, RPS, TONES, WIDTH, widthOf } from '../src/tools/music-siren/spec';

const FS = 48000;
/** 決まった周波数の成分の大きさ */
function tone(x: Float32Array | Float64Array, f: number, fs = FS): number {
  let a = 0,
    b = 0;
  for (let i = 0; i < x.length; i++) {
    a += x[i] * Math.cos((2 * Math.PI * f * i) / fs);
    b += x[i] * Math.sin((2 * Math.PI * f * i) / fs);
  }
  return (2 * Math.hypot(a, b)) / x.length;
}
/** 筒を 1 秒回したときに、空気が出始めた回数 */
function opens(n: number, rps: number, a = WIDTH): number {
  let k = 0,
    was = overlap(0.5, a, a);
  for (let i = 1; i <= FS; i++) {
    const v = overlap(0.5 + (i / FS) * rps * n, a, a);
    if (v > 0 && was === 0) k++;
    was = v;
  }
  return k;
}

/** 送られた指示を覚える、音の出口の代わり */
class Fake implements Voicer {
  now = 0;
  log: { i: number; v: number; at: number }[] = [];
  readonly held = new Set<number>();
  last: Setup | null = null;
  speed = 0;
  get heard(): number {
    return this.now;
  }
  set(s: Setup): void {
    this.last = s;
  }
  rps(v: number): void {
    this.speed = v;
  }
  open(i: number, v: number, at: number): void {
    this.log.push({ i, v, at });
  }
  hold(i: number, on: boolean): void {
    this.held[on ? 'add' : 'delete'](i);
  }
  clear(): void {
    this.log = [];
  }
}
function run(m: Machine, f: Fake, sec: number, each?: () => void): void {
  for (let i = 0; i < sec * 60; i++) {
    f.now += 1 / 60;
    m.tick(1 / 60);
    each?.();
  }
}

describe('音の高さ', () => {
  it.each([
    [8, 55, 440],
    [12, 55, 660],
    [10, 20, 200],
    [1, 250, 250],
  ])('穴 %i 個を 1 秒に %i 回転させると、空気は %i 回出る', (n, rps, hz) => {
    expect(pitch(n, rps)).toBe(hz);
    expect(Math.abs(opens(n, rps) - hz)).toBeLessThanOrEqual(1);
  });
  it('12 の音は、ドとの比が純正律になる', () => {
    const ratio = [3 / 4, 5 / 6, 1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 15 / 8, 2, 9 / 4, 5 / 2];
    const c = pitch(TONES[2].n, RPS.music * TONES[2].r);
    expect(c).toBe(440);
    TONES.forEach((t, i) => {
      expect(pitch(t.n, RPS.music * t.r) / c).toBeCloseTo(ratio[i], 9);
    });
  });
});

describe('音の波形', () => {
  it('穴の重なりは、そろったときに 1、間隔の半分ずれると 0', () => {
    for (const k of ['music', 'rotor', 'piston'] as const) {
      const w = widthOf(k);
      expect(overlap(0, w, w)).toBe(1);
      expect(overlap(3, w, w)).toBe(1);
      expect(overlap(0.5, w, w)).toBe(0);
    }
  });
  it('波形の表は、重なりの面積の変化の速さに合う', () => {
    const t = tables(WIDTH, WIDTH)[HS.length - 1];
    let up = 0,
      down = 0;
    for (let i = 0; i < LEN; i++) {
      const p = i / LEN,
        d = overlap(p + 1e-4, WIDTH, WIDTH) - overlap(p - 1e-4, WIDTH, WIDTH);
      /* 折れ目の近くは、倍音を有限個で止めた分だけずれる */
      if (Math.abs(((p * 20) % 1) - 0.5) > 0.3) continue;
      if (d > 1e-9) up += Math.sign(t[i]);
      if (d < -1e-9) down += Math.sign(t[i]);
    }
    expect(up).toBeGreaterThan(300);
    expect(down).toBeLessThan(-300);
  });
  it('倍音の強さは、面積の変化をフーリエ変換した値に合う', () => {
    const N = 4000,
      x = Float64Array.from({ length: N }, (_, i) => overlap((i + 0.5) / N, WIDTH, WIDTH));
    const at = (n: number): number => n * tone(x, n, N);
    for (const n of [2, 3, 5, 7])
      expect(at(n) / at(1)).toBeCloseTo(Math.abs(harm(n, WIDTH, WIDTH) / harm(1, WIDTH, WIDTH)), 3);
  });
});

describe('遠くの音', () => {
  const pass = (f: number, r: number): number => {
    const a = new AirFilter(),
      x = new Float64Array(FS / 2);
    a.p = airPole(r, FS);
    for (let i = 0; i < 4800; i++) a.step(Math.sin((2 * Math.PI * f * i) / FS));
    for (let i = 0; i < x.length; i++) x[i] = a.step(Math.sin((2 * Math.PI * f * i) / FS));
    return ampDb(tone(x, f));
  };
  it('4 km 先では、5 倍音が基音より 30 dB 以上余分に弱まる', () => {
    expect(pass(440, 4000)).toBeCloseTo(-absorption(440) * 4000, 0);
    expect(pass(440, 4000) - pass(2200, 4000)).toBeGreaterThan(30);
  });
  it('遠いほど、高い音が弱くなる', () => {
    const v = [500, 1000, 2000, 4000, 8000].map((r) => pass(2200, r) - pass(440, r));
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThan(v[i - 1]);
  });
});

describe('曲', () => {
  it.each(SONGS.map((s) => [s.name, s] as const))('%s: 12 の音に収まり、同じ筒の音が重ならない', (_, s) => {
    expect(s.ev.length).toBeGreaterThan(0);
    const end = TONES.map(() => 0);
    for (const e of s.ev) {
      expect(TONES[e.i]).toBeDefined();
      expect(e.d).toBeGreaterThan(0);
      expect(e.t).toBeGreaterThanOrEqual(end[e.i] - 1e-9);
      end[e.i] = e.t + e.d;
      expect(end[e.i]).toBeLessThanOrEqual(s.len + 1e-9);
    }
  });
  it('旋律と伴奏の長さがそろう', () => {
    for (const s of SONGS) expect(Math.max(...s.ev.map((e) => e.t + e.d))).toBeCloseTo(s.len, 9);
  });
});

describe('機械', () => {
  it('曲を終わりまで 1 音ずつ送って止まる', () => {
    const f = new Fake(),
      m = new Machine(f),
      { song } = m;
    m.start();
    expect(m.busy).toBe(true);
    let n = 0;
    run(m, f, (song.len * 60) / song.bpm + 3, () => {
      if (f.log.length) n = f.log.filter((e) => e.v === 1).length;
    });
    expect(n).toBe(song.ev.length);
    expect(m.playing).toBe(false);
    expect(m.beat).toBe(0);
  });
  it('音は鳴る前に送る', () => {
    const f = new Fake(),
      m = new Machine(f);
    m.start();
    run(m, f, 5);
    expect(f.log.some((e) => e.at > f.now)).toBe(true);
    expect(Math.max(...f.log.filter((e) => e.v).map((e) => e.at))).toBeLessThanOrEqual(f.now + AHEAD);
  });
  it('音の途中から始めても、残りを鳴らす', () => {
    const f = new Fake(),
      m = new Machine(f),
      e = m.song.ev.find((v) => v.d >= 1);
    if (!e) throw new Error('長い音がない');
    m.beat = e.t + e.d / 2;
    m.start();
    const at = f.log.filter((v) => v.i === e.i);
    expect(at.map((v) => v.v)).toEqual([1, 0]);
    expect(at[1].at - at[0].at).toBeCloseTo((e.d / 2) * (60 / m.song.bpm) - 0.07, 6);
  });
  it('曲の間に音を押して離しても、曲の開け閉めは変わらない', () => {
    const play = (hand: boolean): Fake => {
      const f = new Fake(),
        m = new Machine(f);
      m.start();
      run(m, f, 1);
      if (hand) m.press(2, true);
      run(m, f, 1);
      expect(f.held.has(2)).toBe(hand);
      if (hand) m.press(2, false);
      run(m, f, 1);
      expect(f.held.size).toBe(0);
      return f;
    };
    expect(play(true).log).toEqual(play(false).log);
  });
  it('断面に映す音を替えても、穴の数は選んだ音だけが変わる', () => {
    const m = new Machine(new Fake());
    m.view = 5;
    m.setHoles(11);
    expect(m.holes[2]).toBe(11);
    expect(m.holes[5]).toBe(TONES[5].n);
  });
  it('手回しは、回すと高くなり、離すと下がって止まる', () => {
    const f = new Fake(),
      m = new Machine(f);
    m.setKind('hand');
    expect(m.hz()).toBe(0);
    m.crank = true;
    run(m, f, 4);
    expect(m.hz()).toBeGreaterThan(0.98 * HOLES.hand * RPS.hand);
    expect(f.log.at(-1)?.v).toBe(1);
    m.crank = false;
    run(m, f, 1);
    const mid = m.hz();
    expect(mid).toBeLessThan(400);
    expect(mid).toBeGreaterThan(100);
    run(m, f, 9);
    expect(f.log.at(-1)?.v).toBe(0);
    expect(m.busy).toBe(false);
  });
  it('手回しを止めても、回っている間は鳴り続ける', () => {
    const f = new Fake(),
      m = new Machine(f);
    m.setKind('hand');
    m.start();
    run(m, f, 2);
    m.stop();
    run(m, f, 0.1);
    expect(f.log.at(-1)).toMatchObject({ i: 0, v: 1 });
  });
  it('ダイアフォンは、終わりに音が低くなる', () => {
    const f = new Fake(),
      m = new Machine(f);
    m.setKind('piston');
    m.start();
    run(m, f, 2.9);
    expect(m.hz()).toBeCloseTo(RPS.piston, 0);
    run(m, f, 0.4);
    expect(f.log.at(-1)?.v).toBe(1);
    expect(m.hz()).toBeLessThan(0.7 * RPS.piston);
    run(m, f, 0.4);
    expect(f.log.at(-1)?.v).toBe(0);
  });
  it('穴の数は音ごとに変わり、ほかの音は変わらない', () => {
    const f = new Fake(),
      m = new Machine(f);
    m.pick = 2;
    m.setHoles(16);
    expect(m.hz()).toBe(880);
    expect(m.hz(3)).toBe(9 * 55);
    expect(f.last?.voices[2].n).toBe(16);
  });
  it('変えた値を保存して戻せる。標準のままなら保存しない', () => {
    const m = new Machine(new Fake());
    expect(m.pack()).toBeNull();
    m.setHoles(11);
    m.rate.rotor = 30;
    const p = JSON.parse(JSON.stringify(m.pack())),
      b = new Machine(new Fake());
    b.unpack(p);
    expect(b.holes).toEqual(m.holes);
    expect(b.rate).toEqual(m.rate);
  });
  it('おかしな保存の値は標準のままにする', () => {
    for (const v of [
      null,
      3,
      'x',
      {},
      { holes: 'a' },
      { holes: [999, null, 'x'], one: { hand: -1 }, rate: { music: 1e9 } },
    ]) {
      const m = new Machine(new Fake());
      m.unpack(v);
      expect(m.pack()).toBeNull();
    }
  });
});

it('カードの図柄は 1 周で元に戻る', () => {
  expect(art.art(art.loop)).toBe(art.art(0));
});
