import { type Bridge, FRAME, HOLD, straight } from '../bridge';
import { add, apply, chain, ident, R, rng, T, type V3 } from '../math';
import { METAL, Mesh } from '../mesh';
import { barge, yacht } from '../ships';
import { hills, house, lamp, railing, sideBox, tree } from '../town';
import { arc, made } from '../works';

/**
 * ペガサス橋（1994 年の今の橋）。跳ねる桁の長さ 45.7 m は資料の値。円弧の半径・おもりの箱・
 * 上の水平な桁の高さは写真からの見積もり。円弧の中心 C のまわりに回りながら、転がった長さだけ岸へ下がる
 */
const Z = 4,
  /** 円弧の半径と、閉じたときの中心 */
  RR = 8.4,
  TRACK = Z + 0.6,
  C: V3 = [-21, 0, TRACK + RR],
  TIP = 23.6,
  A = 50 * (Math.PI / 180),
  /** 円弧と骨組みの面の、中央からのずれ */
  W = 6.5,
  STEEL = '#c2ccd2',
  STEEL2 = '#a9b5bd',
  ROAD = '#5d6164';
/** 開き具合 o のときの、転がる部分の位置 */
const roll = (o: number) => chain(T(C[0] - RR * o * A, 0, C[2]), R([0, 1, 0], -o * A), T(-C[0], 0, -C[2]));

