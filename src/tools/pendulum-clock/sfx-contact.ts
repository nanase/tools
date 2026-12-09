/** 振り子時計の音: ヘルツの接触（真鍮の歯と鋼の爪） */

import { ESCJ, type EscType } from './esc';
import type { Pt } from './model';

/* ===== ヘルツの接触 ===== */
/** 真鍮の歯と鋼の爪の E*（ν 0.34・0.29） */
const ESTAR = 1 / ((1 - 0.34 ** 2) / 1.0e11 + (1 - 0.29 ** 2) / 2.05e11);
/** 歯先の丸み [m]（ブロコ式はピンの丸み 1.05 mm と直列） */
export const RTIP: Record<EscType, number> = { recoil: 1e-4, graham: 1e-4, brocot: 1 / (1 / 1e-4 + 1 / 1.05e-3) };
/**
 * がんぎ車の慣性を、力の向きの点の質量へ（腕は歯先の点と向きから）。力が車の中心へ向くときは車は回れず、
 * 軸ごと横へ押されるので、車・かな・軸の質量 1.5 g で頭打ち
 */
export const meff = (p: Pt, n: Pt): number =>
  Math.min(1.5e-3, ESCJ / Math.max(1e-6, (Math.abs(p[0] * n[1] - p[1] * n[0]) * 1e-3) ** 2));
/** ヘルツの当たりの長さ τ = 2.87 (m² / (R E*² v))^(1/5) */
export const hertzTau = (m: number, R: number, v: number) =>
  2.87 * ((m * m) / (R * ESTAR * ESTAR * Math.max(1e-4, v))) ** 0.2;
/** 計算の跳ね返りの係数（esc.ts の KC・CC と車の質量から。約 0.4） */
export const REST = 0.4;
