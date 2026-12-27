/**
 * スピーカの部品の形 [mm]。x が前後（前が正）、z が高さで、切り口の面（y = 0）から奥の半分だけを作る。
 * ユニットの寸法は 17 cm のウーファの図面に合わせ、箱の中の配置は一般的な例にした
 */
import { lathe, tube } from './lathe';
import type { M4, V3 } from './matrix';
import { type BoxId, boxOf, portLength } from './model';
import type { Air, Item } from './paint';
import { type P2, plate, Shape } from './shape';

/** モデルの z（前向き）をワールド座標の x へ、モデルの x をワールド座標の z へ */
const axle = (x: number, z: number, y = 0): M4 => new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, x, y, z, 1]);
/** 平たい形の (x, y) を世界の (y, z) へ、厚みを x へ */
const face = (x: number): M4 => new Float32Array([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x, 0, 0, 1]);

const STEEL: V3 = [0.5, 0.52, 0.54],
  FERRITE: V3 = [0.055, 0.055, 0.062],
  COPPER: V3 = [0.86, 0.4, 0.17],
  PAPER: V3 = [0.115, 0.118, 0.125],
  PAPER_CUT: V3 = [0.72, 0.7, 0.64],
  RUBBER: V3 = [0.03, 0.03, 0.033],
  DAMPER: V3 = [0.4, 0.33, 0.22],
  KRAFT: V3 = [0.62, 0.47, 0.28],
  FRAME: V3 = [0.09, 0.1, 0.115],
  WALNUT: V3 = [0.2, 0.105, 0.055],
  MDF: V3 = [0.5, 0.36, 0.22],
  BLACK: V3 = [0.028, 0.029, 0.032];

/** 板の厚みと、ポートの内側の半径 */
const T = 18,
  PORT_R = 33;

/** 折れ線 (r, z) に厚みを付けた閉じた輪郭 */
function strip(line: readonly P2[], t: number): P2[] {
  const n = line.length,
    side = (k: number): P2[] =>
      line.map((p, i) => {
        const a = line[Math.max(0, i - 1)],
          b = line[Math.min(n - 1, i + 1)],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [p[0] + ((b[1] - a[1]) / l) * k, p[1] - ((b[0] - a[0]) / l) * k];
      });
  return [...side(t / 2), ...side(-t / 2).reverse()];
}
type Look = Omit<Item, 'shape' | 'at'>;
type Turner = (prof: readonly P2[], o: Look, cap?: V3, from?: number, to?: number) => void;
/** 軸のまわりに回した部品を out へ足す手。切り口は cap の色で塗る */
const turner =
  (out: Item[], at: M4): Turner =>
  (prof, o, cap, from = 0, to = 180) => {
    const { skin, cap: face } = lathe(prof, from, to);
    out.push(
      { ...o, shape: skin, at },
      { ...o, col: cap ?? o.col, shape: face, at, flat: true, rough: 0.8, metal: cap ? 0 : o.metal },
    );
  };
