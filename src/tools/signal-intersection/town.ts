/** 動かない物の立体: 信号の柱・木・建物 */
import { xorshift32 } from '@lib/num/rng';
import { type Palette, rgb, tone } from '@lib/street/colors';
import { HERE, type Mesh, type Place, placed } from '@lib/street/mesh';
import { SPAN } from '@lib/street/scene-gl';
import { roadOutline } from './ground';
import { ARMS, armPoint, type Road, SIDEWALK } from './road';

const CASE = rgb('#4b5459');

/** 灯器を置く所。at は灯器の中心で、前（x）が車の来る側・左（y が正）が青の側。reach は柱までの腕の長さ */
export interface Head {
  arm: number;
  at: Place;
  reach: number;
}
/** 歩行者の灯器。前（x）が横断歩道の側 */
export interface WalkHead {
  arm: number;
  at: Place;
}

const HEAD_Z = 5.4;
const POLE_R = 0.12;
const WALK_POLE_R = 0.07;
/** 縁石から柱の中心まで。歩道に沿って歩く人は、縁石から 1.1 m より奥を通る。横断歩道の近くでは縁石まで寄るので、柱を道に沿って動かすと当たる */
const SETBACK = 0.55;
/** 灯器の中心から、その後ろの腕と柱の中心まで */
const ARM_BACK = 0.15;
const WALK_BACK = 0.1;

/**
 * 腕ごとに、交差点の向こう側と停止線の横に 1 つずつ。向こう側は横断歩道の手前の縁に合わせ、横断歩道がなくても同じ所に置く。
 * これより中央へ寄せると、柱が角の丸みで広がった車道に入る
 */
export function heads(road: Road): Head[] {
  const out: Head[] = [];
  for (let arm = 0; arm < ARMS; arm++) {
    const sec = road.sec(arm),
      far = road.c0[arm % 2] - 0.9,
      near = road.stopX[arm % 2] + 0.6,
      /* pole は柱の y */
      put = (x: number, y: number, pole: number): void => {
        const p = armPoint(arm, x, y),
          h = armPoint(arm, 1, 0);
        out.push({ arm, at: placed(p.x, p.y, h.x, h.y), reach: pole - y });
      };
    put(
      -far,
      sec.mid + sec.through * 1.6 + 0.6,
      Math.max(sec.out + 1.3, road.kerb((arm + 2) % 4, -1, far + ARM_BACK, SETBACK)),
    );
    put(near, road.kerbIn(arm, near) - 0.7, road.kerb(arm, 1, near - ARM_BACK, SETBACK));
  }
  return out;
}

export function walkHeads(road: Road): WalkHead[] {
  if (road.layout.cross === 'none') return [];
  const out: WalkHead[] = [];
  for (let arm = 0; arm < ARMS; arm++)
    for (const s of [1, -1] as const) {
      const x = road.c1[arm % 2] + 0.5,
        p = armPoint(arm, x, s * (road.kerb(arm, s, x, SETBACK) - WALK_BACK)),
        h = armPoint(arm, 0, -s);
      out.push({ arm, at: placed(p.x, p.y, h.x, h.y) });
    }
  return out;
}

/** 柱の中心と半径 */
interface Pole {
  x: number;
  y: number;
  r: number;
}
const poleOf = ({ at, reach }: Head): Pole => {
  const [x, y] = at(-ARM_BACK, reach, 0);
  return { x, y, r: POLE_R };
};
const walkPoleOf = ({ at }: WalkHead): Pole => {
  const [x, y] = at(-WALK_BACK, 0, 0);
  return { x, y, r: WALK_POLE_R };
};
export const poles = (road: Road): Pole[] => [...heads(road).map(poleOf), ...walkHeads(road).map(walkPoleOf)];

function addHeads(m: Mesh, road: Road, p: Palette): void {
  for (const head of heads(road)) {
    const { arm, at, reach } = head,
      q = poleOf(head);
    m.post(HERE, q.x, q.y, q.r, 0, HEAD_Z + 0.5, p.rgb.pole, 8);
    m.box(at, [-0.21, -0.09, 0, reach], HEAD_Z + 0.02, HEAD_Z + 0.14, p.rgb.pole);
    m.box(at, [-0.12, 0.12, -1.15, 1.15], HEAD_Z - 0.38, HEAD_Z + 0.38, CASE);
    m.box(at, [0.1, 0.5, -1.15, 1.15], HEAD_Z + 0.36, HEAD_Z + 0.42, CASE);
    if (road.sec(arm).right) m.box(at, [-0.12, 0.12, -1.15, -0.4], HEAD_Z - 1.12, HEAD_Z - 0.38, CASE);
  }
  for (const head of walkHeads(road)) {
    const q = walkPoleOf(head);
    m.post(HERE, q.x, q.y, q.r, 0, 3.3, p.rgb.pole, 6);
    m.box(head.at, [0, 0.22, -0.3, 0.3], 2.2, 3.3, CASE);
  }
}

