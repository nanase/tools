/**
 * 核図表のページの核種の表（src/tools/nuclide-chart/nuclides.json）を作る。
 *
 *   bun run data:nuclide-chart [保存先]
 *
 * 保存先（リポジトリの外のディレクトリ。省略すると OS の一時ディレクトリの nanase-tools-nuclide-chart）に
 * NUBASE2020 の表（AMDC の nubase_4.mas20.txt）を残し、なければ取る。
 *
 * - 出典: F. G. Kondev, M. Wang, W. J. Huang, S. Naimi, G. Audi, The NUBASE2020 evaluation of nuclear physics properties,
 *   Chinese Phys. C 45, 030001 (2021)。表は AMDC（https://www-nds.iaea.org/amdc/）の配布のもの
 * - 基底状態（3,558 核種）と、半減期 1 ミリ秒以上の核異性体（表の状態の記号が m・n・p・q・r・x）を持つ
 * - 白金 182 とホルミウム 164 の崩壊の割合は、表の誤記と見られるので IAEA の Live Chart of Nuclides（ENSDF）の値に替える
 * - アクチニウム 227 の発見年は、表の 1851 年が誤記と見られるので FRIB の Discovery of Nuclides Project の 1911 年に替える
 * - 崩壊の分岐（br）は、表の割合を互いに重ならない分岐に直したもの。直し方は branches() のコメント
 * - 行の形は src/tools/nuclide-chart/data.ts の Row
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cacheDir, download } from './lib/cache';
import { biomeFormat } from './lib/emit';

const URL_NUBASE = 'https://www-nds.iaea.org/amdc/ame2020/nubase_4.mas20.txt';
const OUT = new URL('../src/tools/nuclide-chart/nuclides.json', import.meta.url);

/** 半減期の単位（秒）。年は 365.2422 日 */
const Y = 31556926;
const UNIT: Record<string, number> = {
  ys: 1e-24,
  zs: 1e-21,
  as: 1e-18,
  fs: 1e-15,
  ps: 1e-12,
  ns: 1e-9,
  us: 1e-6,
  ms: 1e-3,
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
  y: Y,
  ky: Y * 1e3,
  My: Y * 1e6,
  Gy: Y * 1e9,
  Ty: Y * 1e12,
  Py: Y * 1e15,
  Ey: Y * 1e18,
  Zy: Y * 1e21,
  Yy: Y * 1e24,
};

/** 元の表の誤記と見られる 2 件（A, Z）。IAEA Live Chart of Nuclides（ENSDF）の割合に替える */
const FIX = new Map([
  ['182,78', 'B+=99.962;A=0.038'],
  ['164,67', 'B+=60;B-=40'],
]);

/** 元の表の発見年の誤記と見られるもの（A, Z）。出典は SOURCES.md */
const FIX_YEAR = new Map([['227,89', 1911]]);

/** 崩壊で Z・N が変わる量。表にない型（SF・クラスター崩壊など）は行き先を追わない */
const DM: Record<string, readonly [number, number]> = {
  'B-': [1, -1],
  'B+': [-1, 1],
  EC: [-1, 1],
  'e+': [-1, 1],
  A: [-2, -2],
  p: [-1, 0],
  n: [0, -1],
  '2p': [-2, 0],
  '3p': [-3, 0],
  '2n': [0, -2],
  '3n': [0, -3],
  'B-n': [1, -2],
  'B-2n': [1, -3],
  'B-3n': [1, -4],
  'B-4n': [1, -5],
  'B-p': [0, -1],
  'B-d': [0, -2],
  'B-t': [0, -3],
  'B-A': [-1, -3],
  'B+p': [-2, 1],
  'B+2p': [-3, 1],
  'B+3p': [-4, 1],
  'B+A': [-3, -1],
  'B+pA': [-4, -1],
  '2B-': [2, -2],
  '2B+': [-2, 2],
};

/** 表に書かれた崩壊の型: [型, 記号（= ~ < > は割合つき、=? は観測済みで割合不明、? は未観測）, 割合 %] */
type Mode = [string, string, number | null];
type Half = { k: string; s: number | null; d: string; lim: string };
interface Rec {
  Z: number;
  N: number;
  k: string;
  s: number | null;
  d: string;
  lim: string;
  m: Mode[];
  ab: number | null;
  me: number | null;
  mx: boolean;
  jp: string;
  y: number | null;
  b: [string, number, boolean][];
}

