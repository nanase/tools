import { type Bridge, DRIVE, FRAME, HOLD, straight } from '../bridge';
import { add, aim, apply, chain, dist, type M4, R, rng, scl, sub, T, type V3 } from '../math';
import { GLASS, METAL, Mesh } from '../mesh';
import { sideBox, tree } from '../town';
import { made } from '../works';

/**
 * ローリング・ブリッジ。12 m を 8 つに分け、継ぎ目の両側の油圧シリンダー（7 か所 × 2 = 14 本）が伸びると 45° ずつ曲がる。
 * 手すりの高さと幅・水路の岸の形は写真からの見積もり
 */
const N = 8,
  S = 1.5,
  X0 = -6,
  Z = 1,
  H = 1.12,
  TURN = Math.PI / 4,
  /** 手すりの上の端が、区画の端から引っ込む長さ。45° 曲がったとき、隣と 1 点で合う */
  INSET = H * Math.tan(TURN / 2),
  LINK = 0.56,
  HALF = 1.05,
  STEEL = '#929ca1',
  STEEL2 = '#737d82',
  WOOD = '#a98c66';
/** 区画の位置。1 つ目は岸に載ったまま動かない */
const segs = (o: number): M4[] => {
  const list: M4[] = [T(X0, 0, Z)];
  for (let i = 1; i < N; i++) list.push(chain(list[i - 1], T(S, 0, 0), R([0, 1, 0], -o * TURN)));
  return list;
};
/** 継ぎ目 i（1〜7）の、床の丁番・手すりの上の端 2 つ・リンクが合う点 */
function knee(list: readonly M4[], i: number, y: number): { base: V3; a: V3; b: V3; top: V3 } {
  const base = apply(list[i], [0, y, 0.06]),
    a = apply(list[i - 1], [S - INSET, y, H]),
    b = apply(list[i], [INSET, y, H]),
    mid = scl(add(a, b), 0.5),
    up = sub(mid, base),
    l = Math.hypot(...up),
    rise = Math.sqrt(Math.max(0, LINK ** 2 - (dist(a, b) / 2) ** 2));
  return { base, a, b, top: add(mid, scl(up, rise / l)) };
}
/** p から q へ伸ばした、長さ 1 の形の行列 */
function stretch(p: V3, q: V3): M4 {
  const m = aim(p, q),
    l = dist(p, q);
  for (const i of [8, 9, 10]) m[i] *= l;
  return m;
}
const eachKnee = <K>(o: number, f: (k: ReturnType<typeof knee>) => K[]): K[] => {
  const list = segs(o);
  return Array.from({ length: N - 1 }, (_, i) => [-HALF, HALF].flatMap((y) => f(knee(list, i + 1, y)))).flat();
};

