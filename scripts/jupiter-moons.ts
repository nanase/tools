/**
 * 木星のページの「すべての衛星」のデータ（public/jupiter/moons.json）を作る。
 *
 *   bun run data:jupiter-moons [置き場]
 *
 * 置き場（リポジトリの外のディレクトリ。省略すると OS の一時ディレクトリの nanase-tools-jupiter）に
 * 取得した状態ベクトルを残し、なければ JPL Horizons から取る。
 *
 * - 外側の衛星: 2015-01-01 から 90 日おきの木星中心の状態（ICRF、km と km/日）を持つ。位置は 100 km、速度は 10 km/日 に丸める。
 *   間は両端の状態から 2 体で進めて混ぜる（src/lib/planet/moons.ts）
 * - 内側の 4 個（メティス・アドラステア・アマルテア・テーベ）: 周期が短く 2 体では追えないので、
 *   木星の赤道の面の円軌道（半径と平均運動）を当てはめ、値を表示する。src/lib/planet/bodies/jupiter/model.ts の INNER に写す
 * - 名前と群: ウィキペディア日本語版「木星の衛星」の一覧（版を固定）。一覧にない衛星の群は軌道から決める
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pole } from '../src/lib/planet/bodies/jupiter/model';
import { cacheDir } from './lib/cache';
import { circleFit, meanOrbit, moonList, packState, roman, seq, states, wikiPage } from './lib/satellites';

const WIKI =
  'https://ja.wikipedia.org/w/index.php?title=%E6%9C%A8%E6%98%9F%E3%81%AE%E8%A1%9B%E6%98%9F&action=raw&oldid=109799938';
const OUT = new URL('../public/jupiter/moons.json', import.meta.url);

/** 取得する時点: 2015-01-01 から 45 日おき（内側の当てはめに使う）。外側は 1 つおきに持つ */
const J0 = 2457023.5;
const STEP = 45;
const COUNT = 209;
/** 外側の衛星のデータの終わり（2037 年の初めまで） */
const KNOTS = 90;

const GROUPS = [
  'アマルテア群',
  'ガリレオ衛星',
  'ヒマリア群',
  'そのほかの順行',
  'アナンケ群',
  'カルメ群',
  'パシファエ群',
];
const INNER = ['516', '515', '505', '514'];
const GALILEAN = ['501', '502', '503', '504'];

const dir = cacheDir('jupiter');
const statesOf = (id: string) =>
  states({ file: join(dir, `moon-${id}.json`), id, center: '500@599', jds: seq(J0, STEP, COUNT) });

/* ---------- 衛星の一覧 ---------- */
const rows = await moonList(dir, /^\s*(5\d\d|55\d{3})\s/, '599', (l) => {
  const m = /S(\d{4})_J(\d+)/.exec(l);
  return m ? `S/${m[1]} J ${m[2]}` : '';
});

const wiki = await wikiPage(dir, WIKI);
/** ウィキペディアの一覧: 木星の番号または仮符号 → [名前, 直径 [km], 群] */
const WIKI_G: Record<string, number> = {
  アマルテア群: 0,
  ガリレオ衛星: 1,
  ヒマリア群: 2,
  アナンケ群: 4,
  カルメ群: 5,
  パシファエ群: 6,
};
const byNum = new Map<number, [string, number, number]>();
const byDes = new Map<string, [string, number, number]>();
for (const l of wiki.split('\n')) {
  if (!/^\| \d+ \|\|/.test(l)) continue;
  const c = l.split('||').map((x) => x.trim());
  const name = /\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/.exec(c[2])?.[1] ?? '';
  const num = /\{\{sort\|\d+\|([IVXL]+)\}\}/.exec(c[1])?.[1];
  const gt = c[c.length - 1];
  const g = Object.entries(WIKI_G).find(([k]) => gt.includes(k))?.[1] ?? (gt.includes('ガリレオ') ? 1 : 3);
  const size = Number.parseFloat(c[3]) || 1;
  const e: [string, number, number] = [name, size, g];
  if (name.startsWith('S/')) byDes.set(name, e);
  else if (num) byNum.set(roman(num), e);
}

/* ---------- 平均の軌道（群を決める） ---------- */
const GM = 126686531.9 * 86400 ** 2;
function groupOf(a: number, i: number): number {
  if (i < 90) return a < 13e6 ? 2 : 3;
  if (i > 160) return 5;
  return a < 22.2e6 ? 4 : 6;
}

/* ---------- 内側の 4 個: 円軌道の当てはめ ---------- */
for (const id of INNER) {
  const { th, a, best, bn, bp, maxMiss } = circleFit(await statesOf(id), pole(0.27));
  const mx = maxMiss((t) => bp + bn * t);
  console.log(
    `${id} a=${a.toFixed(0)} λ0=${((bp * 180) / Math.PI).toFixed(4)} n=${((bn * 180) / Math.PI).toFixed(7)} 位相の揃い=${(best / th.length).toFixed(3)} 最大の差=${mx.toFixed(0)} km`,
  );
}

/* ---------- 外側の衛星 ---------- */
const moons: { n: string; g: number; d: number; s: number[] }[] = [];
const disagree: string[] = [];
for (const { id, des } of rows) {
  if (INNER.includes(id) || GALILEAN.includes(id)) continue;
  const st = await statesOf(id);
  const num = Number(id) < 600 ? Number(id) - 500 : 0;
  const w = (des && byDes.get(des)) || (num ? byNum.get(num) : undefined);
  const name = w?.[0] ?? des ?? id;
  const o = meanOrbit(st, GM);
  const og = groupOf(o.a, o.i);
  if (w && w[2] !== og) disagree.push(`${name}: 一覧 ${GROUPS[w[2]]}・軌道 ${GROUPS[og]}`);
  const s: number[] = [];
  for (let k = 0; k < KNOTS; k++) s.push(...packState(st[2 * k], 100, 10));
  moons.push({ n: name, g: w?.[2] ?? og, d: w?.[1] ?? 1, s });
  if (!w) console.log(`一覧にない: ${name} a=${(o.a / 1e6).toFixed(1)}M i=${o.i.toFixed(0)} → ${GROUPS[og]}`);
}
/* 名前を出す順: 大きな衛星から */
moons.sort((a, b) => b.d - a.d);
console.log(disagree.length ? `群の違い:\n${disagree.join('\n')}` : '群の違いなし');
writeFileSync(OUT, JSON.stringify({ t0: J0, dt: 2 * STEP, n: KNOTS, groups: GROUPS, moons }));
console.log(`moons.json: ${moons.length} 個、${Math.round(readFileSync(OUT).length / 1024)} KB`);
