import { afterEach, describe, expect, it, vi } from 'vitest';
import * as core from '../src/tools/dft-dct/core';
import { Engine, type EngineHooks, type Local } from '../src/tools/dft-dct/engine';
import { backward, forward, type Kind } from '../src/tools/dft-dct/fast';
import { type Ask, type Chart, LAYERS, type Made, type Reply, type Tile, type Want } from '../src/tools/dft-dct/msg';
import { middle, PHOTO0, PHOTOS, STRIPES, stripes } from '../src/tools/dft-dct/photos';
import { boundary, cosines, isJoined, share } from '../src/tools/dft-dct/seam';
import { carry, cycles, FINE, mirror, placeOf, type Spot, spotAt, waveRows, zoomFor } from '../src/tools/dft-dct/wave';

/** 決まった並びの乱数（0〜1） */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const noise = (n: number, seed: number, top = 255): Float32Array => {
  const r = random(seed);
  return Float32Array.from({ length: n * n }, () => top * r());
};
const worst = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let w = 0;
  for (let i = 0; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - b[i]));
  return w;
};
const power = (...a: Float32Array[]): number => a.reduce((s, x) => s + x.reduce((p, v) => p + v * v, 0), 0);

describe('2 次元の変換', () => {
  /** 定義の式どおりに足す */
  function byDefinition(kind: Kind, n: number, x: Float32Array): [number[], number[]] {
    const re: number[] = [],
      im: number[] = [];
    const c = (k: number): number => Math.sqrt((k ? 2 : 1) / n);
    for (let v = 0; v < n; v++)
      for (let u = 0; u < n; u++) {
        let a = 0,
          b = 0;
        for (let y = 0; y < n; y++)
          for (let z = 0; z < n; z++) {
            const p = x[y * n + z];
            if (kind === 'dct')
              a +=
                c(u) *
                c(v) *
                p *
                Math.cos((Math.PI * (2 * z + 1) * u) / (2 * n)) *
                Math.cos((Math.PI * (2 * y + 1) * v) / (2 * n));
            else {
              const t = (-2 * Math.PI * (u * z + v * y)) / n;
              a += (p * Math.cos(t)) / n;
              b += (p * Math.sin(t)) / n;
            }
          }
        re.push(a);
        im.push(b);
      }
    return [re, im];
  }
  for (const kind of ['dft', 'dct'] as const) {
    it(`${kind} は定義の式の値と合う`, () => {
      const x = noise(16, 3),
        [re, im] = byDefinition(kind, 16, x),
        a = x.slice(),
        b = new Float32Array(256);
      forward(kind, 16, a, b);
      expect(worst(a, re)).toBeLessThan(1e-3);
      expect(worst(b, im)).toBeLessThan(1e-3);
    });
    it(`${kind} は戻すと元の絵になり、2 乗の和が変わらない`, () => {
      const x = noise(128, 5),
        y = noise(128, 6),
        a = x.slice(),
        b = y.slice();
      forward(kind, 128, a, b);
      expect(power(a, b) / power(x, y)).toBeCloseTo(1, 5);
      backward(kind, 128, a, b);
      expect(worst(a, x)).toBeLessThan(1e-3);
      expect(worst(b, y)).toBeLessThan(1e-3);
    });
  }
  it('横だけに変わる波は、横の番号に出る', () => {
    const n = 32,
      a = Float32Array.from({ length: n * n }, (_, i) => Math.cos((2 * Math.PI * 3 * (i % n)) / n)),
      b = new Float32Array(n * n);
    forward('dft', n, a, b);
    expect(a[3]).toBeCloseTo(n / 2, 3);
    expect(a[n - 3]).toBeCloseTo(n / 2, 3);
    expect(a[3 * n]).toBeCloseTo(0, 3);
  });
  it('一辺が 2 の累乗でなければ投げる', () => {
    expect(() => forward('dft', 12, new Float32Array(144), new Float32Array(144))).toThrow();
  });
});

