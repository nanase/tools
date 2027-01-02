import { CONTACTS, Q_FIG } from '../../../src/lib/cards/shared/piano-action-geom';
import type { P3 } from '../../../src/lib/gfx/solid';
import { PARTS } from '../../../src/tools/piano-action/build';
import { Camera, type Preset } from '../../../src/tools/piano-action/camera';
import { type DimBox, dimFont, dimOf, dimText, paintDim, placeDim } from '../../../src/tools/piano-action/dims';
import { emphOf, REG_PARTS } from '../../../src/tools/piano-action/focus';
import { contacts, paintContacts } from '../../../src/tools/piano-action/marks';
import { pose, REG0, type Reg, rigOf } from '../../../src/tools/piano-action/model';
import type { RegKey } from '../../../src/tools/piano-action/params';
import type { Emph } from '../../../src/tools/piano-action/scene';
import { STRIDE } from '../../../src/tools/piano-action/shape';
import { FRAME, fnAt, headSpeed, qAt, type Run, simulate, type TouchKind } from '../../../src/tools/piano-action/sim';
import { spotsOf } from '../../../src/tools/piano-action/spots';
import { events, stages } from '../../../src/tools/piano-action/stages';
import { damp } from '../../../src/tools/piano-action/world';
import { type FakeScene, placing, world } from '../../piano-action-helpers';
import { canvas, type Scenes } from '../support';
import type { Tolerances } from '../tolerant';

/** C4。ダンパーがあり、弦は 3 本の白鍵 */
const KEY = 39;
/** 段階の代表の時刻（steps.ts の keyTime を簡略にした、段階の 85 %） */
const repT = (t0: number, t1: number) => t0 + (t1 - t0) * 0.85;
/** 小数 7 桁まで残す。0 になるはずの値に付く 1e-14 ほどの誤差を消す */
const fix = (v: number) => Math.round(v * 1e7) / 1e7 + 0;
/** 目立たせる部品の id */
const lit = (e: Emph | null) =>
  e &&
  `${e.fade}: ${PARTS.filter((d) => (e.keep[d.no >> 5] >> (d.no & 31)) & 1)
    .map((d) => d.id)
    .join(' ')}`;
/** 置いた部品の位置と角度 */
const placed = (sc: FakeScene) =>
  Object.fromEntries(
    [...sc.items]
      .filter(([, s]) => s.at.length)
      .map(([id, s]) => [id, s.at.map((i) => [fix(i.x), fix(i.y), fix(i.a), fix(i.z + i.dz)])]),
  );
