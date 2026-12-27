/**
 * 斜め上からの投影（30° のアイソメトリック）と、面を塗り分けた箱・円柱・面の上の絵の補助。SVG の文字列を返す。
 * ステートマシンの場面の絵（design/pages/state-machine.md の「場面の絵」）・コンセントの電圧の配線図・リレー回路の図で使う。
 * 投影によらない Pt・f1・dd は、抵抗カラーコード・受動素子の組み合わせ（turned.ts を含む）・4 ビット CPU の図でも使う。
 * 格子は X が左下へ、Y が右下へ、Z が上。箱の見える面は上（明るい）・+X の面（中）・+Y の面（暗い）
 */

export type Pt = readonly [number, number];

/** iso() での 1 m の大きさ [px] */
const S = 22;
export const CX = S * Math.cos(Math.PI / 6);
export const CY = S / 2;
export const f1 = (v: number): string => String(Math.round(v * 10) / 10);
export const f3 = (v: number): string => String(Math.round(v * 1000) / 1000);

export type Vec3 = readonly [number, number, number];

/** 点の列を閉じた折れ線の d にする */
export const dd = (ps: readonly Pt[]): string => `M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z`;
/** 点の列を閉じた折れ線の path にする */
export const pa = (cls: string, ps: readonly Pt[]): string => `<path class="${cls}" d="${dd(ps)}"/>`;

/** 原点の位置を決めた投影の補助一式 */
export function iso(ox: number, oy: number) {
  return isoAt(ox, oy, S);
}

/**
 * 1 m を s [px] にした投影の補助一式。見せたい物の大きさが場面ごとに違う（改札は 40 px、洗濯機は 290 px）ため、
 * 向きと面の塗り分けは iso と同じにして大きさだけ変える。
 * dir が −1 なら左右を反対にする（X が右下へ、Y が左下へ）
 */
