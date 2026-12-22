/**
 * solar-eclipse の計算の固定。catalog（CSV の行の読み取り・サロス番号）・pack（詰める・戻す）・elements（ベッセル要素）・
 * local（地方食）・path（経路図の曲線）・shade（影の濃さ・残光）・solar（太陽の向きと活動）・source（CSV 全体の読み込み）。
 * 日食は NASA の五千年正典の CSV（リポジトリにある）から、種類の違う 9 件の行を取り出して使う。
 * 曲線は点列そのものでなく、長さと緯度・経度の列の要約で固定する。
 * client・data（ネットワーク）・draw-globe・draw-map・draw-sky（Canvas 描画）・geo・land・params・places は対象外
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { observerXYZ } from '../../../src/lib/astro/earth';
import type { Vec3 } from '../../../src/lib/astro/vec';
import { parseRow, sarosNumber, splitCsv } from '../../../src/tools/solar-eclipse/catalog';
import {
  frameAt,
  latLon,
  liftToSurface,
  limbPoint,
  ROT_PER_S,
  sunAltAz,
  toPlane,
  zenithPA,
} from '../../../src/tools/solar-eclipse/earth';
import { K_PENUMBRA, K_UMBRA, stateAt } from '../../../src/tools/solar-eclipse/elements';
import {
  disksOf,
  geomAt,
  HORIZON,
  type Local,
  localCircumstances,
  magnitudeOf,
  obscurationOf,
  overlapFraction,
  type Site,
} from '../../../src/tools/solar-eclipse/local';
import { centuryOf, pack, unpack } from '../../../src/tools/solar-eclipse/pack';
import {
  centralPoint,
  centralSpan,
  limitPoint,
  outerCurves,
  type PathPoint,
  rimPoints,
  riseSetCurves,
  trace,
} from '../../../src/tools/solar-eclipse/path';
import {
  ALPHA_V,
  fluxAt,
  fluxLUT,
  limbAlpha,
  magAt,
  maxMagnitudeGrid,
  residualFlux,
  snapAt,
  spotAt,
} from '../../../src/tools/solar-eclipse/shade';
import { activityOf, sunAxisPA } from '../../../src/tools/solar-eclipse/solar';
import { allPacked, byCentury, bySaros, centuries, sarosList } from '../../../src/tools/solar-eclipse/source';
import { r9, type Scenes } from '../support';

const DEG = Math.PI / 180;
const CSV = fileURLToPath(new URL('../../../src/tools/solar-eclipse/data/5mcse-besselian.csv', import.meta.url));

/** 取り出す日食（年-月-日）。皆既・金環・混成・部分・南極の金環・紀元前・日付をまたぐ金環 */
const PICK = [
  '2017-8-21',
  '2023-10-14',
  '2024-4-8',
  '2023-4-20',
  '2022-10-25',
  '2026-2-17',
  '2026-8-12',
  '-1999-6-12',
  '-1999-12-5',
];

/** CSV の行（読み出すだけの定数なので、場面どうしで共有してよい） */
let picked: ReturnType<typeof loadPicked> | null = null;
/** CSV のうち PICK の行だけを読む（全体は source の場面で読む） */
function loadPicked() {
  const lines = readFileSync(CSV, 'utf8').split(/\r?\n/),
    header = splitCsv(lines[0])[0];
  return PICK.map((id) => {
    const key = id.replace(/^(-?\d+)-(\d+)-(\d+)$/, '$1,$2,$3,'),
      row = splitCsv(lines.find((l) => l.startsWith(key)) ?? '')[0];
    return { id, ...parseRow(header, row) };
  });
}
const load = () => {
  picked ??= loadPicked();
  return picked;
};
const get = (id: string) => {
  const e = load().find((x) => x.id === id);
  if (!e) throw new Error(id);
  return e;
};

