/** 机の上の回路。部品は画面の上で決めた位置に置き、下の図の極へ導線がつながるようにする */
import type { CellId } from './cells';
import type { Plan } from './plan';
import { blank, cellAt, isTank } from './shapes';
import { add, frame, M, type P3, Solid, smooth } from './solid';
import type { Cam } from './view';

export interface Desk {
  solid: number[];
  spin: number[];
  liquid: number[];
  glass: number[];
  /** 電子が通る道（負極の上から正極の上まで） */
  lane: P3[];
  lamp: P3;
  hub: P3;
  mark: P3;
  /** 計器の面の左上と右下 */
  volt: [P3, P3];
  amp: [P3, P3];
  box: [P3, P3];
  sw: P3;
}
export const PITCH = 0.62;
export function desk(cam: Cam, p: Plan, id: CellId, charge: boolean): Desk {
  const o = blank();
  const spin = new Solid();
  const { s, glass } = o;
  const at = (x: number, y: number, h = 0): P3 => cam.hit(x / p.w, y / p.top, h);
  /** 画面の 1 が、机の上でどれだけの長さか */
  const u = (y: number): number => (at(p.w / 2 + 50, y)[0] - at(p.w / 2 - 50, y)[0]) / 100;
  s.quad(
    [
      [-40, 0, -34],
      [40, 0, -34],
      [40, 0, 14],
      [-40, 0, 14],
    ],
    [0, 1, 0],
    [0.05, 0.037, 0.028],
    M.desk,
  );
  const wy = 0.09;
  const face = (
    x: number,
    y: number,
    w: number,
    h: number,
  ): { f: ReturnType<typeof frame>; q: [P3, P3]; w: number; h: number } => {
    const k = u(y);
    const [W, H] = [(w * k) / 2, (h * k) / 2];
    const c = at(x, y, H * Math.cos(PITCH) + 0.16);
    const f = frame(c, PITCH);
    s.box(f, [0, 0, -0.2], [W, H, 0.2], '#23282c', M.shiny);
    s.box(frame([c[0], 0.05, c[2] - 0.15]), [0, 0, 0], [W * 0.92, 0.05, 0.5], '#1a1e21', M.shiny);
    return { f, q: [add(add(c, f.x, -W), f.u, H), add(add(c, f.x, W), f.u, -H)], w: W, h: H };
  };
  const post = (c: P3, h = 0.2): void => {
    s.post(c, 0, h, 0.09, 0.08, '#dfe3e6', M.metal);
  };
  /* スイッチ */
  const S = at(p.sw, p.y);
  s.box(frame([S[0], 0.07, S[2]]), [0, 0, 0], [0.85, 0.07, 0.36], '#e4e0d2', M.shiny);
  const sy = 0.36;
  for (const x of [-0.6, 0.6]) {
    s.box(frame([S[0] + x, 0.24, S[2]]), [0, 0, 0], [0.07, 0.17, 0.03], '#d9b567', M.metal);
    for (const z of [-0.07, 0.07])
      s.box(frame([S[0] + x, 0.28, S[2] + z]), [0, 0, 0], [0.07, 0.16, 0.02], '#d9b567', M.metal);
  }
  const hub: P3 = [S[0] - 0.6, sy, S[2]];
  spin.box(frame(hub), [0.66, 0, 0], [0.7, 0.05, 0.035], '#e0be74', M.metal);
  spin.box(frame(hub), [1.5, 0, 0], [0.22, 0.09, 0.09], '#c23b32', M.shiny);
  /* 電球か充電器 */
  const Z = at(p.lamp, p.y);
  const by = 0.34;
  const lamp: P3 = [Z[0], by + 1.05, Z[2]];
  let mid: P3[];
  let box: [P3, P3] = [Z, Z];
  if (charge) {
    const f = frame([Z[0], 0.62, Z[2]], PITCH);
    s.box(f, [0, 0, -0.25], [0.95, 0.55, 0.25], '#e8e9e6', M.shiny);
    s.ball(add(add(add(f.o, f.x, -0.74), f.u, 0.34), f.n, 0.02), 0.055, '#38e07a', M.glow);
    box = [add(add(f.o, f.x, -0.95), f.u, 0.55), add(add(f.o, f.x, 0.95), f.u, -0.55)];
    mid = [
      [Z[0] - 1, wy, Z[2]],
      [Z[0], wy + 0.3, Z[2]],
      [Z[0] + 1, wy, Z[2]],
    ];
  } else {
    s.post(Z, 0, by - 0.1, 0.8, 0.76, '#9a6a3c', M.plain);
    s.post(Z, by - 0.1, by + 0.02, 0.4, 0.4, '#1f2326', M.shiny);
    s.post(Z, by + 0.02, by + 0.58, 0.25, 0.27, '#d9b567', M.metal);
    for (let i = 0; i < 4; i++) s.post(Z, by + 0.12 + i * 0.12, by + 0.16 + i * 0.12, 0.29, 0.29, '#d9b567', M.metal);
    glass.ball(lamp, 0.46, '#fff6e2', M.shiny);
    for (const x of [-1, 1]) {
      s.tube(
        [
          [Z[0] + x * 0.09, by + 0.55, Z[2]],
          [lamp[0] + x * 0.17, lamp[1] + 0.02, Z[2]],
        ],
        0.014,
        '#b9bfc4',
        M.metal,
      );
      s.post([Z[0] + x * 0.6, by - 0.1, Z[2]], 0, 0.14, 0.08, 0.07, '#dfe3e6', M.metal);
    }
    const q = (x: number, y: number): P3 => [Z[0] + x, y, Z[2] + 0.02];
    mid = [
      q(-0.6, by + 0.02),
      q(-0.28, by + 0.06),
      q(-0.1, by + 0.5),
      q(-0.17, lamp[1]),
      q(0.17, lamp[1]),
      q(0.1, by + 0.5),
      q(0.28, by + 0.06),
      q(0.6, by + 0.02),
    ];
  }
  /* 計器 */
  const A = face(p.amp, p.y - p.ah * 0.16, p.aw, p.ah);
  const V = face(p.volt[0], p.volt[1], p.vw, p.vh);
  /* 太い導線。角を丸めて折れる */
  const wire = (x: number, y: number): P3 => at(x, y, wy);
  const end = p.top + 16;
  const r = 34;
  const T = 0.062;
  const up = (x: number, dir: number): P3[] =>
    smooth(
      [
        wire(x, end),
        wire(x, (end + p.y) / 2),
        wire(x, p.y + r),
        wire(x + dir * r * 0.3, p.y + r * 0.3),
        wire(x + dir * r, p.y),
      ],
      8,
    );
  const swA: P3 = [S[0] - 0.6, wy, S[2]];
  const swB: P3 = [S[0] + 0.6, wy, S[2]];
  const y0 = Z[2];
  const lv = (x: number): P3 => [at(x, p.y)[0], wy, y0];
  const left = [...up(p.xl, 1), swA];
  const l2: P3[] = charge ? [swB, mid[0]] : smooth([swB, [S[0] + 0.95, wy, y0], [Z[0] - 1.0, wy, y0], mid[0]], 6);
  const aL = lv(p.amp - p.aw / 2 + 8);
  const aR = lv(p.amp + p.aw / 2 - 8);
  const l3: P3[] = charge ? [mid[mid.length - 1], aL] : smooth([mid[mid.length - 1], [Z[0] + 1.0, wy, y0], aL], 6);
  const right = [aR, ...up(p.xr, -1).reverse()];
  const blue = '#2d5fa0';
  const red = '#c03a34';
  s.tube(left, T, blue, M.shiny);
  s.tube(l2, T, blue, M.shiny);
  s.tube(l3, T, red, M.shiny);
  s.tube(right, T, red, M.shiny);
  /* 電圧計の細い導線 */
  const vy = p.volt[1] - p.vh * 0.16;
  const vl = p.volt[0] - p.vw / 2 + 6;
  const vr = p.volt[0] + p.vw / 2 - 6;
  const back = p.wide ? p.y + 22 : vy;
  s.tube(
    smooth(
      [
        wire(p.xl, vy),
        wire(p.xl + 30, (vy + back) / 2),
        wire(p.xl + 80, back),
        wire((p.xl + 80 + vl - 40) / 2, back),
        wire(Math.max(p.xl + 90, vl - 40), back + (vy - back) * 0.5),
        wire(vl, vy),
      ],
      10,
    ),
    0.028,
    '#7f9cc4',
    M.shiny,
  );
  s.tube([wire(p.xr, vy), wire(vr, vy)], 0.028, '#d58a84', M.shiny);
  for (const x of [p.xl, p.xr]) post(at(x, vy), 0.17);
  /* 電池 */
  const mark = cellAt(o, id, at(...p.cell), p.k * (id === 'li' ? 0.78 : isTank(id) ? 0.84 : 1));
  const lane: P3[] = [
    ...left,
    ...(charge ? [] : [[S[0], sy, S[2]] as P3]),
    ...l2,
    ...mid.slice(1, -1),
    ...l3,
    ...right,
  ];
  return {
    solid: s.d,
    spin: spin.d,
    liquid: o.liquid.d,
    glass: glass.d,
    lane,
    lamp: charge ? [0, -5, 0] : lamp,
    hub,
    mark,
    volt: V.q,
    amp: A.q,
    box,
    sw: S,
  };
}