/** 半減期の欄（69〜88 桁）。k は S 安定・P 粒子を放出・N 不明・L 上限か下限・E 推定・M 測定 */
function half(l: string): Half {
  const T = l.slice(69, 78).trim(),
    f = l.slice(69, 88).trim();
  if (T === 'stbl') return { k: 'S', s: null, d: '', lim: l.slice(80, 88).trim() };
  if (T === 'p-unst') return { k: 'P', s: null, d: '', lim: '' };
  if (!f) return { k: 'N', s: null, d: '', lim: '' };
  const m = /^([<>~]?)\s*([\d.]+(?:e[+-]?\d+)?)(#?)\s*([a-zA-Z]+)/.exec(f);
  if (!m) throw new Error(`半減期が読めない: ${f} ${l.slice(0, 20)}`);
  const [, op, v, h, un] = m;
  const u = UNIT[un];
  if (u === undefined) throw new Error(`半減期の単位が分からない: ${un}`);
  return { k: op === '<' || op === '>' ? 'L' : h ? 'E' : 'M', s: Number(v) * u, d: `${op}${v} ${un}`.trim(), lim: '' };
}

/** 崩壊の型の欄（119〜209 桁）。IS は天然の同位体比 */
function modes(br: string): { ms: Mode[]; ab: number | null } {
  const ms: Mode[] = [];
  let ab: number | null = null;
  for (const raw of br.split(';')) {
    const b = raw.trim();
    if (!b) continue;
    const m = /^([0-9A-Za-z+-]+?)\s*(=|~|<|>|\?)\s*([\d.]+(?:e[+-]?\d+)?)?/.exec(b);
    if (!m) continue;
    const [, n, op, v] = m;
    if (n === 'IS') {
      ab = Number(v);
      continue;
    }
    if (op === '?' || v === undefined) ms.push([n, op === '=' ? '=?' : '?', null]);
    else ms.push([n, op, Number(v)]);
  }
  return { ms, ab };
}

/** 割合の不足分の分岐の型。行き先を追わない */
const REST = '?';

/**
 * 互いに重ならない崩壊の分岐 [型, 割合（合計 1）, 割合を仮定したか]。
 * - 上限だけの型（<）は除く。EC と e+ は β⁺ の合計があればそれに含め、なければ B+ にまとめる。行き先を追えない型はクラスター崩壊（CL）
 * - β⁻ と β⁺ の合計から、遅発粒子放出・遅発核分裂などの内訳（B-n・B+SF など）を引く
 * - 下限だけの割合（>）はその値を使い、仮定とする。内訳に下限があれば、差し引いた合計も仮定とする
 * - 割合の分からない分（合計が 100 % に届かない分）は、上限だけの型 → 観測済みで割合不明の型 → 未観測の型の順に当てる。
 *   当てる型がなければ、不足分の分岐（REST。行き先を追わない）にして残す
 * - 合計が 100 % を超えれば、比例で縮めてすべて仮定とする
 * - 割合が 1 つも分からなければ、観測済みの型（なければ最初の型）を 100 % と仮定する
 * - β⁺ の分岐が電子捕獲（EC）だけから来たときは、型を EC のまま残す
 */
function branches(r: Rec): [string, number, boolean][] {
  const ms = r.m.filter((m) => m[1] !== '<'),
    have = new Set(ms.map((m) => m[0])),
    ks = new Map<string, number | null>(),
    guess = new Set<string>();
  for (const [n0, op, v] of ms) {
    let n = n0;
    if ((n === 'EC' || n === 'e+') && have.has('B+')) continue;
    if (n === 'EC+B+' || n === 'EC' || n === 'e+') n = 'B+';
    if (!(n in DM) && n !== 'SF' && n !== 'B+SF' && n !== 'B-SF') n = 'CL';
    if (v !== null) ks.set(n, (ks.get(n) ?? 0) + v);
    else if (!ks.has(n)) ks.set(n, null);
    if (op === '>' && v) guess.add(n);
  }
  let known = new Map<string, number>();
  for (const [n, v] of ks) if (v !== null) known.set(n, v);
  for (const tot of ['B-', 'B+']) {
    const t = known.get(tot);
    if (t === undefined) continue;
    let sub = 0;
    for (const [n, v] of known)
      if (n !== tot && n.startsWith(tot)) {
        sub += v;
        if (guess.has(n)) guess.add(tot);
      }
    known.set(tot, Math.max(0, t - sub));
  }
  known = new Map([...known].filter(([, v]) => v > 0));
  const ecOnly = have.has('EC') && !have.has('B+') && !have.has('e+') && !have.has('EC+B+');
  const out = (list: [string, number, boolean][]): [string, number, boolean][] =>
    list.map(([n, p, g]): [string, number, boolean] => [n === 'B+' && ecOnly ? 'EC' : n, p, g]);
  if (known.size) {
    let t = 0;
    for (const v of known.values()) t += v;
    const rest = 100 - t;
    if (rest > 0.5) {
      const tracked = (n: string): boolean => n in DM || n === 'SF',
        lim = r.m.filter(([n, op, v]) => op === '<' && v && v >= rest * 0.9 && tracked(n)),
        obs = r.m.filter(([n, op]) => op === '=?' && tracked(n) && !known.has(n)),
        un = r.m.filter(([n, op]) => op === '?' && tracked(n) && !known.has(n)),
        to = lim[0]?.[0] ?? obs[0]?.[0] ?? un[0]?.[0] ?? REST;
      known.set(to, rest);
      guess.add(to);
    } else if (rest < -0.5) for (const n of known.keys()) guess.add(n);
    t = 0;
    for (const v of known.values()) t += v;
    return out(
      [...known].map(([n, v]): [string, number, boolean] => [n, v / t, guess.has(n)]).sort((a, b) => b[1] - a[1]),
    );
  }
  if (ks.size) {
    const seen = new Set(r.m.filter((m) => m[1] === '=?').map((m) => m[0])),
      k = [...ks.keys()].find((n) => seen.has(n)) ?? [...ks.keys()][0];
    return out([[k, 1, true]]);
  }
  return [];
}

/** Python の '%.{p}g' を数に戻したもの */
const prec = (v: number, p: number): number => Number(v.toPrecision(p));

const dir = cacheDir('nuclide-chart');
const src = await download(URL_NUBASE, join(dir, 'nubase_4.mas20.txt'), { log: `取得: ${URL_NUBASE}` });
const lines = readFileSync(src, 'latin1')
  .split('\n')
  .map((l) => l.replace(/\r$/, ''))
  .filter((l) => l && !l.startsWith('#'));

const recs = new Map<string, Rec>(),
  iso = new Map<string, unknown[]>();
for (const l of lines) {
  const A = Number(l.slice(0, 3)),
    Z = Number(l.slice(4, 7)),
    i = l[7],
    st = l[16];
  if (!('012'.includes(i) || ('3456'.includes(i) && 'mnpqrx'.includes(st)))) continue;
  const h = half(l),
    key = `${Z},${A - Z}`,
    br = i === '0' ? (FIX.get(`${A},${Z}`) ?? l.slice(119, 209)) : l.slice(119, 209),
    { ms, ab } = modes(br),
    me = l.slice(18, 31).trim(),
    jp = l.slice(88, 102).split('T=')[0].replaceAll('*', '').trim();
  if (i === '0') {
    const dy = l.slice(114, 118).trim();
    recs.set(key, {
      Z,
      N: A - Z,
      k: h.k,
      s: h.s,
      d: h.d,
      lim: h.lim,
      m: ms,
      ab,
      me: me ? Number(me.replace(/#+$/, '')) : null,
      mx: me.includes('#'),
      jp,
      y: FIX_YEAR.get(`${A},${Z}`) ?? (dy ? Number(dy) : null),
      b: [],
    });
  } else {
    if (h.s === null || h.s >= 1e-3 || h.k === 'S') {
      const list = iso.get(key) ?? [];
      list.push([st, h.k, h.s, h.d, l.slice(42, 54).trim(), jp, ms, ab]);
      iso.set(key, list);
    }
  }
}
for (const r of recs.values()) r.b = r.k === 'S' ? [] : branches(r);

const rows = [...recs.values()]
  .sort((a, b) => a.Z - b.Z || a.N - b.N)
  .map((r) => [
    r.Z,
    r.N,
    r.k,
    r.s === null ? null : prec(r.s, 7),
    r.d || r.lim,
    r.m,
    r.b.map(([n, p, g]) => [n, prec(p, 4), g ? 1 : 0]),
    r.ab,
    r.me === null ? null : Number(r.me.toFixed(3)),
    r.mx ? 1 : 0,
    r.jp,
    r.y,
    iso.get(`${r.Z},${r.N}`) ?? [],
  ]);
writeFileSync(OUT, `${JSON.stringify(rows)}\n`);
biomeFormat([OUT]);
console.log(`${rows.length} 核種を書いた`);
