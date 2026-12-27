/**
 * バスの図の配置（DOM に依存しない）: 機器の基板と IC、線、端子から線までの配線、ビットの通り道の座標。
 * 広い画面は機器を横 1 列に並べて線を奥に通し、狭い画面は縦に積んで線を左に通す
 */
import type { Level } from './bus';
import type { BusView, LineId } from './view';

export type P2 = readonly [number, number];
/** 縦に積む配置にする幅 */
export const COL_W = 558;
/** 縦に積んだときの高さ。デイジーチェーンは LED の行の分だけ高い */
export const colHeight = (chain: boolean): number => (chain ? 364 : 340);
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 8 個のマスと、右隣の入口の 1 マス */
export interface RegGeo {
  x: number;
  y: number;
  cs: number;
  p: number;
  mid: number;
  /** 出口（0 番のマス）と入口のマスの中心 */
  out: number;
  slot: number;
}
export interface DevGeo {
  board: Box;
  chip: Box;
  R: RegGeo;
}
/** 線の 1 区間。at は線の位置、a〜b は線に沿った範囲、on は使っている範囲 */
export interface Run {
  id: LineId;
  name: string;
  v: Level;
  /** 送り主がスレーブの、機器の間のつなぎ */
  link: boolean;
  at: number;
  a: number;
  b: number;
  on: readonly [number, number] | null;
}
/** IC の端子から線までの配線 */
export interface Tap {
  run: Run;
  dev: number;
  kind: 'stub' | 'in' | 'out';
  /** 線に沿った位置 */
  at: number;
  on: boolean;
  /** 出口が線につながっている（kind が out のときだけ意味を持つ） */
  live: boolean;
  /** IC の端子から線へ向かう順 */
  pts: P2[];
}
export interface Plan {
  col: boolean;
  w: number;
  h: number;
  /** 並び順（左から、または上から）の機器の番号 */
  order: number[];
  /** 機器の番号の順 */
  devs: DevGeo[];
  runs: Run[];
  taps: Tap[];
  /** src から dst へのビットの通り道 */
  path(src: number, dst: number): P2[];
}
/** 横に並べる配置の寸法 */
export interface RowSpec {
  edge: number;
  gap: number;
  /** 線の名前を書く、マスタの左の幅 */
  lead: number;
  /** 線の位置（奥から） */
  lanes: number[];
  board: readonly [number, number];
  chip: readonly [number, number];
  /** IC の縁とマスの間 */
  pad: number;
  /** マスの列の上端 */
  reg: number;
  csMax: number;
}
/** 縦に積む配置の寸法 */
export interface ColSpec {
  edge: number;
  /** 線の位置（左から）と、機器の間のつなぎの位置 */
  lanes: number[];
  link: number;
  /** 基板の上端と高さ。先頭がマスタ */
  rows: readonly (readonly [number, number])[];
  /** IC の左右の縁 */
  chip: readonly [number, number];
  /** 基板の上端から IC の上端・IC の高さ・入口と出口の配線・マスの列・SCK と CS の配線 */
  top: number[];
  chipH: number;
  inAt: number;
  outAt: number;
  reg: number;
  stubs: readonly [number, number];
  /** マスタの SCK と CS は本数が多いので、広く取る */
  stubsM: readonly [number, number];
  pad: number;
  csMax: number;
}
const GAP = 0.1;
const regGeo = (x: number, y: number, cs: number): RegGeo => {
  const p = cs + Math.max(1, cs * GAP);
  return { x, y, cs, p, mid: y + cs / 2, out: x + cs / 2, slot: x + 8 * p + cs / 2 };
};
const fitCell = (room: number, max: number) => Math.min(max, room / (9 + 8 * GAP));

/** 端子の並び: [線の番号, 位置, 使っているか, 種類]。線の番号の -1 は前の機器からのつなぎ、-2 は次の機器へのつなぎ */
interface Pins {
  dev: number;
  lane: number;
  kind: Tap['kind'];
  on: boolean;
}
function pinsOf(v: BusView): Pins[] {
  const out: Pins[] = [];
  for (const d of v.devs) {
    const { i, on } = d;
    if (!i) {
      out.push({ dev: 0, lane: 1, kind: 'out', on }, { dev: 0, lane: 2, kind: 'in', on });
      for (let k = 0; k < v.lines.length; k++)
        if (k === 0 || k > 2) out.push({ dev: 0, lane: k, kind: 'stub', on: k === 0 || v.chain || v.devs[k - 2].on });
      continue;
    }
    out.push({ dev: i, lane: 0, kind: 'stub', on }, { dev: i, lane: v.chain ? 3 : 2 + i, kind: 'stub', on });
    out.push({ dev: i, lane: v.chain && i > 1 ? -(i - 1) : 1, kind: 'in', on });
    out.push({ dev: i, lane: v.chain && i < 3 ? -i : 2, kind: 'out', on });
  }
  return out;
}
/** 端子の位置から、線の区間を作る。lane が負のものは、機器の間のつなぎ（番号は送る側） */
function build(
  v: BusView,
  pins: (Pins & { at: number; pts: (to: number) => P2[] })[],
  laneAt: (k: number) => number,
): { runs: Run[]; taps: Tap[] } {
  const runs = new Map<number, Run>();
  for (const k of new Set(pins.map((p) => p.lane))) {
    const mine = pins.filter((p) => p.lane === k),
      at = mine.map((p) => p.at),
      on = mine.filter((p) => p.on).map((p) => p.at),
      line = v.lines[k],
      link = v.links.find((l) => l.lane === -1 && l.src === -k);
    runs.set(k, {
      id: line?.id ?? 'miso',
      name: line?.name ?? '',
      v: line?.v ?? link?.v ?? 'z',
      link: k < 0,
      at: laneAt(k),
      a: Math.min(...at),
      b: Math.max(...at),
      on: on.length > 1 ? [Math.min(...on), Math.max(...on)] : null,
    });
  }
  const taps = pins.flatMap((p): Tap[] => {
    const run = runs.get(p.lane);
    return run
      ? [
          {
            run,
            dev: p.dev,
            kind: p.kind,
            at: p.at,
            on: p.on,
            live: p.kind !== 'out' || v.devs[p.dev].out,
            pts: p.pts(run.at),
          },
        ]
      : [];
  });
  return { runs: [...runs.values()], taps };
}
const bitPath =
  (taps: Tap[], devs: DevGeo[]) =>
  (src: number, dst: number): P2[] => {
    const o = taps.find((t) => t.dev === src && t.kind === 'out'),
      i = taps.find((t) => t.dev === dst && t.kind === 'in');
    if (!o || !i) return [];
    const a = devs[src].R,
      b = devs[dst].R;
    return [[a.out, a.mid], ...o.pts, ...[...i.pts].reverse(), [b.slot, b.mid]];
  };

