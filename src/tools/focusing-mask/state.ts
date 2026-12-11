/**
 * フォーカシングマスクのページの状態: 今の条件と区画、ピントの位置、映像の拡大と中心、今の像とマスクなしの基準。
 * ピントの位置と拡大は、保存した値から戻す。状態と条件から決まる値もここで出す
 */

import { storedFinite } from '@lib/ui/stored';
import { BASE, betaOf, type Cond, type Frame, NFFT, NFFT_WIDE, objHalf, ZMAX, ZMIN } from './cond';
import { reading, type Section } from './geometry';

export const V = {
  /** 今の条件。入力の行を作った直後に client.ts が入れ、入力が変わるたびに render.ts が入れ直す */
  C: undefined as unknown as Cond,
  S: [] as Section[],
  /** ピントの位置（µm）。入力なので保存する */
  dz: 100,
  /** 映像の拡大（×1 で BASE 画素）と、表示の中心（光軸からの画素、下が正） */
  zoom: 1,
  vx: 0,
  vy: 0,
  frame: null as Frame | null,
  /** マスクなしで合焦した星像（露出の基準と HFD の基準） */
  ref: null as { key: string; peak: number; hfd: number } | null,
};
{
  const v = storedFinite('dz');
  if (v !== undefined) V.dz = v;
  const z = storedFinite('zoom', (v) => v > 0);
  if (z !== undefined) V.zoom = Math.max(ZMIN, Math.min(ZMAX, z));
}

/** 点像の範囲（FFT の大きさ N、点像は N/2 の画素）に収まるカメラの画素の数 */
export const nFov = (c: Cond, N = nfftOf(c)): number => {
  const alpha = 400e-9 / (1.1 * c.D * 1e-3);
  return Math.max(32, Math.min(1024, 2 * Math.floor(((N / 2) * alpha) / betaOf(c) / 2)));
};
/**
 * 今の拡大で使う FFT の大きさ: 星 1 つの像で、×1 の点像の範囲より引いたときだけ広げる
 * （光源の像は畳み込みが重くなるので広げない）
 */
export function nfftOf(c: Cond): number {
  return !c.obj && BASE / V.zoom > nFov(c, NFFT) + 1e-6 ? NFFT_WIDE : NFFT;
}

/** 映像の中心を動かせる範囲（光軸からの画素） */
export function extent(): number {
  if (V.C.obj) return objHalf(V.C) + nFov(V.C) / 2;
  return V.frame && !V.frame.key ? V.frame.n / 2 : BASE / 2;
}

/** 読み値（幾何光学）。トライは扇ごと、ほかは 1 つ */
export const readAt = (z: number) => reading(V.C.kind, V.S, V.C.D, V.C.f, z).v;
