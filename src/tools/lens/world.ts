/**
 * 場面の 3D 空間の部品。箱・縦の円柱（円すい台）・球・屋根の斜面をまとまりごとに並べ、同じデータから
 * ブラウザの光線追跡（GLSL）とピント合わせの交差判定（TS）を作る。座標は scene.ts と同じ（m、x が右、y が上、z が前）。
 * 照明は、当たった点から光線を 1 本だけ足して求める（光源の方向・空の方向・鏡の向きのどれかを乱数で選ぶ）
 */
import { BOARD_B as BB, BOARDS, BOARD_T as BT, type Bulb, BOARD_W as BW, f, type V3 } from './scene';

/** 箱 */
export interface Box {
  k: 'box';
  lo: V3;
  hi: V3;
  c: V3;
  m: number;
}
/** 縦の円柱か円すい台（下の半径 r0、上の半径 r1） */
export interface Cone {
  k: 'cyl';
  x: number;
  z: number;
  y0: number;
  y1: number;
  r0: number;
  r1: number;
  c: V3;
  m: number;
}
export interface Ball {
  k: 'ball';
  p: V3;
  r: number;
  c: V3;
  m: number;
}
/** x に平行な屋根の斜面: z0 で高さ y0、z1（棟）で高さ y1。左右の端は、棟の奥まで続く三角の壁でふさぐ */
export interface Roof {
  k: 'roof';
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  c: V3;
  m: number;
}
export type Prim = Box | Cone | Ball | Roof;

/** 時間帯ごとの光: 主な光（向き・色・広がり）、空からの光（上・横）、灯りの倍率 */
export interface Light {
  dir: V3;
  key: V3;
  soft: number;
  up: V3;
  side: V3;
  lamp: number;
}

export interface World {
  /** まとまりごとの部品（外接箱で先に判定する） */
  groups: Prim[][];
  /** 灯り（点光源）の位置と強さ */
  lamps: { p: V3; e: V3 }[];
  strings: Bulb[][];
  /** 電球をつなぐ線（紐ごと）: 太さ [m]（0 はなし）と、端の電球から支柱までの長さ [m] */
  wires: [number, number][];
  light: [Light, Light, Light];
  /** 地面の高さ */
  ground: number;
  /** 素材の GLSL: void mat(int m, vec3 p, vec3 rd, inout vec3 n, inout vec3 alb, inout vec3 emi, inout float sp) */
  mats: string;
}

export const box = (lo: V3, hi: V3, c: V3, m = 0): Box => ({ k: 'box', lo, hi, c, m });
/** 中心の x・z と幅・高さ・奥行きで箱を置く */
export const block = (x: number, z: number, w: number, d: number, y0: number, y1: number, c: V3, m = 0): Box =>
  box([x - w / 2, y0, z - d / 2], [x + w / 2, y1, z + d / 2], c, m);
export const cyl = (x: number, z: number, r: number, y0: number, y1: number, c: V3, m = 0, r1 = r): Cone => ({
  k: 'cyl',
  x,
  z,
  y0,
  y1,
  r0: r,
  r1,
  c,
  m,
});
export const ball = (p: V3, r: number, c: V3, m = 0): Ball => ({ k: 'ball', p, r, c, m });
export const roof = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, c: V3, m = 0): Roof => ({
  k: 'roof',
  x0,
  x1,
  z0,
  z1,
  y0,
  y1,
  c,
  m,
});

function bounds(g: Prim[]): [V3, V3] {
  const lo: V3 = [1e9, 1e9, 1e9],
    hi: V3 = [-1e9, -1e9, -1e9];
  const add = (a: V3, b: V3) => {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], a[k] - 1e-3);
      hi[k] = Math.max(hi[k], b[k] + 1e-3);
    }
  };
  for (const p of g) {
    if (p.k === 'box') add(p.lo, p.hi);
    else if (p.k === 'cyl') {
      const r = Math.max(p.r0, p.r1);
      add([p.x - r, p.y0, p.z - r], [p.x + r, p.y1, p.z + r]);
    } else if (p.k === 'ball') add(p.p.map((v) => v - p.r) as V3, p.p.map((v) => v + p.r) as V3);
    else add([p.x0, p.y0, p.z0], [p.x1, p.y1, 2 * p.z1 - p.z0]);
  }
  return [lo, hi];
}

