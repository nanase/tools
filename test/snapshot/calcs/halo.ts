/**
 * halo の計算の固定。trace（氷晶の光線追跡）・scene（母集団のプリセットと大気・月）・labels（ハロの名前と位置・投影）・
 * sky（全天図への足し込み）・figure（光路の図の探索・SVG・文）。乱数は種を渡す Rng を場面の中で作る。
 * compare・photos・render・shader（GPU・描画）と client・params は対象外
 */
import { figureSvg } from '../../../src/tools/halo/draw';
import { caption, FIG, faceName, figOf, findRay } from '../../../src/tools/halo/figure';
import {
  altaz,
  around,
  bravais,
  CHA_MIN,
  CZA_MAX,
  chaAlt,
  czaAlt,
  labelsFor,
  minDev,
  N550,
  PAR_MAX,
  type Proj,
  parAz,
  parDist,
  project,
  R22,
  R46,
  toApparent,
  type V3,
} from '../../../src/tools/halo/labels';
import {
  AOD,
  apparent,
  groundT,
  MAX_POP,
  moonRatio,
  PRESETS,
  phaseAngle,
  presetOf,
  SYNODIC,
} from '../../../src/tools/halo/scene';
import { blur, mapIndex, newMap, pixelSr, simulate, WL_RGB } from '../../../src/tools/halo/sky';
import {
  crystal,
  dims,
  family,
  fresnel,
  MAX_BOUNCE,
  nIce,
  type Orient,
  orient,
  type Population,
  PYR_TILT,
  prism,
  Rng,
  SUN_DIAM,
  sunRay,
  traceRay,
} from '../../../src/tools/halo/trace';
import { cleaned } from '../calc-util';
import { r9, type Scenes } from '../support';

const pop = (o: Partial<Population>): Population => ({
  orient: 'random',
  ca: 1,
  tilt: 0,
  rot: 0,
  w: 100,
  d: 0,
  pyr: 0,
  ...o,
});
const ORIENTS: Orient[] = ['random', 'plate', 'column', 'parry', 'lowitz'];
const popOf = (o: Orient): Population =>
  pop({
    orient: o,
    ca: o === 'plate' ? 0.3 : 1.5,
    tilt: o === 'plate' ? 2 : 3,
    rot: o === 'parry' ? 2 : o === 'lowitz' ? 10 : 0,
  });

/** 光線を n 本追って、当たった数・光路の種類の数・出る向きの和を返す */
function shoot(p: Population, n: number, seed: number, elev = 25) {
  const g = new Rng(seed),
    c = crystal(p.ca, p.pyr ?? 0),
    M = new Float64Array(9),
    fam = [0, 0, 0, 0, 0, 0],
    sum = [0, 0, 0],
    first: unknown[] = [];
  let hits = 0;
  for (let i = 0; i < n; i++) {
    orient(p, g, M);
    const [dx, dy, dz] = sunRay(elev, g),
      h = traceRay(c, M, dx, dy, dz, nIce(550), g);
    if (!h) continue;
    hits++;
    fam[family(h.path)]++;
    sum[0] += h.x;
    sum[1] += h.y;
    sum[2] += h.z;
    if (first.length < 4) first.push(h);
  }
  return { hits, fam, sum, first };
}

const scenes: Scenes = {};

/* trace */
scenes['trace/定数と屈折率'] = () => ({
  PYR_TILT,
  MAX_BOUNCE,
  SUN_DIAM,
  n: [380, 450, 550, 650, 780].map(nIce),
  fresnel: [0, 0.2, 0.5, 0.8, 1].flatMap((c) => [fresnel(c, 1 / 1.31), fresnel(c, 1.31), fresnel(c, 1)]),
});
scenes['trace/Rng'] = () => {
  const g = new Rng(7),
    h = new Rng(0);
  return {
    a: Array.from({ length: 5 }, () => g.next()),
    gauss: Array.from({ length: 5 }, () => g.gauss()),
    zero: h.next(),
    again: new Rng(7).next(),
  };
};
scenes['trace/dims・crystal'] = () => ({
  dims: [0.1, 1, 3].flatMap((ca) => [0, 0.4, 2].map((p) => dims(ca, p))),
  prism: prism(1.5),
  pyr: crystal(1, 0.5),
  pyrFull: crystal(0.5, 1),
});
scenes['trace/orient'] = () =>
  Object.fromEntries(
    ORIENTS.map((o) => {
      const g = new Rng(3),
        M = new Float64Array(9),
        mats: number[][] = [];
      for (let i = 0; i < 4; i++) {
        orient(popOf(o), g, M);
        mats.push(Array.from(M));
      }
      return [o, mats];
    }),
  );
