import { describe, expect, it } from 'vitest';
import { integrated, kWeight } from '../scripts/loudness-meter';
import { makeMusic } from '../src/lib/audio/sample-music';
import { mulberry32 } from '../src/lib/num/rng';
import { type Hurt, hurtAll, judge, type Result, ratio, type Tool } from '../src/tools/audio-corruption/hurt';
import { BLOCK, decodeIma, encodeIma, PER_BLOCK } from '../src/tools/audio-corruption/ima';
import { rowsOf, spotAt, stateAt, T0, T1 } from '../src/tools/audio-corruption/map';
import { byteAt, FMTS, type Fmt, FS, make, type Src } from '../src/tools/audio-corruption/model';
import { DELAY, decodeMp3, FRAME } from '../src/tools/audio-corruption/mp3dec';
import { DUR } from '../src/tools/audio-corruption/params';
import { capOf, safe } from '../src/tools/audio-corruption/safe';
import { mono } from '../src/tools/audio-corruption/sound';
import { cells, harm, type Kind, read } from '../src/tools/audio-corruption/toy';
import { decode as decodeRef } from './mp3-decoder';

const N = DUR * FS;
const SOUND: Readonly<Record<string, Float32Array>> = {
  drums: makeMusic('drums', FS, DUR)[0].map((v) => v * 0.75),
  pluck: makeMusic('pluck', FS, DUR)[0].map((v) => v * 0.75),
  /* 静かで低い音。雑音との差がいちばん大きくなる */
  hum: Float32Array.from({ length: N }, (_, i) => 0.05 * Math.sin((2 * Math.PI * 110 * i) / FS)),
};
const SRC = Object.fromEntries(FMTS.map((f) => [f, make(f, SOUND.pluck)])) as Record<Fmt, Src>;
const at = (s: number): number => Math.round(s * FS);
const run = (s: Src, ...list: Hurt[]): Result => judge(s, hurtAll(s, list));
/** 崩れた所の、最初と最後の時刻 [サンプル] */
const extent = (r: Result): [number, number] => {
  const bad = r.spans.filter((p) => p.st > 1);
  return [bad[0]?.t0 ?? -1, bad.at(-1)?.t1 ?? -1];
};
const most = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('壊す前のファイル', () => {
  it('MP3 は、別に作ったデコーダと同じ音に戻る', () => {
    const { bytes } = SRC.mp3,
      a = decodeMp3(bytes),
      b = decodeRef(bytes);
    expect(a.frames.every((f) => f.why === 'ok')).toBe(true);
    expect(a.skipped).toBe(0);
    const ref = b[0];
    let d = 0;
    for (let i = 0; i < a.y.length; i++) d = Math.max(d, Math.abs(a.y[i] - ref[i]));
    expect(d).toBeLessThan(1e-5);
  });
  it('ADPCM は元の音に近く、ブロックごとに独立して戻せる', () => {
    const s = Int16Array.from(SOUND.pluck, (v) => v * 32767),
      b = encodeIma(s),
      y = decodeIma(b, 0);
    let e = 0,
      p = 0;
    for (let i = 0; i < s.length; i++) {
      e += (y[i] - s[i]) ** 2;
      p += s[i] ** 2;
    }
    expect(10 * Math.log10(p / e)).toBeGreaterThan(18);
    expect(decodeIma(b.slice(5 * BLOCK, 6 * BLOCK), 0)).toEqual(y.slice(5 * PER_BLOCK, 6 * PER_BLOCK));
  });
  it('どの形式も、傷がなければ元のまま', () => {
    for (const f of FMTS) expect(run(SRC[f]).spans).toEqual([{ t0: 0, t1: SRC[f].clean.length, st: 0 }]);
  });
});

describe('1 か所の書き換えで崩れる範囲', () => {
  const t = at(1.5),
    flip: Hurt = { k: 'flip', t };
  it('PCM は値 1 つ', () => {
    expect(extent(run(SRC.pcm, flip))).toEqual([t, t + 1]);
  });
  it('ADPCM はブロックの終わりまで', () => {
    const [a, b] = extent(run(SRC.adpcm, flip)),
      end = (Math.floor(t / PER_BLOCK) + 1) * PER_BLOCK;
    expect(Math.abs(a - t)).toBeLessThan(4);
    expect(b).toBeLessThanOrEqual(end);
    expect(b).toBeGreaterThan(end - 40);
  });
  it('MP3 は 1 フレームほどで、壊した所の近く', () => {
    const [a, b] = extent(run(SRC.mp3, flip));
    expect(b - a).toBeGreaterThan(FRAME / 4);
    expect(b - a).toBeLessThan(3 * FRAME);
    expect(Math.abs(a - t)).toBeLessThan(4 * FRAME);
  });
  it('同じ所を 2 度反転しても元に戻らない', () => {
    expect(run(SRC.pcm, flip, flip).spans).toEqual(run(SRC.pcm, flip).spans);
  });
});

