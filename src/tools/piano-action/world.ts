/**
 * 88 鍵のアクションの立体。形は初めに 1 回だけ作り、毎コマは位置と角度だけを変える。
 * 整調を変えると位置の変わる部品だけを、動いている鍵ではレペティションスプリングだけを作り直す
 */
import { type Build, pickParts, RG } from './build';
import { gp, type Pose, pose, type Rig } from './model';
import type { Inst, Scene } from './scene';
import { LOD, type P2 } from './shape';
import { hammer, jack, rep, spring, whippen } from './solid-action';
import { DL, damperHead, damperLever } from './solid-damper';
import { fixed, rails, SROD, strings } from './solid-frame';
import { BLACK, check, key, keyKind, keyZ } from './solid-key';

/* ---------- 鍵の並び ---------- */
export const KEYS88 = 88;
/** ダンパーの付く鍵の数（低い方から）。出典がなく、仮に決めた値（SOURCES.md） */
export const DAMPERS = 70;
/** 弦と金具の切れ目。ここで部品の間を空ける */
const BREAK = [0, 26, 50, 70, 88];
const ACT = Array.from({ length: KEYS88 }, (_, n) => {
  const k = BREAK.findIndex((b, i) => n >= b && n < BREAK[i + 1]),
    a = keyZ(BREAK[k]),
    c = keyZ(BREAK[k + 1] - 1),
    /* 切れ目の側の端だけを 3.1 mm ずつ寄せる */
    lo = k > 0 ? 3.1 : 0,
    hi = k < 3 ? 3.1 : 0,
    t = (n - BREAK[k]) / (BREAK[k + 1] - 1 - BREAK[k]);
  return a - lo + (c - a + lo + hi) * t;
});
/** 鍵 n（0〜87）のアクションの z [mm]。鍵の前の並び（keyZ）とは少しずれる */
export const actZ = (n: number): number => ACT[n];
const BRACKETS = BREAK.map((b, i) =>
  i === 0 ? keyZ(0) + 17 : i === 4 ? keyZ(KEYS88 - 1) - 17 : (ACT[b - 1] + ACT[b]) / 2,
);
export const isBlack = (n: number): boolean => BLACK.includes((n + 9) % 12);

/* ---------- 部品の動き ---------- */
/** 鍵を押す前の、ダンパーレバーの先とクッションの高さ [mm] と、軸から先までの長さ・軸からブロックまでの長さ [mm] */
const REST_Y = 18.3,
  LEVER = 330,
  ARM = 62;
/**
 * ダンパーレバーの角度とダンパーの上がり [mm]。鍵の後ろのクッションが当たってから上がる。
 * lift はペダルで上げた量 [mm]
 */
export function damp(P: Pose, lift = 0): { a: number; up: number } {
  const [x, y] = gp(P, 'key', [-0.228, 0.0207]),
    a = Math.max(Math.max(0, y * 1000 - REST_Y) / (LEVER + x * 1000), lift / ARM);
  return { a, up: a * ARM };
}
/** レペティションスプリングの両端（レペティションレバーの溝・ジャックの糸）をウィッペンの座標で */
export function springEnds(q: ArrayLike<number>): [P2, P2] {
  const turn = (o: P2, t: number, p: P2): P2 => [
    o[0] + Math.cos(t) * p[0] - Math.sin(t) * p[1],
    o[1] + Math.sin(t) * p[0] + Math.cos(t) * p[1],
  ];
  return [turn([48.3, 27.5], q[3], [21, -3.9]), turn([98.9, -3.5], q[2], [-2.2, 15])];
}
/** ペダルの動き。up はダンパーペダルで上がる量 [mm]、rod はソステヌートロッドの回転（0〜1）、side はアクションの横のずれ [mm] */
export interface Pedals {
  up: number;
  rod: number;
  side: number;
}
/** リフティングレールがダンパーレバーに触れるまでのすき間 [mm] */
const GAP = 1.5;

