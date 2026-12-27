/**
 * レンズの断面図の光（DOM に依存しない）。子午面の光線を 1 本ずつ追跡し、光の画像（lib/optics/light-buffer.ts）に足し込む。
 * 光線ごとに瞳の位置と波長を選ぶので、レンズの面ごとに色が分かれ、ピントに近い所ほど明るくなる。
 * ガラスの面で跳ね返る光も追う。1 本の光線につき跳ね返る面を 1 つだけ選び、
 * 選ばれる確率の分だけ強くして、平均を実際の強さに合わせる
 */

import { mulberry32 } from '@lib/num/rng';
import { LD, nAt } from '@lib/optics/glass';
import type { Clip, LightBuffer } from '@lib/optics/light-buffer';
import { weight } from '@lib/optics/spectral-color';
import { objRay, type State } from './optics';

/* ---------- レンズの断面の形 ---------- */
export interface Profile {
  /** 面 i の、光軸からの高さ y での位置 z */
  z(i: number, y: number): number;
  /** 面 i の縁の高さ（ガラスの半径。絞りは羽根の外の端） */
  edge: readonly number[];
}

const sag = (c: number, y: number): number => {
  const cy = Math.min(Math.abs(c * y), 0.999);
  return c === 0 ? 0 : (c * y * y) / (1 + Math.sqrt(1 - cy * cy));
};

/**
 * 断面の形。1 枚のレンズの縁は、2 面の大きいほうの径にそろえる。凹面の有効径の外と、絞りをまたいで張り出す縁は、
 * 実物と同じように光軸に垂直な平面にする
 */
export function profile(st: State): Profile {
  const { s, si } = st.sys,
    edge = s.map((x) => x.sd);
  for (let i = 0; i + 1 < s.length; i++) {
    if (s[i].stop || s[i].m.nd === 1) continue;
    const e = Math.max(s[i].sd, s[i + 1].stop ? 0 : s[i + 1].sd);
    edge[i] = Math.max(edge[i], e);
    edge[i + 1] = Math.max(edge[i + 1], e);
  }
  edge[si] = Math.max(s[si].sd * 1.3, edge[si - 1] ?? 0, edge[si + 1] ?? 0);
  const m = 0.012 * st.sys.f,
    lo = s.map(() => Number.NEGATIVE_INFINITY),
    hi = s.map(() => Number.POSITIVE_INFINITY);
  /* ガラスの側へくぼんだ面: 有効径の外は平面 */
  const flat = s.map((x, i) => !x.stop && ((x.c > 0 && x.m.nd === 1) || (x.c < 0 && (i === 0 || s[i - 1].m.nd === 1))));
  /* 平面にすると光の通る所まで削れるとき（絞りが凹面の中に入るとき）は、球面のままにする */
  const clear = (i: number, lim: number): boolean => Math.abs(sag(s[i].c, s[si].sd * 1.05)) < Math.abs(lim - s[i].z);
  if (si > 0 && s[si - 1].c > 0 && s[si].z - m > s[si - 1].z && clear(si - 1, s[si].z - m)) hi[si - 1] = s[si].z - m;
  if (si + 1 < s.length && s[si + 1].c < 0 && s[si].z + m < s[si + 1].z && clear(si + 1, s[si].z + m))
    lo[si + 1] = s[si].z + m;
  return {
    edge,
    z: (i, y) => {
      const h = flat[i] ? Math.min(Math.abs(y), s[i].sd) : y;
      return Math.min(hi[i], Math.max(lo[i], s[i].z + sag(s[i].c, h)));
    },
  };
}

/* ---------- 図に描く光 ---------- */
/** 光束 1 つ。物点の u（objRay の u）と、主光線が入射瞳の面を通る高さ */
export interface Beam {
  u: number;
  yc: number;
  /** 収差なしの薄いレンズのときの像の高さ */
  h: number;
  /** d 線だけのときの色（線形 sRGB） */
  rgb: readonly number[];
}
/** センサの付近の拡大図。横は像面から ±Lz、縦は yc から ±Ly [mm] */
export interface InsetView {
  /** 位置と大きさ（図の単位） */
  x: number;
  y: number;
  w: number;
  h: number;
  yc: number;
  Lz: number;
  Ly: number;
  /** 左端での光束の高さ（図の単位）を、レンズを通り抜ける光線の割合で割った値 */
  amp: number;
}
export interface SecLight {
  /** 図の大きさ（viewBox の単位）と、レンズの図の下端 */
  w: number;
  h: number;
  top: number;
  /** レンズの図の座標: x = ox + z·k、y = oy − y·k */
  ox: number;
  oy: number;
  k: number;
  st: State;
  /** 収差なしの薄いレンズ（像距離・物体距離（0 は無限遠）・半径）。null はレンズデータのとおり */
  ideal: { si: number; so: number; a: number } | null;
  /** 可視光の連続スペクトル（false は d 線だけ） */
  spec: boolean;
  /** ガラスの面での反射を描く */
  refl: boolean;
  /** センサの半分の高さ */
  hs: number;
  beams: readonly Beam[];
  insets: readonly InsetView[];
}

