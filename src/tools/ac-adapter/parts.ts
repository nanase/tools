/** アダプタの中の部品の形。基板の上の面を y = 0 にし、x は入口から出口へ、z は手前へ */
import { type M4, move, mul, rotX, rotY, rotZ, type V3 } from './matrix';
import { box, cyl, lathe, type P2, prism, Shape, slab, tube } from './shape';
import { type Item, type Mat, rgb, type Stage } from './stage';

export const M = {
  pcb: { color: rgb('#24507d'), gloss: 0.5 },
  tray: { color: rgb('#5d666e'), gloss: 0.3 },
  steel: { color: [0.72, 0.74, 0.77], metal: 1, gloss: 0.8 },
  tin: { color: [0.78, 0.79, 0.8], metal: 1, gloss: 0.6 },
  brass: { color: [0.83, 0.62, 0.28], metal: 1, gloss: 0.7 },
  alu: { color: [0.62, 0.64, 0.67], metal: 1, gloss: 0.5 },
  black: { color: [0.035, 0.037, 0.042], gloss: 0.6 },
  dark: { color: [0.09, 0.1, 0.115], gloss: 0.4 },
  ferrite: { color: [0.12, 0.125, 0.135], gloss: 0.75 },
  tape: { color: rgb('#e2b21e'), gloss: 0.5 },
  amber: { color: rgb('#c8602a'), gloss: 0.9 },
  tan: { color: rgb('#d9c08f'), gloss: 0.5 },
  sleeve: { color: rgb('#27323d'), gloss: 0.8 },
  sleeve2: { color: rgb('#2d5f9e'), gloss: 0.8 },
  white: { color: [0.78, 0.79, 0.77], gloss: 0.5 },
  silver: { color: [0.6, 0.62, 0.64], gloss: 0.6 },
  glass: { color: rgb('#9fc4cf'), gloss: 1, kind: 'glass', alpha: 0.35 },
  hot: { color: rgb('#d88a1c'), metal: 0.4, gloss: 0.5 },
  ret: { color: rgb('#8f4a26'), metal: 0.4, gloss: 0.5 },
  cold: { color: rgb('#2fa9c8'), metal: 0.4, gloss: 0.5 },
  sig: { color: rgb('#58ad5a'), metal: 0.4, gloss: 0.5 },
  floor: { color: [0.03, 0.035, 0.043], kind: 'floor' },
} satisfies Record<string, Mat>;
export type MK = keyof typeof M;

export interface Part extends Item {
  /** 部品の組の名前（一緒に明るくする単位） */
  id: string;
}
/** 形を部品の組にまとめて置く */
export class Kit {
  readonly items: Part[] = [];
  constructor(readonly st: Stage) {}
  put(id: string, mat: MK, s: Shape, at: M4 = move(0, 0, 0), more: Partial<Part> = {}): Part {
    const p: Part = { id, mesh: this.st.mesh(s), mat: M[mat], at, ...more };
    this.items.push(p);
    return p;
  }
}
/** (x, y, z) へ、r の向きで置く */
export const at = (x: number, y: number, z: number, r?: M4): M4 => (r ? mul(move(x, y, z), r) : move(x, y, z));

/** 基板の配線。点は [x, z] */
export function trace(ps: readonly P2[], w = 1.7, y = 0.02): Shape {
  const s = new Shape();
  for (let i = 0; i + 1 < ps.length; i++) {
    const [a, b] = [ps[i], ps[i + 1]],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (-(b[1] - a[1]) / l) * (w / 2),
      nz = ((b[0] - a[0]) / l) * (w / 2);
    s.add(
      prism(
        [
          [a[0] + nx, a[1] + nz],
          [b[0] + nx, b[1] + nz],
          [b[0] - nx, b[1] - nz],
          [a[0] - nx, a[1] - nz],
        ],
        y - 0.05,
        y + 0.1,
        0.02,
      ),
    );
  }
  for (const p of ps) s.add(cyl(w / 2, y - 0.05, y + 0.1, 16, 0.02), move(p[0], 0, p[1]));
  return s;
}
/** はんだの付いた穴 */
export const pads = (ps: readonly P2[], r = 1.3): Shape =>
  ps.reduce(
    (s, p) =>
      s.add(
        lathe(
          [
            [0, 0.1],
            [r, 0.1],
            [r * 0.72, 0.3],
            [r * 0.45, 0.62],
            [0, 0.72],
          ],
          18,
        ),
        move(p[0], 0, p[1]),
      ),
    new Shape(),
  );