scenes['trace/traceRay 姿勢ごと'] = () => Object.fromEntries(ORIENTS.map((o) => [o, shoot(popOf(o), 400, 11)]));
scenes['trace/traceRay 錐面'] = () => ({
  random: shoot(pop({ pyr: 0.5 }), 400, 5),
  plate: shoot(pop({ orient: 'plate', ca: 0.3, tilt: 1, pyr: 0.3 }), 400, 5),
});
scenes['trace/traceRay 通った点'] = () => {
  const g = new Rng(2),
    c = prism(1),
    M = new Float64Array(9),
    out: unknown[] = [];
  for (let i = 0; i < 60 && out.length < 3; i++) {
    orient(popOf('random'), g, M);
    const pts: number[] = [],
      [dx, dy, dz] = sunRay(20, g),
      h = traceRay(c, M, dx, dy, dz, nIce(550), g, pts);
    if (h) out.push({ h, pts });
  }
  return out;
};
scenes['trace/family'] = () =>
  [[3], [3, 5], [1, 2], [3, 4, 6], [1, 4], [3, 6], [3, 5, 4], [13, 3], [3, 8], [3, 9], []].map((p) => [p, family(p)]);
scenes['trace/sunRay'] = () => {
  const g = new Rng(5);
  return [0, 10, 45, 90, -5].map((e) => sunRay(e, g));
};

/* scene */
scenes['scene/定数とプリセット'] = () => ({
  MAX_POP,
  AOD,
  SYNODIC,
  PRESETS: PRESETS.map((p) => ({ k: p.k, name: p.name, e: p.e, title: p.title, pops: p.pops })),
  same: [presetOf('plates').k, presetOf('zz').k],
});
scenes['scene/groundT'] = () => ({
  elev: [-10, -1, 0, 1, 5, 10, 23, 45, 90].map((e) => groundT(e)),
  clear: [0, 5, 23].map((e) => groundT(e, 0)),
  hazy: [0, 5, 23].map((e) => groundT(e, 20)),
});
scenes['scene/apparent'] = () => [-90, -10, -3, -2, -1, 0, 0.5, 2, 5, 30, 90].map((h) => [h, apparent(h)]);
scenes['scene/月'] = () => ({
  phase: [0, 3, 7.4, 14.8, 22, 29.5, 40, -3].map((a) => [a, phaseAngle(a), moonRatio(a)]),
});

