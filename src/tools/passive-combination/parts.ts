/**
 * 組み合わせの回路の部品の立体（SVG の文字列。DOM に依存しない）: 抵抗器・コンデンサ・インダクタを、値の範囲に合う実物の形で描く。
 * 輪郭線は引かず、面ごとに明るさを変えて塗る。画風は design/pages/passive-combination.md
 */
import { dd, f1, type Pt } from '@lib/gfx/iso';
import { boneOf, solid } from '@lib/gfx/turned';
import { canK, type Item } from './layout';
import { codeOf, GOLD, SILVER } from './model';

/* ---------- 投影 ---------- */
/** x 軸の向きと、見下ろす角度 [°] */
const YAW = -7,
  PITCH = 52,
  cy = Math.cos((YAW * Math.PI) / 180),
  sy = Math.sin((YAW * Math.PI) / 180),
  cp = Math.cos((PITCH * Math.PI) / 180),
  sp = Math.sin((PITCH * Math.PI) / 180);
/** 基板の上の (x 右, y 奥, z 上) から画面へ */
export const P = (x: number, y: number, z = 0): Pt => [x * cy + y * sy, -(z * cp + (y * cy - x * sy) * sp)];
/** 画面の横の位置 u になる、奥行き y の線の上の x */
export const xAt = (u: number, y: number): number => (u - y * sy) / cy;
/** 基板の面に描いたものを画面へ移す変換 */
export const PLANE = `matrix(${[cy, sy * sp, sy, -cy * sp, 0, 0].map((v) => v.toFixed(4)).join(' ')})`;
/** 部品の軸（x）と視線の余弦・画面の上での傾き */
const AXIS = -sy * cp,
  TILT = Math.atan2(-sy * sp, cy);

/* ---------- 塗りの部品 ---------- */
const line = (ps: readonly Pt[], col: string, w: number, cap = ''): string =>
  `<path d="M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}" fill="none" stroke="${col}" stroke-width="${f1(w)}" stroke-linejoin="round"${cap ? ` stroke-linecap="${cap}"` : ''}/>`;
const poly = (ps: readonly Pt[], fill: string): string => `<path d="${dd(ps)}" fill="${fill}"/>`;
/** 丸棒の針金。左上から光を当てる。cols は 暗・中・明 */
const wire = (ps: readonly Pt[], w: number, cols: readonly string[], cap = 'round'): string => {
  const sft = (d: number) => ps.map((p): Pt => [p[0] - d * 0.6, p[1] - d]);
  return (
    line(ps, cols[0], w, cap) + line(sft(w * 0.1), cols[1], w * 0.62, cap) + line(sft(w * 0.2), cols[2], w * 0.24, cap)
  );
};
const TIN = ['#7f888f', '#bcc4ca', '#eef2f4'],
  COPPER = ['#7d3a16', '#c46f35', '#f2b583'];

export interface Drawn {
  sh: string;
  b: string;
}
/** 影のずれ（高さ 1 あたり。面の座標）。光は左の奥の上から */
const SX = 0.62,
  SY = -0.26;

/** 足: 本体の出口から外へ伸び、曲がって面の穴へ下りる。z は出口の高さ、x0 は出口、x1 は穴 */
const lead = (x: number, y: number, z: number, x0: number, x1: number): string => {
  const s = Math.sign(x1 - x0) || 1,
    b = Math.min(4, z * 0.6, Math.abs(x1 - x0)),
    ps: Pt[] = [P(x + x0, y, z)];
  for (let i = 0; i <= 6; i++) {
    const a = (i * Math.PI) / 12;
    ps.push(P(x + x1 - s * b * (1 - Math.sin(a)), y, z - b * (1 - Math.cos(a))));
  }
  ps.push(P(x + x1, y, 0));
  return wire(ps, 2.6, TIN, 'butt');
};
const leadSh = (x: number, y: number, z: number, x0: number, x1: number) =>
  `<path d="M${f1(x + x1)} ${f1(y)}L${f1(x + x1 + z * SX * 0.8)} ${f1(y + z * SY * 0.8)}L${f1(x + x0 + z * SX)} ${f1(y + z * SY)}" fill="none" stroke-width="2.4" stroke-linejoin="round"/>`;
