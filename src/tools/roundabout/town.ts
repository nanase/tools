/** 動かない物の立体: 中央の島・分離島・標識・木・家 */
import { xorshift32 } from '@lib/num/rng';
import { type Palette, type RGB, tone } from '@lib/street/colors';
import { HERE, type Mesh, type Place, type Point, placed } from '@lib/street/mesh';
import { SPAN } from '@lib/street/scene-gl';
import { cornerOf, roadOutline } from './ground';
import { ARMS, armPoint, type Road, TAU } from './road';

interface Tree {
  x: number;
  y: number;
  /** 大きさと、葉の付き方の違い（0〜1） */
  size: number;
  look: number;
}

/** 図のまわりの木。道と中心の近くには置かない */
const TREES: readonly Tree[] = (() => {
  const r = xorshift32(77),
    out: Tree[] = [];
  for (let n = 0; n < 900 && out.length < 74; n++) {
    const x = (r() - 0.5) * 230,
      y = (r() - 0.5) * 150,
      size = 1.5 + r() * 1.7;
    if (Math.abs(x) < 11 + size || Math.abs(y) < 11 + size || Math.hypot(x, y) < 25 + size) continue;
    if (Math.abs(x) < 58 && Math.abs(y) < 34 && r() < 0.55) continue;
    if (out.some((t) => Math.hypot(t.x - x, t.y - y) < t.size + size + 0.5)) continue;
    out.push({ x, y, size, look: r() });
  }
  return out;
})();

/** 中央の島の木。島が広いほど増やす */
function islandTrees(island: number): Tree[] {
  const k = Math.min(1.5, island / 6),
    n = island > 8 ? Math.round((island - 4) * 0.9) : 0,
    tree = (x: number, y: number, size: number): Tree => ({ x, y, size, look: x });
  return [
    tree(-1.6 * k, -1.2 * k, 1.7),
    tree(1.5 * k, 0.5 * k, 1.35),
    tree(-0.6 * k, 2 * k, 1.1),
    ...Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + 0.4,
        r = island * (0.66 + 0.1 * (i % 2));
      return tree(r * Math.cos(a), r * Math.sin(a), 1.2 + 0.25 * ((i * 7) % 3));
    }),
  ];
}

function addTree(m: Mesh, { x, y, size, look }: Tree, z: number, p: Palette): void {
  const a = look * 6;
  m.post(HERE, x, y, 0.16 + size * 0.05, z, z + size * 1.1, p.rgb.trunk, 6);
  m.ball(HERE, x, y, z + size * 1.7, size * 0.95, p.rgb.tree, 8, 5, 1.05);
  m.ball(
    HERE,
    x + size * 0.35 * Math.cos(a),
    y + size * 0.35 * Math.sin(a),
    z + size * 2.25,
    size * 0.62,
    p.rgb['tree-2'],
  );
}

/** 分離島。横断歩道の所で 2 つに分かれる */
function addSplitters(m: Mesh, road: Road, arm: number, p: Palette): void {
  const H = 0.18,
    at: Place = (x, y, z) => {
      const q = armPoint(arm, x, y);
      return [q.x, q.y, z];
    };
  for (const [a, b] of road.splitters)
    for (let x = a; x < b - 0.01; x += 0.4) {
      const x1 = Math.min(b, x + 0.4),
        y = road.splitter(x),
        y1 = road.splitter(x1);
      m.quad(at(x, -y, H), at(x1, -y1, H), at(x1, y1, H), at(x, y, H), p.rgb.isle);
      m.quad(at(x, y, 0), at(x, y, H), at(x1, y1, H), at(x1, y1, 0), p.rgb.kerb);
      m.quad(at(x, -y, H), at(x, -y, 0), at(x1, -y1, 0), at(x1, -y1, H), p.rgb.kerb);
    }
}

