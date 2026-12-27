import { describe, expect, it } from 'vitest';
import { CAUSES, causeOf, PASS, sayOf, strong, tapeOf } from '../src/tools/cassette-tape/causes';
import { CHUNK, evenOut, looped, type Stereo, TAIL } from '../src/tools/cassette-tape/chunks';
import {
  COAT,
  drift,
  FILM,
  grains,
  hole,
  LAP,
  lift,
  printed,
  slip,
  slipMax,
  spots,
} from '../src/tools/cassette-tape/flaws';
import { FS, gapLoss, HEAD, response, SPEED, spaceLoss, tiltLoss, wavelength } from '../src/tools/cassette-tape/head';
import { STEPS } from '../src/tools/cassette-tape/how';
import { Look } from '../src/tools/cassette-tape/look';
import { curveOf, LIMIT, magnet, NORMAL, third } from '../src/tools/cassette-tape/magnet';
import type { Sound } from '../src/tools/cassette-tape/sound';
import { SOURCES, trim } from '../src/tools/cassette-tape/sources';
import { type Part, play, STD, type Tape } from '../src/tools/cassette-tape/tape';
import { Heads } from '../src/tools/cassette-tape/worklet';

const TAU = 2 * Math.PI,
  dB = (v: number): number => 20 * Math.log10(v);
const sine =
  (f: number, a = 0.2) =>
  (i: number): number =>
    a * Math.sin((TAU * f * i) / FS);
/** 配列 y に含まれる、周波数 f の正弦波の振幅 */
function tone(y: Float32Array, f: number): number {
  let c = 0,
    s = 0;
  for (let i = 0; i < y.length; i++) {
    c += y[i] * Math.cos((TAU * f * i) / FS);
    s += y[i] * Math.sin((TAU * f * i) / FS);
  }
  return (2 * Math.hypot(c, s)) / y.length;
}
const rms = (y: Float32Array): number => Math.sqrt(y.reduce((a, v) => a + v * v, 0) / y.length);
const N = 4800;
/** テープ t を通したときの、f の音の大きさの変化 [dB] */
const through = (t: Partial<Tape>, f: number, a = 0.2): number =>
  dB(tone(play(sine(f, a), { ...STD, wow: 0, ...t }, 0, 0, N).y, f) / a);

describe('録る計算', () => {
  it('標準のバイアスでは、小さい音の磁気が電流に比例する', () => {
    const c = curveOf(100);
    for (const h of [0.02, 0.1, 0.3]) expect(magnet(h, c) / h).toBeCloseTo(1, 1);
    expect(magnet(-0.3, c)).toBe(-magnet(0.3, c));
  });
  it('+2.2 dB の音で 3 次の歪みが 3 % になる（Fox C90 の MOL）', () => {
    const c = curveOf(100),
      f = (h: number): number => magnet(h, c);
    expect(third(f, 1.288)).toBeCloseTo(0.03, 2);
    expect(third(f, 0.5)).toBeLessThan(0.01);
  });
  it('磁気には上限があり、大きすぎる音は頭打ちになる', () => {
    const c = curveOf(100);
    expect(magnet(8, c)).toBeLessThanOrEqual(LIMIT);
    expect(magnet(16, c) / magnet(8, c)).toBeLessThan(1.02);
    for (let h = 0; h < 15; h += 0.5) expect(magnet(h + 0.5, c)).toBeGreaterThanOrEqual(magnet(h, c));
  });
  it('バイアスがないと、小さい音ほど残る割合が減る', () => {
    const c = curveOf(0);
    expect(magnet(0.1, c) / 0.1).toBeLessThan(0.4 * (magnet(1.5, c) / 1.5));
  });
});