/** 軸が x の回転体の影 */
const axSh = (x: number, y: number, z: number, H: number, rho: (t: number) => number) => {
  const up: string[] = [],
    lo: string[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = -H + (2 * H * i) / 24,
      r = rho(t);
    up.push(`${f1(x + t + z * SX)} ${f1(y + z * SY + r)}`);
    lo.unshift(`${f1(x + t + z * SX)} ${f1(y + z * SY - r)}`);
  }
  return `<path d="M${[...up, ...lo].join('L')}Z" stroke="none"/>`;
};
const axial = (x: number, y: number, z: number, rho: (t: number) => number) => {
  const c = P(x, y, z);
  return solid({ cx: c[0], cy: c[1], m: AXIS, tilt: TILT }, rho);
};
type Body = ReturnType<typeof axial>;
const F = (b: Body, t0: number, t1: number, a0: number, a1: number, fill: string, o?: number) =>
  `<path d="${b.face(t0, t1, a0, a1)}" fill="${fill}"${o ? ` fill-opacity="${o}"` : ''}/>`;
/** 面ごとの明るさ。中央の広い範囲には重ねない */
const facets = (b: Body, E: number, lo: string) =>
  F(b, -E, E, -180, -66, '#fff', 0.2) +
  F(b, -E, E, -66, -42, '#fff', 0.36) +
  F(b, -E, E, 34, 60, lo, 0.2) +
  F(b, -E, E, 60, 180, lo, 0.42);

/** 金・銀の線の、面ごとの色。ほかの色の線は中央の広い範囲に影やつやを重ねない */
const METAL = new Map([
  [GOLD, ['#c09432', '#f2d88f', '#d9a63c', '#bd8e2c', '#9d741f']],
  [SILVER, ['#aab1b6', '#eceff1', '#c0c6cb', '#a4abb0', '#888f95']],
]);
const CUTS = [-180, -62, -34, 18, 52, 180];
/** 色の線の入った軸リードの本体 */
const coded = (it: Item, base: string, lo: string, H: number, R: number, z: number): Drawn => {
  const rho = boneOf(H, R, R * 0.86, R * 0.66, H * 0.36, 1.3),
    b = axial(it.x, it.y, z, rho),
    E = H + 2,
    bd = codeOf(it.v, it.k === 'choke' ? 'L' : 'R') ?? [],
    ts = (bd.length === 4 ? [-0.76, -0.44, -0.14, 0.72] : [-0.78, -0.48, -0.2, 0.08, 0.73]).map((t) => t * H),
    w = H * (bd.length === 4 ? 0.185 : 0.165);
  let flat = '',
    metal = '';
  bd.forEach((c, i) => {
    const m = METAL.get(c);
    if (m) metal += m.map((f, j) => F(b, ts[i] - w / 2, ts[i] + w / 2, CUTS[j], CUTS[j + 1], f)).join('');
    else flat += F(b, ts[i] - w / 2, ts[i] + w / 2, -180, 180, c[1]);
  });
  return {
    sh: axSh(it.x, it.y, z, H, rho) + leadSh(it.x, it.y, z, -H, -it.pad) + leadSh(it.x, it.y, z, H, it.pad),
    b:
      lead(it.x, it.y, z, H, it.pad) +
      F(b, -E, E, -180, 180, base) +
      flat +
      facets(b, E, lo) +
      F(b, H - 4, E, -180, 180, lo, 0.16) +
      metal +
      lead(it.x, it.y, z, -H + 1.4, -it.pad),
  };
};

/** 立てた円柱の側面の半周。角度 a0 [°] から左回りに、cols の数だけの面に分けて塗る */
const wall = (x: number, y: number, r: number, z0: number, z1: number, cols: readonly string[], a0: number) => {
  let s = '';
  const n = cols.length;
  for (let i = 0; i < n; i++) {
    const at = (k: number, z: number) => {
      const a = ((a0 + (60 * k) / n) * Math.PI) / 180;
      return P(x + r * Math.cos(a), y + r * Math.sin(a), z);
    };
    const ps: Pt[] = [];
    const e = i < n - 1 ? 3.3 : 3;
    for (const k of [0, 1, 2, e]) ps.push(at(i * 3 + k, z0));
    for (const k of [e, 2, 1, 0]) ps.push(at(i * 3 + k, z1));
    s += poly(ps, cols[i]);
  }
  return s;
};
const ring = (x: number, y: number, r: number, z: number, n = 36): Pt[] =>
  Array.from({ length: n }, (_, i) =>
    P(x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n), z),
  );