/** 入ってくる光束の明るさ（線形の値。1 − e^(−x) で丸める前）。光束が 1 つなら重ならないので明るくする */
const LEVEL = 0.4,
  LEVEL_ONE = 0.6;
const LEVEL_IN = 0.8;
/** 白色光の波長 [nm] */
const L0 = 400,
  NL = 301;
/** 跳ね返った光を追う面の数の上限 */
const MAXD = 40;
/** 2 次元の低食い違い列（R2 列）の歩み。瞳の位置と波長を、少ない本数でもむらなく選ぶ */
const G1 = 0.7548776662466927,
  G2 = 0.5698402909980532;

/** フレネルの式の反射率（偏光していない光） */
function fresnel(n1: number, n2: number, ci: number, ct: number): number {
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct),
    rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct);
  return (rs * rs + rp * rp) / 2;
}

export class SectionTracer {
  /** 足し込んだ光線の数（光束ごと） */
  count = 0;
  private readonly rand = mulberry32(1);
  private readonly pf: Profile;
  /** 波長ごと・面ごとの、面の後ろの屈折率 */
  private readonly n: Float64Array[] = [];
  /** 今の光線 */
  private y = 0;
  private z = 0;
  private dy = 0;
  private dz = 1;
  /** 面との交点での反射率・反射と屈折の後の向き（全反射なら R = 1） */
  private R = 0;
  private ry = 0;
  private rz = 0;
  private ty = 0;
  private tz = 0;
  /** 描く先 */
  private buf!: LightBuffer;
  private px = 1;
  private hw = 1;
  private clip: Clip = [0, 0, 0, 0];
  private col: readonly number[] = [0, 0, 0];

  constructor(readonly L: SecLight) {
    this.pf = profile(L.st);
    const s = L.st.sys.s,
      at = (l: number) => Float64Array.from(s, (x) => nAt(x.m, l));
    if (!L.spec) this.n.push(at(LD));
    else for (let i = 0; i < NL; i++) this.n.push(at((L0 + i) / 1000));
  }

  /** 光束ごとに N 本の光線を足し込む。px は図の 1 単位が何画素か */
  pass(buf: LightBuffer, N: number, px: number, hw: number): void {
    const { L } = this;
    this.buf = buf;
    this.px = px;
    this.hw = hw;
    this.clip = [0, 0, buf.W, Math.min(buf.H, Math.round(L.top * px))];
    for (let i = 0; i < N; i++) {
      const q = this.count + i + 1,
        p = 2 * ((0.5 + G1 * q) % 1) - 1,
        w = Math.floor(((0.5 + G2 * q) % 1) * NL),
        c = this.rand();
      for (let b = 0; b < L.beams.length; b++) {
        this.col = L.spec ? weight(L0 + w, true) : L.beams[b].rgb;
        if (L.ideal) this.thin(b, p);
        else this.real(b, p, L.spec ? w : 0, c);
      }
    }
    this.count += N;
  }

  /** 明るさの倍率（足し込んだ本数で割る） */
  get scale(): number {
    return 1 / Math.max(1, this.count);
  }

  /** 今の位置から (z1, y1) まで描いて進む */
  private go(y1: number, z1: number, I: number): void {
    const { ox, oy, k } = this.L,
      p = this.px;
    this.buf.line(
      (ox + this.z * k) * p,
      (oy - this.y * k) * p,
      (ox + z1 * k) * p,
      (oy - y1 * k) * p,
      this.col,
      I,
      this.hw,
      this.clip,
    );
    this.y = y1;
    this.z = z1;
  }
  /** 位置 z まで進む */
  private goZ(z1: number, I: number): void {
    this.go(this.y + ((z1 - this.z) * this.dy) / this.dz, z1, I);
  }
  private get level(): number {
    return this.L.beams.length > 1 ? LEVEL : LEVEL_ONE;
  }
  /** 図の端の z */
  private get zL(): number {
    return -this.L.ox / this.L.k - 1;
  }
  private get zR(): number {
    return (this.L.w - this.L.ox) / this.L.k + 1;
  }