/** 入口の左に立つ、環状の交差点の標識（青い地に、時計回りの 3 本の矢印） */
function addSign(m: Mesh, road: Road, arm: number, p: Palette): void {
  const c = cornerOf(road),
    x = road.outer + 2.9,
    y = c.y - Math.sqrt(Math.max(0, c.r * c.r - (c.x - x) ** 2)) + 1.32,
    q = armPoint(arm, x, y),
    a = (arm * Math.PI) / 2,
    at = placed(q.x, q.y, Math.cos(a), Math.sin(a)),
    Z = 3.2,
    white: RGB = [0.96, 0.965, 0.95],
    polar = (dx: number, r: number, t: number): Point => at(dx, r * Math.cos(t), Z + r * Math.sin(t)),
    face = (r: number, col: RGB, dx: number): void => {
      for (let i = 0; i < 20; i++)
        m.tri(at(dx, 0, Z), polar(dx, r, (i / 20) * TAU), polar(dx, r, ((i + 1) / 20) * TAU), col, true);
    };
  m.post(HERE, q.x, q.y, 0.06, 0, 2.9, p.rgb.pole, 6);
  face(0.56, white, 0.08);
  face(0.5, p.rgb.sign, 0.1);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++) {
      const t0 = (i / 3) * TAU + 0.4 + j * 0.34,
        t1 = t0 + 0.36;
      m.quad(polar(0.12, 0.24, t0), polar(0.12, 0.33, t0), polar(0.12, 0.33, t1), polar(0.12, 0.24, t1), white, true);
    }
  face(0.56, tone(p.rgb.pole, 0.8), -0.02);
}

/** 家。x・y・幅・奥行き・高さと、壁と屋根の色の番号 */
const HOUSES: readonly (readonly [number, number, number, number, number, number])[] = [
  [33, 27, 9, 7, 5.2, 0],
  [47, 36, 8, 9, 5.6, 1],
  [-34, 28, 10, 8, 5.4, 2],
  [-51, 30, 9, 8, 6, 0],
  [34, -29, 9, 9, 5.6, 1],
  [52, -31, 11, 8, 5.2, 2],
  [-32, -29, 9, 8, 6, 0],
  [-48, -36, 10, 9, 5.2, 1],
];

function addHouse(m: Mesh, [x, y, w, l, h, k]: (typeof HOUSES)[number], p: Palette): void {
  const wall = p.sets.wall[k],
    roof = p.sets.roof[k],
    eave = h * 0.72,
    lit = (i: number): boolean => p.night && (i + k) % 2 === 1;
  m.box(HERE, [x - w / 2, x + w / 2, y - l / 2, y + l / 2], 0, eave, wall);
  m.block(
    HERE,
    eave,
    [x - w / 2 - 0.5, x + w / 2 + 0.5, y - l / 2 - 0.5, y + l / 2 + 0.5],
    h + 1.3,
    [x - w / 2 + 2.2, x + w / 2 - 2.2, y - 0.1, y + 0.1],
    roof,
  );
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const X = x - w / 2 + ((i + 0.5) * w) / 3,
        Y = y + s * (l / 2 + 0.03);
      m.quad([X - 0.6, Y, 1.2], [X + 0.6, Y, 1.2], [X + 0.6, Y, 2.5], [X - 0.6, Y, 2.5], p.rgb.pane, lit(i));
    }
    for (let i = 0; i < 2; i++) {
      const X = x + s * (w / 2 + 0.03),
        Y = y - l / 2 + ((i + 0.5) * l) / 2;
      m.quad([X, Y - 0.6, 1.2], [X, Y + 0.6, 1.2], [X, Y + 0.6, 2.5], [X, Y - 0.6, 2.5], p.rgb.pane, lit(i));
    }
  }
}

/** 動かない物をすべて足す。g は、木が道に掛からないかを調べるのに使う 2D の文脈 */
export function buildTown(m: Mesh, road: Road, p: Palette, g: CanvasRenderingContext2D): void {
  const { apron, island } = road;
  m.post(HERE, 0, 0, apron, 0, 0.22, p.rgb.kerb, 48);
  for (let j = 0; j < 4; j++)
    m.post(
      HERE,
      0,
      0,
      island * (1 - j * 0.22),
      0.22 + j * 0.2,
      0.42 + j * 0.2,
      j % 2 ? p.rgb['isle-2'] : p.rgb.isle,
      40,
      island * (1 - (j + 1) * 0.22),
    );
  for (const t of islandTrees(island)) addTree(m, { ...t, size: t.size * 0.95 }, 0.8, p);
  g.save();
  g.resetTransform();
  for (const t of TREES) {
    if (Math.hypot(t.x, t.y) > SPAN - 2) continue;
    roadOutline(g, road, 3.6 + t.size);
    if (!g.isPointInPath(t.x, t.y)) addTree(m, t, 0, p);
  }
  g.restore();
  for (let k = 0; k < ARMS; k++) {
    addSplitters(m, road, k, p);
    addSign(m, road, k, p);
  }
  for (const h of HOUSES) addHouse(m, h, p);
}