/** 部品ごとの、三角形の数と占める範囲 [mm] */
function sizes(sc: FakeScene) {
  const o: Record<string, { n: number; lo: number[]; hi: number[] }> = {};
  for (const { d, at } of sc.items.values()) {
    if (!at.length) continue;
    for (let i = 0; i < d.length; i += STRIDE) {
      const { id } = PARTS[d[i + 6]];
      o[id] ??= { n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
      const b = o[id];
      b.n += 1 / 3;
      for (const k of [0, 1, 2]) {
        b.lo[k] = Math.min(b.lo[k], d[i + k]);
        b.hi[k] = Math.max(b.hi[k], d[i + k]);
      }
    }
  }
  return Object.fromEntries(Object.entries(o).map(([id, b]) => [id, [Math.round(b.n), ...b.lo, ...b.hi]]));
}
/** 正面から見た、1 mm が 2 px の図 */
const front = (p: P3) => [(p[0] + 360) * 2, 440 - p[1] * 2] as const;

/**
 * 打鍵（強く・連打）と整調を外した 2 例を、段階ごとの部品の位置・接触・強調にする。
 * 姿勢は加速の途中から環境で 1e-5 rad ほど違い、チェックの後は静止に戻るかまで変わる（calcs/piano-action.ts の tolerance）。
 * そこで、チェックまでの段階だけを残す（後ろの段階の並びは calcs/piano-action.ts と piano-action.test.ts で見る）。
 * 打弦の無い例（far-string）は、鍵を押している間ずっと接触が付いたり離れたりするので、動き出す前までにする
 */
function strike(kind: TouchKind, reg: Reg) {
  const R: Run = simulate(kind, reg),
    E = events(R),
    L = stages(R, E),
    end = E.strikes.length ? (E.check ?? E.release) : E.move,
    { w, sc } = world(reg);
  w.setRig(R.rig, R.q0, rigOf(REG0, R.q0));
  return {
    events: {
      move: E.move,
      letoff: E.letoff,
      check: E.check,
      release: E.release,
      strikes: E.strikes.filter((x) => x.t <= end).length,
    },
    stages: L.filter((s) => s.t1 <= end).map((s) => {
      const i = Math.round(repT(s.t0, s.t1) / FRAME),
        q = qAt(R, i);
      w.place(placing(KEY, { move: new Map([[KEY, q]]) }));
      return {
        id: s.id,
        t: [s.t0, s.t1],
        v: headSpeed(R, i),
        lit: lit(emphOf(KEY, null, s.id)),
        damper: fix(damp(pose(q)).up),
        placed: placed(sc),
        contacts: contacts(
          pose(q),
          R.rig,
          (c) => fnAt(R, i, c),
          (x, y) => front([x, y, 0]),
        ).map((m) => [CONTACTS.findIndex((c) => c.n === m.n), fix(m.x), fix(m.y)]),
      };
    }),
  };
}

export default (): Scenes => ({
  forte: () => strike('forte', REG0),
  rep: () => strike('rep', REG0),
  'far-string': () => strike('forte', { ...REG0, blow: 0.056, letoff: 0.004 }),
  'weak-spring': () => strike('rep', { ...REG0, spring: 0.5, drop: 0.006 }),
  /* 部品の形。白鍵・黒鍵と、ダンパーのない鍵 */
  solids: () => {
    const { w, sc } = world();
    return [39, 40, 80].map((n) => {
      w.place(placing(n));
      return sizes(sc);
    });
  },
  /* 88 鍵の並びと、3 本のペダル */
  all: () => {
    const { w, sc } = world();
    w.place(placing(null, { ped: { up: 5, rod: 1, side: 2.6 }, lift: () => 5 }));
    const at = (id: string) => sc.items.get(id)?.at.map((i) => i.z + i.dz);
    return {
      keys: sc.keys().size,
      hammers: at('hammer.'),
      dampers: at('dhead.'),
      rails: ['rails', 'stay', 'lrail', 'srod'].map((id) => sc.items.get(id)?.at),
    };
  },
  /* 4 つの視点。広い図と狭い図 */
  views: () =>
    [
      [1146, 540],
      [378, 340],
    ].map(([w, h]) =>
      [false, true].flatMap((one) =>
        (['all', 'ob', 'near', 'side'] as Preset[]).map((p) => {
          const c = Object.assign(new Camera(() => ({ x: 0, y: 0, w, h })), { w, h, n: KEY, one });
          c.go(p, true);
          return [p, c.now.az, c.now.el, c.now.r, ...c.now.t, c.mm];
        }),
      ),
    ),
  /* 名前を添える点。静止と、分解したとき */
  spots: () => [0, 1].map((boom) => Object.fromEntries(spotsOf(KEY, Q_FIG, boom).map((s) => [s.id, [...s.p]]))),
  /* 整調の行を指したとき */
  rows: () =>
    (Object.keys(REG_PARTS) as RegKey[]).map((k) => {
      const v = REG0[k] * 1000,
        d = dimOf(k, v, rigOf(REG0, Q_FIG), Q_FIG);
      return {
        lit: lit(emphOf(KEY, k, 'acc')),
        dim: d && placeDim(d, k, dimText(k, v), 0, front, { x: 0, y: 0, w: 1146, h: 540 }, 1146, 120),
      };
    }),
  /* 2D のキャンバスへ描く手順。座標は決めた値なので、環境で変わらない */
  over: () => {
    const g = canvas(600, 300).getContext('2d') as unknown as CanvasRenderingContext2D;
    paintContacts(
      g,
      [
        { n: 1, f: 4, x: 100, y: 50 },
        { n: 2, f: 100, x: 200, y: 60 },
      ],
      1,
    );
    const box: DimBox = {
      lines: [
        [[10, 20], [60, 20], 1],
        [[40, 20], [40, 90], 1.5],
      ],
      heads: [
        [
          [40, 20],
          [36.5, 28],
          [43.5, 28],
        ],
      ],
      text: '打弦距離 48.0 mm',
      box: [46, 45, 170, 65],
    };
    paintDim(g, box, dimFont('monospace'));
  },
});

/**
 * 姿勢の環境の差（1e-5 rad ほど）が位置まで広がる。超越関数の結果を 1 ulp ずらした 20 回の計算で、要った許容は 3e-3 まで
 * （要ったのは、0 に近い角度と、上がり始めのダンパーの高さ）
 */
export const tolerance: Tolerances = { forte: 0.01, rep: 0.01, 'far-string': 0.01, 'weak-spring': 0.01 };
