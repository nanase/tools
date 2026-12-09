/**
 * 木星と土星の衛星のデータを作る scripts/jupiter-moons.ts・saturn-moons.ts の共通の処理。
 * JPL Horizons の状態ベクトル、ウィキペディアの一覧、軌道の当てはめ、表の書き出しと途中の表示
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cached, fetchText } from './cache';

const HZ = 'https://ssd.jpl.nasa.gov/api/horizons.api?';

const query = (p: Record<string, string>) =>
  HZ +
  new URLSearchParams({
    format: 'text',
    MAKE_EPHEM: 'YES',
    OBJ_DATA: 'NO',
    ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, `'${v}'`])),
  });

/** j0 から step 日おきの n 個のユリウス日 */
export const seq = (j0: number, step: number, n: number) => Array.from({ length: n }, (_, k) => j0 + step * k);

export interface StatesOpts {
  /** 置き場のファイル */
  file: string;
  /** 衛星の番号 */
  id: string;
  /** 中心（500@599 は木星、500@699 は土星） */
  center: string;
  jds: number[];
  /** 暦の範囲が短い衛星は、範囲の中だけ取る（false なら例外） */
  clip?: boolean;
}

/** 衛星の状態の列（JD, x, y, z, vx, vy, vz）。ICRF、km と km/日 */
export async function states({ file, id, center, jds, clip }: StatesOpts): Promise<number[][]> {
  const s = await cached(file, async () => {
    const rows: number[][] = [];
    let list = jds;
    for (let a = 0; a < list.length; a += 50) {
      const r = await fetch(
        query({
          COMMAND: id,
          EPHEM_TYPE: 'VECTORS',
          CENTER: center,
          TLIST: list
            .slice(a, a + 50)
            .map((j) => j.toFixed(1))
            .join(' '),
          TLIST_TYPE: 'JD',
          REF_SYSTEM: 'ICRF',
          REF_PLANE: 'FRAME',
          OUT_UNITS: 'KM-D',
          VEC_TABLE: '2',
          VEC_CORR: 'NONE',
          CSV_FORMAT: 'YES',
        }),
      );
      const t = await r.text();
      const lim = clip ? /No ephemeris for target .* (after|prior to) A\.D\. (\d+)-([A-Z]{3})-(\d+)/.exec(t) : null;
      if (lim) {
        const edge = Date.parse(`${lim[3]} ${lim[4]} ${lim[2]} UTC`) / 86400000 + 2440587.5;
        list = list.filter((j) => (lim[1] === 'after' ? j < edge : j > edge));
        rows.length = 0;
        a = -50;
        console.log(`${id}: 暦は ${lim[2]}-${lim[3]}-${lim[4]} ${lim[1] === 'after' ? 'まで' : 'から'}`);
        continue;
      }
      if (!t.includes('$$SOE')) throw new Error(`${id}: ${t.slice(-300)}`);
      for (const l of t.split('$$SOE')[1].split('$$EOE')[0].trim().split('\n')) {
        const f = l.split(',').map((x) => x.trim());
        rows.push([Number(f[0]), ...f.slice(2, 8).map(Number)]);
      }
    }
    return JSON.stringify(rows);
  });
  return JSON.parse(s);
}

/** Horizons の天体の一覧から、ids に当たる行（self は惑星そのもの）を番号と仮符号にする */
export async function moonList(
  dir: string,
  ids: RegExp,
  self: string,
  designation: (line: string) => string,
): Promise<{ id: string; des: string }[]> {
  const mb = await cached(join(dir, 'mb.txt'), () => fetchText(`${HZ}format=text&COMMAND=%27MB%27`));
  return mb
    .split('\n')
    .filter((l) => ids.test(l) && l.trim().split(/\s+/)[0] !== self)
    .map((l) => ({ id: l.trim().split(/\s+/)[0], des: designation(l) }));
}

/** ウィキペディアの記事の本文 */
export const wikiPage = (dir: string, url: string): Promise<string> =>
  cached(join(dir, 'wiki.txt'), () => fetchText(url, { headers: { 'User-Agent': 'nanase-tools' } }));

/** ウィキペディアの一覧の行を、仮符号（なければ木星・土星の番号）で引く */
export const wikiRow = <R>(
  byDes: Map<string, R>,
  byNum: Map<number, R>,
  des: string | undefined,
  num: number,
): R | undefined => (des && byDes.get(des)) || (num ? byNum.get(num) : undefined);

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 };
export const roman = (s: string) => {
  let v = 0;
  for (let i = 0; i < s.length; i++) {
    const a = ROMAN[s[i]],
      b = ROMAN[s[i + 1]] ?? 0;
    v += a < b ? -a : a;
  }
  return v;
};

/** 黄道傾斜角 */
const E = (23.4393 * Math.PI) / 180;