/** 観測地: 度で書く */
const site = (lat: number, lon: number, h = 0): Site => ({ lat: lat * DEG, lon: lon * DEG, h });
const SITES: [string, Site][] = [
  ['ダラス', site(32.78, -96.8, 150)],
  ['カーボンデール', site(37.73, -89.22, 120)],
  ['アルバカーキ', site(35.08, -106.65, 1500)],
  ['東京', site(35.68, 139.77, 40)],
  ['ロンドン', site(51.5, -0.12, 10)],
  ['レイキャビク', site(64.15, -21.94, 20)],
  ['南極', site(-75, 90, 3000)],
  ['赤道', site(0, 120, 0)],
];

/** 曲線は長さと緯度・経度の列で固定する */
const lines = (ls: PathPoint[][]) =>
  ls.map((l) => ({ n: l.length, lat: l.map((p) => p.lat), lon: l.map((p) => p.lon) }));
/** 地方食の要約を 1 行の文字にする: 種類・見えるか・継続時間・最大食（時刻 食分 面積比 高度 方位）・接触（時刻 高度 方位 位置角 見えるか） */
const brief = (l: Local): string =>
  [
    l.kind,
    l.seen !== null,
    r9(l.duration),
    [l.max.t, l.max.mag, l.max.obs, l.max.alt, l.max.az].map((x) => r9(x)).join(' '),
    ...[l.c1, l.c2, l.c3, l.c4].map((c) =>
      c ? [c.t, c.alt, c.az, c.pa].map((x) => r9(x)).join(' ') + (c.visible ? ' v' : ' -') : '-',
    ),
  ].join(' | ');
const pt = (p: PathPoint | null) => p && { t: p.t, lat: p.lat, lon: p.lon, p: p.p };

