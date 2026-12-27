import { type Bridge, DRIVE, FRAME, HOLD, type Rope, straight } from '../bridge';
import { add, chain, ident, type M4, mix, R, rng, T, type V3 } from '../math';
import { GLASS, METAL, Mesh } from '../mesh';
import { tour, yacht } from '../ships';
import { farBank, house, railing, sideBox, tree } from '../town';
import { made } from '../works';

/**
 * ヘルン橋。長さ 25.5 m の床が 3 枚に分かれ、N の字にたたまれる。幅 5 m・全長 105 m（桟橋を含む）は資料の値。
 * 門の高さと傾き・綱を付ける所は写真からの見積もり
 */
const Z = 2.7,
  L = 8.5,
  X0 = -12.75,
  A = 84 * (Math.PI / 180),
  RED = '#a63a34',
  RED2 = '#86302b',
  /** 門。根元の x・高さ・閉じたときと、たたんだときの傾き（右へ倒れる向きが正） */
  GATES = [
    { x: X0 + 0.5, h: 12.4, a: 0.42, b: 0.03 },
    { x: X0 - 1.7, h: 11.6, a: 0.33, b: -0.12 },
  ] as const,
  GY = 3.1;
/** 3 枚の床の位置。1 枚目と 3 枚目は上へ、2 枚目は下へ折れる */
const joint = (o: number, i: number): V3 => {
  const a = o * A;
  return [X0 + i * L * Math.cos(a), 0, Z + (i % 2 ? L * Math.sin(a) : 0)];
};
const panels = (o: number): M4[] =>
  [0, 1, 2].map((i) => {
    const p = joint(o, i);
    return chain(T(p[0], 0, p[2]), R([0, 1, 0], (i % 2 ? 1 : -1) * o * A));
  });
const lean = (g: (typeof GATES)[number], o: number): number => mix(g.a, g.b, o);
const topOf = (g: (typeof GATES)[number], o: number, y: number): V3 => {
  const a = lean(g, o);
  return [g.x + Math.sin(a) * g.h, y, Z + Math.cos(a) * g.h];
};
const gateAt = (g: (typeof GATES)[number], o: number): M4 =>
  chain(T(g.x, 0, Z), R([0, 1, 0], lean(g, o)), scaleZ(g.h / 12));
const scaleZ = (k: number): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
/** 綱。床の継ぎ目 → 門の上 → 桟橋の基礎 */
const cables = (o: number): V3[][] =>
  [-1, 1].flatMap((y) => {
    const v = y * GY,
      side = (p: V3): V3 => [p[0], y * 2.55, p[2]],
      [front, back] = GATES;
    return [
      [side(add(joint(o, 2), [-0.3, 0, 0])), topOf(front, o, v), topOf(back, o, v), [X0 - 13.5, v, Z - 0.3]],
      [side(add(joint(o, 1), [-0.3, 0, 0])), topOf(back, o, v * 0.97), [X0 - 11.5, v, Z - 0.3]],
    ];
  });