describe('読む計算', () => {
  it('すき間の損失は、波長がすき間と同じなら 0、2 倍なら約 3.9 dB', () => {
    expect(gapLoss(2, 2)).toBeCloseTo(0, 9);
    expect(dB(gapLoss(4, 2))).toBeCloseTo(-3.92, 1);
  });
  it('距離の損失は、1 波長離れると 54.6 dB', () => {
    expect(dB(spaceLoss(5, 5))).toBeCloseTo(-54.6, 1);
  });
  it('傾きの損失は、幅 0.6 mm と波長 4 µm なら 10′ で 2.7 dB ほど', () => {
    const x = (600 * Math.tan((10 / 60) * (Math.PI / 180))) / 4;
    expect(tiltLoss(4, 10)).toBeCloseTo(Math.sin(Math.PI * x) / (Math.PI * x), 6);
    expect(tiltLoss(4, 0)).toBe(1);
  });
  it('1 秒に 47.6 mm 進むので、10 kHz の波長は 4.76 µm', () => {
    expect(wavelength(10000)).toBeCloseTo(4.76, 6);
  });
  it('調整の合ったヘッドでは、12 kHz まで平ら', () => {
    for (const f of [100, 1000, 5000, 12000]) expect(dB(response(f, HEAD))).toBeCloseTo(0, 1);
  });
});

describe('テープの傷み', () => {
  it('回転むらの実効値が、指定した割合になる', () => {
    let v = 0;
    const n = 200000;
    for (let i = 0; i < n; i++) v += drift(i / 1000, 0.7) ** 2;
    expect(Math.sqrt(v / n) * 100).toBeCloseTo(0.7, 2);
  });
  it('読む位置のずれは、速さのずれを積み上げた値と同じ', () => {
    const e = 1e-5;
    for (const t of [0.3, 1.7, 9.1]) {
      expect((slip(t + e, 0.7) - slip(t - e, 0.7)) / (2 * e)).toBeCloseTo(drift(t, 0.7), 6);
      expect(Math.abs(slip(t, 0.7))).toBeLessThanOrEqual(slipMax(0.7));
    }
  });
  it('傷みは種が決まっていて、範囲の取り方によらず、数を増やしても前の傷みは動かない', () => {
    const a = spots('drop', 60, 0, 60),
      b = [...spots('drop', 60, 0, 30), ...spots('drop', 60, 30, 60)];
    expect(a.length).toBeGreaterThan(35);
    expect(a.length).toBeLessThan(90);
    for (const s of a) expect(b).toContainEqual(s);
    const more = spots('drop', 120, 0, 60);
    for (const s of a) expect(more).toContainEqual(s);
    expect(spots('fold', 0, 0, 60)).toEqual([]);
  });
  it('しわの高さと、はがれで失われる割合は 0〜1 で、端では 0', () => {
    for (const s of spots('fold', 200, 0, 30)) {
      expect(lift(s, s.at - s.w)).toBeCloseTo(0, 9);
      for (let u = -1; u <= 1; u += 0.1) {
        expect(lift(s, s.at + u * s.w)).toBeGreaterThanOrEqual(0);
        expect(lift(s, s.at + u * s.w)).toBeLessThanOrEqual(1);
      }
    }
    for (const s of spots('drop', 200, 0, 30)) {
      expect(hole(s, s.at + s.w)).toBeCloseTo(0, 9);
      expect(hole(s, s.at)).toBeCloseTo(s.deep, 9);
    }
  });
  it('転写は、テープの厚さの 2π 倍の波長でいちばん強い', () => {
    const top = (SPEED * 1000) / (TAU * (COAT + FILM));
    expect(printed(top)).toBeCloseTo(1, 9);
    expect(printed(top / 3)).toBeLessThan(1);
    expect(printed(top * 3)).toBeLessThan(1);
  });
  it('雑音の実効値は 1 で、どこから作っても同じ値になる', () => {
    const a = grains(-300, 60000, 3);
    expect(rms(a)).toBeCloseTo(1, 1);
    expect([...grains(500, 100, 3)]).toEqual([...a.slice(800, 900)]);
  });
});