/** 見えている側の始まりの角度（視線は手前の左） */
const A0 = 180 + YAW;

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: readonly string[]) =>
  poly([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], c[2]) +
  poly([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], c[1]) +
  poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], c[0]);
const boxSh = (x0: number, y0: number, x1: number, y1: number, z: number) =>
  `<path d="M${f1(x0)} ${f1(y0)}L${f1(x0 + z * SX)} ${f1(y0 + z * SY)}H${f1(x1 + z * SX)}V${f1(y1 + z * SY)}L${f1(x1)} ${f1(y1)}H${f1(x0)}Z" stroke="none"/>`;
const cylSh = (x: number, y: number, r: number, z: number) =>
  `<path d="M${f1(x)} ${f1(y)}l${f1(z * SX)} ${f1(z * SY)}" fill="none" stroke-width="${f1(2 * r)}" stroke-linecap="round"/>`;

/** 立てた円筒の電解コンデンサ。側面の右寄りに負極の印 */
const can = (it: Item, r: number, h: number, cols: readonly string[], mark: string): Drawn => {
  const { x, y } = it,
    z0 = 3,
    z1 = z0 + h;
  const minus = (a0: number, a1: number, u0: number, u1: number, c: string) =>
    poly(
      [
        ...[a0, (a0 + a1) / 2, a1].map((a) =>
          P(x + r * Math.cos((a * Math.PI) / 180), y + r * Math.sin((a * Math.PI) / 180), u0),
        ),
        ...[a1, (a0 + a1) / 2, a0].map((a) =>
          P(x + r * Math.cos((a * Math.PI) / 180), y + r * Math.sin((a * Math.PI) / 180), u1),
        ),
      ],
      c,
    );
  return {
    sh: cylSh(x, y, r, z1) + leadSh(x, y, 4, 0, -it.pad) + leadSh(x, y, 4, 0, it.pad),
    b:
      lead(x, y, 2.4, 0, it.pad) +
      lead(x, y, 2.4, 0, -it.pad) +
      poly(ring(x, y, r, z0), '#14181c') +
      wall(x, y, r, z0, z1, cols, A0) +
      minus(302, 334, z0, z1, mark) +
      minus(312, 324, z0 + h * 0.4, z0 + h * 0.54, cols[cols.length - 1]) +
      poly(ring(x, y, r, z1), cols[1]) +
      poly(ring(x, y, r * 0.86, z1), '#c3cad0') +
      poly(ring(x, y, r * 0.86, z1).slice(9, 28), '#d6dbdf') +
      (it.k === 'coin'
        ? ''
        : line([P(x - r * 0.6, y, z1), P(x + r * 0.6, y, z1)], '#8b949b', 0.9) +
          line([P(x, y - r * 0.6, z1), P(x, y + r * 0.6, z1)], '#8b949b', 0.9)),
  };
};