/* ---------- 部品の分け方 ---------- */
/** ソフトペダルで横へ動かない部品 */
const STAY = new Set(['dflange', 'dfscrew', 'keybed', 'grail', 'dstop', 'dsfelt', 'drail']);
/** ダンパーペダルで上がる部品 */
const LIFT = new Set(['lrail', 'lrfelt']);
/** ダンパーのある鍵だけにある、動かない部品 */
const DAMPER_ONLY = new Set(['grail', 'lrail', 'lrfelt', 'dstop', 'dsfelt', 'drail', 'srod', 'dflange', 'dfscrew']);
/** ダンパーのある鍵だけにある部品か */
export const forDamper = (id: string, body: string): boolean =>
  body === 'dlever' || body === 'dhead' || DAMPER_ONLY.has(id);
const ACTION = ['key', 'whippen', 'jack', 'rep', 'hammer'] as const;
/** 1 鍵ごとに置く形の id。細かい形と、後ろに . を付けた粗い形がある */
const PER_KEY = [
  'whippen',
  'jack',
  'rep',
  'hammer',
  'dlever',
  'dhead',
  'check',
  'spring',
  'fixed00',
  'fixed01',
  'fixed10',
  'fixed11',
  'dfix',
  ...Array.from({ length: 14 }, (_, i) => `key${i}`),
].flatMap((i) => [i, `${i}.`]);

/** 整調でずれる部品を、標準からのずれに合わせる。変わったら true */
function shift(rig: Rig, std: Rig): boolean {
  const old = JSON.stringify(RG),
    d = (a: number, b: number) => (a - b) * 1000;
  RG.str = d(rig.str, std.str);
  RG.button = d(rig.button, std.button);
  RG.drop = d(rig.dropY, std.dropY);
  RG.front = d(rig.front, std.front);
  RG.cx = d(rig.check[0], std.check[0]);
  RG.cy = d(rig.check[1], std.check[1]);
  return JSON.stringify(RG) !== old;
}

/** 見せる鍵の範囲 from〜to と、そのうち細かい形で描く範囲 hi0〜hi1 */
export interface Span {
  from: number;
  to: number;
  hi0: number;
  hi1: number;
}
/** 1 コマの置き方 */
export interface Placing {
  span: Span;
  /** 動いている鍵の姿勢 */
  move: ReadonlyMap<number, ArrayLike<number>>;
  /** ペダルで上げたダンパーの量 [mm] */
  lift: (n: number) => number;
  /** 1 鍵だけを見せるとき、その鍵 */
  one: number | null;
  ped: Pedals;
  /** 弦の揺れ [mm] */
  pluck?: ReadonlyMap<number, number>;
  /** 弦を描くか */
  strings?: boolean;
}

export class World {
  private rest: Pose | null = null;
  /** ばねを作ってある、動いている鍵 */
  private readonly spun = new Set<number>();
  private railKey = '';
  constructor(private readonly sc: Scene) {}

  /** 整調 rig と静止の姿勢 q0 に合わせて形を作る。std は標準の整調 */
  setRig(rig: Rig, q0: ArrayLike<number>, std: Rig): void {
    const first = !this.rest,
      moved = shift(rig, std);
    this.rest = pose(q0);
    if (!first && !moved) return;
    for (const lo of [false, true]) {
      LOD.lo = lo;
      const put = (id: string, b: Build) => this.sc.mesh(lo ? `${id}.` : id, b);
      if (first) {
        for (let v = 0; v < 14; v++) put(`key${v}`, key(v));
        put('whippen', whippen());
        put('jack', jack());
        put('rep', rep());
        put('hammer', hammer());
        put('dlever', damperLever());
      }
      put('check', check());
      put('spring', spring(...springEnds(q0)));
      put('dhead', damperHead());
      for (const d of [0, 1])
        for (const b of [0, 1]) {
          const f = fixed(!!d, !!b);
          put(
            `fixed${d}${b}`,
            pickParts(f, 'fixed', (i) => !STAY.has(i)),
          );
          if (d && !b)
            put(
              'dfix',
              pickParts(f, 'fixed', (i) => STAY.has(i)),
            );
        }
    }
    LOD.lo = false;
  }