export function rowPlan(v: BusView, w: number, h: number, S: RowSpec): Plan {
  const order = v.chain ? [0, 3, 2, 1] : [0, 1, 2, 3],
    u = (w - 2 * S.edge - 3 * S.gap - S.lead) / 4,
    devs: DevGeo[] = [];
  let x = S.edge;
  order.forEach((i, k) => {
    const lead = k ? 0 : S.lead,
      chip = { x: x + lead, y: S.chip[0], w: u, h: S.chip[1] - S.chip[0] },
      cs = fitCell(chip.w - 2 * S.pad, S.csMax),
      rw = cs * (9 + 8 * GAP);
    devs[i] = {
      board: { x, y: S.board[0], w: u + lead, h: S.board[1] - S.board[0] },
      chip,
      R: regGeo(chip.x + (chip.w - rw) / 2, S.reg, cs),
    };
    x += u + lead + S.gap;
  });
  const pins = pinsOf(v),
    stubs = (d: number) => pins.filter((p) => p.dev === d && p.kind === 'stub');
  const { runs, taps } = build(
    v,
    pins.map((p) => {
      const { R, chip } = devs[p.dev],
        st = stubs(p.dev),
        at =
          p.kind === 'in'
            ? R.slot
            : p.kind === 'out'
              ? R.out
              : R.out + (R.slot - R.out) * ((st.indexOf(p) + 1) / (st.length + 1));
      return {
        ...p,
        at,
        pts: (to: number): P2[] => [
          [at, chip.y],
          [at, to],
        ],
      };
    }),
    /* 機器の間のつなぎは MISO の線の続きを使う */
    (k) => S.lanes[k < 0 ? 2 : k],
  );
  return { col: false, w, h, order, devs, runs, taps, path: bitPath(taps, devs) };
}

export function colPlan(v: BusView, w: number, h: number, S: ColSpec): Plan {
  const order = [0, 1, 2, 3],
    devs = order.map((_, k): DevGeo => {
      const [y, bh] = S.rows[k],
        chip = { x: S.chip[0], y: y + S.top[k], w: S.chip[1] - S.chip[0], h: S.chipH },
        cs = fitCell(chip.w - 2 * S.pad, S.csMax);
      return {
        board: { x: S.edge, y, w: w - 2 * S.edge, h: bh },
        chip,
        R: regGeo(chip.x + (chip.w - cs * (9 + 8 * GAP)) / 2, chip.y + S.reg, cs),
      };
    });
  const pins = pinsOf(v),
    { runs, taps } = build(
      v,
      pins.map((p) => {
        const { R, chip } = devs[p.dev],
          st = pins.filter((q) => q.dev === p.dev && q.kind === 'stub'),
          j = st.indexOf(p),
          su = p.dev ? S.stubs : S.stubsM,
          at =
            chip.y +
            (p.kind === 'in'
              ? S.inAt
              : p.kind === 'out'
                ? S.outAt
                : su[0] + ((su[1] - su[0]) * j) / Math.max(1, st.length - 1)),
          u = p.kind === 'in' ? R.slot : p.kind === 'out' ? R.out : chip.x;
        return {
          ...p,
          at,
          pts: (to: number): P2[] => [...(p.kind === 'stub' ? [] : [[u, at] as P2]), [chip.x, at], [to, at]],
        };
      }),
      (k) => (k < 0 ? S.link : S.lanes[k]),
    );
  return { col: true, w, h, order, devs, runs, taps, path: bitPath(taps, devs) };
}

/** 折れ線の上で u（0〜1）の位置 */
export function along(pts: readonly P2[], u: number): P2 {
  const len = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let q = Math.max(0, Math.min(1, u)) * len.reduce((a, l) => a + l, 0);
  for (let i = 0; i < len.length; i++) {
    if (q <= len[i] && len[i] > 0) {
      const f = q / len[i],
        [a, b] = [pts[i], pts[i + 1]];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    q -= len[i];
  }
  return pts[pts.length - 1];
}