describe('端の段差を表す波', () => {
  const n = 32;
  /** 写真のうち、段差をならす滑らかな絵の変換 */
  function smoothPart(x: Float32Array): [Float32Array, Float32Array] {
    const v = new Float32Array(n * n),
      vi = new Float32Array(n * n),
      c = cosines(n);
    boundary(n, x, v);
    forward('dft', n, v, vi);
    for (let i = 0; i < n * n; i++) {
      const d = c[i % n] + c[Math.floor(i / n)] - 4;
      v[i] = i ? v[i] / d : 0;
      vi[i] = i ? vi[i] / d : 0;
    }
    return [v, vi];
  }
  it('滑らかな絵を引くと、反対側の端との段差が消える', () => {
    const x = Float32Array.from({ length: n * n }, (_, i) => 6 * (i % n) + 2 * Math.floor(i / n)),
      [s, si] = smoothPart(x);
    backward('dft', n, s, si);
    const p = x.map((v, i) => v - s[i]);
    const jump = (a: Float32Array): number =>
      Math.max(...Array.from({ length: n }, (_, i) => Math.abs(a[i * n + n - 1] - a[i * n])));
    expect(jump(x)).toBeCloseTo(186, 3);
    expect(jump(p)).toBeLessThan(12);
  });
  it('一様に明るくなる絵は、どの波も段差から出たものになる', () => {
    const x = Float32Array.from({ length: n * n }, (_, i) => 6 * (i % n)),
      v = new Float32Array(n * n),
      zero = new Float32Array(n * n),
      vi = new Float32Array(n * n),
      c = cosines(n);
    boundary(n, x, v);
    forward('dft', n, x, zero);
    forward('dft', n, v, vi);
    for (const k of [1, 2, 5, 9]) expect(share(x[k], zero[k], v[k], vi[k], c[k] + c[0] - 4)).toBeGreaterThan(0.95);
  });
  it('段差のない絵には、段差を表す波がない', () => {
    expect(share(100, 0, 0, 0, -1)).toBe(0);
  });
  it('端までちょうど繰り返す縞はつながり、横へ一様に明るくなる画像と上下だけ違う画像はつながらない', () => {
    const m = 256,
      px = stripes(m),
      grey = Float32Array.from({ length: m * m }, (_, i) => px[4 * i]);
    expect(isJoined(m, grey)).toBe(true);
    expect(isJoined(m, new Float32Array(m * m).fill(80))).toBe(true);
    expect(
      isJoined(
        m,
        Float32Array.from({ length: m * m }, (_, i) => i % m),
      ),
    ).toBe(false);
    expect(
      isJoined(
        m,
        Float32Array.from({ length: m * m }, (_, i) => Math.floor(i / m) / 2),
      ),
    ).toBe(false);
  });
});