/** 立てた円板のセラミックコンデンサ。塗料は足の付け根まで流れる */
const disc = (it: Item): Drawn => {
  const { x, y } = it,
    r = 14,
    z = 9 + r;
  const face = (dy: number, k = 1): Pt[] =>
    Array.from({ length: 40 }, (_, i) => {
      const a = (i * Math.PI) / 20,
        c = Math.cos(a),
        s = Math.sin(a);
      return P(x + r * k * c, y + dy, z + r * k * s);
    });
  const legs = [-1, 1]
    .map((d) =>
      wire(
        [
          P(x + d * 5, y, 12),
          P(x + d * 5, y, 5),
          P(x + d * 7, y, 2.6),
          P(x + d * (it.pad - 2), y, 2.6),
          P(x + d * it.pad, y, 0),
        ],
        2.6,
        TIN,
        'butt',
      ),
    )
    .join('');
  const sh: Pt[] = Array.from({ length: 28 }, (_, i) => {
    const a = (i * Math.PI) / 14,
      h = z + r * Math.sin(a);
    return [x + r * Math.cos(a) + h * SX, y + h * SY];
  });
  return {
    sh: `<path d="${dd(sh)}" stroke-width="3"/>${leadSh(x, y, 9, -6, -it.pad)}${leadSh(x, y, 9, 6, it.pad)}`,
    b:
      legs +
      poly(face(2.6), '#8f5a1c') +
      poly(face(1.3), '#9c631f') +
      poly(face(0), '#a86c22') +
      poly(face(-2, 0.985), '#cf8b33') +
      poly(face(-2.4, 0.74), '#dc9c48'),
  };
};

/** 箱形のフィルムコンデンサ */
const film = (it: Item): Drawn => {
  const { x, y } = it,
    w = 18,
    d = 6.5,
    h = 24,
    z0 = 2.4;
  const c = ['#e2574a', '#c23a31', '#98291f'];
  return {
    sh: boxSh(x - w, y - d, x + w, y + d, h + z0) + leadSh(x, y, 4, 0, -it.pad) + leadSh(x, y, 4, 0, it.pad),
    b:
      lead(x, y, 2.2, 14, it.pad) +
      box(x - w, y - d, x + w, y + d, z0, z0 + h, c) +
      lead(x, y, 2.2, -17, -it.pad) +
      line([P(x - w, y - d, z0 + h), P(x + w, y - d, z0 + h)], '#f08d80', 0.9),
  };
};

/** 白い箱のセメント抵抗（色の線を持たない、ごく小さい抵抗値） */
const cement = (it: Item): Drawn => {
  const { x, y } = it,
    w = 25;
  return {
    sh: boxSh(x - w, y - 7, x + w, y + 7, 15) + leadSh(x, y, 8, -w, -it.pad) + leadSh(x, y, 8, w, it.pad),
    b:
      lead(x, y, 8, w - 1, it.pad) +
      box(x - w, y - 7, x + w, y + 7, 1, 15, ['#e0ded6', '#bdbab0', '#9b988e']) +
      poly(
        [
          P(x - w + 2.6, y - 4.4, 15),
          P(x + w - 2.6, y - 4.4, 15),
          P(x + w - 2.6, y + 4.4, 15),
          P(x - w + 2.6, y + 4.4, 15),
        ],
        '#b9b5a9',
      ) +
      lead(x, y, 8, -w, -it.pad),
  };
};

/** 空芯のコイル。軸は x。巻き数は値で変え、1 nH で 2 回、1 µH で 7 回にする */
const air = (it: Item): Drawn => {
  const { x, y } = it,
    n = Math.max(2, Math.min(7, Math.round(2 + (5 / 3) * Math.log10(it.v / 1e-9)))),
    p = Math.min(6.4, 34 / n),
    H = (n * p) / 2,
    r = 9.5,
    z = r + 2;
  /* θ=−90° が下。巻き始めと終わりは下で、そのまま足になる */
  const at = (th: number): Pt => {
    const a = ((th - 90) * Math.PI) / 180;
    return P(x - H + (p * th) / 360, y - r * Math.cos(a), z + r * Math.sin(a));
  };
  const front: string[] = [],
    back: string[] = [];
  for (let i = 0; i < n; i++) {
    const seg = (a0: number, a1: number) =>
      Array.from({ length: 13 }, (_, k) => at(i * 360 + a0 + ((a1 - a0) * k) / 12));
    /* 見えるのは手前と上の半分 */
    front.push(wire(seg(0, 225), 3, COPPER));
    back.push(line(seg(215, 360), '#56260f', 3, 'round') + line(seg(230, 350), '#753c18', 1.3, 'round'));
  }
  const leg = (s: number) =>
    wire([P(x + s * H, y, z - r), P(x + s * it.pad, y, z - r), P(x + s * it.pad, y, 0)], 3, COPPER);
  return {
    sh:
      `<path d="M${Array.from({ length: n * 16 + 1 }, (_, k) => {
        const th = (k * 360) / 16,
          a = ((th - 90) * Math.PI) / 180,
          h = z + r * Math.sin(a);
        return `${f1(x - H + (p * th) / 360 + h * SX)} ${f1(y - r * Math.cos(a) + h * SY)}`;
      }).join('L')}" fill="none" stroke-width="2.4"/>` +
      `<path d="M${f1(x - it.pad)} ${f1(y - 1)}H${f1(x + it.pad)}" fill="none" stroke-width="2.6"/>`,
    b: back.join('') + leg(-1) + leg(1) + front.join(''),
  };
};