/* labels */
scenes['labels/解析の式'] = () => ({
  N550,
  R22,
  R46,
  CZA_MAX,
  CHA_MIN,
  PAR_MAX,
  minDev: [
    [N550, 60],
    [N550, 90],
    [N550, 28],
    [1.31, 80.22],
  ].map(([n, a]) => minDev(n, a)),
  bravais: [0, 10, 30, 60, 89].map((e) => bravais(e)),
  parAz: [-5, 0, 10, 22, 40, 55, 60, 61, 70].map((e) => [parAz(e), parDist(e)]),
  cza: [-3, 0, 10, 25, 31, 32.1, 40, 91].map((e) => czaAlt(e)),
  cha: [0, 30, 57, 58, 60, 70, 90].map((e) => chaAlt(e)),
});
scenes['labels/altaz・around'] = () => ({
  altaz: [
    [0, 0],
    [30, 45],
    [90, 0],
    [-10, 180],
  ].map(([a, z]) => altaz(a, z)),
  around: [
    [0, 22, 0],
    [23, 22, 90],
    [40, 46, 180],
    [10, 9, -25],
  ].map(([e, r, p]) => around(e, r, p)),
});
const SETS: Record<string, [number, Population[], boolean, Record<string, V3>]> = {
  'cirrus 23': [23, presetOf('cirrus').pops, false, {}],
  'columns 22 月': [22, presetOf('columns').pops, true, { parry: altaz(30, 10), lowitz: altaz(15, -20) }],
  'plates 10': [10, presetOf('plates').pops, false, {}],
  'plates 40': [40, presetOf('plates').pops, false, {}],
  'plates 62': [62, presetOf('plates').pops, false, {}],
  'pillar 2': [2, presetOf('pillar').pops, false, {}],
  空: [30, [], false, {}],
  '重み 0': [30, [pop({ w: 0 })], false, {}],
  錐面: [20, [pop({ pyr: 0.5 })], false, {}],
  '柱 35': [35, [pop({ orient: 'column' })], false, {}],
};
scenes['labels/labelsFor'] = () =>
  Object.fromEntries(
    Object.entries(SETS).map(([k, [e, p, m, x]]) => [
      k,
      labelsFor(e, p, m, x).map((l) => `${l.k} ${l.name} ${l.a} ${l.dx},${l.dy} ${l.d.map((v) => r9(v)).join(' ')}`),
    ]),
  );
scenes['labels/toApparent・project'] = () => {
  const dirs: V3[] = [altaz(10, 0), altaz(30, 45), altaz(80, -120), altaz(0, 90), altaz(-5, 0), altaz(90, 0)];
  const P: Proj[] = [
    { proj: 0, fov: 120, az: 0, alt: 30, W: 400, H: 300 },
    { proj: 1, fov: 120, az: 20, alt: 30, W: 400, H: 300 },
    { proj: 1, fov: 120, az: 0, alt: 30, W: 300, H: 400 },
    { proj: 2, fov: 60, az: 10, alt: 20, W: 400, H: 300 },
    { proj: 2, fov: 140, az: -30, alt: 60, W: 320, H: 480 },
  ];
  return {
    apparent: dirs.map(toApparent),
    project: P.map((p) => dirs.map((d) => project(p, d))),
    projectApp: P.map((p) => dirs.map((d) => project(p, toApparent(d)))),
  };
};

/* sky */
scenes['sky/mapIndex・pixelSr'] = () => ({
  idx: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [-1, 0, 0],
    [0.5, 0.5, 0.7],
    [0.5, -0.5, -0.7],
    [2, 2, 2],
  ].map(([x, y, z]) => mapIndex(16, x, y, z)),
  sr: [8, 16, 256].map(pixelSr),
});
scenes['sky/WL_RGB'] = () => ({ n: WL_RGB.length / 3, rgb: WL_RGB });
scenes['sky/blur'] = () => {
  const g = new Rng(4);
  return [
    [1, 0, 0],
    [0, 0, 1],
    [0.6, 0.8, 0],
    [0, 1, 0],
  ].map(([x, y, z]) => [0.001, 0.02, 0].map((s) => blur(x, y, z, s, g)));
};
scenes['sky/simulate'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of ['cirrus', 'plates', 'pillar']) {
    const m = newMap(16);
    simulate(m, presetOf(k).pops, presetOf(k).e, 3000, 9);
    out[k] = { N: m.N, rays: m.rays, hits: m.hits, rgb: m.rgb };
  }
  return out;
};
scenes['sky/simulate 色分けと回折なし'] = () => {
  const tint = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 1, 0],
    [0, 1, 1],
    [1, 0, 1],
  ] as const;
  const a = newMap(16),
    b = newMap(16),
    c = newMap(8);
  simulate(a, [pop({ orient: 'plate', ca: 0.3, tilt: 1 })], 20, 2000, 3, tint);
  simulate(b, [pop({ d: 0 }), pop({ w: 0 })], 30, 2000, 3);
  simulate(c, [pop({ w: 0 })], 30, 100, 3);
  simulate(c, [pop({ orient: 'column', ca: 2, tilt: 1, d: 100 })], 15, 500, 3);
  return {
    tint: { hits: a.hits, rgb: a.rgb },
    noBlur: { hits: b.hits, rgb: b.rgb },
    empty: { rays: c.rays, hits: c.hits, rgb: c.rgb },
  };
};

