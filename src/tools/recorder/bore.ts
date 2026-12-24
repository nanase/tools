/**
 * リコーダーの管の計算（平面波の伝達行列。DOM に依存しない）。長さは mm、周波数は Hz。
 * x は息の通り道の出口（窓の上端）から足部管の先へ向けて測る
 */

export const RHO = 1.18;
export const C0 = 347.2;
/** 孔: 位置・半径 [mm]。0 は裏の親指の孔、6 と 7 は二つ穴 */
export interface Hole {
  x: number;
  b: number;
}
export interface Body {
  L: number;
  holes: Hole[];
  /** 窓の付加質量に当たる長さ [mm] */
  win: number;
}
/** 内径の折れ線 [位置, 直径 mm]。両端の太さはヤマハの YRS-23 の計測値、途中の細り方は古い楽器の計測図を参考に決めた（Theory.astro の出典） */
export const BORE: [number, number][] = [
  [0, 14],
  [45, 13.4],
  [68, 13.1],
  [82, 12.5],
  [100, 12.1],
  [125, 11.75],
  [150, 11.4],
  [172, 11],
  [192, 10.5],
  [208, 10],
  [222, 9.4],
  [236, 8.9],
  [250, 8.7],
  [283, 8.7],
];
/** 折れ線 t の x での値 */
export function lin(t: [number, number][], x: number): number {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++)
    if (x <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (x - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
}
/** 孔のある所の壁の厚さ [mm] */
export const WALL = [3.9, 3.8, 3.6, 3.5, 3.5, 3.7, 3.9, 5.2];

/** 孔の開き具合 0（ふさぐ）〜1（開く）を 8 つ */
export type Open = readonly number[];

const N = 72;
/** 窓から見た全体のインピーダンス（窓の空気と管の和を ρc/S0 で割った値）の実部と虚部を out に入れる */
export function totalZ(b: Body, open: Open, f: number, out: Float64Array): void {
  const w = 2 * Math.PI * f,
    k = w / C0;
  /* 開口端 */
  const aE = lin(BORE, b.L) / 2000,
    Se = Math.PI * aE * aE,
    zE = (RHO * C0) / Se,
    ka = k * aE;
  let zr = zE * 0.25 * ka * ka,
    zi = zE * 0.6133 * ka;
  /* p/U を、開口端から窓へ運ぶ */
  const order = orderOf(b),
    dx = b.L / N;
  let hi = order.length - 1,
    x = b.L;
  while (x > 1e-9) {
    const nextH = hi >= 0 ? b.holes[order[hi]].x : -1;
    let to = Math.max(0, x - dx);
    let hole = -1;
    if (nextH >= to) {
      to = nextH;
      hole = order[hi--];
    }
    const L = (x - to) / 1000;
    if (L > 0) {
      const a = lin(BORE, (x + to) / 2) / 2000,
        z0 = (RHO * C0) / (Math.PI * a * a),
        al = (3.4e-5 * Math.sqrt(f)) / a,
        kr = k + al,
        c = Math.cos(kr * L),
        s = Math.sin(kr * L),
        /* 損失が小さいとして開いた cosh・sinh */
        ea = al * L,
        chr = c,
        chi = s * ea,
        shr = c * ea,
        shi = s;
      /* (Z ch + z0 sh) / (Z sh/z0 + ch) */
      const nr = zr * chr - zi * chi + z0 * shr,
        ni = zr * chi + zi * chr + z0 * shi,
        dr = (zr * shr - zi * shi) / z0 + chr,
        di = (zr * shi + zi * shr) / z0 + chi,
        m = dr * dr + di * di;
      zr = (nr * dr + ni * di) / m;
      zi = (ni * dr - nr * di) / m;
    }
    if (hole >= 0) {
      const h = b.holes[hole],
        o = open[hole],
        t = WALL[hole] / 1000,
        bb = h.b / 1000,
        Sh = Math.PI * bb * bb,
        dl = h.b / (lin(BORE, h.x) / 2);
      let yr = 0,
        yi = 0;
      if (o <= 0.001) {
        /* ふさいだ孔: 小さな空洞 */
        yi = (w * Sh * t * 0.75) / (RHO * C0 * C0);
      } else {
        const be = bb * Math.sqrt(o),
          So = Math.PI * be * be,
          inner = bb * (0.822 - 0.095 * dl - 1.566 * dl ** 2 + 2.138 * dl ** 3 - 1.64 * dl ** 4 + 0.502 * dl ** 5),
          mass = (RHO * (t + inner)) / Sh + (RHO * 0.75 * be) / So + (o < 0.95 ? (RHO * 0.6 * be) / So : 0),
          r =
            ((RHO * w * w) / (4 * Math.PI * C0)) * 0.8 +
            ((RHO * C0) / So) *
              (hole === 0 && o < 0.95 ? 0.007 : 0.0012) *
              Math.sqrt(f / 500) *
              (1.5 + (2.2 * t) / be / 2),
          xi = w * mass,
          m = r * r + xi * xi;
        yr = r / m;
        yi = -xi / m;
      }
      /* 並列 */
      const ar = 1 + zr * yr - zi * yi,
        ai = zr * yi + zi * yr,
        m = ar * ar + ai * ai,
        r2 = (zr * ar + zi * ai) / m;
      zi = (zi * ar - zr * ai) / m;
      zr = r2;
    }
    x = to;
  }
  const S0 = (Math.PI * lin(BORE, 0) ** 2) / 4e6,
    zc = (RHO * C0) / S0;
  /* 窓: 質量と放射 */
  out[0] = (zr + (RHO * w * w) / (4 * Math.PI * C0)) / zc + 0.003;
  out[1] = zi / zc + (w * b.win) / 1000 / C0;
}
const memo = new WeakMap<Body, number[]>();
/** 孔の番号を、窓に近い順に並べたもの */
function orderOf(b: Body): number[] {
  let o = memo.get(b);
  if (!o) {
    o = b.holes.map((_, i) => i).sort((p, q) => b.holes[p].x - b.holes[q].x);
    memo.set(b, o);
  }
  return o;
}

export interface Mode {
  f: number;
  q: number;
  /** 山の高さ（Y の実部） */
  y: number;
}
const Z = new Float64Array(2);
/** 窓から見た共鳴（Im Z が負から正へ変わる所） */
export function modes(b: Body, o: Open, max = 9000, count = 8, step = 40): Mode[] {
  const out: Mode[] = [];
  totalZ(b, o, 300, Z);
  let z0 = Z[1];
  for (let f = 300 + step; f <= max && out.length < count; f += step) {
    totalZ(b, o, f, Z);
    const z1 = Z[1];
    if (z0 < 0 && z1 >= 0 && z1 - z0 < 40) {
      let a = f - step,
        c = f,
        za = z0,
        zc = z1,
        m = f;
      for (let i = 0; i < 14; i++) {
        m = i % 3 === 2 ? (a + c) / 2 : a - (za * (c - a)) / (zc - za);
        totalZ(b, o, m, Z);
        if (Math.abs(Z[1]) < 1e-6) break;
        if (Z[1] < 0) {
          a = m;
          za = Z[1];
        } else {
          c = m;
          zc = Z[1];
        }
      }
      totalZ(b, o, m, Z);
      const r = Z[0],
        y = r / (r * r + Z[1] * Z[1]);
      totalZ(b, o, m * 1.0005, Z);
      const u = Z[1];
      totalZ(b, o, m * 0.9995, Z);
      const sl = (u - Z[1]) / 0.001;
      if (sl > 0) out.push({ f: m, q: Math.max(1, sl / (2 * r)), y });
    }
    z0 = z1;
  }
  return out;
}
/** 音の番号 → 平均律の高さ [Hz]。日本のリコーダーに多い A = 442 Hz を基準にする */
export const hz = (m: number, a4 = 442) => a4 * 2 ** ((m - 69) / 12);

/** 周波数 f で鳴っているときの、管の中の圧力の振れ方（窓から開口端まで n 点、最大を 1 とする。符号つき） */
export function field(b: Body, open: Open, f: number, n = 200): Float32Array {
  /* 差分で解く: 孔と断面の変化を含む (p, U) を、開口端から窓へ運ぶ */
  const w = 2 * Math.PI * f,
    k = w / C0,
    out = new Float32Array(n),
    re = new Float64Array(n),
    im = new Float64Array(n),
    aE = lin(BORE, b.L) / 2000,
    zE = (RHO * C0) / (Math.PI * aE * aE);
  let pr = zE * 0.25 * (k * aE) ** 2,
    pi = zE * 0.6133 * k * aE,
    ur = 1,
    ui = 0;
  const done = new Set<number>();
  let x = b.L;
  for (let i = n - 1; i >= 0; i--) {
    const to = (b.L * i) / (n - 1);
    for (let s = 0; s < 4; s++) {
      const L = Math.max(0, x - (to + ((x - to) * (3 - s)) / (4 - s))) / 1000 || 0,
        a = lin(BORE, x) / 2000,
        z0 = (RHO * C0) / (Math.PI * a * a),
        c = Math.cos(k * L),
        sn = Math.sin(k * L),
        npr = pr * c - z0 * ui * sn,
        npi = pi * c + z0 * ur * sn,
        nur = ur * c - (pi * sn) / z0,
        nui = ui * c + (pr * sn) / z0;
      pr = npr;
      pi = npi;
      ur = nur;
      ui = nui;
      x -= L * 1000;
      b.holes.forEach((h, j) => {
        if (done.has(j) || h.x < x) return;
        done.add(j);
        const o = open[j];
        if (o < 0.001) return;
        const bb = h.b / 1000,
          be = bb * Math.sqrt(o),
          m =
            (w * RHO * (WALL[j] / 1000 + 0.7 * bb)) / (Math.PI * bb * bb) +
            (w * RHO * (o < 0.95 ? 1.35 : 0.75)) / (Math.PI * be),
          r = m * (j === 0 && o < 0.95 ? 0.8 : 0.03),
          d = r * r + m * m;
        ur += (pr * r + pi * m) / d;
        ui += (pi * r - pr * m) / d;
      });
    }
    re[i] = pr;
    im[i] = pi;
  }
  let bi = 0,
    bm = 0;
  for (let i = 0; i < n; i++) {
    const m = Math.hypot(re[i], im[i]);
    if (m > bm) {
      bm = m;
      bi = i;
    }
  }
  const cr = re[bi] / bm,
    ci = im[bi] / bm;
  for (let i = 0; i < n; i++) out[i] = (re[i] * cr + im[i] * ci) / bm;
  return out;
}