/** 17 cm のウーファ。取り付ける面の中心を原点に置く */
function woofer(): Item[] {
  const out: Item[] = [],
    turn = turner(out, axle(0, 0));
  const m = { metal: 0.85, rough: 0.38 };
  /* 磁気回路: 後ろの板とポールピース・磁石・前の板 */
  turn(
    [
      [0, -80],
      [38, -80],
      [38, -73],
      [11.6, -73],
      [11.6, -52],
      [0, -52],
    ],
    { col: STEEL, ...m },
    [0.56, 0.6, 0.64],
  );
  turn(tube(21, 42, -73, -58), { col: FERRITE, rough: 0.75 }, [0.2, 0.21, 0.25]);
  turn(tube(15.6, 38, -58, -54), { col: STEEL, ...m }, [0.56, 0.6, 0.64]);
  /* フレーム: 縁の輪と、後ろへ延びる腕 */
  turn(
    [
      [70, -4],
      [70, 0],
      [88, 0],
      [88, 3.2],
      [73, 3.2],
      [73, 1.5],
      [68, 1.5],
      [68, -4],
    ],
    { col: FRAME, metal: 0.4, rough: 0.5 },
  );
  const arm: P2[] = [
    [72, -4],
    [74, -4],
    [52, -48],
    [40, -54],
    [30, -54],
    [30, -52],
    [39, -51.5],
    [50, -46],
  ];
  for (const [p, q] of [
    [0, 16],
    [44, 76],
    [104, 136],
    [164, 180],
  ])
    turn(arm, { col: FRAME, metal: 0.4, rough: 0.5 }, undefined, p, q);
  /* 動く部分: ボビンとコイル・コーン・キャップ */
  turn(tube(12.5, 13.2, -64, -36), { col: KRAFT, move: 1 }, [0.86, 0.7, 0.45]);
  turn(tube(13.2, 14.9, -62.2, -49.7), { col: COPPER, metal: 0.5, rough: 0.35, move: 1, heat: true }, [0.95, 0.5, 0.2]);
  const cone: P2[] = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    return [13 + 45.5 * u, -38 + 32 * u ** 0.86] as const;
  });
  turn(strip(cone, 1.7), { col: PAPER, rough: 0.82, move: 1 }, PAPER_CUT);
  const dome: P2[] = Array.from({ length: 8 }, (_, i) => {
    const u = i / 7;
    return [19 * u, -25.5 - 7.6 * u * u] as const;
  });
  turn(strip(dome, 1.5), { col: [0.05, 0.052, 0.058], rough: 0.45, move: 1 }, PAPER_CUT);
  /* エッジ（前へふくらむ半円）とダンパー（波形の布） */
  const roll: P2[] = Array.from({ length: 13 }, (_, i) => {
    const a = Math.PI - (Math.PI * i) / 12;
    return [65 + 7 * Math.cos(a), -5 + (i / 12) * 5 + 7.4 * Math.sin(a)] as const;
  });
  turn(
    strip([[56.5, -6.4], ...roll, [75, 0.6]], 1.7),
    { col: RUBBER, rough: 0.42, move: [58.5, 72] },
    [0.3, 0.32, 0.36],
  );
  const wave: P2[] = Array.from({ length: 41 }, (_, i) => {
    const u = i / 40;
    return [13.4 + 36.5 * u, -44.5 + 1.9 * Math.sin(u * 5 * 2 * Math.PI) * Math.min(1, u * 8, (1 - u) * 8)] as const;
  });
  turn(strip(wave, 1), { col: DAMPER, rough: 0.9, move: [14, 48] }, [0.6, 0.52, 0.38]);
  return out;
}
/** 高い音を鳴らす 25 mm のドーム型 */
function tweeter(z: number): Item[] {
  const out: Item[] = [],
    turn = turner(out, axle(0, z));
  turn(
    [
      [16, -3],
      [48, -3],
      [48, 2.6],
      [30, 2.6],
      [17, -1],
    ],
    { col: BLACK, metal: 0.3, rough: 0.5 },
  );
  const dome: P2[] = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    return [12.6 * u, 5.4 * (1 - u * u) - 1] as const;
  });
  turn(strip(dome, 0.9), { col: [0.34, 0.3, 0.26], rough: 0.65 }, PAPER_CUT);
  turn(
    strip(
      [
        [12.2, -1],
        [14, 0.8],
        [16.5, -1],
      ],
      0.8,
    ),
    { col: RUBBER },
  );
  turn(tube(12.2, 13.2, -8, -1), { col: COPPER, metal: 0.4, rough: 0.4 }, [0.95, 0.5, 0.2]);
  turn(tube(14, 34, -8, -4), { col: STEEL, metal: 0.8, rough: 0.4 }, [0.56, 0.6, 0.64]);
  turn(tube(17, 36, -20, -8), { col: FERRITE, rough: 0.8 }, [0.2, 0.21, 0.25]);
  turn(
    [
      [0, -26],
      [34, -26],
      [34, -20],
      [11.4, -20],
      [11.4, -3],
      [0, -3],
    ],
    { col: STEEL, metal: 0.8, rough: 0.4 },
    [0.56, 0.6, 0.64],
  );
  return out;
}
/** 直方体 x0..x1, y0..y1, z0..z1 */
export function block(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: Look): Item {
  const s = new Shape(),
    q = (a: V3, b: V3, c: V3, d: V3, n: V3): Shape => s.quad(a, b, c, d, n);
  q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
  q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]);
  q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
  q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
  q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  return { ...o, shape: s };
}
const cutFace = (x0: number, x1: number, z0: number, z1: number, col: V3): Item => {
  const s = new Shape().quad([x0, -0.15, z0], [x1, -0.15, z0], [x1, -0.15, z1], [x0, -0.15, z1], [0, -1, 0]);
  return { shape: s, col, rough: 0.9, flat: true, grain: 0.18 };
};
interface Hole {
  z: number;
  r: number;
}
/** 前の板。穴は半円の切り欠きになる */
function baffle(w: number, z0: number, z1: number, holes: readonly Hole[], o: Look): Item[] {
  const out: Item[] = [],
    down = [...holes].sort((a, b) => b.z - a.z);
  const p: P2[] = [
    [w / 2, z0],
    [w / 2, z1],
    [0, z1],
  ];
  for (const h of down)
    for (let i = 0; i <= 32; i++) {
      const a = Math.PI / 2 - (Math.PI * i) / 32;
      p.push([Math.max(0, h.r * Math.cos(a)), h.z + h.r * Math.sin(a)]);
    }
  p.push([0, z0]);
  out.push({ ...o, shape: plate(p, 0, T), at: face(-T) });
  let from = z0;
  for (const h of down.reverse()) {
    out.push(cutFace(-T, 0, from, h.z - h.r, MDF));
    from = h.z + h.r;
  }
  out.push(cutFace(-T, 0, from, z1, MDF));
  return out;
}
/** 部品の名前。切り口の面の at から to へ線を引く。move ならコーンと一緒に動く */
interface Tag {
  k: string;
  at: readonly [number, number];
  to: readonly [number, number];
  y?: number;
  move?: boolean;
}
export interface Scene {
  items: Item[];
  air: Air;
  /** カメラを向ける所と、見える高さ [mm] */
  look: V3;
  tall: number;
  tags: readonly Tag[];
}
interface Crate {
  w: number;
  d: number;
  z0: number;
  z1: number;
  port?: number;
  tw?: number;
}
/** 箱の内のり。容積はそれぞれ 5・40・30・30 リットル */
const CRATES: Record<'small' | 'large' | 'reflex' | 'twoway', Crate> = {
  small: { w: 190, d: 126, z0: -104, z1: 104 },
  large: { w: 260, d: 320, z0: -330, z1: 151 },
  reflex: { w: 240, d: 285, z0: -300, z1: 139, port: -205 },
  twoway: { w: 240, d: 285, z0: -245, z1: 194, port: -168, tw: 134 },
};
/** 箱 1 つ。ポートがあれば、その長さは l */
function crate({ w, d, z0, z1, port, tw }: Crate, l: number): Item[] {
  const o: Look = { col: WALNUT, rough: 0.5, grain: 0.75 },
    inner: Look = { col: [0.2, 0.155, 0.115], rough: 0.92, grain: 0.15 },
    side = w / 2 + T,
    back = -T - d,
    holes: Hole[] = [{ z: 0, r: 73 }];
  if (port !== undefined) holes.push({ z: port, r: PORT_R + 3 });
  if (tw !== undefined) holes.push({ z: tw, r: 37 });
  const out = [
    ...baffle(2 * side, z0 - T, z1 + T, holes, { col: BLACK, rough: 0.55 }),
    block(back - T, -T, 0, side, z1, z1 + T, o),
    block(back - T, -T, 0, side, z0 - T, z0, o),
    /* 内側は塗っていない木に見せる */
    block(back - 1, back, 0, w / 2, z0, z1, inner),
    block(back, -T, w / 2, w / 2 + 1, z0, z1, inner),
    block(back - T, back - 1, 0, side, z0, z1, o),
    block(back - 1, -T, w / 2 + 1, side, z0, z1, o),
    cutFace(back - T, -T, z1, z1 + T, MDF),
    cutFace(back - T, -T, z0 - T, z0, MDF),
    cutFace(back - T, back, z0, z1, MDF),
  ];
  if (port !== undefined)
    turner(out, axle(0, port))(
      [
        [PORT_R, -l],
        [PORT_R + 3, -l],
        [PORT_R + 3, -3],
        [PORT_R + 9, 2.5],
        [PORT_R + 4, 3],
        [PORT_R, -4],
      ],
      { col: [0.05, 0.052, 0.058], rough: 0.4 },
      [0.42, 0.45, 0.5],
    );
  return out;
}
/** 開いた板のまわりの空気 */
const NONE: Air = {
  mode: 0,
  front: [8, 0],
  rear: [-46, 0],
  port: [0, 0],
  portIn: [0, 0],
  portR: 0,
  wall: [-88, 88],
  inside: [0, 0, 0, 0],
  outside: [0, 0, 0, 0],
  size: 1,
  plane: 1,
};
const UNIT_TAGS: Scene['tags'] = [
  { k: 'エッジ', at: [4, 65], to: [52, 104] },
  { k: 'コーン', at: [-14, 44], to: [66, 62], move: true },
  { k: 'ダンパー', at: [-44.5, -36], to: [-104, -64] },
  { k: 'ボイスコイル', at: [-50, 14], to: [-112, 46], move: true },
  { k: '磁石', at: [-66, 32], to: [-104, 84] },
];
/** スマートフォンの下の端。11 × 15 mm の小型スピーカと、後ろの音を閉じ込める約 1 cm³ の箱 */
const MINI = 0.09;
function phone(): Scene {
  const items: Item[] = [],
    b = (x0: number, x1: number, y1: number, z0: number, z1: number, col: V3, o: Partial<Item> = {}): void => {
      items.push(block(x0, x1, 0, y1, z0, z1, { col, rough: 0.5, ...o }));
    },
    AL: V3 = [0.45, 0.47, 0.5],
    GLASS: V3 = [0.035, 0.045, 0.06],
    PLASTIC: V3 = [0.12, 0.125, 0.135],
    turn = turner(items, axle(-0.7, 0));
  /* 前面のガラスと画面・裏板・下の縁 */
  b(-0.8, 0, 34, 8.6, 139, GLASS, { rough: 0.12 });
  b(-1.6, -0.8, 33, 9.4, 139, [0.1, 0.17, 0.3]);
  /* 映っている画面。操作のボタンと、下の横線 */
  b(0, 0.06, 31, 12, 131, [0.055, 0.1, 0.17], { rough: 0.3 });
  b(0.06, 0.1, 11, 14.2, 15, [0.5, 0.55, 0.6]);
  b(0.06, 0.1, 5, 22, 32, [0.55, 0.62, 0.68]);
  b(0.06, 0.1, 27, 41, 42, [0.3, 0.36, 0.42]);
  b(0.06, 0.1, 27, 49, 100, [0.32, 0.27, 0.2]);
  b(-8, 0, 35.4, 139, 140.4, AL, { metal: 0.8, rough: 0.35 });
  b(-0.8, 0, 34, -9.4, -7.2, GLASS, { rough: 0.12 });
  b(-8, -7.2, 34, -9.4, 139, [0.2, 0.24, 0.29], { rough: 0.22 });
  b(-7.2, -0.8, 34, -11, -9.4, AL, { metal: 0.8, rough: 0.35 });
  b(-8, 0, 34, -11, -9.4, AL, { metal: 0.8, rough: 0.35 });
  /* 音の出口の細かい穴 */
  const holes: P2[][] = [-1.2, 2.2].flatMap((z) =>
    [1.6, 4.8, 8, 11.2, 14.4].map((y) =>
      Array.from(
        { length: 14 },
        (_, i): P2 => [y + 0.85 * Math.cos((i / 14) * 2 * Math.PI), z + 0.85 * Math.sin((i / 14) * 2 * Math.PI)],
      ),
    ),
  );
  items.push(
    {
      shape: plate(
        [
          [0, -7.2],
          [34, -7.2],
          [34, 8.6],
          [0, 8.6],
        ],
        0,
        0.7,
        holes,
      ),
      at: face(-0.75),
      col: GLASS,
      rough: 0.2,
    },
    cutFace(-0.75, -0.05, -7.2, 8.6, [0.2, 0.23, 0.27]),
  );
  /* 横の縁 */
  items.push(block(-8, 0, 34, 35.4, -11, 139, { col: AL, metal: 0.8, rough: 0.35 }));
  /* 箱の壁と、電池・基板 */
  b(-7.1, -1.7, 33, 16.6, 17.4, PLASTIC);
  b(-7.1, -6.5, 33, -9, 16.6, PLASTIC);
  b(-1.7, -0.9, 33, 6.7, 17.4, PLASTIC);
  b(-6.5, -1.7, 33, -9.4, -8.6, PLASTIC);
  b(-6.6, -2.4, 32, 19, 139, [0.16, 0.17, 0.19], { rough: 0.35 });
  turn(
    [
      [0, -4.7],
      [5.6, -4.7],
      [5.6, -4.2],
      [0, -4.2],
    ],
    { col: STEEL, metal: 0.8, rough: 0.4 },
    [0.56, 0.6, 0.64],
  );
  turn(
    [
      [0, -4.2],
      [3.5, -4.2],
      [3.5, -2.5],
      [0, -2.5],
    ],
    { col: FERRITE, rough: 0.7 },
    [0.2, 0.21, 0.25],
  );
  turn(
    [
      [0, -2.5],
      [3.5, -2.5],
      [3.5, -2.1],
      [0, -2.1],
    ],
    { col: STEEL, metal: 0.8, rough: 0.4 },
    [0.56, 0.6, 0.64],
  );
  turn(tube(4.5, 5.6, -4.2, -2.1), { col: FERRITE, rough: 0.7 }, [0.2, 0.21, 0.25]);
  turn(tube(5.7, 6.6, -4.8, -0.9), { col: PLASTIC }, [0.3, 0.32, 0.35]);
  turn(tube(3.8, 4.15, -3.3, -1.3), { col: COPPER, metal: 0.4, rough: 0.4, move: 1 }, [0.95, 0.5, 0.2]);
  turn(
    [
      [0, -1.3],
      [4.3, -1.3],
      [4.3, -1.08],
      [0, -1.08],
    ],
    { col: [0.5, 0.52, 0.56], metal: 0.6, rough: 0.35, move: 1 },
    PAPER_CUT,
  );
  const roll: P2[] = Array.from({ length: 9 }, (_, i) => {
    const a = Math.PI - (Math.PI * i) / 8;
    return [5.1 + 0.75 * Math.cos(a), -1.18 + 0.6 * Math.sin(a)] as const;
  });
  turn(
    strip([[4.2, -1.18], ...roll, [6.2, -1.18]], 0.14),
    { col: [0.3, 0.32, 0.36], rough: 0.4, move: [4.4, 5.9] },
    PAPER_CUT,
  );
  return {
    items,
    air: {
      ...NONE,
      mode: 1,
      front: [0.4, 0],
      rear: [-3.3, 0],
      inside: [-6.5, -8.6, -1.7, 16.6],
      outside: [-8, -11, 0, 140],
      size: MINI,
      plane: -1.8,
    },
    look: [-2, 0, 13],
    tall: 58,
    tags: [
      { k: '振動板', at: [-1.8, 2.6], to: [12, 9], move: true },
      { k: '後ろの箱', at: [-4, 12], to: [-17, 17] },
    ],
  };
}
/** 音を分ける回路の基板。コイル 1 つとコンデンサ 2 つ */
function network(back: number): Item[] {
  const x = back + 6,
    round = (prof: readonly P2[], y: number, z: number, o: Look): Item => ({
      ...o,
      shape: lathe(prof, 0, 360).skin,
      at: axle(x, z, y),
      solo: true,
    }),
    cap = tube(0, 9, 0, 30),
    film: Look = { col: [0.55, 0.42, 0.1], rough: 0.35 };
  return [
    { ...block(back + 2, x, 14, 100, 20, 120, { col: [0.03, 0.12, 0.07], rough: 0.5 }), solo: true },
    round(tube(7, 19, 0, 17), 40, 45, { col: COPPER, metal: 0.5, rough: 0.4 }),
    round(cap, 40, 92, film),
    round(cap, 72, 92, film),
  ];
}
export function scene(id: BoxId): Scene {
  if (id === 'phone') return phone();
  const items = woofer();
  if (id === 'bare') return { items, air: NONE, look: [-8, 0, 0], tall: 330, tags: UNIT_TAGS };
  if (id === 'board')
    return {
      items: [...items, ...baffle(600, -340, 260, [{ z: 0, r: 73 }], { col: WALNUT, rough: 0.5, grain: 0.75 })],
      air: { ...NONE, wall: [-340, 260] },
      look: [-10, 0, -40],
      tall: 760,
      tags: [{ k: 'バッフル', at: [-9, 200], to: [-110, 226] }],
    };
  const c = CRATES[id],
    back = -T - c.d,
    vent = c.port !== undefined,
    port = c.port ?? 0,
    l = vent ? portLength(boxOf(id)) * 1000 : 0,
    tags: Tag[] = [];
  items.push(...crate(c, l));
  if (vent) tags.push({ k: 'ポート', at: [-70, port], to: [-190, port + 62] });
  if (c.tw !== undefined) {
    items.push(...tweeter(c.tw), ...network(back));
    tags.push(
      { k: 'ツイータ', at: [3, c.tw], to: [84, c.tw + 40] },
      { k: 'ウーファ', at: [-14, 44], to: [92, 60] },
      { k: 'ネットワーク回路', at: [back + 8, 100], y: 57, to: [-190, 226] },
    );
  }
  return {
    items,
    air: {
      ...NONE,
      mode: 1,
      port: [6, port],
      portIn: [-l, port],
      portR: vent ? PORT_R : 0,
      inside: [back, c.z0, -T, c.z1],
      outside: [back - T, c.z0 - T, 0, c.z1 + T],
    },
    look: [id === 'small' ? -20 : -70, 0, (c.z0 + c.z1) / 2],
    tall: id === 'small' ? 400 : 640,
    tags,
  };
}
