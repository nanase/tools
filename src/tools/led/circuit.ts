/** 電池・抵抗器・LED の直列回路と、LED の状態 */
import { type Kind, photonEnergy } from './kinds';

/** 図で光り始めたとみなす電流 [A] */
export const DIM = 2e-5;
/** 逆方向にかけてよい電圧の上限 [V] */
export const REVERSE_MAX = 5;
/** 上限の何倍の電流で壊れるとするか */
export const BREAK_RATIO = 2;

/** 接合の電圧 [V] から電流 [A] */
function junction(k: Kind, v: number): number {
  const v0 = k.vf - k.iRef * k.rs;
  return (k.iRef * Math.expm1(Math.min(v / k.slope, 300))) / Math.expm1(v0 / k.slope);
}
/** 増える関数 f が 0 になる所を [0, hi] で探す */
function rootOf(f: (x: number) => number, hi: number): number {
  let a = 0,
    b = hi;
  for (let n = 0; n < 50; n++) {
    const m = (a + b) / 2;
    if (f(m) > 0) b = m;
    else a = m;
  }
  return a;
}
/** LED にかかる電圧 [V] から電流 [A]。逆方向の電流は無いものとする */
export function currentAt(k: Kind, v: number): number {
  if (v <= 0) return 0;
  return junction(
    k,
    rootOf((x) => junction(k, x) * k.rs + x - v, v),
  );
}
/** 電流 i [A] が流れる、LED の電圧 [V] */
export const voltsAt = (k: Kind, i: number): number => rootOf((v) => currentAt(k, v) - i, 20);

export interface Circuit {
  kind: Kind;
  /** 電池の電圧 [V] */
  e: number;
  /** 抵抗 [Ω]。0 なら抵抗器なし */
  r: number;
  forward: boolean;
}
/** LED の電圧 [V]（逆方向は負）と電流 [A] */
export interface Point {
  v: number;
  i: number;
}
export function solve({ kind, e, r, forward }: Circuit): Point {
  if (!forward) return { v: -e, i: 0 };
  if (r <= 0) return { v: e, i: currentAt(kind, e) };
  const v = rootOf((x) => currentAt(kind, x) - (e - x) / r, e);
  return { v, i: (e - v) / r };
}
export const breaks = (k: Kind, i: number): boolean => i > k.iMax * BREAK_RATIO;

/** 発光層の両側にある坂の高さ [eV]。電圧をかけた分だけ低くなり、逆方向では高くなる */
export function slopeHeight(k: Kind, v: number): number {
  const gap = photonEnergy(k),
    flat = Math.min(k.vf + 0.12, gap + 0.32);
  return v < 0 ? flat - v : flat - (v * (flat - 0.12)) / k.vf;
}

export interface Status {
  text: string;
  warn: boolean;
}
/** 図の上に出す状態。ふつうに光っている間は空にする */
export function statusOf(c: Circuit, p: Point, broken: boolean): Status {
  const say = (text: string, warn = false): Status => ({ text, warn });
  if (broken) return say('LED が壊れました', true);
  if (c.e === 0) return say('電圧 0 V');
  if (!c.forward) return c.e > REVERSE_MAX ? say('逆方向の電圧が高すぎます', true) : say('逆方向では電流が流れません');
  if (p.i > c.kind.iMax) return say('過電流', true);
  if (p.i < DIM) return say('電圧不足');
  return say(c.kind.visible ? '' : `${c.kind.name}線（目に見えない光）`);
}
