/** 図に重ねる接触の印と、鍵を押す力の矢印 */
import { CONTACTS } from '@lib/cards/shared/piano-action-geom';
import { gp, type Pose, type Rig, touch } from './model';

/** 接触を示す鍵の姿勢と、接触 c の力・鍵を押す力 [N] */
export interface Force {
  q: ArrayLike<number>;
  fn: (c: number) => number;
  push: number;
}
export interface Mark {
  /** 接触の番号 */
  n: number;
  /** 力 [N] と画面の位置 */
  f: number;
  x: number;
  y: number;
}
type Xy = (x: number, y: number) => readonly [number, number];
const DOT = '#ff6a33';

/** 力を伝えている接触。xy は図の点 [mm] を画面へ移す関数 */
export function contacts(P: Pose, rig: Rig, fn: Force['fn'], xy: Xy): Mark[] {
  return CONTACTS.flatMap((c) => {
    const f = fn(c.n);
    if (f <= 0.005) return [];
    const [x, y] = touch(P, c, rig).x,
      [a, b] = xy(x * 1000, y * 1000);
    return [{ n: c.n, f, x: a, y: b }];
  });
}
/** 接触の印。大きいほど強い。s は図の拡大に合わせた大きさ */
export function paintContacts(g: CanvasRenderingContext2D, list: readonly Mark[], s: number): void {
  const disc = (m: Mark, r: number) => {
    g.beginPath();
    g.arc(m.x, m.y, r, 0, 7);
    g.fill();
  };
  for (const m of list) {
    const r = (3.2 + Math.min(7, Math.sqrt(m.f) * 1.5)) * s;
    g.fillStyle = 'rgb(255 92 40/.28)';
    disc(m, r + 5 * s);
    g.fillStyle = DOT;
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    disc(m, r);
    g.stroke();
  }
}
/** 鍵を押す力の矢印。先が鍵の前の上面を指す */
export function paintPush(g: CanvasRenderingContext2D, P: Pose, push: number, xy: Xy, s: number): void {
  if (push <= 0.3) return;
  const p = gp(P, 'key', [0.2278, 0.0268]),
    [x, y] = xy(p[0] * 1000, p[1] * 1000),
    len = (18 + Math.min(36, Math.sqrt(push) * 7)) * s,
    neck = y - 14 * s;
  g.strokeStyle = 'rgb(8 11 15/.7)';
  g.fillStyle = DOT;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, y - 2);
  for (const [dx, v] of [
    [-9, neck],
    [-3.5, neck],
    [-3.5, neck - len],
    [3.5, neck - len],
    [3.5, neck],
    [9, neck],
  ])
    g.lineTo(x + dx * s, v);
  g.closePath();
  g.stroke();
  g.fill();
}
