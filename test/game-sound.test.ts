/** レトロゲーム音源のページ: 曲の記譜、1 コマごとの値、音の合成、調整の項目、しくみ */
import { describe, expect, it } from 'vitest';
import { CPU, FPS, pulseHz, pulsePeriod, R, triHz, triPeriod } from '../src/tools/game-sound/chip';
import { STEPS } from '../src/tools/game-sound/how';
import { applyPreset, ITEMS, SAME, VOL } from '../src/tools/game-sound/params';
import { compile, type Song } from '../src/tools/game-sound/score';
import { LIST, tune } from '../src/tools/game-sound/songs';
import { makeTables, Synth } from '../src/tools/game-sound/synth';
import { above, env, KIND, PRESETS, preset, render, type Tune } from '../src/tools/game-sound/tune';
import { rowsIn } from '../src/tools/game-sound/view';

const SR = 48000,
  tab = makeTables(),
  tunes = LIST.map((s) => tune(s.k));
/** 値の表の k コマ目 */
const at = (f: Float32Array, k: number, i: number): number => f[k * R.size + i];
/** 1 つの高さを鳴らし続ける表 */
function hold(set: Partial<Record<keyof typeof R, number>>, n = 60): Float32Array {
  const f = new Float32Array(R.size * n);
  for (let k = 0; k < n; k++) for (const [i, v] of Object.entries(set)) f[k * R.size + R[i as keyof typeof R]] = v;
  return f;
}
function sound(f: Float32Array, sec: number, set: Partial<Synth> = {}): Float32Array {
  const s = new Synth(SR, tab, FPS),
    y = new Float32Array(Math.round(SR * sec));
  Object.assign(s, { frames: f, n: f.length / R.size, on: true }, set);
  s.process(y);
  return y;
}
/** 上向きに 0 を通る回数から求めた高さ */
function hzOf(y: Float32Array): number {
  const q: number[] = [];
  for (let i = 1; i < y.length; i++) if (y[i - 1] < 0 && y[i] >= 0) q.push(i - y[i] / (y[i] - y[i - 1]));
  return (SR * (q.length - 1)) / (q[q.length - 1] - q[0]);
}

describe('音の高さ', () => {
  it('周期の整数に丸め、中央の高さでは 1 セント余りの誤差に収まる', () => {
    expect(pulseHz(pulsePeriod(440))).toBeCloseTo(440.4, 1);
    expect(triHz(triPeriod(110))).toBeCloseTo(110.0, 0);
    for (let m = 48; m <= 84; m++) {
      const hz = 440 * 2 ** ((m - 69) / 12);
      expect(Math.abs(1200 * Math.log2(pulseHz(pulsePeriod(hz)) / hz)), `${m}`).toBeLessThan(9);
    }
  });
  it('同じ周期では、三角波がパルス波より 1 オクターブ低い', () => {
    expect(pulseHz(253) / triHz(253)).toBe(2);
  });
  it('1 コマは約 1/60 秒', () => {
    expect(FPS).toBeCloseTo(60.1, 1);
  });
});