  /** 部品の位置を並べる */
  place(p: Placing): void {
    const { rest } = this;
    if (!rest) return;
    const { span } = p;
    for (const n of this.spun)
      if (!p.move.has(n) || n < span.from || n > span.to) {
        this.sc.drop(`spring${n}`);
        this.spun.delete(n);
      }
    const list = new Map<string, Inst[]>(PER_KEY.map((i) => [i, []]));
    for (let n = span.from; n <= span.to; n++) this.placeKey(p, n, rest, list);
    for (const [id, l] of list) this.sc.place(id, l);
    this.placeRails(p);
  }
  private placeKey(p: Placing, n: number, rest: Pose, list: Map<string, Inst[]>): void {
    const { ped, span } = p,
      q = p.move.get(n),
      P = q ? pose(q) : rest,
      z = ACT[n],
      fine = n >= span.hi0 && n <= span.hi1,
      add = (id: string, i: Inst) => list.get(fine ? id : `${id}.`)?.push(i);
    for (const b of ACTION) {
      const isKey = b === 'key',
        i: Inst = {
          x: P.o[b][0] * 1000,
          y: P.o[b][1] * 1000,
          a: P.a[b],
          z: (isKey ? keyZ(n) : 0) - ped.side,
          dz: isKey ? z - keyZ(n) : z,
          n,
        };
      add(isKey ? `key${keyKind(n)}` : b, i);
      if (isKey) add('check', i);
      if (b !== 'whippen') continue;
      if (q) {
        this.sc.mesh(`spring${n}`, spring(...springEnds(q)), [i]);
        this.spun.add(n);
      } else add('spring', i);
    }
    const g: Inst = { x: 0, y: 0, a: 0, z: 0, dz: z, n },
      d = n < DAMPERS;
    add(`fixed${d ? 1 : 0}${isBlack(n) ? 1 : 0}`, { ...g, z: -ped.side });
    if (!d) return;
    const D = damp(P, p.lift(n));
    add('dfix', g);
    add('dlever', { ...g, x: DL.x, y: DL.y, a: D.a });
    add('dhead', { ...g, y: D.up });
  }
  /** 全体に通る部品と弦。見せる範囲に合わせて切る */
  private placeRails({ span, one, ped, pluck, strings: show = true }: Placing): void {
    const { sc } = this,
      key = `${span.from},${span.to},${one},${RG.str.toFixed(2)}`;
    if (key !== this.railKey) {
      this.railKey = key;
      this.buildRails(span, one);
    }
    const r: Inst = { x: 0, y: 0, a: 0, z: 0, dz: 0, n: -1 };
    sc.place('rails', [{ ...r, z: -ped.side }]);
    sc.place('stay', [r]);
    sc.place('lrail', [{ ...r, y: ped.up > 0 ? GAP + ped.up * 0.81 : 0 }]);
    sc.place('srod', [{ ...r, x: SROD.x, y: SROD.y, a: (ped.rod * Math.PI) / 2 }]);
    for (let n = 0; n < KEYS88; n++)
      sc.place(
        `str${n}`,
        show && n >= span.from && n <= span.to ? [{ ...r, y: RG.str + (pluck?.get(n) ?? 0), n }] : [],
      );
  }
  private buildRails({ from, to }: Span, one: number | null): void {
    const { sc } = this,
      z0 = one !== null ? ACT[one] - 9 : to === KEYS88 - 1 ? keyZ(to) - 20 : ACT[to] - 9,
      z1 = one !== null ? ACT[one] + 9 : from === 0 ? keyZ(0) + 20 : ACT[from] + 9,
      has = from < DAMPERS,
      /* ダンパーのレールは、ダンパーのある所まで */
      dz = !has ? z1 - 0.1 : to >= DAMPERS ? ACT[DAMPERS - 1] - 8 : z0,
      all = rails(z0, z1, one !== null ? [] : BRACKETS.filter((z) => z > z0 && z < z1), dz),
      put = (id: string, keep: (i: string) => boolean) =>
        sc.mesh(
          id,
          pickParts(all, 'rail', (i) => keep(i) && (has || !DAMPER_ONLY.has(i))),
        );
    put('rails', (i) => !STAY.has(i) && !LIFT.has(i) && i !== 'srod');
    put('stay', (i) => STAY.has(i));
    put('lrail', (i) => LIFT.has(i));
    put('srod', (i) => i === 'srod');
    if (sc.has('str0')) return;
    for (let n = 0; n < KEYS88; n++) {
      const wound = n < 26;
      sc.mesh(
        `str${n}`,
        strings([{ z: ACT[n], n: n < 10 ? 1 : wound ? 2 : 3, r: wound ? 2.4 - n * 0.05 : 0.55, wound }]),
      );
    }
  }
}