/** 横に寝かせたダイオード。dir が 1 なら電流は +x へ（線のある側が出口） */
export function diode(k: Kit, id: string, x: number, z: number, dir: 1 | -1, len = 5.2, r = 1.7, half = 5): void {
  const y = r + 0.5,
    q = rotZ(-Math.PI / 2);
  k.put(id, 'black', cyl(r, -len / 2, len / 2, 28, 0.3), at(x, y, z, q));
  k.put(
    id,
    'silver',
    cyl(r + 0.05, (dir * len) / 2 - dir * 1.5 - 0.5, (dir * len) / 2 - dir * 1.5 + 0.5, 28, 0.05),
    at(x, y, z, q),
  );
  k.put(
    id,
    'tin',
    tube(
      [
        [x - half, 0, z],
        [x - half, y - 0.6, z],
        [x - half + 0.6, y, z],
        [x - len / 2, y, z],
      ],
      0.35,
      8,
      3,
    ).add(
      tube(
        [
          [x + len / 2, y, z],
          [x + half - 0.6, y, z],
          [x + half, y - 0.6, z],
          [x + half, 0, z],
        ],
        0.35,
        8,
        3,
      ),
    ),
  );
}
/** 立てた電解コンデンサ */
export function elcap(
  k: Kit,
  id: string,
  x: number,
  z: number,
  r: number,
  h: number,
  m: MK = 'sleeve',
  face = 1.15,
): void {
  const c = r * 0.1;
  k.put(
    id,
    m,
    lathe(
      [
        [0, 0.3],
        [r - c, 0.3],
        [r, 0.3 + c],
        [r, 1.4],
        [r - c, 1.9],
        [r, 2.4],
        [r, h - c],
        [r - c, h],
        [r * 0.82, h],
      ],
      56,
    ),
    at(x, 0, z),
  );
  k.put(
    id,
    'alu',
    lathe(
      [
        [r * 0.86, h - 0.05],
        [r * 0.82, h - 0.25],
        [0, h - 0.3],
      ],
      48,
    ),
    at(x, 0, z),
  );
  const cr = new Shape();
  for (const a of [0, Math.PI / 2])
    cr.add(box(-r * 0.62, r * 0.62, h - 0.3, h - 0.22, -0.16, 0.16, 0.02), rotY(a + 0.5));
  k.put(id, 'dark', cr, at(x, 0, z));
  /* マイナス側の白い線 */
  const s = new Shape(),
    n = 7,
    span = 0.42;
  for (let i = 0; i < n; i++) {
    const a = face - span / 2 + (i / n) * span,
      b = a + span / n,
      p = (t: number, y: number): V3 => [(r + 0.06) * Math.cos(t), y, (r + 0.06) * Math.sin(t)];
    s.quad(p(a, 2.6), p(b, 2.6), p(b, h - c - 0.3), p(a, h - c - 0.3), [Math.cos(a), 0, Math.sin(a)]);
  }
  k.put(id, 'silver', s, at(x, 0, z), { noShadow: true });
}
/** 放熱板に付けたトランジスタ（TO-220）。足は手前へ bend だけ曲がって基板へ下りる */
export function mosfet(k: Kit, id: string, x: number, z: number, h: number, half: number, bend: number): void {
  k.put(id, 'black', slab(-5, 5, 3.4, 12.4, 0, 4.3, 0.4, 0.3), at(x, 0, z));
  k.put(id, 'tin', box(-5, 5, 3.6, 16.4, -1.2, 0, 0.1), at(x, 0, z));
  const l = new Shape();
  for (const q of [-2.54, 0, 2.54])
    l.add(
      tube(
        [
          [q, 3.8, 1.9],
          [q, 2.9, 2.1],
          [q, 2.3, 1.9 + bend * 0.5],
          [q, 1.7, 1.7 + bend],
          [q, 0, 1.9 + bend],
        ],
        0.4,
        8,
        4,
      ),
    );
  k.put(id, 'tin', l, at(x, 0, z));
  const s = box(-half, half, 0.4, h, -3, -1.2, 0.15);
  for (const f of [-0.95, -0.55, -0.15, 0.15, 0.55, 0.95].map((v) => v * half))
    s.add(box(f - 0.4, f + 0.4, 0.4, h, -6.4, -3, 0.1));
  k.put(id, 'alu', s, at(x, 0, z));
  k.put(id, 'steel', cyl(1.6, 0, 0.9, 20, 0.3), at(x, 14.4, z, rotX(Math.PI / 2)));
}
/** 足の並んだ IC。長さ l、幅 w、足 n 本ずつ。skip は抜いた足、mark は 1 番の足のマーク */
export function dip(
  k: Kit,
  id: string,
  x: number,
  z: number,
  l: number,
  w: number,
  n: number,
  turn = 0,
  skip: readonly number[] = [],
  mark = true,
): void {
  const m = at(x, 0, z, rotY(turn));
  k.put(id, 'black', slab(-l / 2, l / 2, 0.9, 4.2, -w / 2, w / 2, 0.3, 0.35), m);
  if (mark) k.put(id, 'silver', cyl(0.5, 4.16, 4.24, 16, 0.02), mul(m, move(-l / 2 + 1.2, 0, w / 2 - 1.2)));
  const s = new Shape();
  for (let i = 0; i < n; i++)
    for (const q of [-1, 1]) {
      if (skip.includes(i)) continue;
      const px = (i - (n - 1) / 2) * 2.54,
        a = q * (w / 2 + 0.7);
      s.add(box(px - 0.6, px + 0.6, 1.9, 2.3, Math.min(a, (q * w) / 2), Math.max(a, (q * w) / 2), 0.04)).add(
        box(px - 0.4, px + 0.4, 0, 2.3, a - 0.18, a + 0.18, 0.04),
      );
    }
  k.put(id, 'tin', s, m);
}
/**
 * トランス。幅 w、奥行 d、高さ h。鉄心は左右の足とまん中の足で、まん中に巻線を通す。
 * 向きは、鉄心の窓が手前と奥を向く
 */
