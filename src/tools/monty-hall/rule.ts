/** モンティ・ホール問題の条件と、条件から決まる確率（式は Theory.astro） */
export interface Rule {
  /** 扉の数 */
  n: number;
  /** 当たりの数 */
  k: number;
  /** 司会者が開ける扉の数 */
  m: number;
  /** 当たりを避けずに開ける割合 0〜1 */
  q: number;
  /** 最初に当たりを選んだとき、交換を提案する割合 */
  a: number;
  /** 最初にはずれを選んだとき、交換を提案する割合 */
  b: number;
  /** 当たりの扉を開けてしまった回を負けに数える */
  lose: boolean;
}
/** 司会者が開けられる扉の数の上限。最初にはずれを選んだときも、当たりを避けて開けられる数にする */
export const maxOpen = (n: number, k: number): number => n - k - 1;
export const valid = (r: Rule): boolean => r.k >= 1 && r.m >= 1 && r.m <= maxOpen(r.n, r.k);

/** c 枚から m 枚を選んだとき、すべてがはずれの g 枚の中に入る確率 */
function allMiss(g: number, c: number, m: number): number {
  let p = 1;
  for (let i = 0; i < m; i++) p *= Math.max(0, g - i) / (c - i);
  return p;
}

/** 最初の選択が当たり（hit）か、はずれ（miss）かで分けた確率 */
export interface Branch {
  /** 全体のうち、交換の提案があり、当たりの扉が開かずに選び直せる割合 */
  ok: number;
  /** 全体のうち、交換の提案があり、当たりの扉が開いてしまう割合 */
  bad: number;
  /** 選び直した扉が当たる確率 */
  swap: number;
}
export interface Odds {
  /** 最初に当たりを選ぶ確率 */
  first: number;
  hit: Branch;
  miss: Branch;
  /** 変えない場合と変える場合の勝率。数える回がなければ NaN */
  stay: number;
  swap: number;
}
export function odds(r: Rule): Odds {
  const first = r.k / r.n,
    others = r.n - 1,
    left = others - r.m,
    branch = (share: number, cars: number): Branch => {
      const safe = 1 - r.q + r.q * allMiss(others - cars, others, r.m);
      return { ok: share * safe, bad: share * (1 - safe), swap: cars / left };
    },
    hit = branch(first * r.a, r.k - 1),
    miss = branch((1 - first) * r.b, r.k),
    all = hit.ok + miss.ok + (r.lose ? hit.bad + miss.bad : 0),
    ok = all > 1e-12;
  return {
    first,
    hit,
    miss,
    stay: ok ? hit.ok / all : Number.NaN,
    swap: ok ? (hit.ok * hit.swap + miss.ok * miss.swap) / all : Number.NaN,
  };
}

/** 約分した分数。整数か、分母が 120 を超えるときは空 */
export function fraction(v: number): string {
  for (let d = 1; d <= 120; d++) {
    const u = Math.round(v * d);
    if (Math.abs(v - u / d) < 1e-9) return d === 1 ? '' : `${u}/${d}`;
  }
  return '';
}
export const percent = (v: number): string => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');
/** 理論値からみて有利な選び方 */
export function better(o: Odds): string {
  if (!Number.isFinite(o.stay)) return '選び直す機会なし';
  const d = o.swap - o.stay;
  return Math.abs(d) < 1e-9 ? 'どちらも同じ' : d > 0 ? '変える' : '変えない';
}
/** 理論値の表記。きりのよい分数なら添える */
export function exact(p: number): string {
  if (!Number.isFinite(p)) return 'なし';
  const f = fraction(p);
  return `${percent(p)}${f && `（${f}）`}`;
}