export const pegasus: Bridge = {
  span: 46,
  sky: { a: -58, e: 33, x: [-46, 30], y: [54, 8], z: 24, p: { a: -46, e: 40, x: [-38, 26] } },
  marks: [
    { t: 'おもり', c: 'h', at: (o) => apply(roll(o), [-30, -5, 19]), x: -20, y: -64 },
    { t: '転がる円弧', c: 'h', at: (o) => [C[0] - RR * o * A, -W, TRACK + 0.2], x: 92, y: 60, sx: 96, sy: 64 },
  ],
  say: { open: '橋が転がって跳ね上がる', close: '橋が転がって下りる' },
  shipX: 10.6,
  spec: {
    reach: 130,
    stop: 45,
    gate: 42.5,
    open: 12,
    close: 12,
    shipV: 6,
    shipFar: 150,
    hold: 34,
    ships: [{ len: 36 }, { len: 14 }],
    lanes: [
      { kind: 'car', dir: 1, off: -1.8, every: 4.4, v: 9 },
      { kind: 'car', dir: -1, off: -1.8, every: 4.8, v: 9 },
      { kind: 'walk', dir: 1, off: -4.4, every: 9, v: 1.7 },
      { kind: 'bike', dir: -1, off: -4.4, every: 12, v: 4 },
    ],
  },
  look: {
    water: [0.09, 0.13, 0.115],
    ripple: 0.38,
    sunDir: [0.4, -0.7, 0.58],
    ground: [0.24, 0.27, 0.18],
    horizon: [0.7, 0.79, 0.86],
  },
  shade: { at: [-6, 0, 12], r: 84 },
  views: {
    shore: { eye: [34, -64, 17], at: [-10, 0, 12], fov: 0.76 },
    ship: { eye: [22, -96, 13], at: [-6, 0, 13], fov: 0.72 },
    deck: { eye: [-62, -4, 8.4], at: [-16, 0.5, 11], fov: 0.9 },
  },
  mech: {
    eye: [2, -46, 13],
    at: [-20, 0, 12],
    fov: 0.74,
    tall: { eye: [6, -70, 18], at: [-23, 0, 13], fov: 0.66 },
  },
  path: straight(() => Z),
  cars: ['car', 'van', 'car', 'car'],
  ships: () => [barge(36, '#31444f'), yacht(14, '#eef0ec')],
  gates: [
    { at: [-43, 5.4, Z], dir: [0, -1, 0], len: 10.6 },
    { at: [43, -5.4, Z], dir: [0, 1, 0], len: 10.6 },
  ],
  lights: [
    { at: [-46, -5.8, Z], face: [-1, 0, 0] },
    { at: [46, 5.8, Z], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      r = rng(1994),
      grass = '#83985c',
      grass2 = '#8ea168',
      conc = '#b7b3a6';
    /* 岸と道 */
    for (const s of [-1, 1]) {
      const q = sideBox(m, s),
        edge = s < 0 ? 15.5 : 24,
        end = s < 0 ? 18.6 : 24;
      for (const [y0, y1] of [
        [-420, -7.4],
        [7.4, 420],
      ] as const) {
        q(edge + 1.6, 420, y0, y1, -3, 2.2, '#9a9478', grass);
        q(edge, edge + 1.7, y0, y1, -3, 1, '#a59f8e');
        q(edge + 12, 420, y0, y1, 2.2, 2.5, grass, grass2);
      }
      q(end, 420, -7.4, 7.4, -3, Z - 0.05, conc, '#aaa89c');
      q(end, 420, -3.7, 3.7, Z - 0.05, Z, ROAD);
      for (let i = 0; i < 22; i++) q(end + 3 + i * 6, end + 6 + i * 6, -0.07, 0.07, Z, Z + 0.012, '#eceae2');
      for (const y of [-7.1, 7.1]) railing(m, s < 0 ? [-130, -52] : [24.4, 130], y, Z, { col: '#dfe4e4', step: 2.6 });
      for (let i = 0; i < 4; i++) lamp(m, s * (58 + i * 22), 6.6, Z, 7.5, [0, -1, 0]);
      for (let i = 0; i < 70; i++) {
        const y = (r() < 0.5 ? -1 : 1) * (15 + r() * 190);
        tree(m, s * (edge + 14 + r() * 120), y, 2.4, 3 + r() * 3.4, i + s * 90 + 100, '#4f6a42', '#6a8250');
      }
      /* 水ぎわの草 */
      for (let i = 0; i < 26; i++)
        m.ball(
          [s * (edge + 2.6 + r() * 2), (r() < 0.5 ? -1 : 1) * (10 + r() * 90), 2.1],
          0.7 + r() * 0.7,
          '#758c4e',
          7,
          4,
          [1.3, 1.5, 0.7],
        );
    }
    for (let i = 0; i < 9; i++)
      house(
        m,
        58 + (i % 3) * 19,
        -62 + Math.floor(i / 3) * 52 + (i % 2) * 8,
        2.4,
        12,
        10,
        2,
        '#e6dcc6',
        '#7c5a4e',
        'gable',
        2.8,
      );
    house(m, 44, -22, 2.4, 14, 10, 2, '#efe6d2', '#85614f', 'gable', 3);
    hills(
      m,
      [
        [-300, 900, 60, 420],
        [500, 1000, 70, 520],
        [900, 200, 50, 420],
      ],
      '#7f9080',
    );
    /* 船を導く杭 */
    for (const y of [-1, 1])
      for (const x of [2.6, 19])
        for (let i = 0; i < 3; i++)
          m.rod([x, y * (15 + i * 4), -3], [x, y * (15 + i * 4), 2], 0.5, '#4a4238', 8, 0.5, true);
    /* 転がる面を受ける桁。水ぎわで 1 段高い */
    m.shell(() => {
      m.as(METAL, () => {
        for (const y of [-W, W]) {
          m.box(-41, -16.4, y - 0.55, y + 0.55, Z - 1.6, TRACK, STEEL2, STEEL);
          m.block(TRACK, [-24, -16.4, y + 0.4, y + 0.55], TRACK + 1.2, [-24, -18.5, y + 0.4, y + 0.55], STEEL);
        }
        /* 上の水平な桁と、それを支える柱 */
        for (const y of [-1, 1]) {
          const v = y * (W + 2);
          m.box(-43, -14, v - 0.45, v + 0.45, C[2] - 0.6, C[2] + 0.5, STEEL);
          m.box(-43, -14, v + y * 0.45, v + y * 1.7, C[2] + 0.4, C[2] + 0.55, STEEL2);
          for (const k of [0.6, 1.1])
            m.box(-43, -14, v + y * 1.65, v + y * 1.72, C[2] + 0.5 + k, C[2] + 0.56 + k, '#dfe5e8');
          for (let i = 0; i <= 14; i++)
            m.box(-43 + i * 2.07, -42.94 + i * 2.07, v + y * 1.65, v + y * 1.72, C[2] + 0.5, C[2] + 1.65, '#dfe5e8');
          for (const x of [-41.5, -38.6, -16.6]) m.box(x - 0.4, x + 0.4, v - 0.4, v + 0.4, Z - 2, C[2] - 0.6, STEEL);
          m.beam([-38, v, C[2] - 0.8], [-29.5, v, Z + 0.4], 0.6, 0.6, STEEL2);
          m.beam([-17.4, v, C[2] - 0.8], [-25.5, v, Z + 0.4], 0.6, 0.6, STEEL2);
        }
        for (const x of [-41.5, -38.6]) m.box(x - 0.4, x + 0.4, -W - 2, W + 2, C[2] - 0.5, C[2] + 0.3, STEEL2);
      });
    });
    /* 転がる部分。桁・円弧・おもりの箱・斜めの大きな部材 */
    d.as(METAL, () => {
      const hang = 1.9;
      for (const y of [-5.35, 5.35]) {
        d.box(-18.4, TIP, y - 0.16, y + 0.16, Z - hang, Z + 0.95, STEEL);
        for (let i = 0; i < 20; i++)
          d.box(-18 + i * 2.1, -17.86 + i * 2.1, y - 0.3, y + 0.3, Z - hang, Z + 0.9, STEEL2);
        d.box(-18.4, TIP, y - 0.3, y + 0.3, Z + 0.9, Z + 1.02, '#dde4e8');
      }
      for (let i = 0; i < 11; i++) d.box(-18 + i * 4.1, -17.6 + i * 4.1, -5.2, 5.2, Z - 1.3, Z - 0.25, STEEL2);
      for (const y of [-W, W]) {
        const ring = arc(C, [1, 0, 0], [0, 0, 1], RR, -1.95, -0.18 - Math.PI * 0.18, 18).map(
            (p): V3 => [p[0], y, p[2]],
          ),
          back = arc(C, [1, 0, 0], [0, 0, 1], RR, -Math.PI / 2, -Math.PI / 2 - A - 0.5, 14).map(
            (p): V3 => [p[0], y, p[2]],
          );
        /* 円弧は、閉じたときに触れる所から岸の側へ、開く角度より少し長く続く */
        for (const list of [ring.slice(6), back])
          for (let i = 1; i < list.length; i++) {
            const a = list[i - 1],
              b = list[i];
            d.beam(a, b, 1, 0.3, STEEL2);
            const inner = (p: V3): V3 => [C[0] + (p[0] - C[0]) * 0.8, y, C[2] + (p[2] - C[2]) * 0.8],
              c = inner(a),
              e = inner(b);
            d.quad(
              [a[0], y - 0.14, a[2]],
              [b[0], y - 0.14, b[2]],
              [e[0], y - 0.14, e[2]],
              [c[0], y - 0.14, c[2]],
              STEEL,
            );
            d.quad(
              [c[0], y + 0.14, c[2]],
              [e[0], y + 0.14, e[2]],
              [b[0], y + 0.14, b[2]],
              [a[0], y + 0.14, a[2]],
              STEEL,
            );
            d.beam(c, e, 0.5, 0.25, STEEL2);
          }
        const at = (x: number, z: number): V3 => [C[0] + x, y, C[2] + z],
          top = 9.2;
        d.beam(at(-7.4, -3.4), at(-6.4, top), 0.7, 0.8, STEEL);
        d.beam(at(-6.8, top), at(0.6, top), 0.8, 0.8, STEEL);
        d.beam(at(0.6, top), at(22.5, -8.2), 0.8, 0.9, STEEL);
        d.beam(at(0.6, top), at(0.6, -8), 0.7, 0.7, STEEL);
        d.beam(at(-6.8, 0.6), at(0.6, -7.6), 0.55, 0.55, STEEL2);
        d.beam(at(8.4, 3), at(2.4, -8), 0.5, 0.5, STEEL2);
        d.beam(at(8.4, 3), at(14.8, -8.2), 0.5, 0.5, STEEL2);
        d.beam(at(0.6, 1.4), at(-6.4, top), 0.5, 0.5, STEEL2);
        d.box(C[0] - 2, C[0] + 3, y - 0.2, y + 0.2, Z - 1.6, TRACK + 1.4, STEEL);
        d.beam([C[0], y, Z - 0.8], [C[0] + 3, Math.sign(y) * 5.35, Z - 0.8], 0.5, 1, STEEL2);
        d.rod(at(0, 0), [C[0], y + Math.sign(y) * 0.9, C[2]], 0.5, '#6f7c86', 14, 0.5, true);
      }
      for (const [x, z] of [
        [-6.6, 9.2],
        [0.6, 9.2],
        [0.6, 1.2],
      ] as const)
        d.beam([C[0] + x, -W, C[2] + z], [C[0] + x, W, C[2] + z], 0.5, 0.6, STEEL2);
      /* おもりの箱と、その前の機械室 */
      d.box(C[0] - 12, C[0] - 5.4, -5.6, 5.6, C[2] + 1.6, C[2] + 8.4, '#d3dbe0', '#c2ccd2');
      for (const y of [-5.66, 5.66]) {
        d.beam([C[0] - 12, y, C[2] + 1.7], [C[0] - 8.7, y, C[2] + 5], 0.2, 0.3, STEEL2);
        d.beam([C[0] - 8.7, y, C[2] + 5], [C[0] - 5.5, y, C[2] + 8.3], 0.2, 0.3, STEEL2);
        d.beam([C[0] - 12, y, C[2] + 5], [C[0] - 5.4, y, C[2] + 5], 0.2, 0.3, STEEL2);
      }
      d.box(C[0] - 4, C[0] - 0.4, -3.4, 3.4, C[2] + 1.8, C[2] + 4.6, '#a8b4bc', '#8f9ba3');
    });
    d.box(-18.4, TIP, -5.2, 5.2, Z - 0.3, Z - 0.03, STEEL2, '#9aa0a2');
    d.box(-18.4, TIP, -3.7, 3.7, Z - 0.05, Z, ROAD);
    for (let i = 0; i < 7; i++) d.box(-15 + i * 6, -12 + i * 6, -0.07, 0.07, Z, Z + 0.012, '#eceae2');
    return {
      still: m,
      parts: { leaf: d },
      pose: (o) => ({ leaf: [roll(o)] }),
      /* 円弧が桁の上を転がる形（Scherzer 式）とおもりは資料と写真で確かめた。油圧モーター 6 台の置き場所は資料がなく、描かない */
      works: () => {
        const g = '#888888',
          weight = made((w) => w.box(C[0] - 12, C[0] - 5.4, -5.6, 5.6, C[2] + 1.6, C[2] + 8.4, g)),
          tread = made((w) => {
            for (const y of [-W, W]) {
              const p = arc(C, [1, 0, 0], [0, 0, 1], RR, -Math.PI / 2 + 0.3, -Math.PI / 2 - A - 0.5, 26);
              for (let i = 1; i < p.length; i++) w.beam(add(p[i - 1], [0, y, 0]), add(p[i], [0, y, 0]), 1.1, 0.35, g);
              for (const i of [2, 8, 14, 20, 26]) w.beam([C[0], y, C[2]], add(p[i], [0, y, 0]), 0.16, 0.16, g);
              w.rod([C[0], y - 0.8, C[2]], [C[0], y + 0.8, C[2]], 0.5, g, 16, 0.5, true);
            }
          }),
          track = made((w) => {
            for (const y of [-W, W]) w.box(-41, -16.4, y - 0.55, y + 0.55, TRACK - 0.3, TRACK, g);
          });
        return {
          parts: {
            weight: { mesh: weight, tone: HOLD },
            tread: { mesh: tread, tone: HOLD },
            track: { mesh: track, tone: FRAME },
          },
          pose: (o) => ({ weight: [roll(o)], tread: [roll(o)], track: [ident()] }),
        };
      },
    };
  },
};
