import { describe, expect, it } from 'vitest';
import { decodePng } from '../src/lib/imgfmt/png/png';
import { measure, source } from '../src/tools/image-optimizer/codecs';
import { analyze, composite, errors, paletteDepth } from '../src/tools/image-optimizer/metrics';
import {
  allowed,
  keyOf,
  losslessModes,
  type Meta,
  type PickOpts,
  pick,
  type Spec,
  search,
} from '../src/tools/image-optimizer/search';

/** なめらかな絵と細かい模様を合わせた試験の画像（色は 256 を超える） */
function photo(w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      d[i] = (x * 255) / (w - 1);
      d[i + 1] = (y * 255) / (h - 1);
      d[i + 2] = 128 + 100 * Math.sin(x / 3) * Math.cos(y / 5);
      d[i + 3] = 255;
    }
  return d;
}
/** 4 色の画像 */
function flat(w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4),
    pal = [
      [255, 0, 0],
      [0, 128, 255],
      [255, 255, 255],
      [20, 20, 20],
    ];
  for (let i = 0; i < w * h; i++) {
    const c = pal[(Math.floor((i % w) / 8) + Math.floor(i / w / 8)) % 4];
    d.set([...c, 255], i * 4);
  }
  return d;
}
const meta = (spec: Spec, size: number, p: number): Meta => ({
  key: keyOf(spec),
  spec,
  size,
  psnrRgb: p,
  psnrY: p + 1,
  maxErr: 0,
});
const O: PickOpts = { formats: 'auto', quant: true, limit: 40, kind: 'rgb' };

describe('指標', () => {
  it('透明な所を背景色で塗る', () => {
    const c = composite([255, 0, 0, 0, 255, 0, 0, 128, 10, 20, 30, 255], [255, 255, 255]);
    expect([...c.slice(0, 4)]).toEqual([255, 255, 255, 255]);
    expect([...c.slice(4, 8)]).toEqual([255, 127, 127, 255]);
    expect([...c.slice(8)]).toEqual([10, 20, 30, 255]);
  });

  it('同じ画像の PSNR は ∞、差 1 なら 48.13 dB', () => {
    const a = photo(8, 8);
    expect(errors(a, a)).toEqual({ rgb: Infinity, y: Infinity, max: 0 });
    const b = a.map((v, i) => (i % 4 === 3 ? v : v ^ 1));
    const e = errors(a, b);
    expect(e.rgb).toBeCloseTo(48.13, 2);
    expect(e.max).toBe(1);
  });

  it('下調べ: 色の数・透明・グレーと深度', () => {
    expect(analyze(flat(32, 32))).toMatchObject({ opaque: true, gray: false, colors: 4 });
    expect(analyze(photo(32, 32)).colors).toBe(257);
    const g = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0]);
    expect(analyze(g)).toEqual({ opaque: false, binaryAlpha: true, gray: true, grayDepth: 1, colors: 3 });
    expect(analyze(new Uint8ClampedArray([85, 85, 85, 255])).grayDepth).toBe(2);
    expect(analyze(new Uint8ClampedArray([17, 17, 17, 255])).grayDepth).toBe(4);
    expect(analyze(new Uint8ClampedArray([1, 1, 1, 200])).grayDepth).toBe(8);
    expect([2, 3, 16, 17].map(paletteDepth)).toEqual([1, 2, 4, 8]);
  });
});

describe('選び方', () => {
  const lossless = meta({ f: 'png', ct: 2, depth: 8, filter: 'adaptive', level: 6 }, 9000, Infinity),
    jpegHi = meta({ f: 'jpeg', q: 90, sub: '420' }, 3000, 43),
    jpegLo = meta({ f: 'jpeg', q: 60, sub: '420' }, 1500, 38),
    quant = meta({ f: 'pq', colors: 64, filter: 0, level: 6 }, 2500, 41),
    webp = meta({ f: 'webp', q: 80 }, 2000, 40.5);
  const all = [lossless, jpegHi, jpegLo, quant, webp];

  it('下限以上で最も小さい候補', () => {
    expect(pick(all, O)).toEqual({ best: webp, under: false });
    expect(pick(all, { ...O, limit: 42 })).toEqual({ best: jpegHi, under: false });
  });

  it('形式を絞る・減色を使わない', () => {
    expect(pick(all, { ...O, formats: 'png' }).best).toBe(quant);
    expect(pick(all, { ...O, formats: 'png', quant: false }).best).toBe(lossless);
    expect(pick(all, { ...O, formats: 'jpeg' }).best).toBe(jpegHi);
    expect(allowed(quant.spec, { formats: 'auto', quant: false })).toBe(false);
  });

  it('下限に届かなければ PSNR の最も高い候補を under で', () => {
    expect(pick([jpegHi, jpegLo], { ...O, limit: 50 })).toEqual({ best: jpegHi, under: true });
    expect(pick([], O)).toEqual({ best: null, under: false });
  });

  it('Y で比べる', () => {
    expect(pick([jpegLo], { ...O, limit: 38.5, kind: 'y' }).best).toBe(jpegLo);
  });
});

