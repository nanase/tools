/** 楽器の配置と面の形 [mm]。x は奏者の右、y は上、z は奏者の側 */
import { cross, type M4, norm, type P3 } from '@lib/gfx/solid';

export type PieceId = 'kick' | 'snare' | 'tom1' | 'tom2' | 'floor' | 'hat' | 'crash' | 'ride';
export interface Piece {
  id: PieceId;
  name: string;
  /** 面の中心・向き・半径 */
  c: P3;
  n: P3;
  R: number;
  /** 太鼓の胴の深さ。シンバルには無い */
  depth?: number;
  /** シンバルの、中央の盛り上がった部分（カップ）の半径の割合 */
  bell?: number;
}
const tilt = (x: number, z: number): P3 => norm([x, 1, z]);
export const PIECES: readonly Piece[] = [
  { id: 'kick', name: 'バスドラム', c: [60, 285, -40], n: [0, 0, 1], R: 279, depth: 430 },
  { id: 'snare', name: 'スネアドラム', c: [-215, 640, 330], n: tilt(0.03, 0.06), R: 178, depth: 140 },
  { id: 'tom1', name: 'ハイタム', c: [-130, 860, -90], n: tilt(0.05, 0.36), R: 127, depth: 180 },
  { id: 'tom2', name: 'ロータム', c: [205, 850, -90], n: tilt(-0.05, 0.36), R: 152, depth: 205 },
  { id: 'floor', name: 'フロアタム', c: [520, 620, 300], n: tilt(-0.05, 0.06), R: 203, depth: 390 },
  { id: 'hat', name: 'ハイハット', c: [-590, 850, 190], n: tilt(0, 0.02), R: 178, bell: 0.3 },
  { id: 'crash', name: 'クラッシュ', c: [-400, 1080, -200], n: tilt(0.1, 0.3), R: 203, bell: 0.27 },
  { id: 'ride', name: 'ライド', c: [560, 960, -170], n: tilt(-0.16, 0.26), R: 254, bell: 0.26 },
];
const BY_ID = Object.fromEntries(PIECES.map((p) => [p.id, p])) as Record<PieceId, Piece>;
export const pieceOf = (id: PieceId): Piece => BY_ID[id];
export const isPlate = (p: Piece): boolean => p.bell !== undefined;

/** 面の座標（x・法線の向きの y・z）から、配置の座標への行列 */
export function frame(c: P3, n: P3, lift = 0): M4 {
  const y = norm(n),
    z = norm(cross([1, 0, 0], y)),
    x = cross(y, z);
  return new Float32Array([
    ...[x[0], x[1], x[2], 0],
    ...[y[0], y[1], y[2], 0],
    ...[z[0], z[1], z[2], 0],
    ...[c[0] + y[0] * lift, c[1] + y[1] * lift, c[2] + y[2] * lift, 1],
  ]);
}

/** 中心からの割合 u での、面の盛り上がり [mm] */
export function profile({ R, bell }: Piece): (u: number) => number {
  if (bell === undefined) return () => 0;
  return (u) => {
    const bow = R * 0.11 * (1 - u) ** 1.15 * 0.72;
    if (u > bell) return bow;
    const w = u / bell;
    return bow + R * 0.075 * Math.sqrt(Math.max(0, 1 - w * w * 0.98)) * (1 - w ** 6 * 0.3);
  };
}

/** 行列 m で点（または、w が 0 なら向き）を移す */
export const apply = (m: M4, x: number, y: number, z: number, w = 1): P3 => [
  m[0] * x + m[4] * y + m[8] * z + m[12] * w,
  m[1] * x + m[5] * y + m[9] * z + m[13] * w,
  m[2] * x + m[6] * y + m[10] * z + m[14] * w,
];

/** 面の上の点。r は中心からの割合、th は向き、lift は面を持ち上げる量 [mm] */
export function onFace(p: Piece, r: number, th: number, lift = 0): P3 {
  return apply(frame(p.c, p.n), Math.cos(th) * r * p.R, profile(p)(r) + lift, Math.sin(th) * r * p.R);
}

/** 叩いた場所の呼び名 */
export function placeName(p: Piece, r: number): string {
  if (isPlate(p)) return r < 0.28 ? 'カップ' : r < 0.82 ? 'ボウ' : 'エッジ';
  return r < 0.3 ? '中央' : r < 0.7 ? '中央と縁の間' : '縁の近く';
}