/** 状態の列の、軌道長半径と黄道に対する傾き [°] の平均。gm は惑星の重力定数 [km³/日²] */
export function meanOrbit(st: number[][], gm: number): { a: number; i: number } {
  let sa = 0,
    si = 0;
  for (const [, x, y, z, vx, vy, vz] of st) {
    const r = Math.hypot(x, y, z);
    sa += 1 / (2 / r - (vx * vx + vy * vy + vz * vz) / gm);
    const hx = y * vz - z * vy,
      hy = z * vx - x * vz,
      hz = x * vy - y * vx;
    /* 黄道の北極に対する傾き */
    const c = (-Math.sin(E) * hy + Math.cos(E) * hz) / Math.hypot(hx, hy, hz);
    si += (Math.acos(c) * 180) / Math.PI;
  }
  return { a: sa / st.length, i: si / st.length };
}

const dot3 = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * 惑星の赤道の面の円軌道（半径と平均運動）を当てはめる。pole は北極の赤経と赤緯 [°]。
 * 時刻 t は J2000 からの日数、経度は赤道の面と ICRF の赤道の交点から [rad]
 */
export function circleFit(st: number[][], pole: readonly number[]) {
  const [ra, dec] = pole.map((v) => (v * Math.PI) / 180);
  const z = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const q = [-Math.sin(ra), Math.cos(ra), 0];
  const e = [z[1] * q[2] - z[2] * q[1], z[2] * q[0] - z[0] * q[2], z[0] * q[1] - z[1] * q[0]];
  const th = st.map((s) => Math.atan2(dot3(s.slice(1, 4), e), dot3(s.slice(1, 4), q)));
  const ds = st.map((s) => s[0] - 2451545);
  const a = st.reduce((v, s) => v + Math.hypot(s[1], s[2], s[3]), 0) / st.length;
  const n0 =
    st.reduce((v, s) => {
      const [, x, y, zz, vx, vy, vz] = s;
      return v + Math.hypot(y * vz - zz * vy, zz * vx - x * vz, x * vy - y * vx) / (x * x + y * y + zz * zz);
    }, 0) / st.length;
  /* 位相がそろう平均運動を探す（45 日おきなので ±4°/日 の中で 1 つに決まる） */
  let best = 0,
    bn = n0,
    bp = 0;
  const scan = (c: number, w: number, dn: number) => {
    for (let n = c - w; n <= c + w; n += dn) {
      let sx = 0,
        sy = 0;
      for (let k = 0; k < th.length; k++) {
        const p = th[k] - n * ds[k];
        sx += Math.cos(p);
        sy += Math.sin(p);
      }
      const v = Math.hypot(sx, sy);
      if (v > best) {
        best = v;
        bn = n;
        bp = Math.atan2(sy, sx);
      }
    }
  };
  scan(n0, (4 * Math.PI) / 180, 1e-4);
  scan(bn, 2e-4, 1e-7);
  scan(bn, 2e-7, 1e-10);
  /** 経度を lon(t) にしたときの、元の位置との最大の差 [km] */
  const maxMiss = (lon: (t: number) => number): number => {
    let mx = 0;
    for (let k = 0; k < th.length; k++) {
      const p = lon(ds[k]);
      const w = st[k].slice(1, 4);
      const m = [0, 1, 2].map((i) => a * (Math.cos(p) * q[i] + Math.sin(p) * e[i]));
      mx = Math.max(mx, Math.hypot(m[0] - w[0], m[1] - w[1], m[2] - w[2]));
    }
    return mx;
  };
  return { th, ds, a, best, bn, bp, maxMiss };
}

/** 状態 1 件を、位置は pos km、速度は vel km/日 の単位の整数 6 個にする */
export const packState = ([, x, y, z, vx, vy, vz]: number[], pos: number, vel: number): number[] => [
  Math.round(x / pos),
  Math.round(y / pos),
  Math.round(z / pos),
  Math.round(vx / vel),
  Math.round(vy / vel),
  Math.round(vz / vel),
];

/**
 * 状態の列から、knots 個ぶん（1 つおき）の状態を packState で並べる。
 * 列が短いときは例外にする。暦の範囲が短い衛星（states の clip）だけ、short = true であるだけ並べる
 */
export function packKnots(st: number[][], knots: number, short = false): number[] {
  if (!short && st.length < 2 * knots - 1)
    throw new Error(`状態が足りません: ${st.length} 個（${2 * knots - 1} 個が要る）`);
  const s: number[] = [];
  for (let k = 0; k < knots && 2 * k < st.length; k++) s.push(...packState(st[2 * k], 100, 10));
  return s;
}

/** 表に載せる衛星 */
export interface MoonRow {
  n: string;
  g: number;
  d: number;
  s: number[];
}

/** 群の違い（一覧と軌道で食い違う衛星）を表示する */
export function logDisagree(disagree: string[]): void {
  console.log(disagree.length ? `群の違い:\n${disagree.join('\n')}` : '群の違いなし');
}

/** 一覧にない衛星の群を軌道から決めたことを表示する。a [km]、傾き i [°] */
export function logUnlisted(name: string, a: number, i: number, group: string): void {
  console.log(`一覧にない: ${name} a=${(a / 1e6).toFixed(1)}M i=${i.toFixed(0)} → ${group}`);
}

/** 表を JSON で out へ書き、個数と大きさを表示する */
export function writeMoons<T extends { moons: MoonRow[] }>(out: URL, table: T): void {
  writeFileSync(out, JSON.stringify(table));
  console.log(`moons.json: ${table.moons.length} 個、${Math.round(readFileSync(out).length / 1024)} KB`);
}