describe('データの欠落', () => {
  const t = at(1.5);
  it('1 バイト抜けると、PCM と ADPCM は残りが崩れ、MP3 は次の目印から戻る', () => {
    const del: Hurt = { k: 'del', t };
    for (const f of ['pcm', 'adpcm'] as const) expect(ratio(run(SRC[f], del).spans, t, N), f).toBeGreaterThan(0.97);
    const r = run(SRC.mp3, del);
    expect(ratio(r.spans, t + 8 * FRAME, N - 8 * FRAME)).toBe(0);
    /* フレームが 1 つ抜けるだけなので、後ろは時刻がずれて続く */
    expect(r.spans.some((p) => p.st === 1 && p.t1 - p.t0 > FS)).toBe(true);
  });
  it('PCM は 2 バイトの倍数が抜けると、崩れずに時刻だけがずれる', () => {
    const r = run(SRC.pcm, { k: 'gap', t });
    expect(r.bytes.length % 2).toBe(0);
    expect(ratio(r.spans, t, at(3))).toBeLessThan(0.02);
    expect(r.spans.find((p) => p.t0 <= at(2) && p.t1 > at(2))?.st).toBe(1);
  });
  it('離れた欠落も重なる欠落も、元のファイルから数えた分だけ短くなる', () => {
    const { bytes } = SRC.pcm;
    expect(
      hurtAll(SRC.pcm, [
        { k: 'del', t: 99 },
        { k: 'del', t: 9 },
      ]).bytes,
    ).toEqual(bytes.filter((_, i) => i !== byteAt(SRC.pcm, 9) && i !== byteAt(SRC.pcm, 99)));
    const one = hurtAll(SRC.pcm, [{ k: 'gap', t }]).bytes.length;
    expect(
      hurtAll(SRC.pcm, [
        { k: 'gap', t },
        { k: 'del', t: t + 20 },
      ]).bytes.length,
    ).toBe(one);
  });
});

describe('先頭のヘッダ', () => {
  it('WAV は全体が崩れ、MP3 は先頭だけが崩れる', () => {
    const h: Hurt = { k: 'head', t: 0 };
    for (const f of ['pcm', 'adpcm'] as const) expect(ratio(run(SRC[f], h).spans, T0, T1), f).toBeGreaterThan(0.95);
    expect(ratio(run(SRC.mp3, h).spans, T0, T1)).toBe(0);
  });
});

/* 耳を守るための上限。どの音源をどう壊しても、元の音より大きくしない */
describe('鳴らす音の大きさ', () => {
  const TOOLS: readonly Tool[] = ['flip', 'set', 'del', 'gap'];
  /** scripts/loudness.ts と同じ測り方の大きさ [LUFS] */
  const lufs = (x: Float32Array): number => {
    const [p, q] = kWeight(FS),
      s = [0, 0, 0, 0],
      out: number[] = [];
    let e = 0;
    for (let i = 0; i < x.length; i++) {
      const v = p.b0 * x[i] + s[0];
      s[0] = p.b1 * x[i] - p.a1 * v + s[1];
      s[1] = p.b2 * x[i] - p.a2 * v;
      const y = q.b0 * v + s[2];
      s[2] = q.b1 * v - q.a1 * y + s[3];
      s[3] = q.b2 * v - q.a2 * y;
      e += y * y;
      if ((i + 1) % 4410 === 0) {
        out.push(e / 4410);
        e = 0;
      }
    }
    return integrated(out);
  };
  const short = (x: Float32Array): number => {
    let m = 0;
    for (let i = 0; i + 441 <= x.length; i += 441) {
      let e = 0;
      for (let k = i; k < i + 441; k++) e += x[k] ** 2;
      m = Math.max(m, Math.sqrt(e / 441));
    }
    return m;
  };
  for (const [name, x] of Object.entries(SOUND))
    it(`${name} をどう壊しても、振れも耳で感じる大きさも元の音までに収まる`, () => {
      const r = mulberry32(name.length),
        any = (n: number): Hurt[] =>
          Array.from({ length: n }, () => ({ k: TOOLS[Math.floor(r() * 4)], t: T0 + Math.floor(r() * (T1 - T0)) })),
        cases: Hurt[][] = [
          [{ k: 'head', t: 0 }],
          ...TOOLS.map((k): Hurt[] => [{ k, t: T0 + 9000 }]),
          any(3),
          any(30),
          any(240),
          [{ k: 'head', t: 0 }, ...any(20)],
        ],
        cap = capOf(x),
        limit = lufs(x.subarray(T0, T1));
      let tamed = 0;
      for (const f of FMTS) {
        const s = make(f, x);
        for (const list of cases) {
          const { y, spans } = run(s, ...list),
            z = safe(y, cap, spans),
            tag = `${f} ${list.length} ${list[0].k}`;
          expect(z.every(Number.isFinite), tag).toBe(true);
          expect(most(z), tag).toBeLessThanOrEqual(cap.peak * 1.0001);
          expect(short(z), tag).toBeLessThanOrEqual(cap.rms * 1.001);
          expect(lufs(z.subarray(T0, T1)), tag).toBeLessThan(limit + 1.5);
          if (lufs(y.subarray(T0, T1)) > limit + 6) tamed++;
        }
      }
      /* 抑えなければ大きくなる壊し方が、試した中に入っている */
      if (name !== 'drums') expect(tamed).toBeGreaterThan(0);
    });
  it('傷のない音はそのまま通す', () => {
    const { clean } = SRC.pcm,
      z = safe(clean, capOf(clean));
    for (let i = 0; i < clean.length; i++) if (Math.abs(z[i] - clean[i]) > 1e-6) throw new Error(`${i}`);
  });
});