/* ---------- 交差判定（ピント合わせ用） ---------- */
/** 光線（m）が最初に当たる物体までの距離。空（無限遠）なら Infinity */
export function intersect(w: World, o: V3, d: V3): number {
  let t = Infinity;
  const near = (v: number) => {
    if (v > 1e-5 && v < t) t = v;
  };
  if (d[1] < 0) near((w.ground - o[1]) / d[1]);
  if (d[2] > 1e-9)
    for (const b of BOARDS) {
      const tb = (b.c[2] - o[2]) / d[2],
        u = (o[0] + d[0] * tb - b.c[0]) / b.r,
        v = (o[1] + d[1] * tb - b.c[1]) / b.r;
      if (Math.abs(u) < BW && v < BT && v > -BB) near(tb);
    }
  const sph = (c: V3, r: number) => {
    const q = [o[0] - c[0], o[1] - c[1], o[2] - c[2]];
    const b = q[0] * d[0] + q[1] * d[1] + q[2] * d[2],
      disc = b * b - (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - r * r);
    if (disc >= 0) near(-b - Math.sqrt(disc));
  };
  for (const g of w.groups)
    for (const p of g) {
      if (p.k === 'box') {
        let a = -Infinity,
          b = Infinity;
        for (let k = 0; k < 3; k++) {
          const t0 = (p.lo[k] - o[k]) / d[k],
            t1 = (p.hi[k] - o[k]) / d[k];
          a = Math.max(a, Math.min(t0, t1));
          b = Math.min(b, Math.max(t0, t1));
        }
        if (b >= a) near(a);
      } else if (p.k === 'cyl') {
        const s = (p.r1 - p.r0) / (p.y1 - p.y0),
          ox = o[0] - p.x,
          oz = o[2] - p.z,
          r = p.r0 + s * (o[1] - p.y0),
          rd = s * d[1];
        const a = d[0] * d[0] + d[2] * d[2] - rd * rd,
          b = ox * d[0] + oz * d[2] - r * rd,
          disc = b * b - a * (ox * ox + oz * oz - r * r);
        if (disc >= 0 && Math.abs(a) > 1e-12) {
          const tc = (-b - Math.sqrt(disc)) / a,
            y = o[1] + d[1] * tc;
          if (y > p.y0 && y < p.y1) near(tc);
        }
        /* 上の面か下の面 */
        const [yc, rc] = d[1] < 0 ? [p.y1, p.r1] : [p.y0, p.r0],
          tt = (yc - o[1]) / d[1];
        if (Math.hypot(ox + d[0] * tt, oz + d[2] * tt) < rc) near(tt);
      } else if (p.k === 'ball') sph(p.p, p.r);
      else {
        const s = (p.y1 - p.y0) / (p.z1 - p.z0),
          tr = (p.y0 + s * (o[2] - p.z0) - o[1]) / (d[1] - s * d[2]),
          x = o[0] + d[0] * tr,
          z = o[2] + d[2] * tr;
        if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) near(tr);
        const tg = ((d[0] > 0 ? p.x0 : p.x1) - o[0]) / d[0],
          zg = o[2] + d[2] * tg,
          h = o[1] + d[1] * tg - p.y0;
        if (h > 0 && h < s * Math.min(zg - p.z0, 2 * p.z1 - p.z0 - zg)) near(tg);
      }
    }
  for (const L of w.strings) for (const b of L) sph(b.c, b.r);
  return t;
}

/* ---------- GLSL ---------- */
/** 部品の数値をユニフォームのブロック 1 つに詰める。定数の配列は GPU によって参照のたびに写されて遅い */
class Pack {
  readonly data: number[] = [];
  private decl = '';
  add(name: string, n: 2 | 3 | 4, rows: readonly (readonly number[])[]): void {
    const r = rows.length ? rows : [Array(n).fill(0)];
    for (const v of r) for (let k = 0; k < 4; k++) this.data.push(v[k] ?? 0);
    this.decl += `  highp vec4 ${name}_[${r.length}];\n`;
    this.macro += `#define ${name}(i) ${name}_[i]${n === 4 ? '' : n === 3 ? '.xyz' : '.xy'}\n`;
  }
  private macro = '';
  glsl(): string {
    return `layout(std140) uniform World {\n${this.decl}};\n${this.macro}`;
  }
}
/** 色（0〜1 の RGB）を 1 つの数に詰める。GLSL の rgb8 で戻す */
const rgb8 = (c: V3): number => c.reduce((a, v) => a * 256 + Math.round(v * 255), 0);

/** ブロックに詰めた数値（GLSL の World と同じ並び） */
export const worldData = (w: World): Float32Array => new Float32Array(pack(w).p.data);