describe('録って読んだ音', () => {
  it('ふつうのテープでは、100 Hz〜10 kHz がほぼ元の大きさのまま', () => {
    for (const f of [100, 400, 3000, 10000]) expect(Math.abs(through({}, f, 0.1))).toBeLessThan(1);
  });
  it('ふつうのテープのノイズは、いちばん大きい音から 45〜55 dB 下', () => {
    const { y } = play(() => 0, STD, 0, 0, FS / 2);
    expect(dB(rms(y) / Math.SQRT1_2)).toBeGreaterThan(-55);
    expect(dB(rms(y) / Math.SQRT1_2)).toBeLessThan(-45);
  });
  it('すき間・汚れ・傾きは高い音だけを弱める', () => {
    for (const t of [{ gap: 4 }, { space: 3 }, { azi: 24 }]) {
      expect(Math.abs(through(t, 400))).toBeLessThan(1.5);
      expect(through(t, 10000)).toBeLessThan(-9);
    }
  });
  it('録音レベルを上げると、3 倍の高さの音が増える', () => {
    const h3 = (level: number): number => {
      const { y } = play(sine(400, 0.8), { ...STD, wow: 0, level }, 0, 0, N);
      return tone(y, 1200) / tone(y, 400);
    };
    expect(h3(0)).toBeLessThan(0.02);
    expect(h3(22)).toBeGreaterThan(0.15);
  });
  it('録音レベルを下げると、下げた分だけノイズが増える', () => {
    const hiss = (level: number): number => rms(play(() => 0, { ...STD, level }, 0, 0, FS / 4).y);
    expect(dB(hiss(-20) / hiss(0))).toBeCloseTo(20, 1);
  });
  it('転写は、大きい音の 1 周前と 1 周後の無音に音を残す', () => {
    const lap = Math.round(LAP * FS),
      f = 580,
      src = (i: number): number => (i >= 0 && i < N ? 0.8 * Math.sin((TAU * f * i) / FS) : 0),
      at = (from: number, print: number): number =>
        tone(play(src, { ...STD, wow: 0, print }, 0, from + 400, N - 800).y, f) / 0.8;
    /* 係数が短いので、低い音では 2 dB ほど弱い */
    expect(dB(at(lap, -30))).toBeGreaterThan(-32);
    expect(dB(at(lap, -30))).toBeLessThan(-29);
    expect(at(-lap, -30)).toBeLessThan(at(lap, -30));
    expect(at(-lap, -30)).toBeGreaterThan(0.5 * at(lap, -30));
    expect(dB(at(lap, STD.print))).toBeLessThan(-55);
  });
  it('ダビングをくり返すと、ノイズが増えて高い音が減る', () => {
    const hiss = (dub: number): number => rms(play(() => 0, tapeOf(causeOf('dub'), dub), 0, 0, N).y);
    expect(hiss(5)).toBeGreaterThan(1.7 * hiss(0));
    const t = { ...tapeOf(causeOf('dub'), 5), wow: 0 };
    expect(through(t, 10000)).toBeLessThan(-5);
    const steps: Part[] = [];
    play(sine(400), { ...STD, dub: 3 }, 0, 0, 200, steps);
    expect(steps).toHaveLength(3);
  });
  it('区切って計算しても、同じ音になる', () => {
    for (const c of CAUSES) {
      const t = tapeOf(c, c.knob?.def.v ?? 0),
        src = sine(700, 0.6),
        whole = play(src, t, 1, 2000, 600).y,
        part = play(src, t, 1, 2300, 300).y;
      for (let i = 0; i < 300; i++) expect(part[i]).toBeCloseTo(whole[300 + i], 5);
    }
  });
  it('録音レベルとバイアスを変えたときだけ、元の音の大きさにそろえる', () => {
    const x = Float32Array.from({ length: FS * 4 }, (_, i) => sine(300, 0.5)(i)),
      even = (t: Partial<Tape>): number => {
        const u = { ...STD, ...t };
        return dB((evenOut([x, x], u) * rms(play(looped(x), u, 0, 0, N).y)) / rms(x));
      };
    expect(evenOut([x, x], STD)).toBe(1);
    expect(evenOut([x, x], { ...STD, space: 5 })).toBe(1);
    for (const t of [{ level: 22 }, { level: -26 }, { bias: 10 }]) expect(Math.abs(even(t))).toBeLessThan(1);
    /* 片側だけに音があるときも、無音のときも、聞こえる音の大きさを変えない */
    const none = new Float32Array(x.length),
      loud = { ...STD, level: 22 };
    expect(dB(evenOut([none, x], loud) / evenOut([x, x], loud))).toBeCloseTo(0, 0);
    expect(evenOut([none, none], loud)).toBe(1);
  });
});