describe('曲', () => {
  it.each(LIST.map((s, i) => [s.name, i] as const))('%s は 40 秒以上で、4 つの音が曲の中に収まる', (_, i) => {
    const w = tunes[i];
    expect((w.rows * w.fpr) / FPS).toBeGreaterThan(40);
    expect(w.rows % w.bar).toBe(0);
    expect(w.chd).toHaveLength(w.rows);
    for (const [c, ev] of w.tr.entries()) {
      expect(ev.length, `${c}`).toBeGreaterThan(0);
      for (const x of ev) {
        expect(x.t).toBeGreaterThanOrEqual(0);
        expect(x.t).toBeLessThan(w.rows);
        expect(x.d).toBeGreaterThan(0);
        if (c < 3) {
          /* 音源で出せる高さ */
          expect(x.n).toBeGreaterThanOrEqual(c < 2 ? 34 : 24);
          expect(x.n).toBeLessThanOrEqual(100);
        }
      }
    }
  });
  it('伸ばしている間に和音が替わっても、低音が途切れない', () => {
    /* 2 小節目は G・D7・G・D が 4 行ずつで、低音は 8 行ずつ伸ばす */
    const b = tune('ode').tr[2].filter((x) => !x.hit && x.t >= 16 && x.t < 32);
    expect(b.map((x) => [x.t, x.d])).toEqual([
      [16, 4],
      [20, 4],
      [24, 4],
      [28, 4],
    ]);
  });
  it.each(LIST.map((s, i) => [s.name, i] as const))('%s は、くり返しの継ぎ目でも拍が止まらない', (_, i) => {
    const w = tunes[i],
      span = w.rows - w.loop,
      beat = Math.max(4, w.beat);
    expect(w.loop % w.bar).toBe(0);
    expect((span * w.fpr) / FPS).toBeGreaterThan(40);
    /* 終わりの 1 小節と、戻った先の 1 小節で、音の始まりの間隔を見る */
    const on = w.tr
      .flat()
      .flatMap((x) => [x.t - w.rows, x.t - w.loop].filter((t) => t >= -w.bar && t <= w.bar))
      .sort((a, b) => a - b);
    for (let j = 1; j < on.length; j++) expect(on[j] - on[j - 1], `${on[j]}`).toBeLessThanOrEqual(beat);
  });
  it('カノンの追いかける声部は、継ぎ目でも同じ旋律を追う', () => {
    const w = tune('canon'),
      part = (a: number): number[][] => w.tr[0].filter((x) => x.t >= a && x.t < a + 64).map((x) => [x.t - a, x.d, x.n]);
    expect(part(w.rows - 64)).toEqual(part(w.loop - 64));
  });
  it('旋律の音符は重ならない', () => {
    for (const w of tunes)
      for (let i = 1; i < w.tr[0].length; i++) {
        const a = w.tr[0][i - 1];
        expect(a.t + a.d, `${w.name} ${a.t}`).toBeLessThanOrEqual(w.tr[0][i].t + 1e-3);
      }
  });
  it('名前の重なりがない', () => {
    expect(new Set(LIST.map((s) => s.k)).size).toBe(LIST.length);
    expect(new Set(LIST.map((s) => s.name)).size).toBe(LIST.length);
  });
  it('記譜の長さの間違いを見つける', () => {
    const s: Song = {
      k: 'x',
      name: 'x',
      by: 'x',
      fpr: 6,
      bar: 4,
      lo: 55,
      parts: { A: { mel: 'C4-2 (D4,E4)-2', chd: 'C:4' } },
      form: 'A',
      plan: 'a',
      st: { a: { p2: 'x-..', ba: '1---', dr: 'k...' } },
      pat: ['lead', 'short', 'bass', 'drum'],
      ec: 0,
      db: 0,
    };
    expect(compile(s).tr[0].map((x) => [x.t, x.d, x.n])).toEqual([
      [0, 2, 60],
      [2, 1, 62],
      [3, 1, 64],
    ]);
    expect(compile(s).loop).toBe(0);
    expect(compile({ ...s, form: 'A : A', plan: 'aa' }).loop).toBe(4);
    expect(() => compile({ ...s, form: 'A :' })).toThrow('戻り先');
    expect(() => compile({ ...s, form: 'A : A : A', plan: 'aaa' })).toThrow('戻り先');
    expect(() => compile({ ...s, chase: 4 })).toThrow('終わりの旋律');
    expect(() => compile({ ...s, parts: { A: { mel: 'C4-3', chd: 'C:4' } } })).toThrow('小節目が 3 行');
    expect(() => compile({ ...s, parts: { A: { mel: 'C4-4', chd: 'C:8' } } })).toThrow('和音');
    expect(() => compile({ ...s, plan: 'aa' })).toThrow('plan');
  });
});

