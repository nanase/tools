/** 残響の部屋の図: 視点と、部屋の 3D モデルの組み立て */
import { describe, expect, it } from 'vitest';
import { buildRoom } from '../src/tools/reverb/model';
import { OPEN, PRESETS, type Room, type Vec3 } from '../src/tools/reverb/room';
import { gridOf } from '../src/tools/reverb/sheet-gl';
import { FLOATS } from '../src/tools/reverb/solid';
import { roomCamera, wallsOf } from '../src/tools/reverb/stage';

const W = 1200,
  H = 900;
/** 寸法の下限（1 m）と上限（80 m）の組み合わせ */
const DIMS: Vec3[] = [
  [1, 1, 1],
  [80, 80, 80],
  [80, 1, 1],
  [1, 80, 1],
  [1, 1, 80],
  [80, 80, 1],
];
const inside = (q: Vec3, dim: Vec3): Vec3 =>
  [0, 1, 2].map((i) => Math.min(dim[i] - 0.1, Math.max(0.1, q[i]))) as unknown as Vec3;
const rooms: { name: string; kind: string; room: Room }[] = PRESETS.flatMap((p) => {
  const base: Room = { ...p.room };
  return [
    { name: p.v, kind: p.v, room: base },
    ...DIMS.map((dim) => ({
      name: `${p.v} ${dim.join('×')}`,
      kind: p.v,
      room: { ...base, dim, src: inside(base.src, dim), rcv: inside(base.rcv, dim) },
    })),
  ];
});

describe('残響の部屋の図', () => {
  it.each(rooms)('$name: 床と音源・聞き手が図に収まり、画素から位置へ戻る', ({ kind, room: r }) => {
    const cam = roomCamera(r, kind, wallsOf(r), W, H, 1),
      [Lx, Ly] = r.dim,
      z = r.rcv[2];
    for (const q of [r.src, r.rcv, [0, 0, z], [Lx, 0, z], [Lx, Ly, z], [0, Ly, z]] as Vec3[]) {
      const [x, y] = cam.pt(...q),
        [a, b] = cam.at(x, y, q[2]);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(W);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(H);
      expect(a).toBeCloseTo(q[0], 6);
      expect(b).toBeCloseTo(q[1], 6);
    }
  });

  it('視点は、音源と聞き手を水平に動かしても変わらない（ドラッグの間に図が動かない）', () => {
    for (const { kind, room: r } of rooms) {
      const [Lx, Ly] = r.dim,
        moved: Room = { ...r, src: [0.1, 0.1, r.src[2]], rcv: [Lx - 0.1, Ly - 0.1, r.rcv[2]] },
        cam = (q: Room) => [...roomCamera(q, kind, wallsOf(q), W, H, 1).gl];
      expect(cam(moved)).toEqual(cam(r));
    }
  });

  it.each(rooms)('$name: 模型の頂点が数で、家具が壁の外へ出ない', ({ kind, room: r }) => {
    const { data, count } = buildRoom(r, kind, wallsOf(r)),
      [Lx, Ly] = r.dim,
      /* 壁の厚み（最大 1.2 m） */
      th = Math.min(1.2, Math.max(0.06, 0.022 * Math.sqrt(Lx * Ly))) + 1e-6;
    expect(count).toBeGreaterThan(0);
    expect(data.every(Number.isFinite)).toBe(true);
    /* 屋外の例は、地面と木が範囲の外まで続く */
    if (r.mat.w === OPEN) return;
    let out = 0;
    for (let i = 0; i < data.length; i += FLOATS) {
      const [x, y] = [data[i], data[i + 1]];
      if (x < -th || x > Lx + th || y < -th || y > Ly + th) out++;
    }
    expect(out).toBe(0);
  });

  it('波面の格子は、細長い部屋でも升目が正方形に近い', () => {
    for (const [Lx, Ly] of [...DIMS, [4, 60, 3], [20, 50, 18]] as Vec3[]) {
      const [nx, ny] = gridOf(Lx, Ly),
        ratio = Lx / nx / (Ly / ny);
      expect(ratio).toBeGreaterThan(0.8);
      expect(ratio).toBeLessThan(1.25);
      expect(nx * ny).toBeLessThan(1.02 * 320 ** 2);
    }
  });
});
