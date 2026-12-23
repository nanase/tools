/**
 * lens の計算の固定。glass（硝材）・lenses（レンズデータ）・optics（近軸と実光線の追跡・ザイデル）・analysis（スポット・収差の曲線・瞳の表・被写界深度）・
 * section-light（断面図の光の足し込み）・spot-art（点像）・plot・map（図の SVG 文字列）・scene・plaza・world（被写体の 3D 空間）・shader（GLSL の文字列）。
 * 光の画像は数値の列にして固定する。SVG と GLSL は長さ・ハッシュ・先頭で固定する。
 * render（WebGL）・section-view（Canvas）・sky-tex（画像の読み込み）・client・params は対象外（描画・ネットワーク・入力の定義）
 */

import { cmf, hexToLinear, xyzToRgb } from '../../../src/lib/gfx/color';
import { AIR, CATALOG, glass, LC, LD, LF, model, nAt, SPECTRAL, sellmeier } from '../../../src/lib/optics/glass';
import { LightBuffer } from '../../../src/lib/optics/light-buffer';
import { niceStep as nice } from '../../../src/lib/plot/axis';
import {
  distCurve,
  distortion,
  dof,
  fieldCurve,
  halfAngle,
  illum,
  pupilTable,
  sphCurve,
  spot,
  WAVES,
} from '../../../src/tools/lens/analysis';
import { LENSES, lensOf } from '../../../src/tools/lens/lenses';
import { MAP, mapDynamic, mapLabel, mapStatic } from '../../../src/tools/lens/map';
import {
  aimChief,
  build,
  cardinal,
  fieldU,
  focus,
  HALF_DIAG,
  hit,
  inStop,
  mat,
  minFocus,
  objRay,
  polyR,
  type Ray,
  SENSOR,
  type State,
  seidel,
  snell,
  stopRadius,
  thinLens,
  traceFwd,
  traceRev,
} from '../../../src/tools/lens/optics';
import { PLAZA } from '../../../src/tools/lens/plaza';
import { curveSvg, sectionSvg, spotSvg } from '../../../src/tools/lens/plot';
import {
  ALBEDO,
  angRadius,
  BOARDS,
  basis,
  bodyFrame,
  EYE,
  limb,
  type MapId,
  MINN,
  mapUv,
  RING_K,
  ridge,
  SKY,
  STRINGS,
  sceneGlsl,
  spheroid,
  TEX,
  TOD,
  type V3,
} from '../../../src/tools/lens/scene';
import { profile, type SecLight, SectionTracer } from '../../../src/tools/lens/section-light';
import { DISPLAY_FRAG, NP, traceFrag, VERT } from '../../../src/tools/lens/shader';
import { cloud, QUICK, spotPixels } from '../../../src/tools/lens/spot-art';
import { intersect, worldData } from '../../../src/tools/lens/world';
import { roundNums, type Scenes, str } from '../support';

/** SVG 文字列: 座標の誤差を丸めてから、長さ・ハッシュ・先頭にする */
const svgStr = (s: string): string => str(roundNums(s));

/** レンズの組み立て（近軸の数値）。面ごとの値は列にして出す */
function sysSum(v: string, f: number) {
  const sys = build(lensOf(v), f),
    c = cardinal(sys.s);
  return {
    f: sys.f,
    k: sys.k,
    si: sys.si,
    card: c,
    n: sys.s.length,
    z: sys.s.map((x) => x.z),
    c: sys.s.map((x) => x.c),
    sd: sys.s.map((x) => x.sd),
    nd: sys.s.map((x) => x.m.nd),
    stop: sys.s.map((x) => (x.stop ? 1 : 0)),
  };
}

/** 状態の数値（sys は含めない）。並びは zs・zo・m・ext・rs・rc・rep・zep・rxp・zxp・Nw と、焦点距離・前側と後側の主点・後側の焦点 */
const stSum = (st: State): number[] => [
  st.zs,
  st.zo,
  st.m,
  st.ext,
  st.rs,
  st.rc,
  st.rep,
  st.zep,
  st.rxp,
  st.zxp,
  st.Nw,
  st.card.f,
  st.card.zH,
  st.card.zH1,
  st.card.zF1,
];

