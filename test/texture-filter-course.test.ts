/** テクスチャのフィルタの 4 つのコース: 区間・絵の層・道ばたの物の並び */
import { describe, expect, it } from 'vitest';
import { COURSES, type CourseId } from '../src/tools/texture-filter/course';
import { lengthOf } from '../src/tools/texture-filter/course/course';
import { Mesh, STRIDE } from '../src/tools/texture-filter/course/mesh';
import { COURSE_NAMES } from '../src/tools/texture-filter/course/names';
import { curv, ROAD_L } from '../src/tools/texture-filter/drive';
import { groundFrag, PROP_VERT, propFrag } from '../src/tools/texture-filter/shader';

/** 物を置かない所 [道の中心からの横, 高さ][m]。車線の上は大きく空け、縁石の上は枝先がかかる高さから許す */
const KEEP = [
  [3.3, 4],
  [4.3, 1.8],
] as const;

interface Vert {
  x: number;
  y: number;
  z: number;
  u: number;
  v: number;
  layer: number;
  shade: number;
}
const verts = (m: Mesh): Vert[][] => {
  const { data } = m.build(),
    out: Vert[][] = [];
  for (let i = 0; i < data.length; i += STRIDE * 6)
    out.push(
      Array.from({ length: 6 }, (_, k) => {
        const o = i + k * STRIDE;
        return {
          x: data[o],
          y: data[o + 1],
          z: data[o + 2],
          u: data[o + 3],
          v: data[o + 4],
          layer: data[o + 5],
          shade: data[o + 6],
        };
      }),
    );
  return out;
};

it('選択肢はコースの一覧と同じで、海沿いが先頭', () => {
  expect(COURSE_NAMES.map(([k]) => k).sort()).toEqual(Object.keys(COURSES).sort());
  expect(COURSE_NAMES[0][0]).toBe('coast');
});

it('矢印の向きのシェーダの式は、道の曲がりと同じ', () => {
  const m = PROP_VERT.match(/if\((\.\d+)\*sin\(s\/(\d+)\.\)\+(\.\d+)\*sin\(s\/(\d+)\.\+1\.\)<0\.\)/);
  const [a, p, b, q] = (m ?? []).slice(1).map(Number);
  for (const z of [0, 123, 900, 2875, 9999])
    expect(a * Math.sin(z / p) + b * Math.sin(z / q + 1)).toBeCloseTo(curv(z), 9);
});

it('シェーダの smoothstep は境目を小さい順に渡す（逆順は GLSL で結果が決まっていない）', () => {
  const src = [PROP_VERT, ...Object.values(COURSES).flatMap((c) => [groundFrag(c.look), propFrag(c.look)])].join('\n');
  const all = [...src.matchAll(/smoothstep\((-?[\d.]+),(-?[\d.]+),/g)];
  expect(all.length).toBeGreaterThan(10);
  expect(all.filter(([, a, b]) => Number(a) >= Number(b)).map(([t]) => t)).toEqual([]);
});

describe.each(Object.keys(COURSES) as CourseId[])('%s', (id) => {
  const c = COURSES[id],
    len = lengthOf(c),
    m = new Mesh(),
    trees = new Mesh();
  c.build(m, trees);
  const solid = verts(m),
    wood = verts(trees),
    all = [...solid, ...wood];

  it('区間は路面の絵がつながる長さで、描く遠さは 1 周より短い', () => {
    for (const s of c.sections) expect(s.len % ROAD_L).toBe(0);
    expect(c.reach).toBeLessThan(len);
  });

  it('区間が使う層は、どれも絵がある', () => {
    for (const s of c.sections) {
      expect(s.road).toBeLessThan(c.roads.length);
      for (const [layer] of [s.l, s.r]) expect(layer).toBeLessThan(c.fields.length);
    }
    /* 「縮めた絵」に出す路面は、出だしの区間の物 */
    expect(c.sections[0].road).toBe(0);
  });

  it('道ばたの物が使う層と絵は過不足がない', () => {
    const used = new Set(all.flatMap((q) => Math.floor(q[0].layer)));
    expect([...used].sort((a, b) => a - b)).toEqual(c.props.map((_, i) => i));
  });

  it('物は 1 周の中に収まり、遠い順に並ぶ', () => {
    for (const b of [m, trees]) {
      const { z } = b.build();
      for (let i = 1; i < z.length; i++) expect(z[i]).toBeLessThanOrEqual(z[i - 1]);
    }
    for (const q of all)
      for (const v of q) {
        expect(v.z).toBeGreaterThanOrEqual(-10);
        expect(v.z).toBeLessThanOrEqual(len);
      }
  });

  it('道の上に物が重ならない', () => {
    const pics = c.props.map((f) => f()[0]);
    /* 絵の透明な所（門の柱の間・街灯の腕の下）は数えず、見える画素が道の上の低い所に来る面を集める */
    const hit = new Set<string>();
    for (const q of all) {
      /* 地面に落ちる影は除く */
      if (q[0].shade < 0) continue;
      const [a, b, t] = q,
        d = q[5],
        n = Math.floor(a.layer),
        pic = pics[n],
        px = Math.sqrt(pic.length / 4);
      for (let i = 0; i <= 32; i++)
        for (let j = 0; j <= 32; j++) {
          const u = i / 32,
            w = j / 32,
            mix = (k: 'x' | 'y' | 'u' | 'v') => (a[k] * (1 - u) + b[k] * u) * (1 - w) + (t[k] * (1 - u) + d[k] * u) * w;
          const x = Math.abs(mix('x')),
            y = mix('y');
          if (y <= 0.02 || !KEEP.some(([side, h]) => x < side && y < h)) continue;
          const at = (f: number) => Math.min(px - 1, Math.floor((f - Math.floor(f)) * px)),
            row = w === 0 ? px - 1 : at(mix('v'));
          if (pic[(row * px + at(mix('u'))) * 4 + 3] > 127) hit.add(`層 ${n} の面: x ${a.x}〜${b.x}・y ${a.y}〜${d.y}`);
        }
    }
    expect([...hit]).toEqual([]);
  });
});