describe('ファイルの中身の図', () => {
  it('ADPCM の 1 行は 1 ブロックで、どの行の崩れも次の行の先頭のマスに出ない', () => {
    const s = SRC.adpcm,
      rows = rowsOf(s);
    expect(rows).toHaveLength(40);
    rows.slice(0, -1).forEach((q, i) => {
      const at = stateAt(run(s, { k: 'flip', t: q.t0 + 800 })),
        cell = (r: typeof q, c: number) => at(r.t0 + ((c + 0.5) / 128) * PER_BLOCK);
      expect([cell(q, 0), cell(q, 127), cell(rows[i + 1], 0)], `${i} 行目`).toEqual([0, 2, 0]);
    });
  });
  it('MP3 の行は、波形と再生の範囲をすき間なく覆う', () => {
    const rows = rowsOf(SRC.mp3);
    expect(rows[0].t0).toBeLessThanOrEqual(T0);
    expect(rows.at(-1)?.t1).toBeGreaterThanOrEqual(T1);
    for (let i = 1; i < rows.length; i++) expect(rows[i].t0).toBe(rows[i - 1].t1);
  });
  it('押した位置の時刻が、その行のバイトに当たる', () => {
    for (const f of FMTS) {
      const s = SRC[f],
        rows = rowsOf(s),
        h = 350,
        p = spotAt(s, 800, h, 400, 18 + ((h - 18) / rows.length) * 5.5);
      if (!p || p === 'head') throw new Error(f);
      const b = byteAt(s, p.t);
      expect(b, f).toBeGreaterThanOrEqual(rows[5].b0);
      expect(b, f).toBeLessThan(rows[5].b1);
    }
    expect(spotAt(SRC.pcm, 800, 350, 30, 6)).toBe('head');
    expect(spotAt(SRC.mp3, 800, 350, 30, 6)).toBeNull();
  });
});

describe('音源', () => {
  const buffer = (...ch: number[][]) =>
    ({
      length: ch[0].length,
      numberOfChannels: ch.length,
      getChannelData: (i: number) => Float32Array.from(ch[i]),
    }) as unknown as AudioBuffer;
  it('短いファイルは繰り返し、大きさをそろえる', () => {
    const x = mono(buffer([0.1, -0.2, 0], [0.1, 0, 0]));
    expect(x).toHaveLength(N);
    expect(most(x)).toBeCloseTo(0.7);
    expect([...x.slice(3, 6)]).toEqual([...x.slice(0, 3)]);
  });
  it('音のないファイルは無音、空のファイルは読めないものとする', () => {
    expect(most(mono(buffer([0, 0])))).toBe(0);
    expect(() => mono(buffer([]))).toThrow();
  });
});

describe('しくみの図の模型', () => {
  const bad = (k: Kind, op: 'val' | 'del', i: number): number[] => {
    const c = cells(k),
      a = read(k, c).y,
      b = read(k, harm(c, op, i, k)).y;
    return a.flatMap((v, n) => (Math.abs((v ?? 0) - (b[n] ?? 0)) > 1.4 ? [n] : []));
  };
  it('書き換えで崩れるのは、PCM が 1 つ、ADPCM がブロックの終わりまで、MP3 が隣り合う 2 つの区切り', () => {
    expect(bad('pcm', 'val', 18)).toEqual([9]);
    expect(bad('adpcm', 'val', 10)).toEqual([10, 11, 12, 13, 14, 15]);
    const m = bad('mp3', 'val', 16);
    expect(m.length).toBeGreaterThan(4);
    expect((m.at(-1) ?? 99) - m[0]).toBeLessThan(12);
  });
  it('欠落のあと、MP3 だけが元に戻る', () => {
    expect(bad('pcm', 'del', 18).at(-1)).toBeGreaterThan(20);
    expect(bad('adpcm', 'del', 10).at(-1)).toBeGreaterThan(20);
    expect(bad('mp3', 'del', 16).at(-1)).toBeLessThan(18);
  });
  it('DELAY は、符号化と復号を通した音のずれと合う', () => {
    const { clean } = SRC.mp3;
    let hit = 0,
      e0 = Infinity;
    for (let d = -3; d <= 3; d++) {
      let e = 0;
      for (let i = 20000; i < 40000; i++) e += (clean[i + d] - SOUND.pluck[i]) ** 2;
      if (e < e0) {
        e0 = e;
        hit = d;
      }
    }
    expect(DELAY).toBe(1057);
    expect(hit).toBe(0);
  });
});