  /** センサまで進む。センサの外を通る光は図の端まで */
  private toSensor(I: number): void {
    const y = this.y + ((this.L.st.zs - this.z) * this.dy) / this.dz;
    if (Math.abs(y) <= this.L.hs) this.go(y, this.L.st.zs, I);
    else this.goZ(this.zR, I);
  }

  /** 拡大図に、センサの面で高さ y・傾き s の直線を描く */
  private inset(b: number, y: number, s: number, I: number): void {
    const v = this.L.insets[b];
    if (!v) return;
    const p = this.px,
      Y = (q: number) => (v.y + v.h / 2 - ((q - v.yc) / v.Ly) * (v.h / 2)) * p,
      x0 = v.x * p,
      x1 = (v.x + v.w) * p,
      y0 = Y(y - s * v.Lz),
      y1 = Y(y + s * v.Lz);
    /* 縦と横の倍率が違うので、明るさは横の長さあたりでそろえる */
    const c = (x1 - x0) / Math.hypot(x1 - x0, y1 - y0);
    this.buf.line(x0, y0, x1, y1, this.col, LEVEL_IN * v.amp * p * c * I, this.hw, [
      Math.round(x0),
      Math.round(v.y * p),
      Math.round(x1),
      Math.round((v.y + v.h) * p),
    ]);
  }

  /** 収差なしの薄いレンズを通る光線（p は瞳の位置 −1〜1） */
  private thin(b: number, p: number): void {
    const { L } = this,
      { si, so, a } = L.ideal as NonNullable<SecLight['ideal']>,
      h = L.beams[b].h,
      zl = L.st.zs - si,
      yl = p * a,
      sl = so > 0 ? (yl + (h * so) / si) / so : h / si,
      z0 = so > 0 ? Math.max(this.zL, zl - so) : this.zL,
      I = (this.level * 2 * a * L.k * this.px) / Math.hypot(1, sl);
    this.y = yl - sl * (zl - z0);
    this.z = z0;
    this.go(yl, zl, I);
    this.go(h, L.st.zs, I);
    this.inset(b, h, (h - yl) / si, 1);
  }

  /** レンズデータのとおりの光線（p は瞳の位置 −1〜1、w は波長の番号、c は跳ね返る面を選ぶ 0〜1 の数） */
  private real(b: number, p: number, w: number, c: number): void {
    const { L } = this,
      { st } = L,
      s = st.sys.s,
      n = s.length,
      ns = this.n[w],
      r = objRay(st, L.beams[b].u, 0, p * st.rep, L.beams[b].yc),
      z0 = Math.max(r.z, this.zL);
    this.y = r.y + ((z0 - r.z) * r.dy) / r.dz;
    this.z = z0;
    this.dy = r.dy;
    this.dz = r.dz;
    const I0 = this.level * 2 * st.rep * L.k * this.px * r.dz;
    /* 面ごとの跳ね返った光（位置・向き・強さ）を記録し、最後に強さに比べた確率で 1 つ選んで追う */
    const cd = this.cand;
    let T = 1,
      nc = 0,
      sum = 0;
    for (let i = 0; i < n; i++) {
      const n1 = i > 0 ? ns[i - 1] : 1;
      const h = this.meet(i, n1, ns[i]);
      if (h === MISS) {
        /* 最初の面に当たらない光は、レンズに入らないので描かない */
        if (i > 0) this.stopAt(i, I0 * T);
        return;
      }
      if (h === STOP) continue;
      const y = this.hy,
        z = this.hz;
      this.go(y, z, I0 * T);
      if (this.R >= 1) {
        if (L.refl) {
          this.dy = this.ry;
          this.dz = this.rz;
          this.ghost(i, ns, I0 * T);
        }
        return;
      }
      if (L.refl) {
        const q = T * this.R;
        cd.set([y, z, this.ry, this.rz, i, q], 6 * nc++);
        sum += q;
        T *= 1 - this.R;
      }
      this.dy = this.ty;
      this.dz = this.tz;
    }
    const sy = this.dy / this.dz,
      ys = this.y + (st.zs - this.z) * sy;
    this.toSensor(I0 * T);
    this.inset(b, ys, sy, T);
    if (sum > 0) {
      let j = 0,
        q = c * sum;
      while (j < nc - 1 && q >= cd[6 * j + 5]) q -= cd[6 * j++ + 5];
      [this.y, this.z, this.dy, this.dz] = cd.subarray(6 * j, 6 * j + 4);
      this.ghost(cd[6 * j + 4], ns, I0 * sum);
    }
  }
  /** 跳ね返った光の記録（面ごとに 6 つの数） */
  private readonly cand = new Float64Array(6 * 32);