/** 24 秒の曲の、位置 pos [s] を鳴らしているところ。s を書き換えると、再生位置や再生の状態が変わる */
function lookAt(pos: number, on = true): { l: Look; s: { pos: number; on: boolean } } {
  const x = Float32Array.from({ length: 24 * FS }, (_, i) => sine(400, 0.5)(i)),
    s = {
      src: looped(x),
      n: x.length,
      pos: pos * FS,
      on,
      song: 1,
      level: () => 0.5,
      part: (t: Tape, from: number, n: number) => ({ x: new Float32Array(n), ...play(looped(x), t, 0, from, n) }),
    };
  return { l: new Look(s as unknown as Sound), s };
}
describe('図に出す所', () => {
  it('はがれとしわは、曲のどこから探しても見つかり、曲の長さの中の、音と同じ所を出す', () => {
    for (const id of ['drop', 'fold'] as const)
      for (const rate of [10, 90])
        for (let p = 0; p < 24; p += 1.7) {
          const c = causeOf(id),
            t = { ...STD, [id]: rate },
            { l } = lookAt(p, false);
          l.jump(c, t);
          const f = l.frame(id, t);
          expect(f.at).toBeGreaterThanOrEqual(0);
          expect(f.at).toBeLessThan(24 * FS);
          expect(id === 'drop' ? f.drops : f.folds, `${id} ${rate} ${p}`).not.toHaveLength(0);
        }
  });
});

describe('図の流れる速さ', () => {
  const DT = 1 / 60;
  it('どの変化でも、曲の継ぎ目を越えても、図の幅を PASS 秒で通り過ぎる速さから変わらない', () => {
    for (const c of CAUSES) {
      const { l, s } = lookAt(20),
        t = tapeOf(c, c.knob?.def.v ?? 0),
        usual = ((c.span * FS) / PASS) * DT;
      l.jump(c, t);
      for (let i = 0; i < 60 * 9; i++) {
        const { at, cuts } = l;
        /* 音の位置の通知は、少し前後に揺れる */
        s.pos = ((20 + i * DT + 0.004 * Math.sin(i)) % 24) * FS;
        l.step(c, t, DT, 1);
        if (l.cuts === cuts) expect(Math.abs((l.at - at) / usual - 1), `${c.id} ${i}`).toBeLessThan(0.1);
      }
      /* 数秒ごとに替わる図のほかは、飛ばない */
      expect(l.cuts, c.id).toBeLessThan(5);
    }
  });
  it('回転むらと転写の図は、鳴っている位置からずれない', () => {
    const { l, s } = lookAt(3),
      c = causeOf('wow');
    l.jump(c, STD);
    for (let i = 0; i < 300; i++) {
      s.pos += DT * FS;
      l.step(c, STD, DT, 1);
    }
    expect(Math.abs(l.at - s.pos) / FS).toBeLessThan(0.005);
    s.pos = 20 * FS;
    l.step(c, STD, DT, 1);
    expect(l.at).toBe(20 * FS);
    expect(l.cuts).toBe(2);
  });
  it('値を替えても見ている所は動かず、傷みが図から消えたときだけ探し直す', () => {
    const { l } = lookAt(5),
      c = causeOf('level');
    l.jump(c, STD);
    const { at } = l;
    l.tune(c, { ...STD, level: 9 });
    expect([l.at, l.cuts]).toEqual([at, 1]);
    for (const id of ['drop', 'fold'] as const)
      for (const rate of [60, 30, 10]) {
        l.jump(causeOf(id), { ...STD, [id]: 90 });
        const t = { ...STD, [id]: rate };
        l.tune(causeOf(id), t);
        const f = l.frame(id, t);
        expect(
          (id === 'drop' ? f.drops : f.folds).some((q) => Math.abs(q.at * FS - f.at) < f.span / 2 + (q.w * FS) / 2),
        ).toBe(true);
      }
  });
  it('止まり際には、別の所へ移らない', () => {
    const { l, s } = lookAt(5),
      c = causeOf('level');
    l.jump(c, STD);
    s.on = false;
    for (let i = 0; i < 600; i++) l.step(c, STD, DT, 0.5);
    expect(l.cuts).toBe(1);
  });
});