const scenes: Scenes = {
  /* catalog */
  'catalog/parseRow': () =>
    load().map(({ id, entry, el, tdSec }, k) => ({ id, entry, tdSec, el: k < 1 ? el : undefined })),
  'catalog/splitCsv': () => [splitCsv('a,b,c\r\n1,2,3\n\n"4",5,6\n   \n7,8'), splitCsv(''), splitCsv('x')],
  'catalog/sarosNumber': () =>
    [-49456, -49450, -49444, -1, 0, 1, 5, 100, 20000, 22640, 49444, 1e6].map((n) => ({
      luna: n,
      saros: sarosNumber(n),
    })),

  /* pack */
  'pack/pack unpack の往復': () =>
    load().map(({ id, entry, el, tdSec }, k) => {
      const p = pack(entry, el, tdSec),
        q = unpack(p);
      /* 戻した値が元と合うか（mu の 3 つ目は 0、tmin・tmax は ∓3 に決まる）と、詰めた並びそのもの（先頭の 3 件） */
      const back = { ...el, mu: [el.mu[0], el.mu[1], 0], tmin: -3, tmax: 3 };
      return {
        id,
        n: p.length,
        p: k < 3 ? p.join(',') : undefined,
        sameEntry: JSON.stringify(q.entry) === JSON.stringify(entry),
        sameEl: JSON.stringify(q.el) === JSON.stringify(back),
        entry: k < 2 ? q.entry : undefined,
      };
    }),
  'pack/centuryOf': () =>
    [-1999, -1901, -1900, -1, 0, 99, 100, 1999, 2000, 2099, 2100, 3000].map((y) => [y, centuryOf(y)]),

  /* source */
  'source/CSV 全体': () => {
    const all = allPacked();
    return {
      n: all.length,
      first: all[0].p.join(','),
      last: all[all.length - 1].p.join(','),
      centuries: centuries(),
      saros: sarosList().length,
      sarosList: sarosList(),
      c20: byCentury(20).length,
      c20first: byCentury(20)[0].join(','),
      s139: bySaros(139)
        .filter((_, k) => k % 8 === 0)
        .map((p) => p.slice(0, 10).join(',')),
    };
  },

  /* elements */
  'elements/定数と stateAt': () => {
    const e = get('2024-4-8').el;
    return {
      K: [K_PENUMBRA, K_UMBRA],
      s: [-3, -1.5, 0, 0.7, 3].map((t) => stateAt(e, t)),
    };
  },

  /* earth */
  'earth/frameAt toPlane liftToSurface limbPoint': () => {
    const { el } = get('2024-4-8'),
      f = frameAt(stateAt(el, 0), el.dt),
      q = observerXYZ(32.78 * DEG, -96.8 * DEG, 150);
    return {
      rot: ROT_PER_S,
      f,
      plane: toPlane(f, q),
      lift: [liftToSurface(f, 0.1, 0.2), liftToSurface(f, 0.9, 0.9), liftToSurface(f, 1.5, 0)],
      limb: [0, 1, 2.5, 4.7].map((a) => limbPoint(f, a)),
      latLon: [latLon(q), latLon([0, 0, 1]), latLon([1, 0, 0])],
    };
  },
  'earth/sunAltAz zenithPA': () =>
    [
      [35, 10, 0],
      [35, 10, 1.5],
      [-60, -20, 3],
      [89, 23, 0.2],
      [0, 0, 0],
      [35, 10, -2],
    ].map(([lat, d, h]) => ({ lat, d, h, a: sunAltAz(lat * DEG, d * DEG, h), z: zenithPA(lat * DEG, d * DEG, h) })),

  /* local */
  'local/geomAt disksOf': () => {
    const { el } = get('2024-4-8'),
      s = SITES[0][1],
      p = observerXYZ(s.lat, s.lon, s.h);
    return [-1, 0, 1].map((t) => {
      const g = geomAt(el, p, s, t, el.dt);
      return { g, d: disksOf(g), mag: magnitudeOf(g), obs: obscurationOf(g) };
    });
  },
  'local/overlapFraction': () =>
    [
      [1, 1, 3],
      [1, 1, 2],
      [1, 1, 1],
      [1, 1, 0],
      [1, 0.5, 0.2],
      [1, 0.5, 0.5],
      [1, 0.5, 1.2],
      [0.5, 1, 0.3],
      [1, 1.05, 0.04],
      [1, 0.96, 0.3],
    ].map(([a, b, d]) => overlapFraction(a, b, d)),
  'local/localCircumstances 皆既': () => {
    const e = get('2024-4-8').el,
      u = get('2017-8-21').el;
    return {
      HORIZON,
      dallas: localCircumstances(e, SITES[0][1]),
      y2024: SITES.map(([n, s]) => `${n}: ${brief(localCircumstances(e, s))}`),
      y2017: SITES.slice(0, 4).map(([n, s]) => `${n}: ${brief(localCircumstances(u, s))}`),
    };
  },
  'local/localCircumstances 金環と混成': () => {
    const a = get('2023-10-14').el,
      h = get('2023-4-20').el,
      s = get('2026-2-17').el;
    return {
      annular: SITES.slice(0, 5).map(([n, st]) => `${n}: ${brief(localCircumstances(a, st))}`),
      hybrid: [site(-9.6, 125.8), site(-20, 120), SITES[3][1]].map((st) => brief(localCircumstances(h, st))),
      antarctic: [SITES[6][1], site(-64.7, 86.7), SITES[7][1]].map((st) => brief(localCircumstances(s, st))),
    };
  },
  'local/localCircumstances 部分と見えない': () => {
    const p = get('2022-10-25').el,
      m = get('2026-8-12').el;
    return {
      partial: SITES.map(([n, st]) => `${n}: ${brief(localCircumstances(p, st))}`),
      y2026: [SITES[5][1], SITES[4][1], SITES[7][1]].map((st) => brief(localCircumstances(m, st))),
    };
  },
  'local/localCircumstances 紀元前': () => {
    const b = get('-1999-6-12').el,
      w = get('-1999-12-5').el;
    return {
      total: [site(6, -33.3), site(40, 10)].map((st) => brief(localCircumstances(b, st))),
      wrap: [site(-32.9, 10.8), site(10, 40)].map((st) => brief(localCircumstances(w, st))),
    };
  },
  'local/ΔT を変える': () => {
    const e = get('2024-4-8').el;
    return [e.dt, 0, 90].map((dt) => brief(localCircumstances(e, SITES[0][1], dt)));
  },

  /* path */
  'path/centralPoint limitPoint': () => {
    const e = get('2024-4-8').el;
    return [-2.5, -1, 0, 1, 2.5, 3].map((t) => ({
      t,
      c: pt(centralPoint(e, t)),
      un: pt(limitPoint(e, t, true, 1)),
      us: pt(limitPoint(e, t, true, -1)),
      pn: pt(limitPoint(e, t, false, 1)),
      ps: pt(limitPoint(e, t, false, -1)),
    }));
  },
  'path/rimPoints': () => {
    const e = get('2024-4-8').el;
    return [-3, -2, -1, 0, 1, 2, 3].map((t) => ({ t, r: rimPoints(e, t).map(pt) }));
  },
  'path/trace centralSpan': () =>
    ['2024-4-8', '2023-10-14', '2022-10-25'].map((id) => {
      const e = get(id).el;
      return {
        id,
        span: centralSpan(e),
        central: lines(trace(e, (t) => centralPoint(e, t), 1 / 20)),
        north: lines(trace(e, (t) => limitPoint(e, t, true, 1), 1 / 20, -1, 1)),
      };
    }),
  'path/riseSetCurves': () =>
    ['2026-2-17'].map((id) => ({
      id,
      c: lines(riseSetCurves(get(id).el, get(id).el.dt, 1 / 20)),
    })),
  'path/outerCurves': () => lines(outerCurves(get('2023-10-14').el)),

  /* shade */
  'shade/limbAlpha residualFlux': () => ({
    alpha: [0.4, 0.55, 0.7, 1.6].map(limbAlpha),
    ALPHA_V,
    flux: [
      [1, 1.02, 0],
      [1, 1.02, 0.01],
      [1, 1.02, 0.03],
      [1, 1.02, 0.0199],
      [1, 1.02, 0.5],
      [1, 1.02, 2.05],
      [1, 0.95, 0.04],
      [1, 0.95, 0.9],
      [1, 0.95, 1.94],
    ].map(([s, m, d]) => residualFlux(s, m, d)),
    other: [0, 1, -0.3].map((a) => residualFlux(1, 1.02, 0.02, a)),
  }),
  'shade/snapAt magAt spotAt': () => {
    const { el } = get('2024-4-8'),
      snaps = [-1, 0, 1].map((t) => snapAt(el, t)),
      pts: Vec3[] = SITES.map(([, s]) => observerXYZ(s.lat, s.lon, s.h));
    return {
      snaps,
      mags: snaps.map((s) => pts.map((p) => magAt(s, p))),
      mag0: pts.map((p) => magAt(snaps[1], p, -2)),
      spots: pts.map((p) => spotAt(snaps[1], p)),
      spotAlpha: spotAt(snaps[1], pts[0], 0.2),
    };
  },
  'shade/maxMagnitudeGrid': () => {
    const { el } = get('2024-4-8'),
      lats = Float64Array.from({ length: 7 }, (_, i) => (-60 + i * 25) * DEG),
      lons = Float64Array.from({ length: 12 }, (_, i) => (-180 + i * 30) * DEG);
    return {
      grid: maxMagnitudeGrid(el, lats, lons, el.dt, 40),
      all: maxMagnitudeGrid(el, lats, lons, el.dt, 40, -2),
    };
  },
  'shade/fluxLUT fluxAt': () => {
    const { el } = get('2024-4-8'),
      lut = fluxLUT(snapAt(el, 0)),
      pts: Vec3[] = SITES.map(([, s]) => observerXYZ(s.lat, s.lon, s.h));
    return { table: lut.table, flux: pts.map((p) => fluxAt(lut, p)), alpha: fluxLUT(snapAt(el, 0), 0.1).table };
  },

  /* solar */
  'solar/sunAxisPA': () =>
    [2415020, 2451545, 2460409.2, 2461260, 2488069.5, 1721058].map((jd) => ({ jd, pa: sunAxisPA(jd) })),
  'solar/activityOf': () =>
    [1980, 2000, 2019.96, 2022, 2024, 2025.5, 2030.8, 2031, 1500.3, -300.7].map((y) => ({ y, a: activityOf(y) })),
};

export default scenes;
