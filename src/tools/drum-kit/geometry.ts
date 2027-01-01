/** ドラムセットの立体の部品の形 [mm] */
import { cross, type M4, norm, type P3, Solid } from '@lib/gfx/solid';
import { apply, frame, PIECES, type Piece, type PieceId, pieceOf } from './pieces';

/** 管の両端と太さ。キーの表示を、スタンドなどに重ねないようにするために使う */
export interface Rod {
  a: P3;
  b: P3;
  r: number;
}
export type Fixed = 'shell' | 'chrome' | 'black' | 'white' | 'felt';

/** ペダルの踏み板の長さと幅の半分 [mm]。かかとの側（手前）を軸にして傾く */
const BOARD = { len: 270, half: 46 };
const heel = (id: PieceId, z: number): P3 => [pieceOf(id).c[0], 16, z];
/** ペダルの軸の位置 */
const HEEL = { hat: heel('hat', 530), kick: heel('kick', 340) };
/** ハイハットのペダルの四隅。押せる範囲とキーの表示に使う */
export const PEDAL: readonly P3[] = [-1, 1].flatMap((i) =>
  [0, -BOARD.len].map((z): P3 => [HEEL.hat[0] + i * BOARD.half, 30, HEEL.hat[2] + z]),
);
/** 踏み板の行列。up は、つま先の側が上がっている角度 */
export function pedalAt(of: 'hat' | 'kick', up: number): M4 {
  const c = Math.cos(up),
    s = Math.sin(up),
    p = HEEL[of];
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, ...p, 1]);
}
/** 踏み板。原点がかかとの軸で、-z がつま先の側 */
export function pedal(): Solid {
  const s = new Solid(),
    { len, half } = BOARD;
  s.box(-half, half, 0, 9, -len, 0);
  for (let i = 1; i < 7; i++) s.box(-half + 9, half - 9, 9, 13, (-len * i) / 7 - 9, (-len * i) / 7 + 9);
  return s;
}
type Put = (u: number, v: number, w: number) => P3;

const TAU = Math.PI * 2;