/* figure */
scenes['figure/FIG の表'] = () => ({
  figs: FIG.map((f) => ({
    k: f.k,
    name: f.name,
    cry: f.cry,
    pop: f.pop,
    none: [-5, 0, 20, 40, 60, 70].map((e) => f.none?.(e) ?? null),
  })),
  figOf: [figOf('par').k, figOf('zz').k],
  faceName: [1, 2, 3, 8, 13, 28].map(faceName),
});
scenes['figure/findRay'] = () =>
  Object.fromEntries(
    FIG.map((f) => {
      const R = findRay(f, f.k === 'cha' ? 65 : f.k === 'pil' ? 5 : 25, 6000, 5);
      return [
        f.k,
        R && {
          ...R,
          nv: R.verts.length,
          verts: R.verts.slice(0, 2),
          faces: R.faces.map((x) => `${x.id}:${x.poly.join('.')}`),
        },
      ];
    }),
  );
/**
 * 光路の図の要約: 文字と光の折れ点の位置、氷・光・粒のパスの数と面積・色の平均。
 * 多角形の始まりの頂点は計算の末尾の桁で変わり、文字列のハッシュは環境で揺れるため、並びによらない数にする
 */
function drawn(svg: string) {
  const num = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number);
  const part = (re: RegExp) => {
    let n = 0,
      area = 0;
    const col = [0, 0, 0];
    for (const [tag] of svg.matchAll(re)) {
      const fill = tag.match(/ fill="([^"]*)"/)?.[1] ?? '',
        id = fill.match(/^url\(#(\w+)\)$/)?.[1],
        grad = id ? (svg.match(new RegExp(`id="${id}".*?</linearGradient>`))?.[0] ?? '') : '',
        hexes = id ? [...grad.matchAll(/stop-color="(#\w{6})"/g)].map((m) => m[1]) : [fill],
        rgb = hexes.map((h) => (h[0] === '#' ? [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) : num(h)));
      for (const sub of (tag.match(/ d="([^"]*)"/)?.[1] ?? '').split('M').slice(1)) {
        const p = num(sub);
        let a = 0;
        for (let i = 0; i < p.length; i += 2) a += p[i] * p[(i + 3) % p.length] - p[i + 1] * p[(i + 2) % p.length];
        a = Math.abs(a) / 2;
        n++;
        area += a;
        for (const c of rgb) for (let k = 0; k < 3; k++) col[k] += (a * c[k]) / rgb.length;
      }
    }
    return { n, area, col: col.map((c) => c / (area || 1)) };
  };
  return {
    texts: [...svg.matchAll(/<text[^>]* x="([^"]*)" y="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [
      m[3],
      Number(m[1]),
      Number(m[2]),
    ]),
    rays: [...svg.matchAll(/<path class="(xin|xray|xout|xar1?)" d="([^"]*)"/g)].map((m) => [m[1], ...num(m[2])]),
    ice: part(/<path d="[^"]*" fill="[^"]*" stroke="[^"]*"\/>/g),
    light: part(/<path data-i="[^>]*>/g),
    grains: part(/<path class="xgr"[^>]*>/g),
  };
}
scenes['figure/figureSvg・caption'] = () =>
  Object.fromEntries(
    FIG.map((f) => {
      const R = findRay(f, f.k === 'cha' ? 65 : f.k === 'pil' ? 5 : 25, 6000, 5);
      if (!R) return [f.k, null];
      return [
        f.k,
        {
          svg: drawn(figureSvg(R, f.pop, false)),
          small: drawn(figureSvg(R, f.pop, false, true)),
          cap: caption(f, R, false),
          moon: caption(f, R, true).text,
        },
      ];
    }),
  );
scenes['figure/findRay 見つからない'] = () => findRay(figOf('cza'), 70, 200, 1);

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['labels/labelsFor']);

export default scenes;