/** 寝かせたトロイダルコイル */
const toroid = (it: Item): Drawn => {
  const { x, y } = it,
    R = 17,
    r = 8.5,
    h = 9,
    z0 = 2,
    z1 = z0 + h,
    n = 22;
  const c = (rr: number, a: number, z: number) =>
    P(x + rr * Math.cos((a * Math.PI) / 180), y + rr * Math.sin((a * Math.PI) / 180), z);
  const isFront = (a: number) => Math.sin(((a - A0 + 180) * Math.PI) / 180) < 0;
  let inner = '',
    top = '',
    outer = '';
  const w = 2.5;
  for (let i = 0; i <= n; i++) {
    /* 巻き始めと終わりは手前の少し開いた所 */
    const a = -78 + (336 * i) / n;
    if (!isFront(a))
      inner += wire([c(r - 0.8, a, z0), c(r - 0.8, a, z1)], w * 0.8, ['#5d2a0f', '#8d4a1f', '#a8622f'], 'butt');
    top += wire([c(r - 0.8, a, z1 + 1), c(R + 0.8, a, z1 + 1)], w, COPPER);
    if (isFront(a))
      outer += wire([c(R + 0.8, a, z1 + 1), c(R + 0.8, a, z0)], w, ['#6b3114', '#a85a28', '#d08a55'], 'butt');
  }
  return {
    sh: cylSh(x, y, R, h) + leadSh(x, y, 3, -R, -it.pad) + leadSh(x, y, 3, R, it.pad),
    b:
      poly(ring(x, y, r, z0), '#14181c') +
      wall(x, y, r, z0, z1, ['#23272b', '#2c3136', '#30363b', '#2c3136'], A0 - 180) +
      inner +
      wall(x, y, R, z0, z1, ['#4b5258', '#3f464b', '#33393e', '#282d31'], A0) +
      `<path fill-rule="evenodd" fill="#5b636a" d="${dd(ring(x, y, R, z1))}${dd(ring(x, y, r, z1))}"/>` +
      outer +
      top +
      wire([c(R, 258, z0 + 1), P(x - it.pad + 5, y - 9, 1.5), P(x - it.pad, y, 0.5)], 2.6, COPPER) +
      wire([c(R, 282, z0 + 1), P(x + it.pad - 5, y - 9, 1.5), P(x + it.pad, y, 0.5)], 2.6, COPPER),
  };
};

const BLUE = ['#4d64a6', '#425897', '#374a80', '#2c3c69', '#223056'];
const DARK = ['#525b66', '#454d57', '#383f48', '#2c3239', '#21262b'];
/** 部品 1 つ。返すのは影（面の座標の図形）と本体（画面の座標） */
export const draw = (it: Item): Drawn => {
  switch (it.k) {
    case 'res': {
      const five = codeOf(it.v, 'R')?.length === 5;
      return coded(it, five ? '#9accda' : '#ecc79c', five ? '#123c4c' : '#6b3d17', 25, 10, 11);
    }
    case 'choke':
      return coded(it, '#7cc4a4', '#0f4a33', 25, 11, 12);
    case 'cement':
      return cement(it);
    case 'disc':
      return disc(it);
    case 'film':
      return film(it);
    case 'can': {
      const k = canK(it.v);
      return can(it, 13.5 * k, 28 * k, BLUE, '#b9c3d8');
    }
    case 'coin':
      return can(it, 17, 12, DARK, '#b7bdc2');
    case 'air':
      return air(it);
    default:
      return toroid(it);
  }
};
