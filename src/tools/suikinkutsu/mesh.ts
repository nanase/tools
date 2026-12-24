/** 水面・壁・天井に囲まれた軸対称の空間を、三角形に分けるための点の並び。長さは m */
export type Pt = readonly [r: number, z: number];
/** 壁の線。水面の高さ（z = 0）から天井の中央（r = 0）まで [m] */
export type Wall = readonly Pt[];

export interface Mesh {
  nu: number;
  nv: number;
  r: Float64Array;
  z: Float64Array;
}
/** 折れ線を長さの割合で引く */
class Path {
  private readonly s: number[] = [0];
  readonly len: number;
  constructor(private readonly p: Wall) {
    for (let i = 1; i < p.length; i++)
      this.s.push(this.s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    this.len = this.s[p.length - 1];
  }
  at(t: number): Pt {
    const x = t * this.len;
    let i = 1;
    while (i < this.p.length - 1 && this.s[i] < x) i++;
    const a = this.p[i - 1],
      b = this.p[i],
      k = (x - this.s[i - 1]) / (this.s[i] - this.s[i - 1] || 1);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
}
/** 壁の線を横の壁と天井に分ける点の番号。r と z の和がいちばん大きい点 */
function corner(w: Wall): number {
  const rm = Math.max(...w.map((p) => p[0])),
    zm = Math.max(...w.map((p) => p[1]));
  let k = 1,
    best = -1;
  for (let i = 1; i < w.length - 1; i++) {
    const v = w[i][0] / rm + w[i][1] / zm;
    if (v > best + 1e-9) {
      best = v;
      k = i;
    }
  }
  return k;
}
/** 長さ len を h 以下に分ける点の数 */
const count = (len: number, h: number): number => Math.max(8, Math.ceil(len / h)) + 1;

/** 4 つの辺（水面・壁・天井・中心の軸）から、間の点を補って並べる */
function patch(w: Wall, h: number): Mesh {
  const k = corner(w),
    c = w[k],
    a = new Path(w.slice(0, k + 1)),
    b = new Path(w.slice(k).reverse()),
    r0 = w[0][0],
    nu = count(b.len, h),
    nv = count(a.len, h),
    r = new Float64Array(nu * nv),
    z = new Float64Array(nu * nv);
  for (let j = 0; j < nv; j++) {
    const v = j / (nv - 1),
      s = a.at(v);
    for (let i = 0; i < nu; i++) {
      const u = i / (nu - 1),
        t = b.at(u);
      r[j * nu + i] = (1 - v) * u * r0 + v * t[0] + u * s[0] - u * ((1 - v) * r0 + v * c[0]);
      z[j * nu + i] = v * t[1] + u * s[1] - u * v * c[1];
    }
  }
  return { nu, nv, r, z };
}
/** 水平な段ごとに等分した点を並べる。くびれた形でもつぶれない */
function layers(w: Wall, h: number): Mesh {
  const k = w.length - 2,
    a = new Path(w.slice(0, k + 1)),
    rise = w[k + 1][1] - w[k][1],
    nu = count(Math.max(...w.map((p) => p[0])), h),
    nv = count(a.len, h),
    r = new Float64Array(nu * nv),
    z = new Float64Array(nu * nv);
  for (let j = 0; j < nv; j++) {
    const v = j / (nv - 1),
      s = a.at(v);
    for (let i = 0; i < nu; i++) {
      const u = i / (nu - 1);
      r[j * nu + i] = u * s[0];
      z[j * nu + i] = s[1] + rise * (1 - u) * v ** 4;
    }
  }
  return { nu, nv, r, z };
}
/** つぶれたか裏返った三角形、または軸の反対側へ出た点があるか */
function broken({ nu, nv, r, z }: Mesh, h: number): boolean {
  const area = (x: number, y: number, k: number): number =>
      (r[y] - r[x]) * (z[k] - z[x]) - (r[k] - r[x]) * (z[y] - z[x]),
    lim = 0.06 * h * h;
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const p = j * nu + i,
        q = p + 1,
        s = p + nu,
        t = s + 1;
      if (Math.min(area(p, q, s), area(q, t, s), area(p, q, t), area(p, t, s)) < lim) return true;
    }
  return r.some((x) => x < 0);
}
export function mesh(w: Wall, h: number): Mesh {
  const m = patch(w, h);
  return broken(m, h) ? layers(w, h) : m;
}
