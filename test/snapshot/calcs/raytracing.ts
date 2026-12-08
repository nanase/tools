/**
 * raytracing の計算の固定。lib/gfx/color（色温度から色）・scene（場面の組み立て・カメラを回す・シェーダへ渡す配列に詰める）。
 * 5 つの場面と 4 種の光源の組み合わせで、詰めた配列の中身も見る。
 * 対象外は render・shader・params・client（WebGL とシェーダと画面）
 */
import { kelvinRgb } from '../../../src/lib/gfx/color';
import {
  type Camera,
  cross,
  DEFAULT_LIGHT,
  dot,
  LIGHT_KIND,
  type LightKind,
  type LightSpec,
  MAX_MATS,
  MAX_QUADS,
  MAX_SPHERES,
  makeScene,
  norm,
  orbit,
  packScene,
  SCENES,
  sub,
} from '../../../src/tools/raytracing/scene';
import type { Scenes } from '../support';

const scenes: Scenes = {};
const IDS = ['spheres', 'blocks', 'rough', 'caustic', 'dof'];
const KINDS: LightKind[] = ['rect', 'sphere', 'point', 'sky'];

scenes['scene/定数'] = () => ({ SCENES, LIGHT_KIND, DEFAULT_LIGHT, MAX_QUADS, MAX_SPHERES, MAX_MATS });
scenes['scene/色温度'] = () => {
  const out: Record<string, readonly number[]> = {};
  for (const T of [1000, 1667, 2000, 2222, 2223, 2700, 3999, 4000, 4001, 5000, 6500, 9000, 15000, 25000, 40000])
    out[T] = kelvinRgb(T);
  return out;
};
scenes['scene/ベクトル'] = () => {
  const a: [number, number, number] = [1, 2, 3],
    b: [number, number, number] = [-2, 0.5, 4];
  return {
    cross: [cross(a, b), cross(b, a), cross(a, a)],
    dot: [dot(a, b), dot(a, a), dot(a, [0, 0, 0])],
    norm: [norm(a), norm([0, 0, 5]), norm([-3, 4, 0])],
    sub: [sub(a, b), sub(b, a)],
  };
};
const f = (v: readonly number[]) => v.map((x) => Number(x.toPrecision(5))).join(',');
scenes['scene/場面'] = () =>
  Object.fromEntries(
    [...IDS, '不明'].map((id) => {
      const s = makeScene(id);
      return [
        id,
        {
          id: s.id,
          quads: s.quads.map((q) => `${f(q.p)} | ${f(q.u)} | ${f(q.v)} | ${q.m}`),
          spheres: s.spheres.map((x) => `${f(x.c)} | ${x.r} | ${x.m}`),
          mats: s.mats.map((m) => `${f(m.base)} | ${f(m.emit)} | ${m.metal} ${m.rough} ${m.spec} ${m.ior} ${m.kind}`),
          cam: s.cam,
          light: s.light.kind,
        },
      ];
    }),
  );
scenes['scene/光源ごとの場面'] = () => {
  const out: Record<string, unknown> = {};
  const specs: [string, LightSpec][] = [
    ...KINDS.map((k): [string, LightSpec] => [k, { kind: k, size: 0.6, power: 1.5, kelvin: 3000 }]),
    ['球 大きい', { kind: 'sphere', size: 2, power: 1, kelvin: 6500 }],
    ['四角 小さい', { kind: 'rect', size: 0.1, power: 0.5, kelvin: 2000 }],
  ];
  for (const [name, L] of specs) {
    const s = makeScene('caustic', L);
    out[name] = {
      light: s.light,
      quads: s.quads.length,
      spheres: s.spheres.map((x) => [x.c, x.r, x.m]),
      mats: s.mats.map((m) => [m.base, m.emit, m.kind]),
    };
  }
  return out;
};
scenes['scene/カメラを回す'] = () => {
  const cam: Camera = makeScene('dof').cam;
  return {
    base: cam,
    turned: [
      [0, 0],
      [30, 0],
      [0, 30],
      [-45, 20],
      [90, 0],
      [180, -10],
      [0, 90],
    ].map(([yaw, pitch]) => orbit(cam, yaw, pitch).eye),
    keep: orbit(cam, 40, 10),
  };
};
scenes['scene/詰める'] = () =>
  Object.fromEntries(
    IDS.flatMap((id) =>
      KINDS.map((k) => {
        const p = packScene(makeScene(id, { kind: k, size: 0.5, power: 1, kelvin: 4000 }));
        return [`${id} ${k}`, p] as const;
      }),
    ).filter((_, i) => i % 5 === 0),
  );
scenes['scene/詰めた配列の中身'] = () => {
  const p = packScene(makeScene('blocks'));
  return {
    nq: p.nq,
    ns: p.ns,
    litK: p.litK,
    quad0: Array.from(p.quad.subarray(0, 16)),
    quad5: Array.from(p.quad.subarray(5 * 16, 6 * 16)),
    mat3: Array.from(p.mat.subarray(3 * 12, 4 * 12)),
    lit: Array.from(p.lit),
    litE: Array.from(p.litE),
    rest: Array.from(p.quad.subarray(p.nq * 16)).every((v) => v === 0),
  };
};

export default scenes;