/** 場面の放射輝度 vec3 radiance(vec3 ro, vec3 rd, vec4 xi, float gi)（xi は 0〜1 の乱数、gi は足す光線の重みで 0 なら足さない）の GLSL。空・板・電飾の部品は scene.ts の GLSL に続けて置く */
export function worldGlsl(w: World): string {
  const { p, nodes } = pack(w),
    L = w.light;
  return glslOf(w, p.glsl(), L, nodes);
}

const KINDS = ['box', 'cyl', 'ball', 'roof'] as const;

/**
 * 部品を外接箱の木（BVH）にし、深さ優先に並べる。節は [外接箱の下端, 外れたときに飛ぶ先の節]・[外接箱の上端, 葉の番号（枝は −1）]。
 * 葉は近い部品のかたまりで、種類ごとの範囲を持つ。木を細かくするほど節の判定が増えて遅くなるので、葉は大きめにする
 */
function tree(prims: Prim[]): { nodes: number[][]; leaves: Prim[][] } {
  /* 部品 1 つの判定を 1 としたときの、葉に入る手間と節の判定（実測で選んだ） */
  const LEAF = 30,
    NODE = 10;
  const nodes: number[][] = [],
    leaves: Prim[][] = [];
  const area = (g: Prim[]) => {
    const [l, h] = bounds(g),
      d = [h[0] - l[0], h[1] - l[1], h[2] - l[2]];
    return d[0] * d[1] + d[1] * d[2] + d[2] * d[0];
  };
  const mid = (p: Prim, k: number) => {
    const [l, h] = bounds([p]);
    return l[k] + h[k];
  };
  const rec = (g: Prim[]) => {
    const [lo, hi] = bounds(g),
      at = nodes.length,
      whole = area(g);
    nodes.push([]);
    let best = g.length > 12 ? Infinity : (LEAF + g.length) * whole,
      cut: [Prim[], Prim[]] | null = null;
    for (let k = 0; k < 3; k++) {
      const q = [...g].sort((x, y) => mid(x, k) - mid(y, k));
      for (let n = 1; n < q.length; n++) {
        const l = q.slice(0, n),
          r = q.slice(n),
          c = area(l) * (LEAF + l.length) + area(r) * (LEAF + r.length) + NODE * whole;
        if (c < best) {
          best = c;
          cut = [l, r];
        }
      }
    }
    let leaf = -1;
    if (cut) {
      /* 手前（z の小さい側）を先に調べる */
      const z = (x: Prim[]) => bounds(x)[0][2];
      for (const h of cut.sort((x, y) => z(x) - z(y))) rec(h);
    } else {
      leaf = leaves.length;
      leaves.push(g);
    }
    nodes[at] = [...lo, nodes.length, ...hi, leaf];
  };
  rec(prims);
  return { nodes: nodes.flatMap((n) => [n.slice(0, 4), n.slice(4)]), leaves };
}

