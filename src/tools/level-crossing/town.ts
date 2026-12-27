/** まわりの街。家・木・街灯・遠くの山 */
import { chain, RZ, rng, T, TAU, type V3 } from './math';
import { type Col, Mesh } from './mesh';

function tree(m: Mesh, x: number, y: number, z: number, s: number, seed: number, col: Col, col2: Col): void {
  const r = rng(seed * 7919 + 13);
  m.rod([x, y, z - 0.3], [x, y, z + s * 1.1], 0.05 * s + 0.09, '#6a5340', 6, 0.03 * s + 0.05);
  for (let i = 0; i < 6; i++) {
    const a = r() * TAU,
      d = i ? s * (0.25 + r() * 0.35) : 0,
      q = s * (0.42 + r() * 0.26);
    m.ball(
      [x + d * Math.cos(a), y + d * Math.sin(a), z + s * (1.15 + r() * 0.75)],
      q,
      i % 2 ? col : col2,
      8,
      6,
      [1, 1, 0.86],
    );
  }
}
/** 建物。中心 (x,y)・幅 w（x 方向）・奥行 d・階の数・屋根 */
function house(
  m: Mesh,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  fl: number,
  wall: Col,
  roof: Col,
  kind: 'flat' | 'gable' | 'gableY',
  fh: number,
): void {
  const x0 = x - w / 2,
    x1 = x + w / 2,
    y0 = y - d / 2,
    y1 = y + d / 2,
    h = fl * fh + 0.4;
  m.box(x0, x1, y0, y1, z - 1, z + h, wall);
  const nx = Math.max(1, Math.round(w / 2.7)),
    ny = Math.max(1, Math.round(d / 2.7));
  m.panes('y', y0, -1, x0 + 0.4, x1 - 0.4, z + 0.2, z + h - 0.3, nx, fl, 1.15, 1.6);
  m.panes('y', y1, 1, x0 + 0.4, x1 - 0.4, z + 0.2, z + h - 0.3, nx, fl, 1.15, 1.6);
  m.panes('x', x0, -1, y0 + 0.4, y1 - 0.4, z + 0.2, z + h - 0.3, ny, fl, 1.15, 1.6);
  m.panes('x', x1, 1, y0 + 0.4, y1 - 0.4, z + 0.2, z + h - 0.3, ny, fl, 1.15, 1.6);
  if (kind === 'flat') {
    m.box(x0 - 0.25, x1 + 0.25, y0 - 0.25, y1 + 0.25, z + h, z + h + 0.45, roof);
    m.box(x - w * 0.2, x + w * 0.12, y - d * 0.2, y + d * 0.15, z + h + 0.4, z + h + 2.2, wall);
  } else if (kind === 'gable') m.gable(x0, x1, y0, y1, z + h, d * 0.33, roof, wall);
  else
    m.in(chain(T(x, y, 0), RZ(Math.PI / 2)), () => m.gable(-d / 2, d / 2, -w / 2, w / 2, z + h, w * 0.33, roof, wall));
}

/** 視点が中へ入ってはいけない物。建物は直方体、木は球（r が半径）とみなす */
export interface Solid {
  at: V3;
  half: V3;
  r: number;
}