export function build(): { mesh: Record<Fixed, Solid>; rods: Rod[] } {
  const shell = new Solid(),
    chrome = new Solid(),
    black = new Solid(),
    white = new Solid(),
    felt = new Solid(),
    rods: Rod[] = [];

  function tube(s: Solid, a: P3, b: P3, r: number, n = 14, r1 = r): void {
    rods.push({ a, b, r });
    const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      L = Math.hypot(...d),
      y = norm(d),
      x = norm(cross(Math.abs(y[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1], y)),
      z = cross(x, y),
      dir: Put = (u, v, w) => [
        x[0] * u + z[0] * v + y[0] * w,
        x[1] * u + z[1] * v + y[1] * w,
        x[2] * u + z[2] * v + y[2] * w,
      ],
      at: Put = (u, v, w) => {
        const q = dir(u, v, w);
        return [a[0] + q[0], a[1] + q[1], a[2] + q[2]];
      };
    s.lathe(
      [
        [0, 0],
        [0.01, r],
        [L, r1],
        [L + 0.01, 0],
      ],
      n,
      at,
      dir,
    );
  }

  function drum(p: Piece, D: number): void {
    const m = frame(p.c, p.n),
      at: Put = (u, v, w) => apply(m, u, w, v),
      dir: Put = (u, v, w) => apply(m, u, w, v, 0),
      { R, id } = p,
      kick = id === 'kick',
      hoop = kick ? shell : chrome;
    shell.lathe(
      [
        [-D + 12, R - 4],
        [-12, R - 4],
      ],
      64,
      at,
      dir,
    );
    /* 両端の枠 */
    for (const [y, up] of [
      [-6, true],
      [-D + 6, false],
    ] as const)
      hoop.lathe(
        [
          [y - 14, R + 5],
          [y - 12, R + 11],
          [y + (up ? 13 : 1), R + 11],
          [y + (up ? 15 : 3), R + 6],
          [y + (up ? 13 : 1), R - 1],
          [y - 8, R - 1],
        ],
        64,
        at,
        dir,
      );
    if (kick)
      for (const y of [-6, -D + 6])
        chrome.lathe(
          [
            [y - 5, R + 11.5],
            [y + 5, R + 11.5],
          ],
          64,
          at,
          dir,
        );
    white.lathe(
      [
        [-D + 9, 0.1],
        [-D + 8, R],
      ],
      48,
      at,
      dir,
    );
    /* 膜を張るねじと、胴に付いた受け */
    const lugs = R > 170 ? 8 : 6;
    for (let k = 0; k < lugs; k++) {
      const t = ((k + 0.5) / lugs) * TAU,
        q = (r: number, y: number) => at(Math.cos(t) * r, Math.sin(t) * r, y);
      tube(chrome, q(R + 9, -10), q(R + 9, -D + 10), 3, 8);
      tube(chrome, q(R + 6, -D * 0.5 - 26), q(R + 6, -D * 0.5 + 26), 9, 10);
    }
    if (id === 'floor')
      for (let k = 0; k < 3; k++) {
        const t = (k / 3) * TAU + 0.5,
          a = at(Math.cos(t) * (R + 14), Math.sin(t) * (R + 14), -110),
          x = a[0] + Math.cos(t) * 26,
          z = a[2] + Math.sin(t) * 26;
        tube(chrome, a, [x, 6, z], 6);
        tube(black, [x, 0, z], [x, 26, z], 13);
      }
  }

  /** スタンド: 縦の管と 3 本の脚 */
  function stand(x: number, z: number, top: P3, turn: number): void {
    const mid = top[1] * 0.6;
    tube(chrome, [x, 120, z], [x, mid, z], 13);
    tube(chrome, [x, mid - 30, z], [x, mid + 26, z], 19);
    tube(chrome, [x, mid, z], top, 8);
    for (let k = 0; k < 3; k++) {
      const t = turn + (k / 3) * TAU,
        c = Math.cos(t),
        s = Math.sin(t),
        f: P3 = [x + c * 250, 12, z + s * 250];
      tube(chrome, [x, 330, z], f, 8);
      tube(chrome, [x, 135, z], [x + c * 150, 138, z + s * 150], 5);
      tube(black, [f[0] - c * 26, 16, f[2] - s * 26], f, 15);
    }
  }

  for (const p of PIECES) if (p.depth !== undefined) drum(p, p.depth);

  const [sx, sy, sz] = pieceOf('snare').c;
  stand(sx, sz, [sx, sy - 160, sz], 0.9);
  for (let k = 0; k < 3; k++) {
    const t = 0.3 + (k / 3) * TAU;
    tube(chrome, [sx, sy - 230, sz], [sx + Math.cos(t) * 190, sy - 128, sz + Math.sin(t) * 190], 7);
  }
  const [hx, hy, hz] = pieceOf('hat').c;
  stand(hx, hz, [hx, hy + 170, hz], 2.2);
  for (const { c, n } of [pieceOf('crash'), pieceOf('ride')]) {
    const x = c[0] * 1.12,
      z = c[2] - 160,
      along = (k: number, up = k): P3 => [c[0] + n[0] * k, c[1] + up, c[2] + n[2] * k];
    stand(x, z, [x, c[1] - 90, z], 0.2);
    tube(chrome, [x, c[1] - 100, z], along(-40), 8);
    tube(chrome, along(-50), along(66), 5);
    tube(felt, along(42), along(54), 18);
  }
  /* タムを支える管と、バスドラムの脚 */
  const { c: K, R: KR } = pieceOf('kick');
  for (const { c } of [pieceOf('tom1'), pieceOf('tom2')]) {
    const joint: P3 = [c[0] * 0.75, c[1] - 90, c[2] - 130];
    tube(chrome, [K[0] + (c[0] - K[0]) * 0.35, K[1] + KR - 10, -250], joint, 11);
    tube(chrome, joint, [c[0], c[1] - 100, c[2] - 40], 9);
  }
  for (const s of [-1, 1]) tube(chrome, [K[0] + s * 250, 200, -350], [K[0] + s * 380, 6, -330], 8);
  /* ペダル */
  for (const [x, , z] of Object.values(HEEL)) {
    black.box(x - 54, x + 54, 0, 8, z - 290, z + 20);
    black.box(x - 54, x + 54, 8, 24, z - 4, z + 20);
  }
  for (const b of Object.values(HEEL)) rods.push({ a: [b[0], b[1], b[2] - BOARD.len], b, r: BOARD.half });
  chrome.box(K[0] - 62, K[0] - 50, 0, 210, 52, 74);
  chrome.box(K[0] + 50, K[0] + 62, 0, 210, 52, 74);
  tube(chrome, [K[0] - 60, 205, 63], [K[0] + 60, 205, 63], 8);
  return { mesh: { shell, chrome, black, white, felt }, rods };
}

/** 床。奥の端は見えず、色は遠いほど背景に近づく */
export const ground = (): Solid => new Solid().quad([-8e3, 0, 8e3], [8e3, 0, 8e3], [8e3, 0, -8e3], [-8e3, 0, -8e3]);

/** スティック。原点が先の丸い所で、+y が手元 */
export const stick = (): Solid =>
  new Solid().lathe(
    [
      [-6, 0.1],
      [-4, 4],
      [0, 5.6],
      [5, 5],
      [10, 3.6],
      [60, 5.4],
      [130, 7.2],
      [400, 7.2],
      [404, 5],
      [405, 0.1],
    ],
    14,
    (u, v, w) => [u, w, v],
  );
/** バスドラムを叩くビータの頭と、柄 */
export const beater = (): Solid =>
  new Solid().lathe(
    [
      [-26, 0.1],
      [-26, 24],
      [-20, 27],
      [20, 27],
      [26, 24],
      [26, 0.1],
    ],
    24,
    (u, v, w) => [u, v, w],
  );
export const shaft = (): Solid =>
  new Solid().lathe(
    [
      [0, 0.1],
      [0.1, 4],
      [170, 4],
      [170.1, 0.1],
    ],
    10,
    (u, v, w) => [u, w, v],
  );