const mk = (v: string, f: number, D: number, N: number, blades = 0): State => focus(build(lensOf(v), f), D, N, blades);

/** 光線の状態 */
const ray = (r: Ray) => [r.x, r.y, r.z, r.dx, r.dy, r.dz];

/** 図の入力（収差なしの薄いレンズの像距離・物体距離・半径を添える） */
function secIn(st: State, ideal: boolean, spec: boolean, refl = true, corner = true) {
  const t = thinLens(st.sys.f, st.D, st.N);
  return { st, ideal, spec, refl, corner, si: t.si, so: t.so, a: t.a };
}

/** 光を足し込んだ画像（図の 1 単位に 0.5 画素）。環境で最後の桁が変わるので、行を 10 行ずつまとめた和を 4 桁で固定する */
function lit(L: SecLight) {
  const buf = new LightBuffer();
  buf.resize({ createImageData: () => null } as unknown as CanvasRenderingContext2D, L.w / 2, L.h / 2);
  const t = new SectionTracer(L);
  t.pass(buf, 300, 0.5, 0.6);
  const rows = 10 * buf.W * 3,
    sums: number[] = [];
  for (let i = 0; i < buf.acc.length; i += rows)
    sums.push(
      Number(
        buf.acc
          .subarray(i, i + rows)
          .reduce((a, v) => a + v, 0)
          .toPrecision(4),
      ),
    );
  return { count: t.count, scale: t.scale, sums };
}

/** 光の入力の数値（光束・拡大図・座標） */
const lightSum = ({ st: _st, ...L }: SecLight) => L;

