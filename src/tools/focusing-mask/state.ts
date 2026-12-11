/**
 * フォーカシングマスクのページの状態: 今の条件と区画、ピントの位置、映像の拡大と中心、今の像とマスクなしの基準。
 * ピントの位置と拡大は、保存した値から戻す
 */

import { storedFinite } from '@lib/ui/stored';
import { type Cond, type Frame, ZMAX, ZMIN } from './cond';
import type { Section } from './geometry';

export const V = {
  /** 今の条件。入力の行を作った直後に client.ts が入れる */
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
