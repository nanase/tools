/**
 * 論理ゲートのページの計算: 回路の進め方・真理値表・ハザード。
 * 計算はゲート 1 段の遅れを 1 として、すべてのゲートを同時に進める（単位遅延）。
 * 入力を変えた直後の途中の値と、落ち着くまでの段数・ハザードはこの進め方から出る
 */

import { GF, isGate } from './gates';
import { type Prepared, prep } from './layout';
import type { Bit, Sample } from './types';

export interface Sim {
  p: Prepared;
  /** ゲートの出力 */
  v: Record<string, Bit>;
  inp: Record<string, Bit>;
  val: (id: string) => Bit;
  /** 1 段進める。変わったゲートの数を返す */
  tick: () => number;
  /** 落ち着くまで進める。かかった段数（落ち着かなければ −1） */
  settle: (max?: number) => number;
}
export function makeSim(c: Sample): Sim {
  const p = prep(c);
  const v: Record<string, Bit> = {},
    inp: Record<string, Bit> = {};
  for (const g of p.gates) v[g.id] = c.init?.[g.id] ?? 0;
  for (const n of p.inputs) inp[n.id] = 0;
  const val = (id: string): Bit => {
    const n = p.N.get(id);
    if (!n) return 0;
    if (n.t === 'in') return inp[id];
    if (isGate(n.t)) return v[id];
    return val(n.ins[0].s);
  };
  const tick = (): number => {
    const nv: Record<string, Bit> = {};
    let ch = 0;
    for (const g of p.gates) {
      nv[g.id] = GF[g.t](g.ins.map((e) => val(e.s)));
      if (nv[g.id] !== v[g.id]) ch++;
    }
    Object.assign(v, nv);
    return ch;
  };
  const settle = (max = 120): number => {
    for (let k = 0; k < max; k++) if (!tick()) return k;
    return -1;
  };
  return { p, v, inp, val, tick, settle };
}

export interface TruthTable {
  ins: string[];
  outs: string[];
  rows: Record<string, Bit>[];
}
const ttCache = new Map<string, TruthTable>();
/** 真理値表（組み合わせ回路）。入力は定義の順で、先頭が上位のビット */
export function truthTable(c: Sample): TruthTable {
  const hit = ttCache.get(c.id);
  if (hit) return hit;
  const p = prep(c);
  const ins = p.inputs.map((n) => n.id),
    outs = p.outputs.map((n) => n.id),
    rows: Record<string, Bit>[] = [];
  for (let k = 0; k < 1 << ins.length; k++) {
    const s = makeSim(c),
      row: Record<string, Bit> = {};
    ins.forEach((id, i) => {
      const b = ((k >> (ins.length - 1 - i)) & 1) as Bit;
      s.inp[id] = b;
      row[id] = b;
    });
    s.settle();
    for (const id of outs) row[id] = s.val(id);
    rows.push(row);
  }
  const t = { ins, outs, rows };
  ttCache.set(c.id, t);
  return t;
}

/** 記録の中から出力のハザード（1〜2 段だけ反対に振れる）を探す。[出力の id, 始まりの添字, 長さ] */
export function hazards(hs: readonly Record<string, Bit>[], ids: readonly string[]): [string, number, number][] {
  const out: [string, number, number][] = [];
  for (const id of ids)
    for (let i = 1; i < hs.length - 1; i++) {
      const b = hs[i][id];
      if (hs[i - 1][id] === b) continue;
      let k = i;
      while (k < hs.length && hs[k][id] === b) k++;
      if (k < hs.length && k - i <= 2) out.push([id, i, k - i]);
    }
  return out;
}
