/**
 * 結晶の中の光路の図（draw.ts・flock.ts）: 出ていく光の色の順と開き、文字・番号・矢印の収まり、まわりの粒との重なり、背景のキャッシュ
 */
import { describe, expect, it } from 'vitest';
import { figureSvg, SPREAD, V } from '../src/tools/halo/draw';
import { FIG, type FigRay, figOf, findRay } from '../src/tools/halo/figure';
import { backdrop } from '../src/tools/halo/flock';
import { dot, reflect, refract } from '../src/tools/halo/ice';
import type { V3 } from '../src/tools/halo/labels';
import { nIce } from '../src/tools/halo/trace';

type P2 = [number, number];
type Box = { name: string; x0: number; y0: number; x1: number; y1: number };
const W = 560,
  H = 380;
const rays = new Map<string, FigRay | null>();
const ray = (k: string, e: number): FigRay | null => {
  const key = `${k}|${e}`,
    h = figOf(k);
  if (!rays.has(key)) rays.set(key, h.none?.(e) ? null : findRay(h, e, 400000, 7));
  return rays.get(key) ?? null;
};
const points = (d: string): P2[] => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
const attr = (tag: string, k: string) => tag.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '';
const tags = (svg: string, re: RegExp) => [...svg.matchAll(re)].map((m) => m[0]);