describe('写真の計算', () => {
  const N = 256,
    got: Reply[] = [];
  let no = 0;
  core.connect((m) => got.push(m));
  /** 条件に合う応答が届くまで待つ */
  async function until<T extends Reply>(ok: (m: Reply) => boolean): Promise<T> {
    for (let i = 0; i < 4000; i++) {
      const m = got.find((x) => ok(x));
      if (m) return m as T;
      await new Promise((r) => setTimeout(r, 2));
    }
    throw new Error('返事がない');
  }
  /** 上下と左右の端で明るさが違い、色ごとに中身も違う絵 */
  function scene(): Uint8ClampedArray<ArrayBuffer> {
    const r = random(9),
      o = new Uint8ClampedArray(4 * N * N);
    for (let i = 0; i < N * N; i++) {
      const x = (i % N) / N,
        y = Math.floor(i / N) / N,
        ball = Math.hypot(x - 0.7, y - 0.3) < 0.15 ? 90 : 0;
      o[4 * i] = 40 + 120 * y + ball + 20 * r();
      o[4 * i + 1] = 200 - 90 * x + 20 * r();
      o[4 * i + 2] = 90 + 60 * Math.sin(9 * x + 4 * y) + 20 * r();
      o[4 * i + 3] = 255;
    }
    return o;
  }
  async function load(rgba = scene()): Promise<Uint8ClampedArray> {
    got.length = 0;
    core.take({ t: 'load', no: ++no, n: N, rgba, first: 0 });
    await until((m) => m.t === 'tile' && m.kind === 1 && m.l === LAYERS - 1);
    return rgba;
  }
  async function made(o: Partial<Want>): Promise<Made> {
    got.length = 0;
    core.take({ t: 'want', no, kind: 0, mode: 'in', ring: 24, w: Array(LAYERS).fill(1), draft: false, ...o });
    return until<Made>((m) => m.t === 'made');
  }

  it('写真を渡すと、変換結果が 2 枚と、層の見本が 6 枚ずつ届く', async () => {
    await load();
    expect(got.filter((m) => m.t === 'chart').map((m) => (m as Chart).kind)).toEqual([0, 1]);
    for (const k of [0, 1])
      expect(got.filter((m) => m.t === 'tile' && m.kind === k).map((m) => (m as Tile).l)).toEqual([0, 1, 2, 3, 4, 5]);
    const [dft, dct] = got.filter((m) => m.t === 'chart') as Chart[];
    expect(dft.red).not.toBeNull();
    expect(dct.red).toBeNull();
    expect(dft.joined).toBe(false);
  });
  it('DCT を見ているときは、DCT の変換結果を先に返す', async () => {
    got.length = 0;
    core.take({ t: 'load', no: ++no, n: N, rgba: scene(), first: 1 });
    await until((m) => m.t === 'tile' && m.kind === 0 && m.l === LAYERS - 1);
    expect(got.filter((m) => m.t === 'chart').map((m) => (m as Chart).kind)).toEqual([1, 0]);
    expect((await made({ kind: 1, mode: 'layers' })).same).toBe(true);
  });
  it('すべての層を重ねると、全画素が元の写真と同じになる', async () => {
    const src = await load();
    for (const kind of [0, 1] as const) {
      const m = await made({ kind, mode: 'layers' });
      expect(m.same).toBe(true);
      expect(m.miss).toBe(0);
      expect(worst(m.px, src)).toBe(0);
    }
  });
  it('いちばんゆるやかな層を付け外しする途中も、平均の明るさは灰色と元の写真の間に収まる', async () => {
    const src = await load(),
      mean = (px: ArrayLike<number>): number => {
        let s = 0;
        for (let i = 0; i < px.length; i += 4) s += px[i];
        return s / (px.length / 4);
      };
    const whole = mean(src);
    for (const w0 of [0.05, 0.1, 0.3, 0.5, 0.7, 0.95]) {
      const m = await made({ mode: 'layers', w: [w0, 0, 0, 0, 0, 0] });
      expect(Math.abs(mean(m.px) - (128 + (whole - 128) * w0))).toBeLessThan(2);
      expect(m.gain).toBe(1);
    }
  });
  it('輪を広げるほど元の写真に近づく', async () => {
    await load();
    for (const kind of [0, 1] as const) {
      const miss: number[] = [];
      for (const ring of [4, 12, 40, 100]) miss.push((await made({ kind, ring })).miss ?? -1);
      expect(miss).toEqual([...miss].sort((a, b) => b - a));
      expect(miss[3]).toBeGreaterThan(0);
    }
  });
  it('輪の内側と外側の絵を足すと、元の写真になる', async () => {
    const src = await load();
    for (const kind of [0, 1] as const) {
      const a = await made({ kind, ring: 30 }),
        b = await made({ kind, ring: 30, mode: 'out' });
      let off = 0;
      for (let i = 0; i < src.length; i++) {
        if (i % 4 === 3 || [a.px[i], b.px[i]].some((v) => v === 0 || v === 255)) continue;
        off = Math.max(off, Math.abs(a.px[i] + (b.px[i] - 128) / b.gain - src[i]));
      }
      expect(off).toBeLessThan(1.6);
    }
  });
  it('輪の内側に入る実数の個数は、DFT と DCT でほぼ同じになる', async () => {
    /* 乱数の絵はどの波も同じ強さなので、残る強さの割合が使った個数の割合になる */
    const r = random(21),
      px = new Uint8ClampedArray(4 * N * N).map((_, i) => (i % 4 === 3 ? 255 : 128 + 60 * (r() - 0.5)));
    await load(px);
    for (const ring of [20, 60]) {
      const part: number[] = [];
      for (const kind of [0, 1] as const) {
        const m = await made({ kind, ring });
        part.push(1 - ((m.miss ?? 0) / 100) ** 2 / (60 ** 2 / 12 / 255 ** 2));
      }
      expect(Math.abs(part[0] - part[1])).toBeLessThan(0.02);
    }
  });
  it('つかんでいる間の粗い絵は、細かい絵と同じ位置に同じ明るさで出る', async () => {
    await load();
    for (const kind of [0, 1] as const) {
      const a = await made({ kind, ring: 12 }),
        b = await made({ kind, ring: 12, draft: true });
      expect(b.n).toBe(N / 2);
      let off = 0;
      for (let y = 0; y < b.n; y++)
        for (let x = 0; x < b.n; x++)
          for (let c = 0; c < 3; c++) {
            const at = (i: number, j: number): number => a.px[4 * ((2 * y + j) * N + 2 * x + i) + c];
            off = Math.max(
              off,
              Math.abs(b.px[4 * (y * b.n + x) + c] - (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4),
            );
          }
      expect(off).toBeLessThan(3);
    }
  });
  it('なぞった範囲は、写真を替えると消える', async () => {
    await load();
    core.take({ t: 'dabs', kind: 0, at: [[20, 10]], r: 7 });
    expect(
      worst(
        (await made({ mode: 'pen' })).px.filter((_, i) => i % 4 < 3),
        Array(3 * N * N).fill(128),
      ),
    ).toBeGreaterThan(5);
    await load();
    expect(
      worst(
        (await made({ mode: 'pen' })).px.filter((_, i) => i % 4 < 3),
        Array(3 * N * N).fill(128),
      ),
    ).toBe(0);
  });
  it('一辺が 2 の累乗でない写真では、計算できなかったと返す', async () => {
    got.length = 0;
    core.take({ t: 'load', no: ++no, n: 12, rgba: new Uint8ClampedArray(4 * 144), first: 0 });
    expect((await until((m) => m.t === 'fail')).t).toBe('fail');
  });
});

describe('選んだ点の縞', () => {
  const n = 64;
  /** 写真の画素の真ん中での縞 */
  function wave(kind: 0 | 1, s: Spot): number[] {
    const fill = waveRows(kind, n, s, n, 0, 0, 1),
      line = new Float32Array(n),
      out: number[] = [];
    for (let y = 0; y < n; y++) {
      fill(y, line);
      out.push(...line);
    }
    return out;
  }
  /** 変換結果のその 1 点だけを残して、絵に戻したもの。いちばん濃い所を 1 にそろえる */
  function restored(kind: 0 | 1, { u, v }: Spot): number[] {
    const a = new Float32Array(n * n),
      b = new Float32Array(n * n),
      at = (p: number): number => (p + n) % n;
    a[at(v) * n + at(u)] = 1;
    if (!kind) a[at(-v) * n + at(-u)] = 1;
    backward(kind ? 'dct' : 'dft', n, a, b);
    const top = kind ? Math.sqrt((u ? 2 : 1) * (v ? 2 : 1)) / n : a[0];
    return Array.from(a, (x) => x / top);
  }
  it('変換結果の 1 点を絵に戻したものと、縞の形が合う', () => {
    const dft: Spot[] = [
        { u: 0, v: 0 },
        { u: 5, v: 0 },
        { u: 0, v: -9 },
        { u: 7, v: 3 },
        { u: -12, v: 20 },
        { u: 31, v: 31 },
        { u: -32, v: 0 },
        { u: -32, v: -32 },
      ],
      dct: Spot[] = [
        { u: 0, v: 0 },
        { u: 1, v: 0 },
        { u: 0, v: 6 },
        { u: 9, v: 14 },
        { u: 63, v: 63 },
      ];
    for (const s of dft) expect(worst(wave(0, s), restored(0, s))).toBeLessThan(1e-3);
    for (const s of dct) expect(worst(wave(1, s), restored(1, s))).toBeLessThan(1e-3);
  });
  it('DFT で中心を挟んで反対側の点は同じ縞になり、横だけ反対の点は別の縞になる', () => {
    const s = { u: 7, v: 3 },
      m = mirror(0, n, s);
    expect(m).toEqual({ u: -7, v: -3 });
    expect(worst(wave(0, s), wave(0, m as Spot))).toBeLessThan(1e-6);
    expect(worst(wave(0, s), wave(0, { u: -7, v: 3 }))).toBeGreaterThan(1);
    expect(mirror(0, n, { u: 0, v: 0 })).toBeNull();
    expect(mirror(0, n, { u: 5, v: 0 })).toEqual({ u: -5, v: 0 });
    expect(mirror(0, n, { u: -32, v: -32 })).toBeNull();
    const edge = { u: -32, v: 10 };
    expect(mirror(0, n, edge)).toEqual({ u: -32, v: -10 });
    expect(worst(wave(0, edge), wave(0, { u: -32, v: -10 }))).toBeLessThan(1e-3);
    expect(mirror(1, n, s)).toBeNull();
  });
  it('中央・軸の上・端を指すと、その番号の波になる', () => {
    expect(spotAt(0, 1024, 0.5, 0.5)).toEqual({ u: 0, v: 0 });
    expect(spotAt(0, 1024, 0.75, 0.5)).toEqual({ u: 256, v: 0 });
    expect(spotAt(0, 1024, 0, 0)).toEqual({ u: -512, v: -512 });
    expect(spotAt(0, 1024, 1, 1)).toEqual({ u: 511, v: 511 });
    expect(spotAt(1, 1024, 0, 0)).toEqual({ u: 0, v: 0 });
    expect(spotAt(1, 1024, 1.2, -0.3)).toEqual({ u: 1023, v: 0 });
    for (const kind of [0, 1] as const)
      for (const p of [0.001, 0.31, 0.5, 0.999]) {
        const s = spotAt(kind, 512, p, 1 - p);
        expect(spotAt(kind, 512, ...placeOf(kind, 512, s))).toEqual(s);
      }
  });
  it('繰り返しの回数は、縞の山を数えた値と合う', () => {
    /** 端から端までに、濃さが 0 を下から上へ横切る回数 */
    const count = (kind: 0 | 1, u: number): number => {
      const line = new Float32Array(1000);
      waveRows(kind, n, { u, v: 0 }, 1000, 0, 0, n / 1000)(0, line);
      return line.reduce((c, x, i) => c + (i && x > 0 && line[i - 1] <= 0 ? 1 : 0), 0);
    };
    expect(count(0, 12)).toBe(cycles(0, { u: 12, v: 0 }));
    expect(count(1, 24)).toBe(cycles(1, { u: 24, v: 0 }));
    expect(cycles(0, { u: 3, v: -4 })).toBe(5);
    expect(cycles(1, { u: 1, v: 0 })).toBe(0.5);
  });
  it('写真の外側では、DFT の縞は同じ写真の繰り返しに、DCT の縞は端での折り返しになる', () => {
    const row = (kind: 0 | 1): Float32Array => {
      const line = new Float32Array(3 * n);
      waveRows(kind, n, { u: 5, v: 0 }, 3 * n, -n, 0, 1)(0, line);
      return line;
    };
    const [dft, dct] = [row(0), row(1)];
    for (let i = 0; i < n; i++) {
      expect(dft[i]).toBeCloseTo(dft[n + i], 4);
      expect(dct[n - 1 - i]).toBeCloseTo(dct[n + i], 4);
      expect(dct[3 * n - 1 - i]).toBeCloseTo(dct[n + i], 4);
    }
  });
  it('どの細かさでも、画面に出す縞 1 本は決めた長さより短くならない', () => {
    for (const [side, size] of [
      [1024, 900],
      [1024, 555],
      [512, 298],
    ])
      for (const zoom of [1, 0.44])
        for (const c of [0, 1, 40, 90, 150, 343, 511, 724]) {
          const k = (size / side) * zoom,
            m = zoomFor(side, c, k);
          expect(m === 1 || m >= 4).toBe(true);
          if (c) expect((k * m * side) / c).toBeGreaterThanOrEqual(FINE);
        }
    expect(zoomFor(1024, 24, 555 / 1024)).toBe(1);
  });
  it('変換を切り替えると、同じ細かさの波に移る', () => {
    const s = { u: 20, v: -10 };
    expect(carry(1, 1024, s)).toEqual({ u: 40, v: 20 });
    expect(cycles(1, carry(1, 1024, s))).toBe(cycles(0, s));
    expect(carry(0, 1024, { u: 40, v: 20 })).toEqual({ u: 20, v: 10 });
    expect(carry(0, 1024, { u: 1023, v: 0 })).toEqual({ u: 511, v: 0 });
  });
});

describe('計算の頼み先', () => {
  class FakeWorker {
    onmessage: ((e: { data: Reply }) => void) | null = null;
    onerror: (() => void) | null = null;
    onmessageerror: (() => void) | null = null;
    dead = false;
    sent: Ask[] = [];
    postMessage(m: Ask): void {
      this.sent.push(m);
    }
    terminate(): void {
      this.dead = true;
    }
  }
  const want: Want = { t: 'want', no: 1, kind: 0, mode: 'in', ring: 9, w: [], draft: false };
  const reply = { t: 'made', no: 1 } as Made;
  function setup(o: Partial<EngineHooks> = {}) {
    const workers: FakeWorker[] = [],
      local = { connect: vi.fn(), take: vi.fn() } satisfies Local,
      hooks = {
        spawn: () => {
          const w = new FakeWorker();
          workers.push(w);
          return w as unknown as Worker;
        },
        local: async () => local,
        onReply: vi.fn(),
        onSwitch: vi.fn(),
        onDead: vi.fn(),
        ...o,
      };
    return { workers, local, hooks, engine: new Engine(hooks) };
  }
  afterEach(() => vi.restoreAllMocks());

  it('注文した絵が戻るまで待つ', () => {
    const { workers, hooks, engine } = setup();
    engine.order(want);
    expect(engine.waiting).toBe(true);
    workers[0].onmessage?.({ data: reply });
    expect(engine.waiting).toBe(false);
    expect(hooks.onReply).toHaveBeenCalledWith(reply);
  });
  it('Worker が落ちたら 1 度だけ作り直し、次は画面側で計算する', async () => {
    const { workers, local, hooks, engine } = setup();
    workers[0].onerror?.();
    expect(workers).toHaveLength(2);
    expect(workers[0].dead).toBe(true);
    expect(hooks.onSwitch).toHaveBeenCalledTimes(1);
    workers[1].onmessage?.({ data: { t: 'fail', text: '' } });
    expect(workers).toHaveLength(2);
    expect(hooks.onSwitch).toHaveBeenCalledTimes(2);
    engine.order(want);
    await vi.waitFor(() => expect(local.take).toHaveBeenCalledWith(want));
    expect(hooks.onDead).not.toHaveBeenCalled();
  });
  it('替えた後に届いた、前の Worker の返事は捨てる', () => {
    const { workers, hooks } = setup();
    workers[0].onerror?.();
    workers[0].onmessage?.({ data: reply });
    expect(hooks.onReply).not.toHaveBeenCalled();
  });
  it('注文して 12 秒返事がなければ替え、注文していなければ待つ', () => {
    const { workers, engine } = setup();
    engine.tick(60);
    expect(workers).toHaveLength(1);
    engine.order(want);
    engine.tick(11);
    expect(workers).toHaveLength(1);
    engine.tick(2);
    expect(workers).toHaveLength(2);
  });
  it('Worker を作れなければ、画面側で計算する', async () => {
    const { local, engine } = setup({
      spawn: () => {
        throw new Error('作れない');
      },
    });
    engine.ask({ t: 'wipe' });
    await vi.waitFor(() => expect(local.take).toHaveBeenCalledWith({ t: 'wipe' }));
  });
  it('画面側でも計算できなければ、1 度だけ知らせる', async () => {
    const { hooks, engine } = setup({
      spawn: () => {
        throw new Error('作れない');
      },
      local: () => Promise.reject(new Error('読めない')),
    });
    await vi.waitFor(() => expect(hooks.onDead).toHaveBeenCalledTimes(1));
    engine.order(want);
    expect(engine.waiting).toBe(false);
  });
});

describe('サンプル画像と切り取り', () => {
  it('中央の正方形を切り取る', () => {
    expect(middle(1600, 900)).toEqual([350, 0, 900]);
    expect(middle(700, 2000)).toEqual([0, 650, 700]);
    expect(middle(5, 5)).toEqual([0, 0, 5]);
  });
  it('サンプル画像の id は重ならず、最初のサンプル画像がある', () => {
    const ids = PHOTOS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(PHOTO0);
  });
  it('縞は DFT では平均と 1 組の波だけになり、DCT ではもっと多くの波に散らばる', () => {
    const n = 256,
      px = stripes(n);
    const strong = (kind: Kind): number => {
      const a = Float32Array.from({ length: n * n }, (_, i) => px[4 * i]),
        b = new Float32Array(n * n);
      forward(kind, n, a, b);
      return a.filter((v, i) => Math.hypot(v, b[i]) > 100).length;
    };
    expect(n % STRIPES).toBe(0);
    expect(strong('dft')).toBe(3);
    expect(strong('dct')).toBeGreaterThan(20);
  });
});
