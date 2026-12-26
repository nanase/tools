import { type Bridge, DRIVE, HOLD, straight } from '../bridge';
import { add, aim, apply, FLIP, type M4, mix, mul, RA, rng, T, type V3 } from '../math';
import { Mesh } from '../mesh';
import { barge, yacht } from '../ships';
import { farBank, house, railing, sideBox, tree } from '../town';
import { made } from '../works';

/**
 * マヘレ橋。中央のはね橋と、左右に 4 つずつの低いアーチ。寸法はどの資料にもなく、写真からの見積もり。
 * 頭上の腕と床は平行のまま動き、つり材の向きは変わらない
 */
const Z = 3.5,
  /** 床の付け根・門の柱・腕の軸の高さ */
  HX = -6.7,
  PX = -7.5,
  TOP = Z + 5.9,
  /** 付け根からつり材までの長さと、床・腕の後ろの長さ */
  ARM = 5.7,
  LEAF = 6.64,
  BACK = 5.1,
  A = 80 * (Math.PI / 180),
  HALF = 2.7,
  WHITE = '#eceae2',
  WHITE2 = '#d5d3ca',
  BLACK = '#23282b';
/** 中央がふくらんだ道の高さ */
const zAt = (x: number): number => Z - 0.9 * Math.min(1, Math.max(0, (Math.abs(x) - 6.7) / 34)) ** 1.3;
const leafAt = (o: number): M4 => RA([HX, 0, Z - 0.15], [0, 1, 0], -o * A);
const armAt = (o: number): M4 => RA([PX, 0, TOP], [0, 1, 0], -o * A);

