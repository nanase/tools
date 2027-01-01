/** 立体図に並べる部品と、その塗り方。場面とマウスの種類ごとに Painter へ渡す */
import { Solid } from '@lib/gfx/solid';
import { BALL, type Ball, lit } from './ball';
import { apply, ident, type M4, move, mul, type P3, scale, spin } from './matrix';
import { DISC, mechanic, ROLLER, ROLLER_Y, SLIT, switches } from './mechanic';
import { optic, rayBeams } from './optic';
import { deskCable, outside, plainCable, SCREEN_H, WHEEL } from './outside';
import type { Look, Painter } from './painter';
import { MONITOR, PAD, STAND } from './place';
import { beam } from './shape';
import type { Mat } from './surface';

export type Kind = 'opt' | 'ball';
/** 初めに用意する形。光の道すじとケーブルは、描くたびに差し替える */
export const shapes = () => ({ ...outside(), ...optic(), ...mechanic(), sw: switches(), rays: [], cable: [] });

/** マウスの位置と高さ */
export interface Pos {
  readonly x: number;
  readonly z: number;
  readonly lift: number;
}
const DARK: Look = { color: [0.06, 0.065, 0.07], rough: 0.7 };
const SHELL: Look = { color: [0.1, 0.112, 0.125], rough: 0.36, kind: 'shell' };
const CLEAR_SHELL: Look = { color: [0.3, 0.36, 0.42], rough: 0.36, kind: 'shell', bare: true };
const PLATE: Look = { color: [0.13, 0.14, 0.15], rough: 0.6 };
const BOARD: Look = { color: [0.012, 0.085, 0.05], rough: 0.5, kind: 'board' };
const SWITCH: Look = { color: [0.62, 0.64, 0.63], rough: 0.5 };
const HOLDER: Look = { color: [0.24, 0.26, 0.28], rough: 0.6 };
const STEEL: Look = { color: [0.72, 0.74, 0.76], metal: 0.9, rough: 0.28 };
const DISK: Look = { color: [0.11, 0.12, 0.13], rough: 0.5 };
const GLASSY = { rough: 0.05, bare: true } as const;

/** 机・面・ディスプレイ・ケーブル */
export function addRoom(p: Painter, at: Pos, mat: Mat, desk: boolean): void {
  p.add('desk', ident(), { kind: 'desk' });
  p.reshape(
    'cable',
    `${desk} ${at.x} ${at.lift} ${at.z}`,
    () => (desk ? deskCable : plainCable)(at.x, at.lift, at.z).d,
  );
  p.add('cable', ident(), { color: [0.05, 0.054, 0.06], rough: 0.6 });
  if (mat === 'glass')
    p.add('edge', mul(move(PAD[0], 0, PAD[1]), scale(PAD[2], 1, PAD[3])), {
      color: [0.35, 0.5, 0.46],
      alpha: 0.12,
      rough: 0.2,
      bare: true,
    });
  if (!desk) return;
  const { w, y, z, tilt } = MONITOR,
    base = mul(move(0, y, z), spin(0, -tilt));
  p.add('bezel', mul(base, scale(w / 240, SCREEN_H / 135, 1)), { color: [0.045, 0.05, 0.055], rough: 0.4 });
  p.add('stand', move(0, 0, z - STAND.back), { color: [0.4, 0.42, 0.44], metal: 0.8, rough: 0.35 });
  p.add('screen', mul(mul(base, move(-w / 2, 0, 0.8)), scale(w, SCREEN_H, 1)), { kind: 'screen', bare: true });
}
/** マウスの外側。shell は外側の濃さで、1 なら中を描かない。近くを見るときはホイールを省く */
export function addOutside(p: Painter, at: Pos, shell: number, near: boolean): void {
  const M = move(at.x, at.lift, at.z),
    W = mul(M, move(...WHEEL)),
    open = shell < SOLID;
  if (shell > 0.02) p.add('body', M, open ? { ...CLEAR_SHELL, alpha: shell } : SHELL);
  if (!open) {
    p.add('base', M, DARK);
    p.add('foot', M, { color: [0.7, 0.72, 0.73], rough: 0.6 });
  }
  if (near) return;
  p.add('wheel', W, { ...DARK, rough: 0.85 });
  if (open) p.add('axle', W, HOLDER);
}
/** 外側がこれより濃ければ、中は見えない */
export const SOLID = 0.97;