export function isoAt(ox: number, oy: number, s: number, dir: 1 | -1 = 1) {
  const cx = s * Math.cos(Math.PI / 6),
    cy = s / 2,
    dx = dir * cx,
    dy = dir * cy,
    /* 円柱の左の面と右の面 */
    [left, right] = dir > 0 ? ['fx', 'fy'] : ['fy', 'fx'];
  const pt = (X: number, Y: number, Z = 0): Pt => [ox - (X - Y) * dx, oy + (X + Y) * cy - Z * s];
  /** 向き（m）を画面の上の向き（px）へ */
  const vec = (X: number, Y: number, Z = 0): Pt => [-(X - Y) * dx, (X + Y) * cy - Z * s];
  /** 水平な面 */
  const top = (cls: string, x0: number, y0: number, x1: number, y1: number, z = 0): string =>
    pa(cls, [pt(x0, y0, z), pt(x1, y0, z), pt(x1, y1, z), pt(x0, y1, z)]);
  /** +Y を向く縦の面 */
  const qY = (cls: string, y: number, x0: number, x1: number, z0: number, z1: number): string =>
    pa(cls, [pt(x0, y, z0), pt(x1, y, z0), pt(x1, y, z1), pt(x0, y, z1)]);
  /** +X を向く縦の面 */
  const qX = (cls: string, x: number, y0: number, y1: number, z0: number, z1: number): string =>
    pa(cls, [pt(x, y0, z0), pt(x, y1, z0), pt(x, y1, z1), pt(x, y0, z1)]);
  /** 箱。m は材質（MAT のキー） */
  const box = (m: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): string =>
    qY(`${m} fy`, y1, x0, x1, z0, z1) + qX(`${m} fx`, x1, y0, y1, z0, z1) + top(`${m} ft`, x0, y0, x1, y1, z1);
  /** +X を向く面の上に平らな絵を描く行列（単位は k [m]、v は下へ、u は画面の右へ） */
  const mX = (x: number, y: number, z: number, k = 1): string => {
    const [e, f] = pt(x, y, z);
    return `matrix(${f3(cx * k)} ${f3(dy * k)} 0 ${f3(s * k)} ${f1(e)} ${f1(f)})`;
  };
  /** +X を向く面の上で、(x, y, z) から画面の右へ u、下へ v 進んだ点 */
  const on = (x: number, y: number, z: number, u: number, v: number): Pt => pt(x, y + u * dir, z - v);
  /** +Y を向く面の上に平らな絵を描く行列（u は画面の右へ） */
  const mY = (x: number, y: number, z: number): string => {
    const [e, f] = pt(x, y, z);
    return `matrix(${f3(cx)} ${f3(-dy)} 0 ${s} ${f1(e)} ${f1(f)})`;
  };
  /** 斜めの面にも描ける行列。o は原点、du・dv は u・v の 1 単位ぶんの向き [m] */
  const mW = (o: Vec3, du: Vec3, dv: Vec3): string => {
    const [e, f] = pt(...o),
      a = vec(...du),
      b = vec(...dv);
    return `matrix(${f3(a[0])} ${f3(a[1])} ${f3(b[0])} ${f3(b[1])} ${f1(e)} ${f1(f)})`;
  };
  /** 水平な円の、画面での横と縦の半径 */
  const round = (r: number): Pt => [Math.sqrt(1.5) * r * s, Math.SQRT1_2 * r * s];
  /** 立てた円錐台。r0 は下の半径、r1 は上の半径 */
  const cone = (m: string, x: number, y: number, r0: number, r1: number, z0: number, z1: number): string => {
    const [px, yb] = pt(x, y, z0),
      yt = pt(x, y, z1)[1],
      [w0, h0] = round(r0),
      [w1, h1] = round(r1);
    return (
      `<path class="${m} ${left}" d="M${f1(px - w1)} ${f1(yt)}L${f1(px - w0)} ${f1(yb)}A${f1(w0)} ${f1(h0)} 0 0 0 ${f1(px)} ${f1(yb + h0)}V${f1(yt)}Z"/>` +
      `<path class="${m} ${right}" d="M${f1(px)} ${f1(yt)}V${f1(yb + h0)}A${f1(w0)} ${f1(h0)} 0 0 0 ${f1(px + w0)} ${f1(yb)}L${f1(px + w1)} ${f1(yt)}Z"/>` +
      `<ellipse class="${m} ft" cx="${f1(px)}" cy="${f1(yt)}" rx="${f1(w1)}" ry="${f1(h1)}"/>`
    );
  };
  /** 立てた円柱 */
  const cyl = (m: string, x: number, y: number, r: number, z0: number, z1: number): string => {
    const [px, yb] = pt(x, y, z0),
      yt = pt(x, y, z1)[1],
      [w, h] = round(r);
    return (
      `<path class="${m} ${left}" d="M${f1(px - w)} ${f1(yt)}V${f1(yb)}A${f1(w)} ${f1(h)} 0 0 0 ${f1(px)} ${f1(yb + h)}V${f1(yt)}Z"/>` +
      `<path class="${m} ${right}" d="M${f1(px)} ${f1(yt)}V${f1(yb + h)}A${f1(w)} ${f1(h)} 0 0 0 ${f1(px + w)} ${f1(yb)}V${f1(yt)}Z"/>` +
      `<ellipse class="${m} ft" cx="${f1(px)}" cy="${f1(yt)}" rx="${f1(w)}" ry="${f1(h)}"/>`
    );
  };
  /** 点の列をつないだ、閉じない折れ線の d */
  const path = (ps: readonly Vec3[]): string =>
    `M${ps
      .map((p) =>
        pt(...p)
          .map(f1)
          .join(' '),
      )
      .join('L')}`;
  return { s, dir, cx, cy, pt, vec, dd, pa, top, qY, qX, box, mX, on, mY, mW, cone, cyl, path };
}

/** 投影の補助一式（iso・isoAt の戻り値） */
export type Iso = ReturnType<typeof isoAt>;

export const seg = (cls: string, a: Pt, b: Pt): string =>
  `<line class="${cls}" x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}"/>`;

/**
 * 色の変数と、材質の面の塗りの CSS。mat は材質ごとに「上 +X +Y」の 3 色を明るいテーマと暗いテーマで、
 * one は 1 色の変数を明るい・暗いで持つ。P の中だけに適用される
 */
export function palette(
  P: string,
  mat: Record<string, readonly [string, string]>,
  one: Record<string, readonly [string, string]>,
): string {
  let vl = '',
    vd = '',
    rules = '';
  for (const [m, [l, d]] of Object.entries(mat)) {
    const a = l.split(' '),
      b = d.split(' ');
    ['t', 'x', 'y'].forEach((f, i) => {
      vl += `--${m}-${f}:${a[i]};`;
      vd += `--${m}-${f}:${b[i]};`;
      rules += `${P} .${m}.f${f}{fill:var(--${m}-${f})}`;
    });
  }
  for (const [k, [l, d]] of Object.entries(one)) {
    vl += `--${k}:${l};`;
    vd += `--${k}:${d};`;
  }
  return `${P}{${vl}}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) ${P}{${vd}}}:root[data-theme="dark"] ${P}{${vd}}${rules}`;
}
