/** 動画の圧縮のページ: 符号化と復号の一致、動きの探索、記録方法ごとの量、処理の分け方、先に計算した表 */
import { readdirSync } from 'node:fs';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import {
  type Coded,
  decodeFrame,
  encodeFrame,
  fromRgba,
  INTER,
  INTRA,
  METHODS,
  type Method,
  newPic,
  type Pic,
  predictFrame,
  SKIP,
  se,
  toRgba,
  ue,
} from '../src/tools/video-compression/codec';
import { Engine } from '../src/tools/video-compression/engine';
import { STEPS as HOW_STEPS } from '../src/tools/video-compression/how';
import { type Job, jobsOf, runJob } from '../src/tools/video-compression/job';
import {
  CLIP_N,
  type ClipId,
  compose,
  GOP0,
  GOPS,
  H,
  N,
  PER_ROW,
  RAW,
  SCENES,
  STEP0,
  STEPS,
  sizeOf,
  W,
} from '../src/tools/video-compression/scenes';

const w = 160,
  h = 96,
  COLS = w / 16;
/** なめらかな乱数の模様。周期がないので、ずらした画像の参照元が 1 つに決まる */
const GRID = 64,
  RAND = Array.from({ length: GRID * GRID }, mulberry32(7));
function texture(u: number, v: number, k: number): number {
  const x = u / k + 20,
    y = v / k + 20,
    i = Math.floor(x),
    j = Math.floor(y),
    [f, g] = [x - i, y - j],
    at = (a: number, b: number): number => RAND[b * GRID + a];
  return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
}
/** 模様を (dx, dy) だけずらした画像。画素ごとのノイズも足せる */
function scene(dx: number, dy: number, noise = 0, seed = 1): Pic {
  const p = newPic(w, h),
    rnd = mulberry32(seed);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      p.y[y * w + x] = Math.max(
        0,
        Math.min(255, 40 + 100 * texture(x - dx, y - dy, 11) + 70 * texture(x - dx, y - dy, 5) + noise * (rnd() - 0.5)),
      );
  return p;
}
function run(src: readonly Pic[], method: Method, step: number): { coded: Coded[]; rec: Pic[] } {
  const coded: Coded[] = [],
    rec: Pic[] = [];
  for (const [i, s] of src.entries()) {
    const out = newPic(s.w, s.h);
    coded.push(
      encodeFrame(s, method === 'intra' ? null : (rec[i - 1] ?? null), coded[i - 1]?.mv ?? null, { method, step }, out),
    );
    rec.push(out);
  }
  return { coded, rec };
}
const bits = (r: { coded: Coded[] }): number => r.coded.reduce((s, c) => s + c.bits, 0);
const same = (a: Pic, b: Pic): boolean =>
  (['y', 'u', 'v'] as const).every((k) => a[k].length === b[k].length && a[k].every((v, i) => v === b[k][i]));