export const magere: Bridge = {
  span: 26,
  sky: { a: -62, e: 32, x: [-25, 25], y: [36, 6], z: 12, p: { a: -50, e: 38, x: [-19, 19] } },
  marks: [
    { t: 'おもり', c: 'h', at: (o) => apply(armAt(o), [PX - BACK + 0.3, -HALF, TOP - 0.1]), x: -58, y: -54 },
    { t: 'つり材', c: 'd', at: (o) => add(apply(armAt(o), [PX + ARM, -HALF, TOP]), [0, 0, -2.6]), x: 74, y: -70 },
  ],
  say: { open: '橋が跳ね上がる', close: '橋が下りる' },
  spec: {
    reach: 66,
    stop: 14.4,
    gate: 12.8,
    open: 11,
    close: 11,
    shipV: 4.2,
    shipFar: 92,
    hold: 26,
    ships: [{ len: 24 }, { len: 11 }],
    lanes: [
      { kind: 'walk', dir: 1, off: -1.7, every: 3, v: 1.6 },
      { kind: 'walk', dir: -1, off: -1.7, every: 3.2, v: 1.6 },
      { kind: 'bike', dir: 1, off: -0.6, every: 6, v: 3.6 },
      { kind: 'bike', dir: -1, off: -0.6, every: 6.5, v: 3.6 },
    ],
  },
  look: {
    water: [0.07, 0.105, 0.095],
    ripple: 0.34,
    sunDir: [-0.42, -0.7, 0.58],
    horizon: [0.7, 0.78, 0.85],
  },
  shade: { at: [0, 0, 6], r: 56 },
  views: {
    shore: { eye: [-19, -34, 8.5], at: [0.5, 0, 6.4], fov: 0.78 },
    ship: { eye: [5, -44, 6.5], at: [0, 0, 7], fov: 0.72 },
    deck: { eye: [-27, -1.4, 5.7], at: [-3, 0.4, 7.6], fov: 0.86 },
  },
  mech: {
    eye: [-15, -26, 11],
    at: [-1.4, 0, 7.4],
    fov: 0.7,
    tall: { eye: [-16, -38, 13], at: [-1.6, 0, 7.4], fov: 0.54 },
  },
  path: straight(zAt),
  cars: ['car'],
  ships: () => [barge(24, '#20292d', 'box'), yacht(11, '#dfe4e4')],
  gates: [
    { at: [-12.9, 2.5, zAt(12.9)], dir: [0, -1, 0], len: 5 },
    { at: [12.9, -2.5, zAt(12.9)], dir: [0, 1, 0], len: 5 },
  ],
  lights: [
    { at: [-14, -2.6, zAt(14)], face: [-1, 0, 0] },
    { at: [14, 2.6, zAt(14)], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      leaf = new Mesh(),
      arm = new Mesh(),
      r = rng(1934),
      /** アーチ 4 つの幅と、橋脚の厚み */
      span = 7.6,
      pier = 0.9,
      x0 = 8.4;
    for (const s of [-1, 1]) {
      const q = sideBox(m, s);
      q(6.9, 8.4, -3.6, 3.6, -3, Z - 0.5, WHITE2);
      for (let i = 0; i < 4; i++) {
        const a = x0 + i * (span + pier),
          b = a + span;
        /* アーチの上の壁。水ぎわから丸く立ち上がる */
        for (const y of [-1, 1]) {
          const n = 12,
            v = y * 2.95,
            arch = (k: number): V3 => {
              const u = k / n;
              return [s * mix(a, b, u), v, 0.35 + 1.75 * Math.sin(u * Math.PI) ** 0.55];
            };
          for (let k = 0; k < n; k++) {
            const p = arch(k),
              e = arch(k + 1),
              c: V3 = [e[0], v, zAt(e[0])],
              f: V3 = [p[0], v, zAt(p[0])];
            if (s * y < 0) m.quad(p, e, c, f, WHITE);
            else m.quad(f, c, e, p, WHITE);
            if (y > 0) {
              const back = (t: V3): V3 => [t[0], -v, t[2]];
              if (s > 0) m.quad(p, e, back(e), back(p), '#b9b6ab');
              else m.quad(back(p), back(e), e, p, '#b9b6ab');
            }
          }
          for (let k = 0; k < 5; k++)
            q(a, b, v - 0.02, v + 0.02, zAt(a) - 0.2 - k * 0.24, zAt(a) - 0.18 - k * 0.24, '#c9c6bb');
        }
        q(b, b + pier, -2.96, 2.96, -3, zAt(b) - 0.02, WHITE2);
        q(b + 0.1, b + pier - 0.1, -3.5, 3.5, -3, 0.8, '#6c6a62');
        q(a - 0.02, b + pier, -2.8, 2.8, zAt(b) - 0.24, zAt(b) - 0.02, '#8b8477', '#8d8a82');
        q(a - 0.02, b + pier, -1.7, 1.7, zAt((a + b) / 2) - 0.1, zAt((a + b) / 2) - 0.005, '#6d6a65');
        for (const y of [-2.75, 2.75])
          railing(m, s > 0 ? [a, b + pier] : [-b - pier, -a], y, zAt((a + b) / 2) - 0.05, { col: BLACK, step: 1.7 });
      }
      q(6.7, 8.5, -2.8, 2.8, Z - 0.6, Z - 0.02, '#8b8477', '#8d8a82');
      const e = x0 + 4 * (span + pier),
        g = zAt(60);
      q(e, 300, -260, 260, -3, g - 0.02, '#8f7a69', '#a39d92');
      q(e, 300, -2.6, 2.6, g - 0.1, g, '#77746e');
      q(e + 12, e + 17, -260, 260, g - 0.05, g + 0.01, '#6f7072');
      for (let i = 0; i < 16; i++) {
        const y = (i % 2 ? 1 : -1) * (9 + Math.floor(i / 2) * 15 + r() * 3);
        tree(m, s * (e + 4), y, g, 3.6 + r() * 1.4, i + s * 40 + 50, '#5c7448', '#748a55');
      }
      /* 運河の家。幅が狭く、背が高い */
      const wall = ['#70493e', '#7f5a4b', '#584238', '#94705c', '#d8cdb8', '#654a42', '#b9a78c'];
      for (const y of [-1, 1])
        for (let i = 0; i < 16; i++) {
          const w = 6.2 + r() * 1.6;
          house(
            m,
            s * (e + 26 + r()),
            y * (10 + i * 7.6),
            g,
            12,
            w,
            4 + Math.floor(r() * 2),
            wall[Math.floor(r() * wall.length)],
            '#454c52',
            r() < 0.7 ? 'gable' : 'flat',
            3,
          );
        }
      /* 船を導く杭 */
      for (const y of [-1, 1])
        for (const k of [5.4, 8.2]) m.rod([s * 7, y * k, -3], [s * 7, y * k, 2.6], 0.26, '#3d3a34', 8, 0.26, true);
      /* 門。2 本の柱と、上の丸い横木 */
      m.shell(() => {
        for (const y of [-1, 1]) {
          q(7.15, 7.85, y * HALF - 0.24, y * HALF + 0.24, Z - 0.6, TOP - 0.15, WHITE);
          q(7.02, 7.98, y * HALF - 0.34, y * HALF + 0.34, Z - 0.6, Z + 0.7, WHITE2);
          m.beam([s * 7.5, y * (HALF - 0.1), TOP - 1.7], [s * 7.5, y * (HALF - 1.5), TOP - 0.5], 0.3, 0.34, WHITE);
          /* 岸の側の支え */
          m.beam([s * 7.7, y * HALF, TOP - 1.4], [s * 10.6, y * HALF, zAt(10.6)], 0.26, 0.3, WHITE);
        }
        q(7.2, 7.8, -HALF - 0.5, HALF + 0.5, TOP - 0.55, TOP - 0.12, WHITE);
      });
    }
    farBank(m, 262, zAt(60), ['#7a5044', '#85604f', '#a8927a', '#cfc6b4'], '#454c52', 34);
    /* 床。左の 1 枚を作り、右は裏返して使う */
    leaf.box(HX, HX + LEAF, -2.5, 2.5, Z - 0.3, Z - 0.02, WHITE2, '#8a7f6e');
    for (let i = 0; i < 12; i++)
      leaf.box(HX + 0.2 + i * 0.53, HX + 0.26 + i * 0.53, -2.45, 2.45, Z - 0.02, Z, '#6f6658');
    for (const y of [-2.4, 0, 2.4]) leaf.box(HX, HX + LEAF, y - 0.13, y + 0.13, Z - 0.75, Z - 0.3, WHITE);
    for (const y of [-2.45, 2.45]) railing(leaf, [HX + 0.3, HX + LEAF - 0.1], y, Z, { col: WHITE, step: 1.5, h: 1.05 });
    /* 頭上の腕。前の端でつり、後ろのおもりで釣り合う */
    for (const y of [-HALF, HALF]) {
      arm.beam([PX - BACK, y, TOP], [PX + ARM + 0.3, y, TOP], 0.34, 0.46, WHITE);
      arm.beam([PX - 0.6, y, TOP + 0.3], [PX + 0.6, y, TOP + 0.3], 0.4, 0.3, WHITE2);
    }
    for (const x of [PX - 2.6, PX + 2.4, PX + ARM]) arm.beam([x, -HALF, TOP], [x, HALF, TOP], 0.26, 0.3, WHITE);
    arm.beam([PX - 2.6, -HALF, TOP], [PX + 2.4, HALF, TOP], 0.14, 0.14, WHITE2);
    arm.beam([PX - 2.6, HALF, TOP], [PX + 2.4, -HALF, TOP], 0.14, 0.14, WHITE2);
    arm.box(PX - BACK - 0.3, PX - BACK + 0.9, -HALF - 0.3, HALF + 0.3, TOP - 0.42, TOP + 0.36, WHITE, WHITE2);
    const tie = made((k) => k.rod([0, 0, 0], [0, 0, 1], 0.05, '#3b3f41', 6)),
      ties = (o: number): M4[] => {
        const a = armAt(o),
          b = leafAt(o);
        return [-HALF, HALF].flatMap((y) => {
          const p = apply(b, [HX + ARM, y * 0.95, Z - 0.4]),
            q = apply(a, [PX + ARM, y, TOP]),
            g = aim(p, q),
            l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
          for (const i of [8, 9, 10]) g[i] *= l;
          return [g, mul(FLIP, g)];
        });
      },
      both = (a: M4): M4[] => [a, mul(FLIP, a)];
    return {
      still: m,
      parts: { leaf, arm, tie },
      pose: (o) => ({ leaf: both(leafAt(o)), arm: both(armAt(o)), tie: ties(o) }),
      /* おもりで釣り合わせ、1994 年まで橋番が鎖を引いて開けていたことは資料で確かめた。今の動力は確かめられず、描かない */
      works: () => {
        const g = '#888888',
          weight = made((w) =>
            w.box(PX - BACK - 0.3, PX - BACK + 0.9, -HALF - 0.3, HALF + 0.3, TOP - 0.42, TOP + 0.36, g),
          ),
          hinge = made((w) => w.rod([HX, -2.7, Z - 0.15], [HX, 2.7, Z - 0.15], 0.16, g, 12, 0.16, true)),
          pivot = made((w) => w.rod([PX, -HALF - 0.4, TOP], [PX, HALF + 0.4, TOP], 0.16, g, 12, 0.16, true)),
          link = made((w) => w.rod([0, 0, 0], [0, 0, 1], 0.11, g, 10));
        return {
          hide: ['tie'],
          parts: {
            weight: { mesh: weight, tone: HOLD },
            hinge: { mesh: hinge, tone: HOLD },
            pivot: { mesh: pivot, tone: HOLD },
            link: { mesh: link, tone: DRIVE },
          },
          pose: (o) => ({
            weight: both(armAt(o)),
            hinge: both(leafAt(o)),
            pivot: both(T(0, 0, 0)),
            link: ties(o),
          }),
        };
      },
    };
  },
};
