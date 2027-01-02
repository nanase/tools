import { describe, expect, it } from 'vitest';
import { damperRate, NO_DAMPER } from '../src/lib/acoustics/piano/model';
import { DAMPER_WAIT, KEY_LO } from '../src/lib/acoustics/piano/strings';
import { FS, rmsSec as rms } from './helpers/audio';
import { engineOf, hitOf, piano, render, rigOf, toneAt } from './piano-helpers';

/** 鍵とペダルの操作 [時刻 s, 操作, 鍵] */
type Act = 'on' | 'off' | 'touch' | 'down' | 'up';
type Step = readonly [number, Act, number?];
/** 操作の列を dur 秒ぶん鳴らす。only を渡せば、その番号の打鍵だけを鳴らし、ほかはダンパーだけを動かす */
function run(steps: readonly Step[], dur: number, only?: number): Float32Array {
  const e = engineOf(),
    { id } = rigOf().engine;
  let i = 0,
    n = 0,
    pedal = false;
  return render(e, Math.round(dur * FS), (at) => {
    for (; i < steps.length && steps[i][0] * FS <= at; i++) {
      const [, act, key = 57] = steps[i];
      if (act === 'down' || act === 'up') {
        pedal = act === 'down';
        e.setPedal(pedal);
      } else if (act === 'on') {
        /* 知らない番号のピアノの打鍵は、ダンパーだけを動かして鳴らさない */
        e.strike(hitOf(key, 2.5, pedal ? 'all' : []), only === undefined || only === n ? id : -1);
        n++;
      } else e.release(key, act === 'touch');
    }
  });
}

describe('ダンパーで止まる速さ', () => {
  const km = (key: number) => piano().keys[key - KEY_LO];
  const t = (key: number) => Math.log(1000) / damperRate(km(key), 1);
  it('第 1 部分音は A0 で 1.5 秒、G2 で 0.75 秒、G3 で 0.45 秒、C5 から上で 0.55 秒', () => {
    expect([21, 43, 55, 72, 84].map((k) => Number(t(k).toFixed(4)))).toEqual([1.5, 0.75, 0.45, 0.55, 0.55]);
  });
  it('隣の鍵との違いは 5 % より小さい', () => {
    for (let k = KEY_LO; k < NO_DAMPER - 1; k++) expect(Math.abs(t(k + 1) / t(k) - 1)).toBeLessThan(0.05);
  });
  it('部分音の番号による傾きはなく、フェルトの中に節がある 7 番ごとの部分音は止まりにくい', () => {
    const r = (n: number) => damperRate(km(48), n) / damperRate(km(48), 1),
      avg = (a: number) => Array.from({ length: 20 }, (_, i) => r(a + i)).reduce((s, x) => s + x, 0) / 20;
    expect(avg(41) / avg(21)).toBeCloseTo(1, 1);
    expect(r(7)).toBeLessThan(0.5 * r(4));
  });
});

