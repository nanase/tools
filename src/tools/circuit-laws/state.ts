/** 画面の状態と、そこから決まる値 */
import { type Edge, placed } from './edit';
import type { Law } from './format';
import { at, type Geo, type Pt, pads } from './geo';
import type { Arm } from './law-current';
import type { Point } from './law-ohm';
import type { Hop } from './law-voltage';
import type { Loop } from './loops';
import { col, degree, flows, type Kind, type Part, row, solve } from './net';

/** ドラッグ中の部品 */
export interface Drag {
  kind: Kind;
  /** 回路から動かしている部品。一覧から出したものなら null */
  id: string | null;
  /** 指の位置で置ける場所 */
  to: Edge | null;
  /** 指の位置にある、ほかの部品の場所 */
  full: Edge | null;
  /** 取り外す場所の上にいる */
  out: boolean;
}
export const S = {
  parts: [] as Part[],
  sol: solve([]),
  rings: [] as Loop[],
  law: 'ohm' as Law,
  /** オームの法則を見る抵抗器 */
  pick: '',
  /** 値を変える部品 */
  cur: '',
  /** 電流則を見る分岐点。−1 なら分岐点がない */
  node: -1,
  /** 電圧則を見る閉回路の番号 */
  ring: 0,
  /** 電流と電圧を見る導線 */
  spot: '',
  /** 変えた値の行き先。少しの時間をかけて近づける */
  aim: new Map<string, number>(),
  /** 抵抗を変える前の値と、変えてからの時間 [s]。続けて変えたときは最初の値を残す */
  was: null as (Point & { t: number }) | null,
  /** 電圧を測る 2 つの端子（赤・黒）。null なら選んだ抵抗器の両端 */
  pins: null as [number, number] | null,
  /** 動かしている測る点と、図の中の位置 [px] */
  hold: null as { k: 0 | 1; x: number; y: number } | null,
  /** 1 周の中の位置。1 を超えた分は、次の 1 周までの待ち時間 */
  lap: 0,
  build: false,
  /** 次に置くもの。新しい部品の種類か、回路の中の部品（@ と id） */
  hand: 'res' as Kind | `@${string}`,
  drag: null as Drag | null,
  geo: { dx: 130, dy: 190 } as Geo,
};

export const byId = (id: string): Part | undefined => S.parts.find((p) => p.id === id);
export const degreeOf = (n: number): number => degree(S.parts, n);
export const currentOf = (p: Part): number => S.sol.i.get(p.id) ?? 0;
export const goal = (p: Part): number => S.aim.get(p.id) ?? p.v;
/** 絵にするときの部品。値は行き先にする */
export const target = (p: Part): Part => ({ ...p, v: goal(p) });
/** 図に描く部品。ドラッグ中は、置いたときの姿にする */
export function visible(): Part[] {
  const { drag, parts } = S;
  if (!drag) return parts;
  const rest = parts.filter((p) => p.id !== drag.id);
  return drag.to ? [...rest, placed(parts, drag.kind, drag.to, drag.id ? byId(drag.id) : undefined)] : rest;
}

/** 分岐点から、次の部品か分岐点まで */
export interface Way extends Arm {
  path: Pt[];
}
export function ways(n: number): Way[] {
  return flows(S.parts, S.sol, n).map(({ p, i }) => {
    const path: Pt[] = [at(S.geo, n)];
    let q = p,
      m = n;
    for (let k = 0; k < S.parts.length; k++) {
      const o = q.a === m ? q.b : q.a;
      if (q.k !== 'wire') {
        const [a, b] = pads(target(q), S.geo);
        path.push(q.a === m ? a : b);
        break;
      }
      path.push(at(S.geo, o));
      const next = degreeOf(o) === 2 ? S.parts.find((z) => z !== q && (z.a === o || z.b === o)) : undefined;
      if (!next) break;
      [q, m] = [next, o];
    }
    const o = p.a === n ? p.b : p.a;
    return { id: q.id, d: [Math.sign(col(o) - col(n)), Math.sign(row(o) - row(n))], i, path };
  });
}
/** 見ている閉回路の、部品ごとの電圧の変化 */
export const hops = (): Hop[] =>
  (S.rings[S.ring]?.steps ?? []).map((s) => ({
    id: s.p.id,
    dv: S.sol.v[s.to] - S.sol.v[s.from],
    wire: s.p.k === 'wire',
  }));