export const hoern: Bridge = {
  span: 28,
  sky: { a: -58, e: 34, x: [-28, 24], y: [36, 6], z: 14, p: { a: -46, e: 40, x: [-22, 23] } },
  marks: [
    { t: 'ヒンジ', c: 'h', at: (o) => add(joint(o, 1), [0, -2.6, -0.1]), x: 120, y: -64 },
    { t: '引き上げ用のワイヤ', c: 'd', at: (o) => add(topOf(GATES[0], o, -GY), [0.4, 0, -0.5]), x: 96, y: -28 },
  ],
  say: { open: '橋が 3 つに折れる', close: '橋がまっすぐに戻る' },
  shipX: 2.6,
  spec: {
    reach: 74,
    stop: 17,
    gate: 15.2,
    open: 13,
    close: 13,
    shipV: 4.4,
    shipFar: 98,
    hold: 27,
    ships: [{ len: 13 }, { len: 21 }],
    lanes: [
      { kind: 'walk', dir: 1, off: -1.5, every: 3, v: 1.6 },
      { kind: 'walk', dir: -1, off: -1.5, every: 3.2, v: 1.6 },
      { kind: 'bike', dir: 1, off: -0.5, every: 9, v: 3.6 },
      { kind: 'bike', dir: -1, off: -0.5, every: 8, v: 3.6 },
    ],
  },
  look: { water: [0.06, 0.1, 0.105], ripple: 0.4, sunDir: [0.42, -0.68, 0.6], horizon: [0.71, 0.78, 0.84] },
  shade: { at: [-4, 0, 6], r: 60 },
  views: {
    shore: { eye: [18, -38, 10], at: [-3, 0, 6.6], fov: 0.76 },
    ship: { eye: [8, -48, 7], at: [-2, 0, 7.4], fov: 0.74 },
    deck: { eye: [-33, -1.2, 5], at: [-8, 0.4, 7.6], fov: 0.88 },
  },
  mech: {
    eye: [13, -32, 14],
    at: [-5.6, 0, 7.4],
    fov: 0.74,
    tall: { eye: [12, -47, 17], at: [-5.6, 0, 7.6], fov: 0.56 },
  },
  path: straight(() => Z),
  cars: ['car'],
  ships: () => [yacht(13, '#e9ecea'), tour(21, '#f4f5f1', '#1f4e79')],
  gates: [
    { at: [-15.6, 2.4, Z], dir: [0, -1, 0], len: 4.8 },
    { at: [15.6, -2.4, Z], dir: [0, 1, 0], len: 4.8 },
  ],
  lights: [
    { at: [-16.6, -2.5, Z], face: [-1, 0, 0] },
    { at: [16.6, 2.5, Z], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      panel = new Mesh(),
      gate = new Mesh(),
      cable = made((c) => c.rod([0, 0, 0], [0, 0, 1], 0.045, '#3a3f42', 5)),
      r = rng(1997),
      wood = '#8d8474',
      dark = '#4b443a';
    /* 桟橋。木の杭の上に木の床 */
    for (const s of [-1, 1]) {
      const q = sideBox(m, s),
        end = s < 0 ? 40 : 52;
      q(12.95, end, -2.6, 2.6, Z - 0.28, Z, dark, wood);
      for (let i = 0; i < end * 2 - 27; i++) q(13.2 + i * 0.5, 13.24 + i * 0.5, -2.58, 2.58, Z, Z + 0.006, '#6e6658');
      for (const y of [-2.3, 0, 2.3]) q(12.95, end, y - 0.16, y + 0.16, Z - 0.8, Z - 0.28, dark);
      for (let i = 0; i * 4.6 + 14 < end; i++)
        for (const y of [-2.2, 2.2])
          m.rod([s * (14 + i * 4.6), y, -4], [s * (14 + i * 4.6), y, Z - 0.3], 0.24, dark, 8);
      for (const y of [-2.5, 2.5]) railing(m, s < 0 ? [-end, -13.6] : [13.1, end], y, Z, { col: '#e8eae6', step: 1.8 });
      /* 先端の白い係船杭 */
      for (const [x, y] of [
        [13.4, -5.6],
        [13.4, 5.6],
        [15.6, -9],
        [15.6, 9],
        [22, -12],
      ] as const) {
        m.rod([s * x, y, -4], [s * x, y, 2.1], 0.5, '#23272a', 12);
        m.rod([s * x, y, 2.1], [s * x, y, 3.3], 0.52, '#eef0ec', 12, 0.52, true);
      }
      /* 岸 */
      q(end, 300, -300, 300, -4, Z - 0.02, '#a49d8f', '#b3ada0');
      q(end - 0.3, end + 0.5, -300, 300, 1.6, Z + 0.1, '#8e8778');
      for (let i = 0; i < 12; i++) {
        const y = (i % 2 ? 1 : -1) * (12 + Math.floor(i / 2) * 15);
        tree(m, s * (end + 8), y, Z, 3.4 + r() * 1.4, i + s * 30 + 60, '#567047', '#6f8855');
      }
      for (let i = 0; i < 7; i++) {
        const y = -150 + i * 48 + r() * 6;
        house(
          m,
          s * (end + 34 + r() * 10),
          y,
          Z,
          24,
          32,
          4 + Math.floor(r() * 4),
          ['#835448', '#c8ccca', '#74493e', '#d9d4c8'][i % 4],
          '#6a7074',
          'flat',
          3.3,
        );
      }
    }
    farBank(m, 300, Z, ['#c9cbc6', '#835448', '#b3aea2', '#dad5c9'], '#666d70', 97);
    /* ガラス張りの高い建物 */
    m.box(-92, -70, 34, 58, 0, 46, '#7c8a92', '#5f696f');
    m.as(GLASS, () => m.box(-70.2, -69.9, 35, 57, 6, 45, '#4a6472'));
    m.panes('y', 34, -1, -91, -71, 6, 45, 8, 12, 2, 2.4, '#46606d');
    /* 床 1 枚。付け根が x = 0 */
    panel.as(METAL, () => {
      for (const y of [-2.45, 2.45]) panel.box(0.06, L - 0.06, y - 0.14, y + 0.14, -0.72, 0.02, RED);
      for (let i = 0; i < 5; i++) panel.box(0.3 + i * 1.92, 0.52 + i * 1.92, -2.4, 2.4, -0.6, -0.22, RED2);
      for (const x of [0.1, L - 0.1])
        for (const y of [-2.75, 2.75]) panel.rod([x, y - 0.2, -0.1], [x, y + 0.2, -0.1], 0.3, '#d9a521', 12, 0.3, true);
    });
    panel.box(0.06, L - 0.06, -2.4, 2.4, -0.22, 0, dark, wood);
    for (let i = 0; i < 17; i++) panel.box(0.3 + i * 0.49, 0.34 + i * 0.49, -2.38, 2.38, 0, 0.006, '#6e6658');
    for (const y of [-2.45, 2.45]) railing(panel, [0.25, L - 0.25], y, 0, { col: '#e8eae6', step: 1.6 });
    /* 門。高さ 12 m で作り、橋に合わせて伸ばす */
    gate.as(METAL, () => {
      for (const y of [-GY, GY]) {
        gate.beam([0, y, 0], [0, y, 12], 0.34, 0.34, RED);
        gate.rod([0, y - 0.35, 0], [0, y + 0.35, 0], 0.34, '#d9a521', 14, 0.34, true);
        gate.rod([0, y - 0.24, 12], [0, y + 0.24, 12], 0.36, RED2, 14, 0.36, true);
      }
      for (const z of [12, 11]) gate.beam([0, -GY, z], [0, GY, z], 0.24, 0.26, RED);
      for (let i = 0; i < 6; i++) {
        const y = mix(-GY, GY, i / 6),
          e = mix(-GY, GY, (i + 1) / 6);
        gate.beam([0, y, i % 2 ? 12 : 11], [0, e, i % 2 ? 11 : 12], 0.12, 0.14, RED2);
      }
    });
    const strands = (o: number): M4[] =>
      cables(o).flatMap((p) =>
        p.slice(1).map((q, i) => {
          const a = p[i],
            d: V3 = [q[0] - a[0], q[1] - a[1], q[2] - a[2]],
            l = Math.hypot(...d),
            yaw = Math.atan2(d[1], d[0]);
          return chain(T(a[0], a[1], a[2]), R([0, 0, 1], yaw), R([0, 1, 0], Math.acos(d[2] / l)), scaleZ(l));
        }),
      );
    const gates = (o: number): M4[] => GATES.map((g) => gateAt(g, o));
    return {
      still: m,
      parts: { panel, gate, cable },
      pose: (o) => ({ panel: panels(o), gate: gates(o), cable: strands(o) }),
      /* 3 等分の丁番・門 2 つの根元の丁番・門の上を通って桟橋の基礎へ下りる綱は、設計した会社の説明で確かめた。巻き上げ機の置き場所は資料がなく、描かない */
      works: () => {
        const g = '#888888',
          pin = made((w) => w.rod([0, -3, -0.1], [0, 3, -0.1], 0.26, g, 14, 0.26, true)),
          root = made((w) => w.rod([0, -GY - 0.5, 0], [0, GY + 0.5, 0], 0.26, g, 14, 0.26, true)),
          frame = made((w) => {
            for (const y of [-GY, GY]) w.beam([0, y, 0], [0, y, 12], 0.34, 0.34, g);
            w.beam([0, -GY, 12], [0, GY, 12], 0.24, 0.26, g);
          }),
          base = made((w) => {
            for (const y of [-GY, GY]) w.box(X0 - 14.2, X0 - 10.8, y - 0.4, y + 0.4, Z - 0.7, Z - 0.2, g);
          });
        return {
          hide: ['cable'],
          mute: ['gate'],
          parts: {
            pin: { mesh: pin, tone: HOLD },
            root: { mesh: root, tone: HOLD },
            frame: { mesh: frame, tone: FRAME },
            base: { mesh: base, tone: DRIVE },
          },
          pose: (o) => ({
            pin: [0, 1, 2].map((i) => {
              const p = joint(o, i);
              return T(p[0], 0, p[2]);
            }),
            root: GATES.map((k) => T(k.x, 0, Z)),
            frame: gates(o),
            base: [ident()],
          }),
          ropes: (o): Rope[] => {
            const len = (p: V3[]): number =>
                p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1], q[2] - p[i][2]), 0),
              flat = cables(0).map(len);
            return cables(o).map((p, i) => ({ tone: DRIVE, p, run: flat[i] - len(p) }));
          },
        };
      },
    };
  },
};