function pack(w: World): { p: Pack; nodes: number } {
  const { nodes, leaves } = tree(w.groups.flat());
  const all = leaves.flat();
  const pick = <P extends Prim>(k: P['k']): P[] => all.filter((x): x is P => x.k === k);
  const bx = pick<Box>('box'),
    cy = pick<Cone>('cyl'),
    sp = pick<Ball>('ball'),
    rf = pick<Roof>('roof');
  const at = [0, 0, 0, 0];
  const ranges = leaves.map((g) =>
    KINDS.flatMap((k, i) => {
      const a = at[i];
      at[i] += g.filter((x) => x.k === k).length;
      return [a, at[i]];
    }),
  );
  const L = w.light,
    el = w.strings.flat();
  const sag = w.strings.map((S) => {
    /* 紐の放物線 y = a + b (x − c)²。端と中央の電球から決める */
    const x0 = S[0].c[0],
      x1 = S[S.length - 1].c[0],
      c = (x0 + x1) / 2,
      mid = S[Math.floor(S.length / 2)].c,
      b = (S[0].c[1] - mid[1]) / ((x0 - c) ** 2 - (mid[0] - c) ** 2);
    return [mid[1] - b * (mid[0] - c) ** 2, b, c, S[0].c[2]];
  });
  const p = new Pack();
  const add = (name: string, n: 2 | 3 | 4, rows: number[][]) => p.add(name, n, rows);
  add('NODE', 4, nodes);
  add(
    'GR',
    4,
    ranges.flatMap((r) => [r.slice(0, 4), r.slice(4)]),
  );
  add(
    'XLO',
    4,
    bx.map((b) => [...b.lo, b.m]),
  );
  add(
    'XHI',
    4,
    bx.map((b) => [...b.hi, rgb8(b.c)]),
  );
  add(
    'YA',
    4,
    cy.map((c) => [c.x, c.z, c.r0, (c.r1 - c.r0) / (c.y1 - c.y0)]),
  );
  add(
    'YB',
    4,
    cy.map((c) => [c.y0, c.y1, c.m, rgb8(c.c)]),
  );
  add(
    'SPH',
    4,
    sp.map((s) => [...s.p, s.r]),
  );
  add(
    'SCO',
    4,
    sp.map((s) => [...s.c, s.m]),
  );
  add(
    'RFA',
    4,
    rf.map((r) => [r.x0, r.x1, r.z0, r.z1]),
  );
  add(
    'RFB',
    4,
    rf.map((r) => [r.y0, (r.y1 - r.y0) / (r.z1 - r.z0), r.m, rgb8(r.c)]),
  );
  add('SAG', 4, sag);
  add(
    'SEN',
    4,
    w.strings.map((S, i) => {
      const [t, e] = w.wires[i];
      return [S[0].c[0] - e, S[S.length - 1].c[0] + e, t, S[0].r];
    }),
  );
  add(
    'LPP',
    3,
    w.lamps.map((l) => l.p),
  );
  add(
    'LPE',
    3,
    w.lamps.map((l) => l.e),
  );
  add(
    'KDIR',
    4,
    L.map((l) => {
      const n = Math.hypot(...l.dir);
      return [...l.dir.map((v) => v / n), l.soft];
    }),
  );
  add(
    'KCOL',
    3,
    L.map((l) => l.key),
  );
  add(
    'FUP',
    3,
    L.map((l) => l.up),
  );
  add(
    'FSD',
    3,
    L.map((l) => l.side),
  );
  add(
    'WBRD',
    4,
    BOARDS.map((b) => [...b.c, b.r]),
  );
  add(
    'WBLB',
    4,
    el.map((b) => [...b.c, b.r]),
  );
  add(
    'WBLE',
    3,
    el.map((b) => b.e),
  );
  if (p.data.length > 4096) throw new Error(`場面の部品が多すぎます（${p.data.length} / 4096）`);
  return { p, nodes: nodes.length / 2 };
}