export const rolling: Bridge = {
  span: 13,
  rope: true,
  sky: { a: -62, e: 30, x: [-9, 9], y: [9, 4], z: 7.4, p: { a: -52, e: 36, x: [-8, 7] } },
  marks: [
    { t: '油圧シリンダー', c: 'd', at: (o) => add(knee(segs(o), 2, -HALF).base, [0, 0, 0.7]), x: 64, y: -84 },
    { t: 'ヒンジ', c: 'h', at: (o) => knee(segs(o), 1, -HALF).base, x: 20, y: 66 },
  ],
  say: {
    warn: '橋を動かす合図',
    gate: 'ロープを張って止める',
    lift: 'ロープを外して通行再開',
    open: '橋が巻き上がる',
    pass: '八角形になる',
    close: '橋が伸びて戻る',
  },
  spec: {
    reach: 34,
    stop: 8.8,
    gate: 7.6,
    open: 14,
    close: 14,
    shipV: 1,
    shipFar: 1,
    hold: 1,
    show: 5,
    ships: [],
    lanes: [
      { kind: 'walk', dir: 1, off: -0.45, every: 4, v: 1.4 },
      { kind: 'walk', dir: -1, off: -0.45, every: 4.4, v: 1.4 },
    ],
  },
  look: {
    water: [0.06, 0.095, 0.075],
    ripple: 0.2,
    sunDir: [-0.4, -0.66, 0.64],
    horizon: [0.7, 0.78, 0.85],
    fogNear: 160,
    fogFar: 900,
  },
  shade: { at: [0, 0, 2], r: 24 },
  views: {
    shore: { eye: [9, -17, 5.6], at: [-1, 0, 2.7], fov: 0.74 },
    ship: { eye: [4.5, -13, 3.4], at: [-2.4, 0, 2.6], fov: 0.62 },
    deck: { eye: [-15, -1.6, 3], at: [-3, 0.2, 2], fov: 0.82 },
  },
  mech: {
    eye: [3.4, -13.6, 5],
    at: [-1.6, 0, 3.5],
    fov: 0.92,
    tall: { eye: [2, -20, 6], at: [-2.4, 0, 3], fov: 0.6 },
  },
  path: straight(() => Z + 0.1),
  cars: ['car'],
  ships: () => [],
  gates: [
    { at: [-7.8, 1.3, Z], dir: [0, -1, 0], len: 2.6 },
    { at: [7.8, -1.3, Z], dir: [0, 1, 0], len: 2.6 },
  ],
  lights: [],
  build() {
    const m = new Mesh(),
      seg = new Mesh(),
      r = rng(2004),
      stone = '#b9b5ab',
      pave = '#c6c1b5';
    /* 岸。水路は手前の広い水面から奥へ入り込み、奥で行き止まる */
    for (const s of [-1, 1]) {
      const q = sideBox(m, s),
        edge = s < 0 ? 4.4 : 5.7;
      q(edge, 90, -5.5, 26, -3, Z - 0.02, stone, pave);
      q(edge, edge + 0.4, -5.5, 26, Z - 0.05, Z + 0.02, '#a5a197', '#aeaa9f');
      for (let i = 0; i < 24; i++) q(edge + 0.6, 40, -4.6 + i * 1.25, -4.58 + i * 1.25, Z - 0.02, Z - 0.01, '#aaa599');
      for (let i = 0; i < 3; i++)
        tree(m, s * (15 + i * 9), 11 + (i % 2) * 6, Z, 2.4 + r(), i + s * 20 + 40, '#5a7449', '#728a57');
      for (let i = 0; i < 4; i++) q(12 + i * 7, 14 + i * 7, -3.4, -2.8, Z, Z + 0.46, '#8a7a62');
      /* ガラスの建物 */
      const front = s < 0 ? 17 : 19;
      q(front, front + 30, 6, 60, 0, 24, '#8f999e', '#6f787d');
      m.as(GLASS, () => q(front - 0.06, front, 7, 59, 4.4, 23.4, '#5b7785'));
      m.panes(
        'y',
        6,
        -1,
        Math.min(s * front, s * (front + 30)),
        Math.max(s * front, s * (front + 30)),
        4.4,
        23.4,
        14,
        6,
        1.8,
        2.6,
        '#56707d',
      );
      for (let i = 0; i < 6; i++) q(front - 0.3, front - 0.1, 6, 60, 4.2 + i * 3.3, 4.5 + i * 3.3, '#c8cecf');
      for (let i = 0; i < 9; i++) q(front - 0.4, front + 0.1, 7 + i * 6.4, 7.4 + i * 6.4, Z, 4.4, '#dadcd8');
    }
    m.box(-90, 90, 26, 60, -3, Z - 0.02, stone, pave);
    m.box(-16, 18, 40, 58, 0, 20, '#a9b0b2', '#767f84');
    m.panes('y', 40, -1, -15, 17, 2.4, 19.4, 13, 6, 1.8, 2.3, '#4e6773');
    /* 手前の水面をはさんだ、向かいの岸 */
    m.box(-140, 140, -110, -52, -3, Z, stone, pave);
    for (let i = 0; i < 7; i++) {
      const x = -96 + i * 32,
        h = 18 + r() * 22;
      m.box(x, x + 24, -100, -74, 0, h, ['#8a6658', '#c3c8c8', '#8e9ca3', '#d3cdbf'][i % 4], '#6f777b');
      m.panes('y', -74, 1, x + 0.6, x + 23.4, 2, h - 0.6, 8, Math.round(h / 3.3), 1.7, 1.9);
    }
    /* 区画 1 つ。床と、台の形の手すり */
    seg.box(0.02, S - 0.02, -HALF + 0.06, HALF - 0.06, -0.06, 0.1, STEEL2, WOOD);
    for (let i = 0; i < 9; i++)
      seg.box(0.1 + i * 0.165, 0.115 + i * 0.165, -HALF + 0.08, HALF - 0.08, 0.1, 0.104, '#7f6747');
    seg.as(METAL, () => {
      for (const y of [-HALF, HALF]) {
        const p = (x: number, z: number): V3 => [x, y, z];
        seg.beam(p(0.02, 0.02), p(S - 0.02, 0.02), 0.09, 0.2, STEEL);
        seg.beam(p(0.02, 0.06), p(INSET, H), 0.06, 0.08, STEEL);
        seg.beam(p(S - 0.02, 0.06), p(S - INSET, H), 0.06, 0.08, STEEL);
        seg.beam(p(INSET - 0.02, H), p(S - INSET + 0.02, H), 0.07, 0.08, STEEL);
        for (let i = 1; i < 8; i++) {
          const x = (S * i) / 8,
            u = INSET + ((S - INSET * 2) * i) / 8;
          seg.rod(p(x, 0.1), p(u, H - 0.03), 0.011, STEEL2, 5);
        }
        seg.rod([0, y - 0.07, 0.04], [0, y + 0.07, 0.04], 0.07, STEEL2, 10, 0.07, true);
      }
    });
    const link = made((k) => k.beam([0, 0, 0], [0, 0, 1], 0.045, 0.06, STEEL)),
      barrel = made((k) => k.rod([0, 0, 0], [0, 0, 1], 0.055, STEEL2, 12, 0.055, true)),
      rod = made((k) => k.rod([0, 0, 0], [0, 0, 1], 0.03, '#dfe4e6', 10, 0.03, true)),
      links = (o: number): M4[] => eachKnee(o, (k) => [stretch(k.a, k.top), stretch(k.b, k.top)]),
      /* 筒の長さは変わらず、ロッドだけが伸びる */
      TUBE = 0.95,
      tubes = (o: number): M4[] =>
        eachKnee(o, (k) => [stretch(k.base, add(k.base, scl(sub(k.top, k.base), TUBE / dist(k.top, k.base))))]),
      rods = (o: number): M4[] => eachKnee(o, (k) => [stretch(k.base, k.top)]);
    return {
      still: m,
      parts: { seg, link, barrel, rod },
      pose: (o) => ({ seg: segs(o), link: links(o), barrel: tubes(o), rod: rods(o) }),
      /* 8 つの区画・手すりの中の 14 本の油圧シリンダー・床の高さの丁番は、設計者の説明と写真で確かめた */
      works: () => {
        const g = '#888888',
          hinge = made((w) => w.rod([0, -HALF - 0.1, 0.04], [0, HALF + 0.1, 0.04], 0.075, g, 12, 0.075, true)),
          tube = made((w) => w.rod([0, 0, 0], [0, 0, 1], 0.075, g, 14, 0.075, true)),
          bar = made((w) => w.rod([0, 0, 0], [0, 0, 1], 0.04, g, 10, 0.04, true)),
          arm = made((w) => w.beam([0, 0, 0], [0, 0, 1], 0.05, 0.07, g));
        return {
          hide: ['link', 'barrel', 'rod'],
          parts: {
            hinge: { mesh: hinge, tone: HOLD },
            tube: { mesh: tube, tone: DRIVE },
            bar: { mesh: bar, tone: DRIVE },
            arm: { mesh: arm, tone: FRAME },
          },
          pose: (o) => ({ hinge: segs(o).slice(1), tube: tubes(o), bar: rods(o), arm: links(o) }),
        };
      },
    };
  },
};