  /** 跳ね返った光を、レンズの外へ出るか縁で止まるまで追う。g は今いる間隔（面 g − 1 と面 g の間）の番号 */
  private ghost(g: number, ns: Float64Array, I: number): void {
    const n = ns.length;
    for (let d = 0; d < MAXD; d++) {
      const fwd = this.dz > 0,
        i = fwd ? g : g - 1;
      if (i < 0) {
        this.goZ(this.zL, I);
        return;
      }
      if (i >= n) {
        this.toSensor(I);
        return;
      }
      const front = i > 0 ? ns[i - 1] : 1,
        h = this.meet(i, fwd ? front : ns[i], fwd ? ns[i] : front);
      if (h === MISS) {
        this.stopAt(i, I);
        return;
      }
      if (h === HIT) {
        this.go(this.hy, this.hz, I);
        if (this.rand() < this.R) {
          this.dy = this.ry;
          this.dz = this.rz;
          /* 面をかすめて同じ側へ進む向きの反射は追わない */
          if (this.dz > 0 === fwd) return;
          continue;
        }
        this.dy = this.ty;
        this.dz = this.tz;
        if (this.dz > 0 !== fwd) return;
      }
      g = fwd ? i + 1 : i;
    }
  }

  private hy = 0;
  private hz = 0;
  /**
   * 今の光線と面 i の交点（hy・hz）を求め、反射率と反射・屈折の後の向きを決める。絞りは高さだけを調べ、
   * 開きの中なら STOP を返して位置を進めない。有効径の外や羽根に当たるなら MISS
   */
  private meet(i: number, n1: number, n2: number): number {
    const x = this.L.st.sys.s[i],
      { y, z, dy, dz } = this;
    if (Math.abs(dz) < 1e-6) return MISS;
    const t0 = (x.z - z) / dz,
      y0 = y + t0 * dy;
    if (x.stop) return Math.abs(y0) <= this.L.st.rs * (1 + 1e-9) ? STOP : MISS;
    const c = x.c,
      B = c * y0 * dy - dz,
      C = c * y0 * y0,
      disc = B * B - c * C;
    if (disc < 0) return MISS;
    const den = B + (B >= 0 ? 1 : -1) * Math.sqrt(disc),
      t = t0 - C / den,
      hy = y + t * dy;
    if (!(t > -1e-9) || Math.abs(hy) > x.sd) return MISS;
    this.hy = hy;
    this.hz = z + t * dz;
    /* 法線（光線の進む側へ向ける） */
    let ny = -c * hy,
      nz = 1 - c * (this.hz - x.z);
    const l = Math.hypot(ny, nz) * (ny * dy + nz * dz < 0 ? -1 : 1);
    ny /= l;
    nz /= l;
    const ci = ny * dy + nz * dz,
      eta = n1 / n2,
      k = 1 - eta * eta * (1 - ci * ci);
    this.ry = dy - 2 * ci * ny;
    this.rz = dz - 2 * ci * nz;
    if (k < 0) {
      this.R = 1;
      return HIT;
    }
    const ct = Math.sqrt(k),
      a = ct - eta * ci;
    this.R = fresnel(n1, n2, ci, ct);
    this.ty = eta * dy + a * ny;
    this.tz = eta * dz + a * nz;
    return HIT;
  }

  /** 面 i を通れない光線を、レンズの縁・鏡筒・絞りの羽根に当たる所まで描く */
  private stopAt(i: number, I: number): void {
    const { pf, dy, dz } = this,
      { edge } = pf,
      j = dz > 0 ? i - 1 : i + 1,
      H = Math.max(edge[i], edge[j] ?? 0),
      sg = dz > 0 ? 1 : -1,
      y0 = this.y,
      z0 = this.z,
      out = (t: number): boolean => {
        const y = y0 + t * dy;
        return Math.abs(y) >= H || (z0 + t * dz - pf.z(i, y)) * sg >= 0;
      };
    const dt = H * 0.03;
    let t = 0;
    for (let q = 0; q < 200 && !out(t + dt); q++) t += dt;
    let a = t,
      b = t + dt;
    for (let q = 0; q < 12; q++) {
      const m = (a + b) / 2;
      if (out(m)) b = m;
      else a = m;
    }
    this.go(y0 + b * dy, z0 + b * dz, I);
  }
}
const MISS = 0,
  STOP = 1,
  HIT = 2;