function glslOf(w: World, block: string, L: World['light'], nn: number): string {
  return `
const int NN = ${nn};
${block}
const int NLP = ${w.lamps.length};
const float LMP[3] = float[3](${L.map((l) => f(l.lamp)).join(',')});
const float GY = ${f(w.ground)};

vec3 rgb8(float v) { int c = int(v); return vec3(c >> 16, (c >> 8) & 255, c & 255) / 255.0; }
float vn(vec2 p) {
  vec2 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { return 0.5 * vn(p) + 0.3 * vn(p * 2.1 + 5.3) + 0.2 * vn(p * 4.3 + 1.7); }
/* 木目: 長手が x の板。0〜1 */
float wood(vec2 p) { return 0.6 * vn(vec2(p.x * 1.5, p.y * 38.0)) + 0.4 * vn(vec2(p.x * 6.0, p.y * 130.0)); }

/* 当たったもの: 距離・種類（1 地面・2 板・3 箱・4 円柱・5 球・6 斜面・7 電球・8 線）・番号 */
struct Hit { float t; int k; int i; };
/* 葉の球: 面の小さな区画ごとに、すき間なら通す */
bool leafAt(vec3 q, int i) {
  q = q * 10.0 + float(i) * 3.7;
  vec3 c = floor(q), u = q - c - 0.5;
  float h = hash12(c.xy + c.z * 17.13);
  if (h < 0.12) return false;
  /* 1 枚の葉: 向きの違う楕円 */
  float a = h * 40.0;
  vec3 e = vec3(cos(a), sin(a) * 0.7, sin(a) * 0.7);
  float l = dot(u, e);
  return dot(u, u) - 0.55 * l * l < 0.25;
}
/* 光線が当たる最も近い物。bulb は電球と線も調べるか。最も近い物まで進む前に tmax を超えたら調べない */
void hitW(vec3 ro, vec3 rd, bool bulb, bool once, inout Hit h) {
  if (rd.y < 0.0) {
    float t = (GY - ro.y) / rd.y;
    if (t > 1e-4 && t < h.t) { h.t = t; h.k = 1; }
  }
  if (rd.z > 1e-6 || ro.z > 0.5)
    for (int i = 0; i < NB; i++) {
      vec4 b = WBRD(i);
      float t = (b.z - ro.z) / rd.z;
      if (t <= 1e-4 || t >= h.t) continue;
      vec2 uv = (ro.xy + rd.xy * t - b.xy) / b.w;
      if (abs(uv.x) < ${f(BW)} && uv.y < ${f(BT)} && uv.y > -${f(BB)}) { h.t = t; h.k = 2; h.i = i; }
    }
  if (once && h.k != 0) return;
  vec3 ird = 1.0 / rd;
  int n = 0;
  while (n < NN) {
    vec4 na = NODE(2 * n), nb = NODE(2 * n + 1);
    vec3 g0 = (na.xyz - ro) * ird, g1 = (nb.xyz - ro) * ird, ga = min(g0, g1), gb = max(g0, g1);
    float gn = max(max(ga.x, ga.y), ga.z), gf = min(min(gb.x, gb.y), gb.z);
    if (gf <= max(gn, 0.0) || gn >= h.t) { n = int(na.w); continue; }
    n++;
    if (nb.w < 0.0) continue;
    ivec4 r1 = ivec4(GR(2 * int(nb.w))), r2 = ivec4(GR(2 * int(nb.w) + 1));
    for (int i = r1.x; i < r1.y; i++) {
      vec3 a0 = (XLO(i).xyz - ro) * ird, a1 = (XHI(i).xyz - ro) * ird, a = min(a0, a1), b = max(a0, a1);
      float tn = max(max(a.x, a.y), a.z), tf = min(min(b.x, b.y), b.z);
      if (tn > 1e-4 && tn < tf && tn < h.t) { h.t = tn; h.k = 3; h.i = i; }
    }
    for (int i = r1.z; i < r1.w; i++) {
      vec4 c = YA(i), y = YB(i);
      vec2 o = ro.xz - c.xy;
      float r = c.z + c.w * (ro.y - y.x), rr = c.w * rd.y;
      float A = dot(rd.xz, rd.xz) - rr * rr, B = dot(o, rd.xz) - r * rr, D = B * B - A * (dot(o, o) - r * r);
      if (D < 0.0) continue;
      float t = (-B - sqrt(D)) / A, py = ro.y + rd.y * t;
      if (t > 1e-4 && t < h.t && py > y.x && py < y.y) { h.t = t; h.k = 4; h.i = i; }
      /* 上の面か下の面 */
      float yc = rd.y < 0.0 ? y.y : y.x, re = c.z + c.w * (yc - y.x);
      t = (yc - ro.y) / rd.y;
      vec2 q = o + rd.xz * t;
      if (t > 1e-4 && t < h.t && dot(q, q) < re * re) { h.t = t; h.k = 4; h.i = i; }
    }
    for (int i = r2.x; i < r2.y; i++) {
      vec4 s = SPH(i);
      vec3 o = ro - s.xyz;
      float b = dot(o, rd), D = b * b - dot(o, o) + s.w * s.w;
      if (D < 0.0) continue;
      D = sqrt(D);
      float t = -b - D;
      bool leaf = SCO(i).w < 0.5;
      /* 葉: 手前の面のすき間を抜けたら奥の面 */
      if (t > 1e-4 && t < h.t && (!leaf || leafAt(o + rd * t, i))) { h.t = t; h.k = 5; h.i = i; }
      else if (leaf) {
        t = -b + D;
        if (t > 1e-4 && t < h.t && leafAt(o + rd * t, i)) { h.t = t; h.k = 5; h.i = i; }
      }
    }
    for (int i = r2.z; i < r2.w; i++) {
      vec4 a = RFA(i), b = RFB(i);
      float t = (b.x + b.y * (ro.z - a.z) - ro.y) / (rd.y - b.y * rd.z);
      vec2 q = ro.xz + rd.xz * t;
      if (t > 1e-4 && t < h.t && q.x > a.x && q.x < a.y && q.y > a.z && q.y < a.w) { h.t = t; h.k = 6; h.i = i; }
      /* 左右の端の三角の壁 */
      t = ((rd.x > 0.0 ? a.x : a.y) - ro.x) * ird.x;
      q = ro.zy + rd.zy * t - vec2(a.z, b.x);
      if (t > 1e-4 && t < h.t && q.y > 0.0 && q.y < b.y * min(q.x, 2.0 * (a.w - a.z) - q.x)) { h.t = t; h.k = 6; h.i = i; }
    }
    if (once && h.k != 0) return;
  }
  if (!bulb) return;
  for (int s = 0; s < 3; s++) {
    if (SEN(s).z > 0.0 && abs(rd.z) > 1e-4) {
      float t = (SAG(s).w - ro.z) / rd.z;
      vec2 q = ro.xy + rd.xy * t;
      float dx = q.x - SAG(s).z;
      if (t > 1e-4 && t < h.t && q.x > SEN(s).x && q.x < SEN(s).y && abs(q.y - SEN(s).w - SAG(s).x - SAG(s).y * dx * dx) < SEN(s).z) { h.t = t; h.k = 8; h.i = s; }
    }
    if (!boxHit(ro, ird, SLO[s], SHI[s], h.t)) continue;
    for (int i = SRG[s].x; i < SRG[s].y; i++) {
      vec4 b = WBLB(i);
      vec3 o = ro - b.xyz;
      float bb = dot(o, rd), D = bb * bb - dot(o, o) + b.w * b.w;
      if (D < 0.0) continue;
      float t = -bb - sqrt(D);
      if (t > 1e-4 && t < h.t) { h.t = t; h.k = 7; h.i = i; }
    }
  }
}

/* 空: 夕暮れは太陽の反対側の空（地平の青灰色の影と、その上の桃色）。薄い雲を足す。天体は雲で隠さない */
vec3 skyBase(vec3 d) {
  float el = asin(clamp(d.y, -1.0, 1.0)), az = atan(d.x, d.z);
  float s = clamp(el / 0.6, 0.0, 1.0);
  vec3 hor = SKH[uTod], mid = SKM[uTod], top = SKT[uTod], c;
  if (uTod == 1) {
    c = mix(vec3(0.15, 0.16, 0.25), vec3(0.42, 0.22, 0.24), smoothstep(0.015, 0.11, el));
    c = mix(c, vec3(0.2, 0.16, 0.27), smoothstep(0.1, 0.24, el));
    c = mix(c, vec3(0.05, 0.07, 0.17), smoothstep(0.2, 0.55, el));
  } else c = s < 0.25 ? mix(hor, mid, s / 0.25) : mix(mid, top, (s - 0.25) / 0.75);
  if (el > 0.0) {
    vec2 q = vec2(az * 3.2, el * 15.0);
    float w = smoothstep(0.5, 0.8, fbm(q + 0.8 * vn(q * 0.7))) * smoothstep(0.02, 0.09, el) * (1.0 - smoothstep(0.22, 0.42, el));
    c += w * (uTod == 0 ? vec3(0.42, 0.4, 0.36) : uTod == 1 ? vec3(0.2, 0.085, 0.09) : vec3(0.004, 0.004, 0.007));
  }
  return c + celestial(d) * TODK[uTod].x;
}
/* 遠い山並みと町の灯。空なら false */
bool hills(vec3 d, out vec3 c) {
  float el = asin(clamp(d.y, -1.0, 1.0)), az = atan(d.x, d.z), rg = ridge(az), r2 = 0.55 * ridge(az * 1.7 + 2.0);
  if (el >= rg) return false;
  c = mix(mix(MNT[uTod], SKH[uTod], 0.4), MNT[uTod] * 0.75, step(el, r2));
  vec2 cell = floor(vec2(az, el) / 0.004);
  float hs = hash12(cell + 17.0);
  if (hs < 0.3 && el < min(rg - 0.002, 0.012)) {
    vec2 pc = (cell + 0.2 + 0.6 * vec2(hash12(cell + 3.1), hash12(cell + 7.7))) * 0.004, dd = vec2((az - pc.x) * cos(el), el - pc.y);
    if (dot(dd, dd) < 0.0006 * 0.0006) c += mix(vec3(9.0, 5.6, 2.2), vec3(6.0, 7.0, 8.0), step(0.24, hs)) * TODK[uTod].z;
  }
  return true;
}

/* 当たった箱の範囲（素材の模様に使う） */
vec3 gLo, gHi;
${w.mats}
/* 当たった点の素材: 法線 n・反射率 alb・自分の光 emi・鏡のような反射の強さ sp */
void surf(Hit h, vec3 p, vec3 rd, out vec3 n, out vec3 alb, out vec3 emi, out float sp) {
  int m = 0;
  n = vec3(0, 1, 0); alb = vec3(0.5); emi = vec3(0); sp = 0.0;
  gLo = vec3(0); gHi = vec3(0);
  if (h.k == 1) m = 1;
  else if (h.k == 2) {
    vec4 b = WBRD(h.i);
    vec2 uv = (p.xy - b.xy) / b.w;
    n = vec3(0, 0, -1);
    /* 縁は木の額 */
    float e = min(min(${f(BW)} - abs(uv.x), ${f(BT)} - uv.y), uv.y + ${f(BB)});
    if (e < 0.09) alb = vec3(0.3, 0.17, 0.085) * (0.7 + 0.5 * wood(abs(uv.x) > ${f(BW)} - 0.09 ? uv.yx : uv));
    else alb = vec3(0.97, 0.96, 0.92) * board(h.i, uv);
    if (rd.z < 0.0) { n.z = 1.0; alb = vec3(0.3, 0.18, 0.1); }
    return;
  } else if (h.k == 3) {
    gLo = XLO(h.i).xyz; gHi = XHI(h.i).xyz;
    vec3 a = abs((p - 0.5 * (gLo + gHi)) / (gHi - gLo));
    n = a.x > a.y && a.x > a.z ? vec3(-sign(rd.x), 0, 0) : a.y > a.z ? vec3(0, -sign(rd.y), 0) : vec3(0, 0, -sign(rd.z));
    alb = rgb8(XHI(h.i).w); m = int(XLO(h.i).w);
  } else if (h.k == 4) {
    vec4 c = YA(h.i);
    vec4 y = YB(h.i);
    n = p.y > y.y - 1e-4 && rd.y < 0.0 ? vec3(0, 1, 0) : p.y < y.x + 1e-4 && rd.y > 0.0 ? vec3(0, -1, 0) : normalize(vec3(p.x - c.x, -c.w * (c.z + c.w * (p.y - y.x)), p.z - c.y));
    gLo = vec3(c.x, y.x, c.y); gHi = vec3(c.z, y.y, 0.0);
    alb = rgb8(YB(h.i).w); m = int(y.z);
  } else if (h.k == 5) {
    vec4 s = SPH(h.i);
    n = (p - s.xyz) / s.w;
    alb = SCO(h.i).rgb; m = int(SCO(h.i).w);
    if (m == 0) {
      /* 葉ごとに向きと色を変える */
      vec3 c = floor((p - s.xyz) * 10.0 + float(h.i) * 3.7);
      vec2 r = vec2(hash12(c.xy + c.z * 5.1), hash12(c.yz + c.x * 7.7 + 3.0));
      n = normalize(n + 1.1 * (vec3(r, fract(r.x * 7.0 + r.y * 3.0)) - 0.5) + vec3(0, 0.25, 0));
      alb *= (0.55 + 0.9 * r.x) * mix(vec3(1.15, 1.0, 0.7), vec3(0.8, 1.0, 1.0), r.y);
      if (dot(n, rd) > 0.0) n = -n;
      return;
    }
  } else if (h.k == 6) {
    vec4 a = RFA(h.i), b = RFB(h.i);
    /* 斜面から離れた点は端の壁 */
    if (p.z > a.w || abs(p.y - b.x - b.y * (p.z - a.z)) > 1e-3 + 1e-5 * h.t) n = vec3(-sign(rd.x), 0, 0);
    else n = normalize(vec3(0, 1, -b.y));
    if (dot(n, rd) > 0.0) n = -n;
    gLo = vec3(RFA(h.i).x, RFB(h.i).x, RFA(h.i).z); gHi = vec3(RFA(h.i).y, 0, RFA(h.i).w);
    alb = rgb8(RFB(h.i).w); m = int(RFB(h.i).z);
  } else if (h.k == 8) { alb = vec3(0.03); return; }
  mat(m, p, rd, n, alb, emi, sp);
}

/* 空から届く光（面を照らす分。見える空より明るくしてある） */
vec3 fillAt(vec3 d) { return mix(FSD(uTod), FUP(uTod), clamp(d.y, 0.0, 1.0)); }

vec3 radiance(vec3 ro, vec3 rd, vec4 xi, float gi) {
  Hit h = Hit(1e20, 0, 0);
  hitW(ro, rd, true, false, h);
  if (h.k == 0) return skyW(rd);
  if (h.k == 7) return WBLE(h.i) * TODK[uTod].y;
  vec3 p = ro + rd * h.t, n, alb, emi;
  float sp;
  surf(h, p, rd, n, alb, emi, sp);
  /* 遠くのかすみ */
  float hz = 1.0 - exp(-h.t / 420.0);
  vec3 q = p + n * (2e-4 + 2e-4 * h.t);
  /* 影を調べないおよその明るさ。光線を足さない回はこれを使い、足す回は差を足して正しい平均にする。模様のボケの雑音を減らす */
  vec4 kd = KDIR(uTod);
  vec3 kj = normalize(kd.xyz + kd.w * (vec3(xi.xy, fract(xi.x * 17.0 + xi.y * 5.0)) - 0.5));
  vec3 lk = KCOL(uTod) * max(dot(n, kj), 0.0), fa = mix(FSD(uTod), FUP(uTod), 0.35 + 0.3 * n.y);
  vec3 ca = alb * (0.8 * fa + 0.85 * lk + vec3(0.2, 0.135, 0.075) * LMP[uTod]);
  if (gi == 0.0) return mix(emi + ca, SKH[uTod], hz);
  vec3 col = emi + ca * (1.0 - gi), d2, w2 = vec3(0);
  float tmax = 1e20;
  int md;
  /* 鏡のような反射・光源・空のどれかへ 1 本。確率で割る */
  float fr = sp > 0.0 ? sp * (0.02 + 0.98 * pow(1.0 - clamp(-dot(rd, n), 0.0, 1.0), 5.0)) : 0.0;
  float ps = sp > 0.0 ? clamp(fr * 2.0, 0.15, 0.8) : 0.0;
  if (xi.z < ps) {
    md = 0;
    d2 = reflect(rd, n);
    if (d2.y < 0.01) d2 = normalize(vec3(d2.x, 0.01, d2.z));
    w2 = vec3(fr / ps);
  } else {
    /* 空・主な光・灯りから、届く光の強さに比例した確率で 1 つ選ぶ。影がなければ、どれを選んでも同じ明るさになる */
    float x = (xi.z - ps) / (1.0 - ps), ik = 1.0 / (1.0 - ps);
    vec3 le = lk;
    float wk = dot(lk, vec3(0.33)), sum = wk, pick = wk;
    d2 = kj;
    md = 1;
    for (int i = 0; i < NLP; i++) {
      vec3 v = LPP(i) - q;
      float r2 = dot(v, v), nl = max(dot(n, v) * inversesqrt(r2), 0.0);
      vec3 e = LPE(i) * LMP[uTod] * nl / (r2 + 0.02);
      float wi = dot(e, vec3(0.33));
      sum += wi;
      if (wi > 0.0 && x * sum >= sum - wi) { x = (x * sum - (sum - wi)) / wi; pick = wi; le = e; d2 = v * inversesqrt(r2); tmax = sqrt(r2) - 0.22; }
      else x = min(x * sum / max(sum - wi, 1e-9), 1.0);
    }
    float wf = max(dot(fa, vec3(0.33)), 0.3 * sum);
    sum += wf;
    if (x * sum >= sum - wf || pick <= 0.0) {
      md = 2;
      tmax = 1e20;
      float a = 6.2831853 * xi.x, z = 2.0 * xi.y - 1.0, r = sqrt(max(1.0 - z * z, 0.0));
      d2 = normalize(n + 0.999 * vec3(r * cos(a), z, r * sin(a)));
      w2 = alb * (sum / wf) * ik;
    } else w2 = alb * le * (sum / pick) * ik;
  }
  w2 *= gi;
  if (w2 != vec3(0)) {
    Hit g = Hit(tmax, 0, 0);
    hitW(q, d2, md == 0, md == 1, g);
    if (g.k == 0) col += w2 * (md == 1 ? vec3(1) : md == 0 ? skyW(d2) : fillAt(d2));
    else if (md != 1) {
      /* 小さくて明るい灯りにたまたま当たった光線は、粒の雑音になるので上限を付ける */
      if (g.k == 7) col += min(w2 * WBLE(g.i) * TODK[uTod].y, vec3(1.6 * gi));
      else {
        vec3 p2 = q + d2 * g.t, n2, a2, e2;
        float s2;
        surf(g, p2, d2, n2, a2, e2, s2);
        /* 2 回目に当たった面は、影を調べずにおよその明るさで照らす */
        vec3 L = (0.35 + 0.15 * n2.y) * (FUP(uTod) + FSD(uTod)) + KCOL(uTod) * max(dot(n2, KDIR(uTod).xyz), 0.0) * 0.4 + vec3(0.12, 0.078, 0.04) * LMP[uTod];
        col += min(w2 * (md == 2 ? min(e2, vec3(1.8)) : e2), vec3(1.6 * gi)) + w2 * a2 * L;
      }
    }
  }
  return mix(col, SKH[uTod], hz);
}
`;
}