/** 光学式の中。near なら中央で切った断面にする */
export function addOptic(p: Painter, at: Pos, mat: Mat, near: boolean): void {
  const M = move(at.x, at.lift, at.z),
    cut = near ? 0 : undefined;
  p.add('obase', M, { ...PLATE, cut });
  p.add('opcb', M, { ...BOARD, cut });
  if (near) p.add('chipcut', M, { color: [0.16, 0.17, 0.185], rough: 0.7 });
  else {
    p.add('chip', M, { color: [0.05, 0.053, 0.058], rough: 0.4 });
    p.add('pins', M, { color: [0.75, 0.75, 0.76], metal: 0.9, rough: 0.3 });
  }
  p.add('die', M, { color: [0.95, 0.75, 0.3], metal: 0.6, rough: 0.3 });
  p.add('sw', M, SWITCH);
  p.add('mount', M, { color: [0.62, 0.72, 0.78], rough: 0.2, cut });
  p.add('lens', M, { ...GLASSY, color: [0.55, 0.75, 0.88], alpha: 0.34, cut });
  p.add('guide', M, { ...GLASSY, color: [0.55, 0.68, 0.78], alpha: 0.2, cut });
  p.add('faces', M, { ...GLASSY, color: [0.85, 0.93, 1], alpha: 0.6, cut });
  p.add('oled', M, { color: [0.95, 0.12, 0.08], alpha: 0.62, rough: 0.1, bare: true });
  p.reshape('rays', `opt ${mat} ${near}`, () => rayBeams(mat, near ? 0.09 : 0.2).d);
  p.add('rays', M, { kind: 'light', color: [1, 0.2, 0.1], alpha: 0.62, over: near && mat === 'glass' });
}

/** ボール式の中 */
export function addBall(p: Painter, at: Pos, ball: Ball): void {
  const M = move(at.x, at.lift, at.z),
    [bx, y, bz] = BALL.c,
    by = (...q: P3): M4 => mul(M, move(...q)),
    quarter = spin(1, Math.PI / 2);
  p.add('bbase', M, PLATE);
  p.add('bpcb', M, BOARD);
  p.add('sw', by(0, -4, 0), SWITCH);
  p.add('ball', mul(by(bx, y, bz), ball.rot), { color: [0.2, 0.225, 0.25], rough: 0.7, kind: 'ball' });
  p.add('press', mul(by(-9.2, y, 13.2), spin(1, -Math.PI / 4)), { color: [0.8, 0.8, 0.78], rough: 0.5 });

  const light = new Solid();
  /* 横の動きを拾う組と、縦の動きを拾う組。ローラーと同じ向きの座標で置く */
  for (const [roller, disc, angle] of [
    [by(ROLLER.x, ROLLER_Y, bz), by(ROLLER.x, ROLLER_Y, DISC), ball.ax],
    [mul(by(bx, ROLLER_Y, ROLLER.z), quarter), mul(by(DISC, ROLLER_Y, ROLLER.z), quarter), ball.az],
  ] as const) {
    p.add('roller', mul(roller, spin(2, angle)), STEEL);
    p.add('disc', mul(disc, spin(2, angle)), DISK);
    const gate = mul(disc, move(0, SLIT, 0)),
      back = mul(gate, move(0, 0, -4.6)),
      front = mul(gate, move(0, 0, 4));
    p.add('holder', back, HOLDER);
    p.add('holder', front, HOLDER);
    p.add('led', back, { color: [0.5, 0.55, 0.8], alpha: 0.55, rough: 0.1 });
    p.add('eye', front, { color: [0.05, 0.05, 0.06], rough: 0.35 });
    beam(light, apply(gate, [0, 0, -2.2]), apply(gate, [0, 0, -0.4]), 0.8);
    if (lit(angle).some(Boolean)) beam(light, apply(gate, [0, 0, -0.4]), apply(gate, [0, 0, 2.8]), 0.62);
  }
  p.shape('rays', light.d);
  p.add('rays', ident(), { kind: 'light', color: [1, 0.42, 0.3], alpha: 0.75 });
}