describe('打ってすぐ離した鍵', () => {
  it('80 ms より前に離しても、80 ms で離したときと同じ音になる', () => {
    const at = (t: number) =>
      run(
        [
          [0, 'on'],
          [t, 'off'],
        ],
        0.4,
      );
    const want = at(DAMPER_WAIT);
    for (const t of [0.005, 0.03, 0.06]) expect(at(t)).toEqual(want);
    expect(at(0.12)).not.toEqual(want);
  });
  it('ダンパーが触れた時刻として離すと、待たずに止まる', () => {
    const wait = run(
        [
          [0, 'on'],
          [0.02, 'off'],
        ],
        0.4,
      ),
      touch = run(
        [
          [0, 'on'],
          [0.02, 'touch'],
        ],
        0.4,
      );
    expect(rms(touch, 0.1, 0.2)).toBeLessThan(0.8 * rms(wait, 0.1, 0.2));
  });
  it('待つ間に打ち直すと、ダンパーは下りない', () => {
    const held = run(
        [
          [0, 'on'],
          [0.06, 'on'],
        ],
        0.6,
      ),
      again = run(
        [
          [0, 'on'],
          [0.03, 'off'],
          [0.06, 'on'],
        ],
        0.6,
      );
    expect(again).toEqual(held);
  });
  it('待つ間にペダルを踏むと、ダンパーは下りない', () => {
    const held = run(
        [
          [0, 'on'],
          [0.05, 'down'],
        ],
        0.6,
      ),
      rel = run(
        [
          [0, 'on'],
          [0.03, 'off'],
          [0.05, 'down'],
        ],
        0.6,
      );
    expect(rel).toEqual(held);
  });
  it('リリースも待ち、消音は待たずに止める', () => {
    const go = (act: 'releaseAll' | 'stopAll' | 'release', t: number) => {
      const e = engineOf();
      e.strike(hitOf(57, 2.5), 1);
      return render(e, Math.round(0.4 * FS), (i) => {
        if (i !== Math.round((t * FS) / 128) * 128) return;
        if (act === 'release') e.release(57);
        else if (act === 'releaseAll') e.releaseAll();
        else e.stopAll(0.01);
      });
    };
    expect(go('releaseAll', 0.02)).toEqual(go('release', 0.02));
    expect(rms(go('stopAll', 0.02), 0.06, 0.08)).toBeLessThan(0.1 * rms(go('release', 0.02), 0.06, 0.08));
  });
});

describe('連打とペダル', () => {
  const SCENES: Record<string, readonly Step[]> = {
    '60 ms おきの連打': [
      [0, 'on'],
      [0.03, 'off'],
      [0.06, 'on'],
      [0.09, 'off'],
      [0.12, 'on'],
      [0.15, 'off'],
    ],
    離した後にペダルを踏む: [
      [0, 'on'],
      [0.03, 'off'],
      [0.05, 'down'],
    ],
    'ペダルを踏んで離し、80 ms の前に上げる': [
      [0, 'on'],
      [0.01, 'down'],
      [0.03, 'off'],
      [0.05, 'up'],
    ],
    隣の鍵と重なる連打: [
      [0, 'on', 57],
      [0.02, 'off', 57],
      [0.04, 'on', 58],
      [0.06, 'on', 57],
      [0.1, 'off', 58],
      [0.3, 'off', 57],
    ],
  };
  it.each(Object.entries(SCENES))('%s: 1 打ずつの音の和になる', (_, steps) => {
    const all = run(steps, 0.5),
      sum = new Float64Array(all.length);
    steps
      .filter((s) => s[1] === 'on')
      .forEach((_s, i) => {
        run(steps, 0.5, i).forEach((v, j) => {
          sum[j] += v;
        });
      });
    let top = 0,
      off = 0;
    all.forEach((v, i) => {
      top = Math.max(top, Math.abs(v));
      off = Math.max(off, Math.abs(v - sum[i]));
    });
    expect(off / top).toBeLessThan(2e-3);
  });
  it('鳴り始める前にほかの鍵のダンパーが上がっても、その弦は上がったままのときより大きくならない', () => {
    /* C3 を、C4 のダンパーが上がっているとみなして打つ。C4 のダンパーは下りていて、20 ms 後にペダルで上がる */
    const go = (t: number) => {
      const e = engineOf();
      e.setPedal(t === 0);
      e.strike(hitOf(48, 3, 'all'), 1);
      return render(e, Math.round(0.5 * FS), (i) => {
        if (i === 128 * Math.round((t * FS) / 128)) e.setPedal(true);
      });
    };
    const f = piano().f1[60 - KEY_LO],
      level = (y: Float32Array) => toneAt(y, f, Math.round(0.1 * FS), Math.round(0.4 * FS));
    expect(level(go(0.02))).toBeLessThan(1.05 * level(go(0)));
  });
});