export function town(): { mesh: Mesh; solids: Solid[] } {
  const m = new Mesh(),
    solids: Solid[] = [],
    r = rng(20261227),
    walls = ['#e6dfd0', '#d5cdbd', '#cfd3d1', '#dcd0ba', '#c8bfae', '#e2ded6'],
    roofs = ['#5a6570', '#7a5a4c', '#4d5a55', '#6e6a66'],
    pick = <V>(a: readonly V[]): V => a[Math.floor(r() * a.length)];
  const lot = (x: number, y: number, w: number, d: number, fl = 2): void => {
    const h = fl * 2.75 + 0.4 + Math.max(w, d) * 0.33;
    solids.push({ at: [x, y, h / 2], half: [w / 2 + 0.3, d / 2 + 0.3, h / 2], r: 0 });
    house(m, x, y, -0.08, w, d, fl, pick(walls), pick(roofs), fl > 2 ? 'flat' : r() < 0.5 ? 'gable' : 'gableY', 2.75);
  };
  /* 奥の通りの両側と、線路の向こう側の並び */
  for (let i = 0; i < 9; i++) {
    lot(-14 - r() * 2, 17 + i * 13, 9 + r() * 2, 8.5, i === 2 ? 4 : 2);
    lot(14 + r() * 2, 18 + i * 13, 9 + r() * 2, 8.5, i === 1 || i === 4 ? 3 : 2);
  }
  for (let i = 0; i < 13; i++)
    for (const s of [-1, 1]) {
      lot(s * (29 + i * 13), 16 + r() * 3, 9.5, 8, r() < 0.2 ? 3 : 2);
      if (i < 9) lot(s * (30 + i * 15), 33 + r() * 6, 11, 9, r() < 0.35 ? 4 : 2);
    }
  /* 手前側。カメラと線路の間は空けておく */
  for (let i = 0; i < 8; i++) {
    lot(17 + r(), -29 - i * 13, 10, 9, i === 1 ? 3 : 2);
    lot(-22 - r(), -36 - i * 13, 10, 9);
  }
  for (let i = 0; i < 12; i++)
    for (const s of [-1, 1]) lot(s * (44 + i * 14), -21 - r() * 4, 10, 8.5, r() < 0.2 ? 3 : 2);
  const plant = (x: number, y: number, s: number, seed: number): void => {
    solids.push({ at: [x, y, s * 1.5], half: [0, 0, 0], r: s * 1.25 });
    tree(m, x, y, -0.08, s, seed, '#5b7348', '#6c8455');
  };
  for (const [x, y, s] of [
    [-20.5, 11.6, 1.7],
    [13.5, 11.8, 1.5],
    [10.6, 24.6, 1.7],
    [-7.9, 30, 1.7],
    [23, 9.5, 2],
    [33, 9, 1.7],
    [-22, 11.3, 1.8],
    [-36, 13.6, 2.1],
    [54, 9.4, 1.9],
    [13, -12.5, 1.7],
    [22, -13.5, 2],
    [36, -11, 1.8],
    [-25, -13, 2],
    [-39, -11.5, 1.8],
    [-60, -12, 2],
    [62, -11.5, 2.1],
  ] as const)
    plant(x, y, s, x * 7 + y);
  for (let i = 0; i < 26; i++)
    for (const s of [-1, 1])
      plant(s * (80 + i * 17 + r() * 6), (r() < 0.5 ? -1 : 1) * (10.5 + r() * 5), 1.9 + r(), i * 3 + s);
  for (let i = 0; i < 26; i++)
    for (const s of [-1, 1])
      for (const y of [-1, 1]) lot(s * (212 + i * 24 + r() * 8), y * (20 + r() * 9), 11, 9, r() < 0.2 ? 3 : 2);
  for (let i = 0; i < 24; i++)
    for (const s of [-1, 1])
      plant(s * (530 + i * 15 + r() * 6), (r() < 0.5 ? -1 : 1) * (10 + r() * 5), 1.9 + r(), i * 5 + s);
  /* 生け垣 */
  for (const s of [-1, 1])
    for (let i = 0; i < 22; i++)
      m.ball([s * (9.8 + i * 0.95), 8.3 + r() * 0.2, 0.35], 0.62, i % 2 ? '#56703f' : '#5f7a48', 7, 5, [1, 0.75, 0.95]);
  /* 街灯 */
  for (const y of [-52, -24, 13, 42, 72]) {
    const x = y < 0 ? 6.4 : -6.2;
    const d = -Math.sign(x);
    m.rod([x, y, -0.1], [x, y, 5.6], 0.085, '#8d9695', 10, 0.055, true);
    m.rod([x, y, 5.5], [x + d * 1.3, y, 5.85], 0.035, '#8d9695', 8);
    m.box(
      Math.min(x + d * 1.15, x + d * 1.75),
      Math.max(x + d * 1.15, x + d * 1.75),
      y - 0.12,
      y + 0.12,
      5.8,
      5.92,
      '#7e878b',
      '#a3aaa8',
    );
  }
  return { mesh: m, solids };
}
/** 遠くの山 */
export function ridge(): Mesh {
  const m = new Mesh();
  for (const [x, y, h, w] of [
    [-500, 900, 120, 320],
    [-60, 1050, 160, 420],
    [420, 940, 115, 380],
    [850, 700, 100, 300],
    [-900, 650, 105, 330],
  ] as const)
    m.ball([x, y, -h * 0.1], 1, '#6f8372', 20, 6, [w, w * 0.5, h]);
  return m;
}