describe('1 コマごとの値', () => {
  it('音量は 16 段階の整数で、三角波は鳴るか止まるかだけ', () => {
    for (const w of tunes) {
      const t = render(w);
      for (let k = 0; k < t.n; k++) {
        for (const i of [R.v1, R.v2, R.v4]) {
          const v = at(t.f, k, i);
          expect(v >= 0 && v <= 15 && Number.isInteger(v)).toBe(true);
        }
        expect([0, 1]).toContain(at(t.f, k, R.v3));
      }
    }
  });
  it('楽譜の音符の頭と、音源の値が変わるコマがそろう', () => {
    for (const w of tunes) {
      const t = render(w);
      w.tr[0].forEach((x, i) => {
        expect(t.who[0][Math.round(x.t * w.fpr)], `${w.name} ${x.t}`).toBe(i + 1);
      });
    }
  });
  it('戻った直後の 1 小節は、終わりの余韻が重なるほかは戻り先と同じになる', () => {
    for (const w of tunes) {
      const t = render(w);
      for (let c = 0; c < 3; c++)
        for (let j = 0; j < t.tail; j++) {
          const a = t.loop + j,
            b = t.n + j;
          if (!t.who[c][a]) continue;
          expect(t.who[c][b], `${w.name} ${c} ${j}`).toBe(t.who[c][a]);
          expect(t.vol[c][b], `${w.name} ${c} ${j}`).toBe(t.vol[c][a]);
        }
    }
  });
  it('曲の終わりのエコーは、戻った後も続く', () => {
    const w: Tune = { ...tune('galop'), rows: 32, loop: 0, chd: Array(32).fill(null) };
    w.tr = [[{ t: 30, d: 2, n: 60 }], [], [], []];
    const t = render(w),
      at = (r: number): number => t.vol[0][Math.round(r * w.fpr) + 1];
    expect(at(30)).toBeGreaterThan(0);
    /* 3 行遅れのエコーは、曲の終わりを越えた 1〜3 行目に出る */
    expect(at(33)).toBeGreaterThan(0);
    expect(at(33)).toBeLessThan(at(30));
    expect(at(1)).toBe(0);
  });
  it('音量は立ち上がり・減衰・持続の順に変わる', () => {
    const p = { ...preset(0, 'square'), vol: 15, atk: 4, dec: 10, sus: 40 },
      v = Array.from({ length: 20 }, (_, k) => env(p, k));
    expect(v[0]).toBeLessThan(v[3]);
    expect(v[4]).toBe(15);
    expect(v[14]).toBe(6);
    expect(v[19]).toBe(6);
    for (let k = 5; k < 20; k++) expect(v[k]).toBeLessThanOrEqual(v[k - 1]);
  });
  it('アルペジオの和音は、音符から上へ並べた構成音になる', () => {
    expect(above([0, 4, 7], 60)).toEqual([0, 4, 7]);
    expect(above([0, 4, 7], 64)).toEqual([0, 3, 8]);
    expect(above(null, 60)).toEqual([0]);
  });
  it('アルペジオとバスドラムの調整が値に出る', () => {
    const w: Tune = tune('galop'),
      hz = (c: number): number[] => {
        const t = render(w);
        return Array.from({ length: 12 }, (_, k) => at(t.f, k, c * 3));
      };
    w.pat[0] = { ...w.pat[0], arp: 0, vd: 0, sl: 0 };
    expect(new Set(hz(0)).size).toBe(1);
    w.pat[0] = { ...w.pat[0], arp: 2, as: 1 };
    expect(new Set(hz(0)).size).toBe(3);
    const low = hz(2);
    w.pat[2] = { ...w.pat[2], kick: 0 };
    expect(hz(2)).not.toEqual(low);
  });
});

describe('音の合成', () => {
  it('高さの式のとおりに鳴る', () => {
    expect(hzOf(sound(hold({ h1: 440, v1: 15, d1: 2 }), 0.5))).toBeCloseTo(440, 0);
    expect(hzOf(sound(hold({ h3: 110, v3: 1 }), 0.5))).toBeCloseTo(110, 0);
  });
  it('デューティ比 50 % では 2 番目の倍音がなく、25 % にはある', () => {
    const amp = (d1: number, k: number): number => {
      const y = sound(hold({ h1: 480, v1: 15, d1 }), 0.3).subarray(SR * 0.1);
      let a = 0,
        b = 0;
      for (let i = 0; i < SR * 0.1; i++) {
        a += y[i] * Math.cos((2 * Math.PI * 480 * k * i) / SR);
        b += y[i] * Math.sin((2 * Math.PI * 480 * k * i) / SR);
      }
      return Math.hypot(a, b);
    };
    expect(amp(2, 2) / amp(2, 1)).toBeLessThan(0.01);
    expect(amp(1, 2) / amp(1, 1)).toBeCloseTo(Math.SQRT1_2, 2);
  });
  it('最も高い音でも、折り返しの成分が基音より 50 dB 以上小さい', () => {
    const hz = 3000,
      y = sound(hold({ h1: hz, v1: 15, d1: 2 }), 0.3).subarray(SR * 0.1, SR * 0.2),
      amp = (f: number): number => {
        let a = 0,
          b = 0;
        for (let i = 0; i < y.length; i++) {
          const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / y.length);
          a += w * y[i] * Math.cos((2 * Math.PI * f * i) / SR);
          b += w * y[i] * Math.sin((2 * Math.PI * f * i) / SR);
        }
        return Math.hypot(a, b);
      },
      base = amp(hz);
    for (let f = 500; f < 23000; f += 250) if (f % hz) expect(amp(f) / base, `${f}`).toBeLessThan(10 ** (-50 / 20));
  });
  it('短い周期のノイズは同じ形をくり返す', () => {
    /* 93 回の取り出しで 1 周。周期の番号 8 は 202 クロックごと */
    const y = sound(hold({ p4: 8, v4: 15, s4: 1 }), 0.4).subarray(SR * 0.1),
      T = (93 * 202 * SR) / CPU,
      same = (d: number): number => {
        let c = 0,
          e = 0;
        for (let i = 0; i < 8000; i++) {
          c += y[i] * y[i + Math.round(d)];
          e += y[i] * y[i];
        }
        return c / e;
      };
    expect(same(T)).toBeGreaterThan(0.9);
    expect(same(T * 0.37)).toBeLessThan(0.6);
  });
  it('止めると消え、選んだ音だけを消せる', () => {
    const f = hold({ h1: 440, v1: 15, d1: 2 }),
      top = (y: Float32Array): number => y.subarray(SR * 0.05).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(top(sound(f, 0.2))).toBeGreaterThan(0.03);
    expect(top(sound(f, 0.2, { on: false }))).toBeLessThan(1e-4);
    expect(top(sound(f, 0.2, { mute: [true, false, false, false] }))).toBeLessThan(1e-4);
  });
  it('速さを変えても音の高さは変わらず、位置の進みだけが変わる', () => {
    const s = new Synth(SR, tab, FPS),
      y = new Float32Array(SR / 2);
    Object.assign(s, { frames: hold({ h1: 440, v1: 15, d1: 2 }), n: 60, on: true, speed: 1 / 32 });
    s.process(y);
    expect(s.pos).toBeCloseTo(FPS / 64, 3);
    expect(hzOf(y)).toBeCloseTo(440, 0);
  });
  it('曲の終わりから頭へ、くり返して続く', () => {
    const s = new Synth(SR, tab, FPS);
    Object.assign(s, { frames: hold({ h1: 440, v1: 15 }, 30), n: 30, on: true, pos: 29.5 });
    s.process(new Float32Array(SR / 10));
    expect(s.pos).toBeCloseTo(29.5 + FPS / 10 - 30, 3);
  });
});