describe('変化の一覧', () => {
  it('調整する値の初めは、実物に近い値より強い', () => {
    for (const c of CAUSES) {
      const k = c.knob;
      if (!k || k.real === undefined) continue;
      expect(strong(k, k.def.v)).toBe(true);
      expect(strong(k, k.real)).toBe(false);
      expect(k.real).toBeGreaterThanOrEqual(k.def.min);
      expect(k.real).toBeLessThanOrEqual(k.def.max);
    }
  });
  it('バイアスは、強すぎるときと弱すぎるときで文が変わる', () => {
    const c = causeOf('bias');
    expect(sayOf(c, 150)).not.toBe(sayOf(c, 10));
    expect(strong(c.knob ?? ({} as never), 150)).toBe(true);
  });
  it('ふつうのテープには調整がなく、標準の条件になる', () => {
    expect(tapeOf(causeOf('none'), 0)).toEqual(STD);
    expect(NORMAL).toBeGreaterThan(1);
  });
});

describe('音の切り替え', () => {
  const n = CHUNK * 4,
    flat = (v: number, len = n): Stereo => [new Float32Array(len).fill(v), new Float32Array(len).fill(v)],
    piece = (v: number): Stereo => flat(v, CHUNK + TAIL);
  /** k サンプルを鳴らし、左の音を返す */
  const run = (h: Heads, k: number): Float32Array => {
    const out = new Float32Array(k);
    for (let i = 0; i < k; i += 128) {
      const o = [new Float32Array(128), new Float32Array(128)];
      h.render(o);
      out.set(o[0].subarray(0, Math.min(128, k - i)), i);
    }
    return out;
  };
  /** 隣り合うサンプルの差の最大 */
  const leap = (y: Float32Array, from = 0): number => {
    let m = 0;
    for (let i = 1; i < y.length; i++) m = Math.max(m, Math.abs(y[i] - (i ? y[i - 1] : from)));
    return m;
  };
  const ready = (v: number): Heads => {
    const h = new Heads();
    h.take({ song: 1, src: flat(0.5), chunk: CHUNK });
    for (let c = 0; c < 4; c++) h.take({ song: 1, ver: 1, c, d: piece(v) });
    h.take({ on: true });
    run(h, 4096);
    return h;
  };
  it('再生と停止、元の音との切り替えで、音が跳ばない', () => {
    const h = ready(-0.5),
      y = [run(h, 1024)];
    h.take({ tape: false });
    y.push(run(h, 8192));
    h.take({ on: false });
    y.push(run(h, 8192));
    h.take({ on: true });
    y.push(run(h, 8192));
    const all = Float32Array.from(y.flatMap((a) => [...a]));
    expect(leap(all)).toBeLessThan(0.006);
    expect(y[0][0]).toBeCloseTo(-0.5, 3);
    expect(y[1].at(-1)).toBeCloseTo(0.5, 3);
    expect(y[2].at(-1)).toBe(0);
  });
  it('テープの条件を続けて替えても、区切りの境目でも、音が跳ばない', () => {
    const h = ready(0.2),
      y: number[] = [];
    let ver = 2;
    for (let k = 0; k < 60; k++) {
      if (k % 5 === 0) {
        const c = Math.floor(h.pos.i / CHUNK);
        h.take({ song: 1, ver: ver++, c, d: piece(ver % 2 ? 0.4 : -0.4) });
      }
      y.push(...run(h, 1024));
    }
    expect(leap(Float32Array.from(y))).toBeLessThan(0.006);
  });
  it('入れ替えの途中で区切りの境目を越え、次の区切りがまだ前の条件のままでも、音が跳ばない', () => {
    const h = ready(0.4);
    run(h, CHUNK - 256 - h.pos.i);
    h.take({ song: 1, ver: 2, c: 0, d: piece(-0.4) });
    const y = [...run(h, 512)];
    h.take({ song: 1, ver: 2, c: 1, d: piece(-0.4) });
    y.push(...run(h, 2048));
    expect(leap(Float32Array.from(y))).toBeLessThan(0.006);
    expect(y.at(-1)).toBeCloseTo(-0.4, 3);
  });
  it('くり返しの継ぎ目で、最後の区切りと最初の区切りの音が違っても跳ばない', () => {
    const h = ready(0.4);
    h.take({ song: 1, ver: 1, c: 3, d: piece(-0.4) });
    run(h, 4 * CHUNK - 256 - h.pos.i);
    const y = run(h, 1024);
    expect(y[0]).toBeCloseTo(-0.4, 3);
    expect(leap(y)).toBeLessThan(0.006);
    expect(y.at(-1)).toBeCloseTo(0.4, 3);
  });
  it('曲を替えると、音を下げてから初めの位置へ移る', () => {
    const h = ready(0.5);
    h.take({ song: 2, src: flat(-0.5), chunk: CHUNK });
    h.take({ song: 2, ver: 5, c: 0, d: piece(-0.3) });
    const y = run(h, 8192);
    expect(leap(y)).toBeLessThan(0.006);
    expect(h.pos.song).toBe(2);
    expect(y.at(-1)).toBeCloseTo(-0.3, 2);
  });
  it('前の曲の音が遅れて届いても使わない', () => {
    const h = ready(0.5);
    h.take({ on: false });
    run(h, 8192);
    h.take({ song: 2, src: flat(-0.5), chunk: CHUNK });
    h.take({ song: 1, ver: 9, c: 0, d: piece(0.9) });
    h.take({ on: true });
    expect(run(h, 8192).at(-1)).toBeCloseTo(-0.5, 2);
  });
});

describe('聴く音', () => {
  it('曲の長さを区切りの倍数にそろえ、両端をなめらかにする', () => {
    const [l, r] = trim([new Float32Array(FS * 1.7).fill(0.25), new Float32Array(FS * 1.7).fill(-0.5)], 0);
    expect(l.length % CHUNK).toBe(0);
    expect(l[0]).toBe(0);
    expect(l[FS]).toBeCloseTo(0.5, 6);
    expect(r[FS]).toBeCloseTo(-1, 6);
    expect(l.at(-1)).toBe(0);
    expect(new Set(SOURCES.map((s) => s.v)).size).toBe(SOURCES.length);
  });
});

describe('しくみの図', () => {
  it('どの図にも viewBox があり、数でない値が入らない', () => {
    for (const s of STEPS) {
      expect(s.fig).toContain('viewBox="0 0 160 86"');
      expect(s.fig).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
});