export function transformer(k: Kit, id: string, w: number, h: number, d: number, m: M4, legs: readonly P2[]): void {
  const t = w * 0.14,
    y0 = h * 0.1,
    y1 = h,
    s = new Shape()
      .add(slab(-w / 2, w / 2, y0, y0 + t, -d / 2, d / 2, 0.4, 0.3))
      .add(slab(-w / 2, w / 2, y1 - t, y1, -d / 2, d / 2, 0.4, 0.3))
      .add(slab(-w / 2, -w / 2 + t, y0 + t - 0.3, y1 - t + 0.3, -d / 2, d / 2, 0.3, 0.05))
      .add(slab(w / 2 - t, w / 2, y0 + t - 0.3, y1 - t + 0.3, -d / 2, d / 2, 0.3, 0.05));
  k.put(`${id}c`, 'ferrite', s, m);
  const r = w / 2 - t - w * 0.02,
    a = y0 + t,
    b = y1 - t;
  k.put(id, 'dark', slab(-w * 0.5, w * 0.5, 0.2, y0, -d * 0.72, d * 0.72, 0.4, 0.2), m);
  /* 巻線の台。左右に張り出した所から足が基板へ下りる */
  const f = new Shape(),
    l = new Shape(),
    x1 = Math.max(...legs.map((q) => q[0])),
    z1 = Math.max(...legs.map((q) => q[1])) + 2;
  for (const q of [-1, 1])
    f.add(
      slab(
        Math.min(q * (w / 2 - 0.5), q * (x1 + 0.9)),
        Math.max(q * (w / 2 - 0.5), q * (x1 + 0.9)),
        1.3,
        y0 + t + 0.4,
        -z1,
        z1,
        0.4,
        0.3,
      ),
    );
  for (const [x, z] of legs)
    l.add(cyl(0.45, 0, 1.6, 12, 0.05), move(x, 0, z)).add(cyl(0.6, y0 + t + 0.3, y0 + t + 1.5, 12, 0.2), move(x, 0, z));
  k.put(id, 'dark', f, m);
  k.put(id, 'tin', l, m);
  k.put(id, 'white', cyl(r + w * 0.015, a, a + h * 0.03, 40, 0.1).add(cyl(r + w * 0.015, b - h * 0.03, b, 40, 0.1)), m);
  k.put(id, 'tape', cyl(r, a + h * 0.03, b - h * 0.03, 40, 0.2), m);
}
/** コンセントに挿す刃（日本の A 形）。x0 から左へ 17 mm。zc は 2 枚の中央 */
export function plug(k: Kit, id: string, x0: number, y: number, zc = 0): void {
  const s = new Shape();
  for (const z of [-6.35, 6.35]) s.add(slab(x0 - 17, x0 + 3, y - 3.15, y + 3.15, z - 0.75, z + 0.75, 0.3, 0.3));
  k.put(id, 'brass', s, move(0, 0, zc));
}
/** USB の口（A 形）。口は +x を向く */
export function usb(k: Kit, id: string, x: number, z: number): void {
  const s = new Shape(),
    L = 13,
    W = 6.6,
    H = 5.7;
  s.add(box(0, L, 0.4, 0.8, -W, W, 0.05))
    .add(box(0, L, H + 0.4, H + 0.8, -W, W, 0.05))
    .add(box(0, L, 0.6, H + 0.6, -W, -W + 0.4, 0.05))
    .add(box(0, L, 0.6, H + 0.6, W - 0.4, W, 0.05))
    .add(box(0, 0.4, 0.6, H + 0.6, -W, W, 0.05));
  k.put(id, 'steel', s, at(x, 0, z));
  k.put(id, 'white', box(0.5, L - 1.4, 1.5, 3.3, -5.3, 5.3, 0.1), at(x, 0, z));
  const p = new Shape();
  for (const q of [-3.5, -1, 1, 3.5]) p.add(box(3, L - 1.8, 3.28, 3.5, q - 0.5, q + 0.5, 0.03));
  k.put(id, 'brass', p, at(x, 0, z));
}
/** ガラス管のヒューズ */
export function fuse(k: Kit, id: string, x: number, z: number, l = 10): void {
  const q = rotZ(-Math.PI / 2),
    y = 2.6;
  k.put(id, 'tin', cyl(1.9, -l / 2, -l / 2 + 2.4, 24, 0.2).add(cyl(1.9, l / 2 - 2.4, l / 2, 24, 0.2)), at(x, y, z, q));
  k.put(id, 'glass', cyl(1.6, -l / 2 + 2, l / 2 - 2, 24, 0.05), at(x, y, z, q), { noShadow: true });
  k.put(id, 'tin', cyl(0.16, -l / 2, l / 2, 8, 0.02), at(x, y, z, q));
  k.put(
    id,
    'tin',
    box(-l / 2 + 0.5, -l / 2 + 1.7, 0, 1.4, -0.7, 0.7, 0.05).add(
      box(l / 2 - 1.7, l / 2 - 0.5, 0, 1.4, -0.7, 0.7, 0.05),
    ),
    at(x, 0, z),
  );
}
/** 小さな抵抗器（足を立てない寝かせた形）。half は中心から足までの長さ */
export function resistor(k: Kit, id: string, x: number, z: number, turn = 0, half = 4): void {
  const m = at(x, 1.6, z, mul(rotY(turn), rotZ(-Math.PI / 2)));
  const b = Math.min(2.5, half - 1.2);
  k.put(id, 'tan', cyl(1.05, -b, b, 20, 0.4), m);
  k.put(
    id,
    'dark',
    cyl(1.09, -b * 0.55, -b * 0.35, 20, 0.02)
      .add(cyl(1.09, -b * 0.1, b * 0.1, 20, 0.02))
      .add(cyl(1.09, b * 0.35, b * 0.55, 20, 0.02)),
    m,
  );
  k.put(
    id,
    'tin',
    tube(
      [
        [-half, -1.6, 0],
        [-half, -0.4, 0],
        [-half + 0.4, 0, 0],
        [half - 0.4, 0, 0],
        [half, -0.4, 0],
        [half, -1.6, 0],
      ],
      0.3,
      6,
      3,
    ),
    at(x, 1.6, z, rotY(turn)),
  );
}
/** ケースの下半分 */
export function tray(k: Kit, x0: number, x1: number, zh: number, y0: number, y1: number, id = 'case', zc = 0): void {
  const t = 1.6,
    s = new Shape()
      .add(slab(x0, x1, y0, y0 + t, -zh, zh, 4, 0.8))
      .add(box(x0, x0 + t, y0 + 1, y1, -zh + 3, zh - 3, 0.3))
      .add(box(x1 - t, x1, y0 + 1, y1, -zh + 3, zh - 3, 0.3))
      .add(box(x0 + 3, x1 - 3, y0 + 1, y1, -zh, -zh + t, 0.3))
      .add(box(x0 + 3, x1 - 3, y0 + 1, y1, zh - t, zh, 0.3));
  for (const [cx, cz, a] of [
    [x1 - 4, zh - 4, 0],
    [x0 + 4, zh - 4, 1],
    [x0 + 4, -zh + 4, 2],
    [x1 - 4, -zh + 4, 3],
  ]) {
    const q = 6,
      o: P2[] = [];
    for (let i = 0; i <= q; i++)
      o.push([cx + 4 * Math.cos(((a + i / q) * Math.PI) / 2), cz + 4 * Math.sin(((a + i / q) * Math.PI) / 2)]);
    for (let i = 0; i < q; i++) {
      const [p, r] = [o[i], o[i + 1]],
        inn = (v: P2): P2 => [cx + (v[0] - cx) * 0.6, cz + (v[1] - cz) * 0.6];
      s.add(prism([p, r, inn(r), inn(p)], y0 + 1, y1, 0.1));
    }
  }
  k.put(id, 'tray', s, move(0, 0, zc));
}