function addTree(m: Mesh, x: number, y: number, size: number, look: number, p: Palette): void {
  m.post(HERE, x, y, 0.16 + size * 0.05, 0, size * 1.1, p.rgb.trunk, 6);
  m.ball(HERE, x, y, size * 1.7, size * 0.95, p.rgb.tree, 8, 5, 1.05);
  m.ball(
    HERE,
    x + size * 0.35 * Math.cos(look),
    y + size * 0.35 * Math.sin(look),
    size * 2.25,
    size * 0.62,
    p.rgb['tree-2'],
  );
}

/** 建物。角の歩道の奥の隅からの位置（腕の座標）・幅・奥行き・階の数・壁の色の番号。道を隠さないよう、角の近くは低くする */
const BUILDINGS: readonly (readonly (readonly [number, number, number, number, number, number])[])[] = [
  [
    [9, 8, 9, 8, 1, 0],
    [23, 7, 11, 9, 2, 1],
    [8, 22, 10, 11, 2, 2],
    [39, 8, 12, 11, 2, 0],
  ],
  [
    [8, 9, 9, 8, 1, 1],
    [22, 8, 12, 9, 1, 2],
    [8, 23, 10, 11, 1, 0],
    [40, 8, 11, 10, 2, 1],
  ],
  [
    [9, 8, 10, 9, 1, 2],
    [24, 7, 11, 10, 2, 0],
    [8, 22, 11, 11, 2, 1],
    [40, 8, 11, 11, 3, 2],
  ],
  [
    [8, 8, 10, 9, 2, 0],
    [22, 7, 12, 10, 3, 1],
    [8, 22, 11, 12, 3, 2],
    [38, 7, 12, 12, 4, 0],
  ],
];
const FLOOR = 2.9;

function addBuilding(m: Mesh, at: Place, w: number, l: number, floors: number, k: number, p: Palette): void {
  const wall = p.sets.wall[k],
    roof = p.sets.roof[k],
    h = floors * FLOOR + 0.5;
  m.box(at, [0, w, 0, l], 0, h, tone(wall, 0.93), wall);
  m.box(at, [-0.15, w + 0.15, -0.15, l + 0.15], h, h + 0.5, roof);
  m.box(at, [0.5, w - 0.5, 0.5, l - 0.5], h + 0.45, h + 0.52, tone(roof, 1.15));
  m.box(at, [w * 0.55, w * 0.8, l * 0.3, l * 0.6], h + 0.5, h + 1.7, tone(wall, 0.86));
  const row = (len: number, put: (a: number, b: number, z0: number, z1: number, lit: boolean) => void): void => {
    const n = Math.floor(len / 2.6);
    for (let f = 0; f < floors; f++)
      for (let i = 0; i < n; i++) {
        const c = ((i + 0.5) * len) / n,
          z = f * FLOOR + 1.1;
        put(c - 0.75, c + 0.75, z, z + 1.35, p.night && (i * 7 + f * 5 + k) % 3 !== 0);
      }
  };
  const pane = p.rgb.pane,
    e = 0.04;
  for (const y of [-e, l + e])
    row(w, (a, b, z0, z1, lit) =>
      m.quad(at(a, y, z0), at(b, y, z0), at(b, y, z1), at(a, y, z1), lit ? pane : tone(pane, p.night ? 0.3 : 1), lit),
    );
  for (const x of [-e, w + e])
    row(l, (a, b, z0, z1, lit) =>
      m.quad(at(x, a, z0), at(x, b, z0), at(x, b, z1), at(x, a, z1), lit ? pane : tone(pane, p.night ? 0.3 : 1), lit),
    );
}

/** 動かない物をすべて足す。g は、木が道に掛からないかを調べるのに使う 2D の文脈 */
export function buildTown(m: Mesh, road: Road, p: Palette, g: CanvasRenderingContext2D): void {
  addHeads(m, road, p);
  const used: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < ARMS; i++) {
    const x0 = road.other(i).out + SIDEWALK,
      y0 = road.sec(i).in + SIDEWALK,
      h = armPoint(i, 1, 0);
    for (const [dx, dy, w, l, floors, k] of BUILDINGS[i]) {
      const o = armPoint(i, x0 + dx, y0 + dy),
        c = armPoint(i, x0 + dx + w / 2, y0 + dy + l / 2);
      if (Math.hypot(c.x, c.y) > SPAN - 8) continue;
      used.push({ ...c, r: Math.hypot(w, l) / 2 });
      addBuilding(m, placed(o.x, o.y, h.x, h.y), w, l, floors, k, p);
    }
  }
  const r = xorshift32(77);
  g.save();
  g.resetTransform();
  for (let n = 0, count = 0; n < 900 && count < 70; n++) {
    const x = (r() - 0.5) * 2 * SPAN,
      y = (r() - 0.5) * 2 * SPAN,
      size = 1.3 + r() * 1.3,
      look = r() * 6;
    if (Math.hypot(x, y) > SPAN - 4) continue;
    if (used.some((u) => Math.hypot(u.x - x, u.y - y) < u.r + size)) continue;
    roadOutline(g, road, SIDEWALK + 0.6 + size);
    if (g.isPointInPath(x, y)) continue;
    used.push({ x, y, r: size });
    addTree(m, x, y, size, look, p);
    count++;
  }
  g.restore();
}