/** 文字の範囲。em は文字、num は面の番号の大きさ */
function boxes(svg: string, em: number, num: number): Box[] {
  return [...svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map(([, a, t]) => {
    const n = attr(a, 'class').startsWith('xn'),
      s = n ? num : em,
      w = s * [...t].reduce((v, c) => v + (c < '\x7f' ? 0.6 : 1), 0),
      an = attr(a, 'text-anchor'),
      x = Number(attr(a, 'x')) - (an === 'end' ? w : an === 'middle' ? w / 2 : 0),
      y = Number(attr(a, 'y'));
    return { name: t, x0: x, y0: y - 0.8 * s, x1: x + w, y1: y + 0.1 * s };
  });
}
/** 選べるハロすべてと、低い・中くらい・高い光源（出ない高度は、出る範囲の端に寄せる） */
const CASES = FIG.flatMap((h) =>
  (h.k === 'cha'
    ? [59, 65, 80]
    : h.k === 'cza'
      ? [3, 15, 30]
      : h.k === 'pil'
        ? [-3, 0, 5]
        : h.k === 'parry'
          ? [3, 23, 40]
          : h.k === 'lta'
            ? [23, 27, 31]
            : [3, 23, 50]
  ).map((e) => [h.k, e] as const),
).filter(([k, e]) => ray(k, e));

describe('光路の図の、出ていく光の色', () => {
  /** 面の順にスネルの法則で追った、波長 nm の光の出る向き */
  const exit = (R: FigRay, nm: number): V3 => {
    const n = nIce(nm),
      f = R.path.map((id) => (R.faces.find((x) => x.id === id) as FigRay['faces'][0]).n);
    let d = refract(R.inDir, f[0], 1 / n) as V3;
    for (const m of f.slice(1, -1)) d = reflect(d, m);
    return refract(d, f[f.length - 1].map((v) => -v) as V3, n) as V3;
  };
  const flat = (d: V3): P2 => [dot(d, V.rt), -dot(d, V.up)];

  it.each(CASES.filter(([k, e]) => (ray(k, e)?.path.length ?? 0) > 1))(
    '%s（光源の高度 %i°）: 赤から紫への順と向きは計算どおりで、開きだけが SPREAD 倍',
    (k, e) => {
      const R = ray(k, e) as FigRay,
        svg = figureSvg(R, figOf(k).pop, false),
        exitAt = points(attr(tags(svg, /<path class="xout"[^>]*>/g)[0], 'd'))[0],
        band = [...Array(12).keys()].map((i) => tags(svg, new RegExp(`<path data-i="${i}"[^>]*>`, 'g'))[0]),
        drawn = band.flatMap((t, i) => (t ? [i] : []));
      expect(drawn.length).toBeGreaterThan(8);
      /* 束の先の中心 */
      const tip = (i: number): P2 => {
        const p = points(attr(band[i], 'd')),
          l = p.map((q) => Math.hypot(q[0] - exitAt[0], q[1] - exitAt[1])),
          far = p.filter((_, j) => l[j] > 0.6 * Math.max(...l));
        return [0, 1].map((c) => far.reduce((s, q) => s + q[c], 0) / far.length) as P2;
      };
      const a = drawn[0],
        b = drawn[drawn.length - 1],
        A = tip(a),
        B = tip(b),
        wl = (i: number) => 690 - (275 * (i + 0.5)) / 12,
        da = flat(exit(R, wl(a))),
        db = flat(exit(R, wl(b))),
        o = flat(R.outDir),
        len = Math.hypot((A[0] + B[0]) / 2 - exitAt[0], (A[1] + B[1]) / 2 - exitAt[1]) / Math.hypot(...o),
        want = [SPREAD * len * (db[0] - da[0]), SPREAD * len * (db[1] - da[1])],
        got = [B[0] - A[0], B[1] - A[1]],
        /* 束の先は進む向きに垂直にそろえるので、横へのずれだけを比べる */
        side = (v: number[]) => (v[0] * o[1] - v[1] * o[0]) / Math.hypot(...o);
      if (Math.abs(side(want)) > 2) {
        expect(side(got) / side(want)).toBeGreaterThan(0.6);
        expect(side(got) / side(want)).toBeLessThan(1.5);
      }
      /* 色は赤が先、紫が後 */
      const col = (i: number) => attr(band[i], 'fill').match(/\d+/g)?.map(Number) ?? [];
      expect(col(a)[0]).toBeGreaterThan(col(a)[2]);
      expect(col(b)[2]).toBeGreaterThan(col(b)[0]);
    },
  );
});

describe('色の広がりの注記', () => {
  it('色が分かれない 120° 幻日には出さない', () => {
    expect(figureSvg(ray('p120', 23) as FigRay, figOf('p120').pop, false)).not.toContain('色の広がり');
    expect(figureSvg(ray('par', 23) as FigRay, figOf('par').pop, false)).toContain(`色の広がりは ${SPREAD} 倍`);
  });

  it('色の端が全反射して欠けても、残りの色が広がっていれば出す', () => {
    for (const [k, e] of [
      ['cza', 31],
      ['cza', 32],
      ['cha', 59],
    ] as const)
      expect(figureSvg(ray(k, e) as FigRay, figOf(k).pop, false), `${k} ${e}°`).toContain(`色の広がりは ${SPREAD} 倍`);
  });
});

describe('光が面をかすめるときの図', () => {
  it.each(FIG.map((h) => h.k))('%s: 光線のあるどの高度でも、入る光と出る光の束が描かれる', (k) => {
    for (const e of [-3, 0, 0.3, 0.7, 1, 2, 31, 32, 57.9, 58, 60, 70, 80, 88, 89, 89.5, 90]) {
      const R = ray(k, e);
      if (!R) continue;
      const svg = figureSvg(R, figOf(k).pop, false);
      expect(svg, `${e}°`).not.toMatch(/d="M?Z|NaN/);
      expect(tags(svg, /<path data-i="[^>]*>/g).length, `${e}°`).toBeGreaterThanOrEqual(6);
    }
  });
});

describe('光路の図の収まり', () => {
  it.each(CASES)('%s（光源の高度 %i°）: 文字・番号・矢印が画面に収まり、粒と重ならない', (k, e) => {
    const R = ray(k, e) as FigRay,
      svg = figureSvg(R, figOf(k).pop, false),
      grains = tags(svg, /<path class="xgr"[^>]*>/g).flatMap((t) => attr(t, 'd').split('M').slice(1).map(points)),
      lines = tags(svg, /<path class="(?:xin|xray|xout)"[^>]*>/g).map((t) => points(attr(t, 'd'))),
      heads = tags(svg, /<path class="xar1?"[^>]*>/g).flatMap((t) => points(attr(t, 'd')));
    expect(grains.length).toBeGreaterThan(60);
    for (const p of [...lines.flat(), ...heads]) {
      expect(p[0]).toBeGreaterThan(0);
      expect(p[0]).toBeLessThan(W);
      expect(p[1]).toBeGreaterThan(0);
      expect(p[1]).toBeLessThan(H);
    }
    for (const [em, num] of [
      [12, 14],
      [19, 20],
    ]) {
      const bs = boxes(svg, em, num);
      expect(bs.map((b) => b.name)).toEqual(expect.arrayContaining(['光源から', '目へ', ...R.path.map(String)]));
      for (const b of bs) {
        expect(b.x0, b.name).toBeGreaterThanOrEqual(0);
        expect(b.x1, b.name).toBeLessThanOrEqual(W);
        expect(b.y0, b.name).toBeGreaterThanOrEqual(0);
        expect(b.y1, b.name).toBeLessThanOrEqual(H);
        for (const g of grains)
          expect(
            g.some((p) => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1),
            b.name,
          ).toBe(false);
        for (const c of bs)
          if (b !== c)
            expect(b.x0 < c.x1 && c.x0 < b.x1 && b.y0 < c.y1 && c.y0 < b.y1, `${b.name}と${c.name}`).toBe(false);
      }
    }
    /* 「目へ」と粒は、広がった光の上に載せない */
    const eye = boxes(svg, 12, 14).find((b) => b.name === '目へ') as Box,
      spots = [[(eye.x0 + eye.x1) / 2, (eye.y0 + eye.y1) / 2] as P2, ...grains.flat()];
    for (const t of tags(svg, /<path data-i="[^>]*>/g)) {
      const q = points(attr(t, 'd'));
      for (const c of spots) {
        const side = q.map((a, i) => {
          const b = q[(i + 1) % q.length];
          return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        });
        expect(side.every((v) => v === side[0])).toBe(false);
      }
    }
    /* 光の通り道から粒の角まで */
    for (const l of lines)
      for (let i = 1; i < l.length; i++)
        for (const [x, y] of grains.flat()) {
          const [ax, ay] = l[i - 1],
            dx = l[i][0] - ax,
            dy = l[i][1] - ay,
            t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
          expect(Math.hypot(x - ax - t * dx, y - ay - t * dy)).toBeGreaterThan(8);
        }
  });

  it.each([3, 23, 50])('ローウィッツアーク（光源の高度 %i°）: 回転の軸と名前を描き、小さな図では名前を省く', (e) => {
    const R = ray('lowitz', e) as FigRay,
      pop = figOf('lowitz').pop,
      svg = figureSvg(R, pop, false);
    expect(tags(svg, /<path class="hl-axis[^>]*>/g)).toHaveLength(3);
    expect(boxes(svg, 12, 14).map((b) => b.name)).toContain('回転の軸');
    expect(figureSvg(R, pop, false, true)).not.toContain('回転の軸');
    expect(figureSvg(ray('par', 23) as FigRay, figOf('par').pop, false)).not.toContain('hl-axis');
  });

  it('全画面の左下の図は、光が通る面の番号だけを出し、背景と粒を描かない', () => {
    const R = ray('par', 23) as FigRay,
      svg = figureSvg(R, figOf('par').pop, false, true);
    expect(boxes(svg, 12, 30).map((b) => b.name)).toEqual(expect.arrayContaining(R.path.map(String)));
    expect(boxes(svg, 12, 30)).toHaveLength(R.path.length);
    expect(svg).not.toContain('xgr');
    expect(svg).not.toContain('xsk');
  });
});

describe('光路の図の控え', () => {
  it('背景は、低い光源・高い光源・月で変わり、行き来しても前の絵が残らない', () => {
    const low = backdrop(3, false, W, H),
      high = backdrop(40, false, W, H),
      moon = backdrop(40, true, W, H);
    expect(new Set([low, high, moon]).size).toBe(3);
    expect(backdrop(3, false, W, H)).toBe(low);
    expect(backdrop(60, false, W, H)).toBe(high);
    expect(backdrop(3, true, W, H)).toBe(moon);
  });

  it('ハロの種類・高度・太陽と月を行き来しても、1 回だけ描いたときと同じ絵になる', () => {
    const all = () =>
      (['par', 'uta', 'p9', 'par'] as const).flatMap((k) =>
        [3, 23].flatMap((e) =>
          [false, true].map((m) => {
            const R = ray(k, e);
            return R ? figureSvg(R, figOf(k).pop, m) : '';
          }),
        ),
      );
    const a = all();
    expect(new Set(a).size).toBe(12);
    expect(all()).toEqual(a);
    expect(a.slice(0, 4)).toEqual(a.slice(12));
  });
});