describe('符号化', () => {
  const move = [0, 1, 2, 3].map((i) => scene(i * 3, i, 24, i + 1));

  it('書いたデータだけから、符号化側と 1 画素も違わない画像に戻る', () => {
    for (const method of METHODS)
      for (const step of STEPS) {
        const { coded, rec } = run(move, method, step);
        let prev: Pic | null = null;
        for (const [i, c] of coded.entries()) {
          const out = newPic(w, h);
          decodeFrame(c, prev, step, out);
          expect(same(out, rec[i]), `${method} ${step} ${i}`).toBe(true);
          prev = method === 'intra' ? null : out;
        }
      }
  });

  it('スキップしたブロックは、予測の画像がそのまま復号した画像になる', () => {
    const { coded, rec } = run([scene(0, 0), scene(0, 0), scene(0, 0)], 'mc', 14),
      c = coded[2],
      out = newPic(w, h);
    expect([...c.mode].filter((m) => m === SKIP).length).toBeGreaterThan(c.mode.length * 0.9);
    predictFrame(c, rec[1], rec[2], out);
    for (let i = 0; i < c.mode.length; i++) {
      if (c.mode[i] !== SKIP) continue;
      const at = Math.floor(i / COLS) * 16 * w + (i % COLS) * 16;
      expect(out.y.slice(at, at + 16)).toEqual(rec[2].y.slice(at, at + 16));
      expect(c.bRes[i]).toBe(0);
      expect(c.bMv[i]).toBe(1);
    }
  });

  it('平行に動く映像では、動きベクトルが参照元を指す', () => {
    const { coded } = run([scene(0, 0), scene(6, -3)], 'mc', 14),
      c = coded[1];
    let hit = 0,
      seen = 0;
    /* 端のブロックは参照元が画像の外に出る */
    for (let y = 1; y < h / 16 - 1; y++)
      for (let x = 1; x < COLS - 1; x++) {
        const i = y * COLS + x;
        seen++;
        if (Math.abs(c.mv[i * 2] + 24) <= 1 && Math.abs(c.mv[i * 2 + 1] - 12) <= 1) hit++;
      }
    expect(hit / seen).toBeGreaterThan(0.9);
  });

  it('前のコマに似た所がなければ、フレーム内予測を選ぶ', () => {
    const flat = newPic(w, h);
    flat.y.fill(60);
    const c = run([scene(0, 0, 200), flat], 'mc', 14).coded[1];
    expect([...c.mode].filter((m) => m === INTRA).length).toBeGreaterThan(c.mode.length / 2);
  });

  it('カメラが動くと同じ場所との差は減らず、動き補償なら減る', () => {
    const [intra, diff, mc] = METHODS.map((m) => bits(run(move, m, 14)));
    expect(mc).toBeLessThan(diff * 0.8);
    expect(mc).toBeLessThan(intra * 0.8);
    const still = [0, 1, 2, 3].map(() => scene(0, 0));
    expect(bits(run(still, 'diff', 14))).toBeLessThan(bits(run(still, 'intra', 14)) * 0.4);
  });

  it('画質を下げるほど、データが減って画像が元から離れる', () => {
    const err = STEPS.map((step) => {
        const { rec } = run(move, 'mc', step);
        return rec.reduce((s, r, i) => s + r.y.reduce((t, v, j) => t + (v - move[i].y[j]) ** 2, 0), 0);
      }),
      size = STEPS.map((step) => bits(run(move, 'mc', step)));
    expect(size).toEqual([...size].sort((a, b) => b - a));
    expect(err).toEqual([...err].sort((a, b) => a - b));
  });

  it('コマのビット数は、ブロックのビット数の合計と見出しになる', () => {
    for (const c of run(move, 'mc', 14).coded) {
      const sum = (a: Uint16Array): number => a.reduce((s, v) => s + v, 0);
      expect(c.mvBits).toBe(sum(c.bMv));
      expect(c.bits - sum(c.bMv) - sum(c.bRes)).toBe(32);
      if (c.kind === 'I') expect([...c.mode].every((m) => m === INTRA)).toBe(true);
    }
    expect([...run(move, 'mc', 14).coded[1].mode]).toContain(INTER);
  });

  it('指数ゴロム符号の長さ', () => {
    expect([0, 1, 2, 3, 6, 7].map(ue)).toEqual([1, 3, 3, 5, 5, 7]);
    expect([0, 1, -1, 2, -2].map(se)).toEqual([1, 3, 3, 5, 5]);
  });

  it('色を行き来しても、ほぼ元に戻る', () => {
    const d = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < 256; i++) d.set([200, 90, 40, 255], i * 4);
    const out = new Uint8ClampedArray(d.length);
    toRgba(fromRgba(d, 16, 16), out);
    for (let i = 0; i < 4; i++) expect(Math.abs(out[i] - d[i])).toBeLessThanOrEqual(3);
  });
});