describe('途中へ戻る曲', () => {
  it('表の終わりから、戻り先の続きへ移る', () => {
    const s = new Synth(SR, tab, FPS);
    Object.assign(s, { frames: hold({ h1: 440, v1: 15 }, 30), n: 30, back: 12, on: true, pos: 29.5 });
    s.process(new Float32Array(SR / 10));
    expect(s.pos).toBeCloseTo(29.5 + FPS / 10 - 18, 3);
  });
});

describe('調整の項目', () => {
  it('プリセットの値は、どれも画面の行で選べる', () => {
    for (const [c, kind] of KIND.entries())
      for (const q of PRESETS[kind])
        for (const x of ITEMS) {
          if (!x.kinds.includes(kind)) continue;
          const v = (x.to ?? Number)(preset(c, q.k)[x.key]);
          if (x.c) expect(x.c.choices.map((o) => o[0])).toContain(String(v));
          else if (x.d) {
            expect(v).toBeGreaterThanOrEqual(x.d.min);
            expect(v).toBeLessThanOrEqual(x.d.max);
            if (x.d.list) expect(x.d.list, `${q.k} ${x.key}`).toContain(v);
          }
        }
  });
  it('曲の音色は、プリセットのどれかと名前が合う', () => {
    for (const w of tunes)
      for (const [c, p] of w.pat.entries())
        expect(
          PRESETS[KIND[c]].some((q) => SAME[KIND[c]].every((k) => q.p[k] === p[k])),
          `${w.name} ${c}`,
        ).toBe(true);
  });
  it('プリセットを選んでも、曲のエコーとバスドラムは残る', () => {
    const p = applyPreset({ ...preset(0, 'lead'), ec: 50, kick: 0 }, preset(0, 'bell'), {
      ...preset(0, 'lead'),
      ec: 30,
    });
    expect(p.ec).toBe(30);
    expect(p.kick).toBe(0);
    expect(p.dec).toBe(40);
  });
  it('音量は -6 dB から始まる', () => {
    expect(VOL.v).toBe(-6);
  });
});

describe('楽譜としくみ', () => {
  it('狭い画面では見せる行を減らし、1 行の幅を 11 px 以上に保つ', () => {
    for (const w of [340, 378, 412, 700, 830]) expect(w / rowsIn(w)).toBeGreaterThanOrEqual(11);
    expect(rowsIn(378)).toBeLessThan(rowsIn(706));
  });
  it('しくみは 6 工程で、文は 25〜45 字', () => {
    expect(STEPS).toHaveLength(6);
    for (const s of STEPS)
      for (const t of [s.p].flat().join('').split('。').filter(Boolean)) expect(t.length, t).toBeLessThanOrEqual(45);
  });
});