const scenes: Scenes = {
  /* glass */
  'glass/定数と表': () => ({
    LD,
    LF,
    LC,
    SPECTRAL,
    catalog: Object.values(CATALOG).map((g) => `${g.name} ${g.nd} ${g.vd}`),
  }),
  'glass/sellmeier 全硝材': () =>
    Object.fromEntries(
      Object.values(CATALOG).map((g) => [
        g.name,
        [...SPECTRAL.map(([, l]) => sellmeier(g, l)), (sellmeier(g, LD) - 1) / (sellmeier(g, LF) - sellmeier(g, LC))],
      ]),
    ),
  'glass/glass nAt': () => {
    const m = glass('N-SK16');
    return {
      m: { name: m.name, nd: m.nd, vd: m.vd, k: m.k, off: m.off },
      n: [0.4, 0.5, LD, 0.7].map((l) => nAt(m, l)),
      air: [0.4, LD, 0.7].map((l) => nAt(AIR, l)),
      airMedium: { name: AIR.name, nd: AIR.nd, vd: AIR.vd, k: AIR.k, off: AIR.off },
    };
  },
  'glass/glass 未知の硝材': () => {
    try {
      glass('N-XXXX');
      return 'no error';
    } catch (e) {
      return (e as Error).message;
    }
  },
  'glass/model 模型の硝材': () =>
    [
      [1.67, 47.1, 'N-BAF10'],
      [1.699, 30.1, 'SF15'],
      [1.603, 38.4, 'F5'],
      [1.658, 57.0, 'N-SK16'],
      [1.717, 48.1, 'N-LAF3'],
      [1.9, 20, 'SF1'],
    ].map(([nd, vd, ref]) => {
      const m = model(nd as number, vd as number, ref as string);
      return [m.name, m.k, m.off, ...[LF, LD, LC, 0.4, 0.7].map((l) => nAt(m, l))];
    }),
  'glass/model 未知の参照': () => {
    try {
      model(1.6, 40, 'N-XXXX');
      return 'no error';
    } catch (e) {
      return (e as Error).constructor.name;
    }
  },

  /* lenses */
  'lenses/LENSES': () =>
    LENSES.map(
      (l) =>
        `${l.v} ${l.name} ${l.ab} F${l.fno} ${l.hfov}° f${l.f0} dia ${l.dia?.join(',') ?? '-'} src ${l.src.length} | ${l.rows
          .map((r) => (r[0] === 'stop' ? `stop ${r[1]}` : `${r[0]} ${r[1]} ${r[2]?.name ?? '空気'}`))
          .join(' / ')}`,
    ),
  'lenses/lensOf': () =>
    ['single', 'achro', 'triplet', 'tessar', 'dgauss', 'tele', 'wide', 'zzz', ''].map((v) => lensOf(v).v),

  /* optics: 組み立てと近軸 */
  ...Object.fromEntries(LENSES.map((l) => [`optics/build ${l.v}`, () => sysSum(l.v, l.f0)])),
  'optics/build 焦点距離を変える': () => [24, 135].map((f) => sysSum('triplet', f)),
  'optics/mat cardinal': () => {
    const s = build(lensOf('tessar'), 50).s;
    return {
      full: mat(s, 0, s.length),
      part: mat(s, 1, 4),
      f: mat(s, 0, s.length, LF),
      c: mat(s, 0, s.length, LC),
      card: [LF, LD, LC].map((l) => cardinal(s, l)),
    };
  },
  'optics/ピントと瞳 無限遠と有限': () =>
    Object.fromEntries(
      (['single', 'triplet', 'dgauss', 'wide'] as const).flatMap((v) =>
        [Infinity, 3000, 500].map((D) => [`${v} ${D}`, stSum(mk(v, lensOf(v).f0, D, lensOf(v).fno, 0))]),
      ),
    ),
  'optics/ピント 羽根と F 値': () =>
    Object.fromEntries(
      [
        [2, 0],
        [4, 5],
        [8, 7],
        [16, 3],
      ].map(([N, b]) => [`F${N} 羽根${b}`, stSum(mk('dgauss', 50, 2000, N, b))]),
    ),
  'optics/ピント 近すぎる距離': () => ({
    min: [minFocus(build(lensOf('triplet'), 50)), minFocus(build(lensOf('tele'), 135))],
    st: [100, 225, 400].map((D) => stSum(mk('triplet', 50, D, 5))),
  }),
  'optics/stopRadius polyR thinLens': () => ({
    sr: [1.4, 2, 4, 8].map((N) => stopRadius(build(lensOf('triplet'), 50), N)),
    poly: [
      [10, 0],
      [10, 3],
      [10, 5],
      [10, 6],
      [10, 9],
    ].map(([r, n]) => polyR(r, n)),
    thin: [Infinity, 5000, 300, 200, 100].map((D) => {
      const t = thinLens(50, D, 2.8);
      return [t.si, t.so, t.a];
    }),
    sensor: [SENSOR.w, SENSOR.h, HALF_DIAG],
  }),

  /* optics: 実光線 */
  'optics/hit snell inStop': () => {
    const r1: Ray = { x: 0, y: 5, z: -10, dx: 0, dy: 0, dz: 1 },
      ok1 = hit(r1, 0, 0.05),
      r2: Ray = { x: 0, y: 30, z: -10, dx: 0, dy: 0, dz: 1 },
      ok2 = hit(r2, 0, 0.1),
      r3: Ray = { x: 0, y: 1, z: 0, dx: 1, dy: 0, dz: 0 },
      ok3 = hit(r3, 0, 0.1),
      r4: Ray = { x: 1, y: 2, z: -5, dx: 0.1, dy: -0.05, dz: Math.sqrt(1 - 0.0125) },
      ok4 = hit(r4, 2, 0);
    const s1: Ray = { x: 0, y: 5, z: 0, dx: 0, dy: 0.3, dz: Math.sqrt(0.91) },
      sk1 = snell(s1, 0, 0.05, 1, 1.5),
      s2: Ray = { x: 0, y: 5, z: 0, dx: 0, dy: 0.99, dz: Math.sqrt(1 - 0.9801) },
      sk2 = snell(s2, 0, 0, 1.7, 1.0),
      s3: Ray = { x: 0, y: 1, z: 0, dx: 0, dy: 0, dz: 1 },
      sk3 = snell(s3, 0, 0.1, 1.5, 1.5);
    return {
      hit: [
        [ok1, ray(r1)],
        [ok2, ray(r2)],
        [ok3, ray(r3)],
        [ok4, ray(r4)],
      ],
      snell: [
        [sk1, ray(s1)],
        [sk2, ray(s2)],
        [sk3, ray(s3)],
      ],
      stop: [0, 3, 5, 6, 9].map((n) =>
        [
          [0, 0],
          [1, 0],
          [0, 1.2],
          [0.7, 0.7],
          [-0.95, -0.2],
        ].map(([x, y]) => inStop(x, y, 1, n)),
      ),
    };
  },
  'optics/objRay aimChief fieldU': () => {
    const inf = mk('triplet', 50, Infinity, 5),
      fin = mk('triplet', 50, 1000, 5);
    return [inf, fin].map((st) => ({
      u: [0, 5, HALF_DIAG].map((h) => fieldU(st, h)),
      aim: [0, 0.1, 0.4].map((u) => aimChief(st, u, LD)),
      rays: [
        [0, 0, 0, 0],
        [0.3, 0, 1, 0],
        [0.3, 0.5, -1, 0.2],
      ].map(([u, px, py, y0]) => ray(objRay(st, u, px, py * st.rep, y0))),
    }));
  },
  'optics/traceFwd traceRev': () => {
    const st = mk('dgauss', 50, Infinity, 2, 7),
      out: unknown[] = [];
    for (const [u, py] of [
      [0, 0],
      [0, 0.5],
      [0, 1],
      [0, 1.6],
      [0.2, 0.4],
      [0.5, -0.5],
    ]) {
      const r = objRay(st, u, 0, py * st.rep, 0),
        hits: number[] = [],
        at = traceFwd(st, r, LD, (i, x, y, z) => hits.push(i, x, y, z));
      out.push([u, py, at, ...ray(r), hits.length]);
    }
    const nc = objRay(st, 0, 0, 1.6 * st.rep, 0),
      atNc = traceFwd(st, nc, LD, undefined, { noClip: true }),
      op = objRay(st, 0.1, 0, 0.5 * st.rep, 0),
      atOp = traceFwd(st, op, LF, undefined, { rc: st.rc * 0.5, blades: 0 });
    const rev: boolean[] = [];
    for (const q of [0, 2, 5, 9, 14, 30]) {
      const r: Ray = { x: 5, y: 0, z: st.zs, dx: 0, dy: 0, dz: 1 },
        dz = st.zxp - st.zs,
        L = Math.hypot(q - 5, 0, dz);
      r.dx = (q - 5) / L;
      r.dz = dz / L;
      rev.push(traceRev(st, r, LD));
    }
    return { out, noClip: [atNc, ray(nc)], opt: [atOp, ray(op)], rev };
  },
  'optics/seidel': () =>
    Object.fromEntries(
      LENSES.filter((l) => ['single', 'triplet', 'wide'].includes(l.v)).flatMap((l) =>
        (l.v === 'triplet' ? [Infinity, 2000] : [Infinity]).map((D) => {
          const st = mk(l.v, l.f0, D, l.fno);
          /* 球面収差・コマ・非点・像面湾曲・歪曲・軸上色・倍率色・不変量を、像の高さ 2 つぶん */
          return [
            `${l.v} ${D}`,
            [0.7 * HALF_DIAG, HALF_DIAG].flatMap((h) => {
              const z = seidel(st, h);
              return [...z.S, ...z.C, z.H];
            }),
          ];
        }),
      ),
    ),

  /* analysis */
  'analysis/spot': () =>
    Object.fromEntries(
      (['single', 'wide'] as const).map((v) => {
        const st = mk(v, lensOf(v).f0, Infinity, lensOf(v).fno);
        return [
          v,
          [0, HALF_DIAG].map((h) => {
            const r = spot(st, h, 9);
            return { h: r.h, rms: r.rms, cy: r.cy, pass: r.pass, pts: r.pts.flat() };
          }),
        ];
      }),
    ),
  'analysis/spot 有限の距離と届かない光': () => {
    const st = mk('tessar', 50, 800, 4.5),
      dark = mk('wide', 28, Infinity, 4),
      a = spot(st, 10, 7),
      b = spot(dark, HALF_DIAG * 3, 7);
    return { near: [a.rms, a.cy, a.pass, a.pts.flat()], far: [b.rms, b.cy, b.pass, b.pts.flat()], WAVES };
  },
  'analysis/sphCurve fieldCurve distCurve': () =>
    Object.fromEntries(
      (['achro', 'dgauss', 'wide'] as const).map((v) => {
        const st = mk(v, lensOf(v).f0, Infinity, lensOf(v).fno);
        return [
          v,
          {
            sph: sphCurve(st, 6).flat(2),
            field: fieldCurve(st, 5).flatMap((p) => [p.h, p.t, p.s]),
            dist: distCurve(st, 5).flat(),
          },
        ];
      }),
    ),
  'analysis/distortion': () => {
    const st = mk('wide', 28, Infinity, 4);
    return [0.01, 5, 12, HALF_DIAG, 40].map((h) => distortion(st, h));
  },
  'analysis/pupilTable illum': () =>
    Object.fromEntries(
      (['triplet', 'wide'] as const).map((v) => {
        const st = mk(v, lensOf(v).f0, Infinity, lensOf(v).fno),
          tb = pupilTable(st, HALF_DIAG * 1.04, 5);
        return [v, { hmax: tb.hmax, rows: tb.rows.flat(), illum: [0, 8, HALF_DIAG].map((h) => illum(st, h, tb, 10)) }];
      }),
    ),
  'analysis/pupilTable 絞った状態': () => {
    const st = mk('dgauss', 50, 3000, 8, 6),
      tb = pupilTable(st, HALF_DIAG, 4);
    return { rows: tb.rows.flat(), e: [0, HALF_DIAG].map((h) => illum(st, h, tb, 8)) };
  },
  'analysis/dof': () =>
    Object.fromEntries(
      [
        ['triplet', 50, 2000, 5, 0.03],
        ['triplet', 50, 500, 2.8, 0.02],
        ['dgauss', 85, 5000, 2, 0.03],
        ['tele', 135, 20000, 8, 0.03],
        ['wide', 28, Infinity, 4, 0.03],
      ].map(([v, f, D, N, c]) => [
        `${v} ${f} ${D} F${N} c${c}`,
        dof(mk(v as string, f as number, D as number, N as number, 0), c as number),
      ]),
    ),
  'analysis/halfAngle': () =>
    Object.fromEntries(
      (['triplet', 'wide', 'tele'] as const).flatMap((v) =>
        [Infinity, 1500].map((D) => {
          const st = mk(v, lensOf(v).f0, D, lensOf(v).fno);
          return [`${v} ${D}`, [1, 9, HALF_DIAG].map((h) => halfAngle(st, h))];
        }),
      ),
    ),

  /* light */
  'light/cmf toRgb': () => ({
    cmf: [380, 440, 500, 560, 600, 650, 720].map(cmf),
    rgb: [
      [0.95, 1, 1.09],
      [1, 0, 0],
      [0, 0, 0],
    ].map((v) => xyzToRgb(v as V3)),
  }),
  'light/hexRgb': () => ['#000000', '#ffffff', '#f2c230', '#52c4dd', '#808080', '#0a0b0c'].map(hexToLinear),
  'light/LightBuffer 線の足し込み': () => {
    const b = new LightBuffer();
    b.resize({ createImageData: () => null } as unknown as CanvasRenderingContext2D, 12, 8);
    b.line(-3, 1, 15, 6, [1, 0.5, 0.25], 1, 0.6);
    b.line(4, 9, 6, -2, [0.2, 0.4, 1], 2, 1);
    b.line(0, 4, 12, 4, [1, 1, 1], 1, 0.6, [3, 2, 7, 6]);
    b.line(5, 5, 5, 5, [1, 1, 1], 1, 0.6);
    return b.acc;
  },
  'section-light/足し込み': () => {
    const st = mk('triplet', 50, Infinity, 5);
    return {
      spec: lit(sectionSvg(secIn(st, false, true)).light),
      透過だけ: lit(sectionSvg(secIn(st, false, true, false)).light),
      中心だけ: lit(sectionSvg(secIn(st, false, true, true, false)).light),
      d: lit(sectionSvg(secIn(st, false, false)).light),
      ideal: lit(sectionSvg(secIn(st, true, false)).light),
    };
  },
  'section-light/profile': () => {
    const out: Record<string, unknown> = {};
    for (const v of ['triplet', 'dgauss', 'wide'] as const) {
      const p = profile(mk(v, lensOf(v).f0, Infinity, lensOf(v).fno));
      out[v] = { edge: p.edge, z: p.edge.map((e, i) => [p.z(i, 0), p.z(i, e / 2), p.z(i, e)]) };
    }
    return out;
  },

  /* plot */
  'plot/nice MAP': () => ({
    nice: [0.0013, 0.02, 0.5, 1, 1.4, 2, 3.7, 5, 7, 12, 99, 1e-5].map(nice),
    MAP,
  }),
  'plot/見取り図': () => {
    const ms = [
      { pan: 0, hfov: 20, fd: 2, near: 1.5, far: 3 },
      { pan: -35, hfov: 30, fd: Infinity, near: 8, far: Infinity },
      { pan: 12, hfov: 5, fd: 0.5, near: 0.45, far: 0.55 },
    ];
    return {
      stat: svgStr(mapStatic()),
      dyn: ms.map((m) => svgStr(mapDynamic(m))),
      label: ms.map(mapLabel),
    };
  },
  'plot/sectionSvg 光線と拡大図': () => {
    const out: Record<string, unknown> = {};
    for (const [v, f, D, spec, ideal] of [
      ['triplet', 50, Infinity, false, false],
      ['triplet', 50, 1200, true, false],
      ['wide', 28, 500, false, false],
    ] as const) {
      const st = mk(v, f, D, lensOf(v).fno),
        r = sectionSvg(secIn(st, ideal, spec));
      out[`${v} ${f} ${D} ${spec ? 'spec' : 'd'} ${ideal ? 'ideal' : 'real'}`] = {
        svg: svgStr(r.svg),
        label: r.label,
        light: lightSum(r.light),
      };
    }
    return out;
  },
  'plot/sectionSvg 理想のレンズ 有限': () => {
    const st = mk('single', 50, 400, 4),
      r = sectionSvg(secIn(st, true, false));
    return { svg: svgStr(r.svg), label: r.label, light: lightSum(r.light) };
  },
  'plot/spotSvg curveSvg': () => {
    const out: Record<string, unknown> = {};
    for (const v of ['single', 'wide'] as const) {
      const st = mk(v, lensOf(v).f0, Infinity, lensOf(v).fno),
        sp = [0, 0.7 * HALF_DIAG, HALF_DIAG].map((h) => spot(st, h, 9)),
        a = spotSvg(sp, st.Nw, (i, half) => `${i}:${half}`),
        c = curveSvg(st);
      out[v] = {
        spot: { svg: svgStr(a.svg), label: a.label, scale: a.scale },
        curve: { svg: svgStr(c.svg), label: c.label, ranges: c.ranges },
      };
    }
    return out;
  },
  'spot-art/点像': () => {
    const st = mk('dgauss', 50, Infinity, 2);
    return [0, HALF_DIAG].map((h) => {
      const L = cloud(st, h, 300),
        px = spotPixels(L, 100, { ...QUICK, n: 24 });
      return { n: L.map((o) => o.length / 2), px: [...px].filter((_, i) => i % 4 < 3) };
    });
  },
  'plot/spotSvg 届く光なし': () => {
    const st = mk('wide', 28, Infinity, 4),
      a = spotSvg([spot(st, HALF_DIAG * 3, 5), spot(st, 0, 5), spot(st, 5, 5)], st.Nw, (i, half) => `${i}:${half}`);
    return { svg: svgStr(a.svg), label: a.label, scale: a.scale };
  },

  /* scene */
  'scene/配置': () => ({
    EYE,
    boards: BOARDS.map((b) => [Number(b.label), ...b.c, b.r]),
    plaza: { groups: PLAZA.groups.map((g) => g.length), data: [...worldData(PLAZA)] },
    strings: STRINGS.map((L) => ({
      n: L.length,
      c: L.flatMap((b) => b.c),
      r: L.map((b) => b.r),
      e: L.flatMap((b) => b.e),
    })),
    ridge: [-3, -1, 0, 0.5, 2, 3.1].map(ridge),
  }),
  'scene/空の天体': () => ({
    sky: SKY.map((b) => `${b.id} ${b.name} ${b.az} ${b.el} ${b.r} ${b.dist} ${b.rot} ${b.tilt}`),
    ang: SKY.map(angRadius),
    frame: SKY.map((b) => {
      const f = bodyFrame(b);
      return [...f.c, ...f.e1, ...f.e2];
    }),
    albedo: ALBEDO,
    minn: MINN,
    ringK: RING_K,
    tex: TEX,
    tod: TOD.map((t) => [t.sky, t.lamp, t.town, ...t.hor, ...t.mid, ...t.top, ...t.mnt]),
  }),
  'scene/spheroid mapUv limb': () => {
    const ids: MapId[] = ['moon', 'mars', 'jupiter', 'saturn'];
    return {
      spheroid: [
        [0, 0, 0, 0],
        [0.5, 0.3, 20, 0.06],
        [0.9, -0.2, 55, 0.02],
        [1.2, 0, 0, 0],
        [-0.3, 0.8, 15, 0.1],
      ].map(([x, y, t, f]) => spheroid(x, y, t, f)),
      uv: ids.map((id) =>
        [
          [0, 0],
          [0.4, -0.3],
          [-0.9, 0.2],
          [1.5, 0],
        ].map(([x, y]) => {
          const g = mapUv(id, x, y);
          return g ? [g.u, g.v, g.mu] : null;
        }),
      ),
      limb: ids.map((id) => [1, 0.5, 0.05].map((mu) => limb(id, mu))),
    };
  },
  'scene/intersect basis': () => {
    const o: V3 = [0, EYE, 0];
    const rays: V3[] = [
      [0, 0, 1],
      [0, -0.2, 1],
      [0.1, 0.05, 1],
      [-0.3, 0.1, 0.9],
      [0, 1, 0.01],
      [0, 0, -1],
      [0.5, -0.05, 1],
    ];
    const dirs = [
      ...rays,
      ...BOARDS.map((b) => b.c.map((v, i) => v - o[i]) as V3),
      ...STRINGS.flatMap((L) => L.slice(0, 3).map((b) => b.c.map((v, i) => v - o[i]) as V3)),
      /* 郵便ポスト・広告塔・店・街灯・木・屋根 */
      ...(
        [
          [-1.49, 1, 7],
          [1.37, 2, 13],
          [-3, 5, 26],
          [-4.3, 3.58, 17],
          [9.8, 3.2, 27],
          [-3, 7, 28],
        ] as V3[]
      ).map((p) => p.map((v, i) => v - o[i]) as V3),
    ].map((d): V3 => {
      const n = Math.hypot(...d);
      return [d[0] / n, d[1] / n, d[2] / n];
    });
    return {
      t: dirs.map((d) => intersect(PLAZA, o, d)),
      basis: [
        [0, 0],
        [30, 10],
        [-90, -20],
        [180, 45],
      ].map(([p, t]) => {
        const b = basis(p, t);
        return [...b.r, ...b.u, ...b.f];
      }),
    };
  },
  'scene/sceneGlsl': () => str(sceneGlsl()),

  /* shader */
  'shader/GLSL': () => ({
    NP,
    vert: str(VERT),
    display: str(DISPLAY_FRAG),
    trace: [1, 7, 19].map((n) => str(traceFrag(n))),
  }),
};
export default scenes;