describe('探し方', () => {
  it('可逆の PNG の色の型', () => {
    expect(losslessModes(analyze(flat(16, 16)))).toEqual([
      { ct: 3, depth: 2 },
      { ct: 2, depth: 8 },
    ]);
    expect(losslessModes({ opaque: false, binaryAlpha: false, gray: false, grayDepth: 8, colors: 257 })).toEqual([
      { ct: 6, depth: 8 },
    ]);
  });

  /** 品質 q の JPEG の PSNR を 30 + q/5 とみなす偽の measure */
  const fake = () => {
    const tried: string[] = [];
    const measure = async (s: Spec): Promise<Meta | null> => {
      tried.push(keyOf(s));
      if (s.f === 'png') return meta(s, 10000 - (s.level === 9 ? 100 : 0), Infinity);
      if (s.f === 'jpeg') return meta(s, 50 * s.q, 30 + s.q / 5);
      if (s.f === 'webp') return meta(s, 40 * s.q, 31 + s.q / 5);
      return meta(s, 10 * s.colors, 32 + Math.log2(s.colors));
    };
    return { tried, measure };
  };
  const info = analyze(photo(32, 32));

  it('JPEG の品質は下限を満たす最も低い品質まで二分探索する', async () => {
    const f = fake();
    await search({ measure: f.measure }, { ...O, formats: 'jpeg', info, webp: false });
    const qs = f.tried.filter((k) => k.endsWith(':420')).map((k) => Number(k.split(':')[1]));
    expect(qs[0]).toBe(100);
    /* PSNR が 40 dB 以上になる最も低い品質は 50 */
    expect(Math.min(...qs.filter((q) => 30 + q / 5 >= 40))).toBe(50);
    expect(qs).toContain(49);
    expect(f.tried.every((k) => k.startsWith('jpeg:'))).toBe(true);
    expect(qs.length).toBeLessThanOrEqual(8);
  });

  it('自動ではすべての段を試し、進み具合は見込みの数に届く', async () => {
    const f = fake(),
      prog: [number, number][] = [];
    await search({ measure: f.measure, progress: (d, t) => prog.push([d, t]) }, { ...O, info, webp: true });
    const kinds = new Set(f.tried.map((k) => k.split(':')[0]));
    expect([...kinds]).toEqual(['png', 'jpeg', 'webp', 'pq']);
    /* 減色は 256 色で 40 dB、128 色で 39 dB なので、128 色で下限を割ってやめ、256 色でフィルタを試す */
    expect(f.tried.filter((k) => k.startsWith('pq:') && k.endsWith(':6'))).toEqual(['pq:256:0:6', 'pq:128:0:6']);
    expect(f.tried.filter((k) => k.startsWith('pq:256:') && k.endsWith(':9'))).toHaveLength(6);
    const last = prog.at(-1);
    expect(last?.[0]).toBe(f.tried.length);
    expect(last?.[1]).toBe(f.tried.length);
    for (let i = 1; i < prog.length; i++) expect(prog[i][0]).toBeGreaterThanOrEqual(prog[i - 1][0]);
  });

  it('止めると次の候補を試さない', async () => {
    const f = fake();
    let n = 0;
    await search(
      {
        measure: async (s) => {
          n++;
          return f.measure(s);
        },
        stopped: () => n >= 3,
      },
      { ...O, info, webp: true },
    );
    expect(n).toBe(3);
  });
});

describe('書き出しと測り方', () => {
  it('可逆の PNG は元に戻り、PSNR は ∞', async () => {
    const w = 24,
      h = 16,
      rgba = flat(w, h),
      src = source(w, h, rgba, [255, 255, 255]);
    const c = await measure(src, { f: 'png', ct: 3, depth: 2, filter: 'adaptive', level: 9 });
    expect(c?.psnrRgb).toBe(Infinity);
    const d = decodePng(c?.bytes ?? new Uint8Array());
    expect([...d.rgba]).toEqual([...rgba]);
  });

  it('色の型で元の色を保てない PNG は null', async () => {
    const src = source(32, 32, photo(32, 32), [255, 255, 255]);
    expect(await measure(src, { f: 'png', ct: 0, depth: 8, filter: 0, level: 6 })).toBeNull();
    expect(await measure(src, { f: 'png', ct: 3, depth: 8, filter: 0, level: 6 })).toBeNull();
  });

  it('JPEG は品質を上げると PSNR が上がり、ファイルが大きくなる', async () => {
    const src = source(64, 48, photo(64, 48), [255, 255, 255]);
    const lo = await measure(src, { f: 'jpeg', q: 30, sub: '420' }),
      hi = await measure(src, { f: 'jpeg', q: 95, sub: '444' });
    expect(lo && hi).toBeTruthy();
    if (!lo || !hi) return;
    expect(hi.psnrRgb).toBeGreaterThan(lo.psnrRgb);
    expect(hi.size).toBeGreaterThan(lo.size);
    expect([...hi.bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
  });

  it('減色した PNG は色が減り、PSNR は有限。元の色が少なければ null', async () => {
    const src = source(64, 48, photo(64, 48), [255, 255, 255]);
    const c = await measure(src, { f: 'pq', colors: 16, filter: 0, level: 6 });
    expect(c?.psnrRgb).toBeLessThan(Infinity);
    expect(c?.psnrRgb).toBeGreaterThan(15);
    const d = decodePng(c?.bytes ?? new Uint8Array());
    expect(
      new Set(Array.from({ length: d.rgba.length / 4 }, (_, i) => d.rgba.slice(i * 4, i * 4 + 3).join())).size,
    ).toBeLessThanOrEqual(16);
    const few = source(24, 16, flat(24, 16), [255, 255, 255]);
    expect(await measure(few, { f: 'pq', colors: 16, filter: 0, level: 6 })).toBeNull();
  });
});