describe('仕事の分け方', () => {
  const src = Array.from({ length: 7 }, (_, i) => scene(i, 0));
  it('I フレームの間隔ごとに分け、番号は続く', () => {
    expect(jobsOf(src, 'mc', 14, 3).map((j) => [j.base, j.src.length])).toEqual([
      [0, 3],
      [3, 3],
      [6, 1],
    ]);
    const got = jobsOf(src, 'mc', 14, 3).flatMap((j) => [...runJob(j)]);
    expect(got.map((d) => d.n)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(got.map((d) => d.coded.kind).join('')).toBe('IPPIPPI');
  });
  it('コマごとに記録すると、すべて I フレームになる', () => {
    const got = jobsOf(src, 'intra', 14, 3).flatMap((j) => [...runJob(j)]);
    expect(got.map((d) => d.n)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(got.every((d) => d.coded.kind === 'I')).toBe(true);
  });
});

describe('ワーカーへの配り方', () => {
  const src = Array.from({ length: 6 }, (_, i) => scene(i, 0));
  /** すべてのコマが届くまで待つ */
  const all = (start: (e: Engine) => void): Promise<Engine> =>
    new Promise((ok) => {
      const e: Engine = new Engine(() => METHODS.every((m) => e.tracks[m].got === src.length) && ok(e));
      start(e);
    });
  const sizes = (e: Engine): number[] => METHODS.map((m) => e.tracks[m].coded.reduce((s, c) => s + (c?.bits ?? 0), 0));
  const answer = METHODS.map((m) =>
    jobsOf(src, m, 14, 3).reduce((s, j) => [...runJob(j)].reduce((t, d) => t + d.coded.bits, s), 0),
  );
  /** 仕事を受け取ると 1 コマずつ返すワーカーの代わり。fail 番目の仕事は 1 コマ返したところで落ちる */
  const fake = (fail: number) => {
    let jobs = 0;
    return class {
      onmessage?: (e: { data: unknown }) => void;
      onerror?: (e: { preventDefault: () => void }) => void;
      dead = false;
      async postMessage(j: Job): Promise<void> {
        const bad = jobs++ === fail;
        for (const d of runJob(j)) {
          await Promise.resolve();
          if (this.dead) return;
          this.onmessage?.({ data: d });
          if (bad) {
            this.onerror?.({ preventDefault: () => undefined });
            return;
          }
        }
        if (!this.dead) this.onmessage?.({ data: null });
      }
      terminate(): void {
        this.dead = true;
      }
    };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('ワーカーを使って、すべてのコマを計算する', async () => {
    vi.stubGlobal('Worker', fake(-1));
    expect(sizes(await all((e) => e.run(src, 14, 3, 'mc')))).toEqual(answer);
  });
  it('ワーカーを作れなければ、メインスレッドで計算する', async () => {
    vi.stubGlobal('Worker', undefined);
    expect(sizes(await all((e) => e.run(src, 14, 3, 'mc')))).toEqual(answer);
  });
  it('途中で落ちた仕事は、メインスレッドで計算し直す', async () => {
    vi.stubGlobal('Worker', fake(1));
    expect(sizes(await all((e) => e.run(src, 14, 3, 'diff')))).toEqual(answer);
  });
  it('計算の途中で条件を替えると、後の条件の値だけが残る', async () => {
    for (const w of [fake(-1), undefined]) {
      vi.stubGlobal('Worker', w);
      const e = await all((x) => {
        x.run(src, 44, 2, 'mc');
        x.run(src, 14, 3, 'mc');
      });
      expect(sizes(e)).toEqual(answer);
    }
  });
});

describe('場面', () => {
  const dir = new URL('../src/tools/video-compression/clip/', import.meta.url);
  const load = async (id: ClipId): Promise<Pic[]> => {
    const im = sharp(new URL(`${id}.webp`, dir).pathname),
      out: Pic[] = [];
    for (let i = 0; i < CLIP_N[id]; i++) {
      const at = { left: (i % PER_ROW) * W, top: Math.floor(i / PER_ROW) * H, width: W, height: H };
      out.push(fromRgba(await im.clone().extract(at).ensureAlpha().raw().toBuffer(), W, H));
    }
    return out;
  };

  it('素材の画像は、使うものがすべてあり、大きさがコマ数と合う', async () => {
    const ids = Object.keys(CLIP_N) as ClipId[];
    expect(readdirSync(dir).sort()).toEqual(ids.map((id) => `${id}.webp`).sort());
    expect(new Set(SCENES.flatMap((s) => s.clips))).toEqual(new Set(ids));
    for (const id of ids) {
      const m = await sharp(new URL(`${id}.webp`, dir).pathname).metadata();
      expect([m.width, m.height], id).toEqual([W * PER_ROW, (H * CLIP_N[id]) / PER_ROW]);
    }
  });

  it('どの場面も 40 コマになる', () => {
    const p = newPic(16, 16);
    for (const s of SCENES)
      expect(
        compose(
          s.v,
          s.clips.map((c) => new Array<Pic>(CLIP_N[c]).fill(p)),
        ).length,
        s.v,
      ).toBe(N);
  });

  it('先に計算した表は、すべての条件で正しい大小になる', () => {
    for (const { v } of SCENES)
      for (const step of STEPS)
        for (const gop of GOPS) {
          const [intra, diff, mc] = METHODS.map((m) => sizeOf(v, m, step, gop));
          /* ほとんど動かない場面では、動きベクトルを書く分だけわずかに増えることがある */
          expect(mc, `${v} ${step} ${gop}`).toBeLessThan(diff * 1.03);
          expect(intra).toBeLessThan(N * RAW);
          expect(mc).toBeGreaterThan(0);
        }
  });

  it('先に計算した表は、今の計算と合う（降る雪の最初の条件）', async () => {
    const src = compose('snow', [await load('snow')]);
    for (const m of ['intra', 'diff'] as const) {
      let n = 0;
      for (const j of jobsOf(src, m, STEP0, GOP0)) for (const d of runJob(j)) n += d.coded.bits / 8;
      /* 計算機による Math 関数の差を許す */
      expect(Math.abs(n / sizeOf('snow', m, STEP0, GOP0) - 1), m).toBeLessThan(0.002);
    }
  });
});

describe('しくみ', () => {
  it('7 段で、どの図も 1 周の長さがある', () => {
    expect(HOW_STEPS.length).toBe(7);
    for (const s of HOW_STEPS) {
      expect(typeof s.anim).toBe('number');
      expect(s.fig).toContain('viewBox="0 0 160 86"');
    }
  });
});
