/**
 * 状態の判定。欄の色・粒子、ポップアップの状態図、周期性の状態のバーは、どれもこの関数から作る。
 * 単位は K と atm。蒸気圧の曲線は log10 P を 1/T の一次で補間する（資料の点の外は端の傾きで外挿）
 */
import type { ElementData, MeltRow, PhaseData } from './data';
import { fmtKC, fmtKCRange } from './format';

export type State = 'sol' | 'liq' | 'sf' | 'gas' | 'sc' | 'unk';
export const STATES: readonly State[] = ['sol', 'liq', 'sf', 'gas', 'sc', 'unk'];

/** ヘリウム 4 の λ 点（NIST Technical Note 1334） */
export const LAMT = 2.1768,
  LAMP = 5041.8 / 101325;
/** 判定に使う最低の温度。0 K はこの温度として扱う */
const TMIN = 1e-3;

/** 温度 T での蒸気圧（昇華圧）の log10 */
export function lpv(ph: PhaseData, T: number): number {
  const k = ph.knots;
  if (!k || k.length < 2) return Number.NaN;
  const x = 1 / Math.max(T, TMIN);
  let i: number;
  if (x >= 1 / k[0][0]) i = 0;
  else if (x <= 1 / k[k.length - 1][0]) i = k.length - 2;
  else {
    let lo = 0,
      hi = k.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (1 / k[m][0] >= x) lo = m;
      else hi = m;
    }
    i = lo;
  }
  const x0 = 1 / k[i][0],
    x1 = 1 / k[i + 1][0];
  return k[i][1] + ((k[i + 1][1] - k[i][1]) * (x - x0)) / (x1 - x0);
}

/** 表 tbl の列 ia を引数、列 ib を値として一次補間する（両端は外挿） */
export function tab(tbl: readonly MeltRow[], v: number, ia: 0 | 1, ib: 0 | 1): number {
  const n = tbl.length;
  if (n === 1) return tbl[0][ib];
  let i = 0;
  if (v <= tbl[0][ia]) i = 0;
  else if (v >= tbl[n - 1][ia]) i = n - 2;
  else while (!(v >= tbl[i][ia] && v <= tbl[i + 1][ia])) i++;
  const a = tbl[i],
    b = tbl[i + 1];
  return a[ib] + ((b[ib] - a[ib]) * (v - a[ia])) / (b[ia] - a[ia]);
}

/** ヘリウム: 圧力 P で融解曲線と交わる温度。0.78 K 付近の極小のため 2 つ出ることがある。0 K は判定と同じ 0.001 K から */
export function heMeltTs(ph: PhaseData, P: number): number[] {
  const m = ph.melt ?? [],
    out: number[] = [];
  for (let i = 0; i + 1 < m.length; i++) {
    const [pa, ta] = m[i],
      [pb, tb] = m[i + 1];
    const lo = Math.max(ta, TMIN);
    if (tb < lo) continue;
    const pl = pa + ((pb - pa) * (lo - ta)) / (tb - ta);
    if ((pl - P) * (pb - P) > 0 || pl === pb) continue;
    const t = lo + ((tb - lo) * (P - pl)) / (pb - pl);
    if (t >= lo && t <= tb && !out.some((x) => Math.abs(x - t) < 1e-9)) out.push(t);
  }
  return out;
}

/** 圧力 P での融点（K）。ヘリウムは高いほうの交点、融解曲線のない元素は三重点の温度 */
export function tMelt(ph: PhaseData, P: number): number | null {
  if (ph.kind === 'he') {
    const a = heMeltTs(ph, P);
    return a.length ? Math.max(...a) : null;
  }
  if (ph.melt) return P <= ph.melt[0][0] ? ph.melt[0][1] : tab(ph.melt, P, 0, 1);
  return ph.tt ?? null;
}

/** ヘリウム: 温度 T での融解圧 */
export const heMeltP = (ph: PhaseData, T: number): number => tab(ph.melt ?? [], T, 1, 0);

/** ヘリウム: 圧力 P での λ 線の温度（表の外は端の値） */
export function heLambda(ph: PhaseData, P: number): number {
  const L = ph.lam ?? [];
  if (P <= L[0][0]) return L[0][1];
  if (P >= L[L.length - 1][0]) return L[L.length - 1][1];
  return tab(L, P, 0, 1);
}

/** 温度 T・圧力 P での状態 */
export function phaseOf(e: Pick<ElementData, 'ph'>, T: number, P: number): State {
  const ph = e.ph;
  T = Math.max(T, TMIN);
  if (ph.kind === 'none') return 'unk';
  if (ph.kind === 'melt') return T < (ph.tm ?? 0) ? 'sol' : 'unk';
  if (ph.kind === 'he') {
    if (P >= heMeltP(ph, T)) return 'sol';
    if (T >= (ph.tc ?? Infinity)) return P >= (ph.pc ?? Infinity) ? 'sc' : 'gas';
    if (Math.log10(P) < lpv(ph, T)) return 'gas';
    return T < heLambda(ph, P) ? 'sf' : 'liq';
  }
  const lp = Math.log10(P),
    tm = () => tMelt(ph, P) ?? Infinity;
  if (ph.tc != null && T >= ph.tc) {
    if (P >= (ph.pc ?? Infinity)) return T < tm() ? 'sol' : 'sc';
    return 'gas';
  }
  const lv = lpv(ph, T);
  /* 三重点より低温: 昇華曲線の上は固体。Ga は圧力で融点が三重点より下がるので、融解曲線より高温なら液体 */
  if (T <= (ph.tt ?? 0)) return lp >= lv ? (ph.meltLin && T >= tm() ? 'liq' : 'sol') : 'gas';
  /* 臨界温度の目安より上で臨界圧が不明: 液体にはならない。臨界温度での蒸気圧より低ければ気体 */
  if (ph.tcx != null && T >= ph.tcx) {
    if (T < tm()) return 'sol';
    return lp < lpv(ph, ph.tcx) ? 'gas' : 'unk';
  }
  if (lp < lv) return 'gas';
  return T < tm() ? 'sol' : 'liq';
}

/** 状態の判定に推定の値を使う元素か（予測の融点・沸点、推定の蒸気圧、沸点が不明） */
export const estData = (e: Pick<ElementData, 'ph'>): boolean =>
  !!(e.ph.mpe || e.ph.bpe || e.ph.curve_est || e.ph.kind === 'melt');
/** 今の状態が推定か（不明と判定したときは推定と呼ばない） */
export const isEst = (e: Pick<ElementData, 'ph'>, st: State): boolean => st !== 'unk' && estData(e);
/** 推定の言い方: 実測から補った値は推定、理論計算の値（100 番以降）は予測 */
export const estWord = (z: number): '推定' | '予測' => (z >= 100 ? '予測' : '推定');

/** 圧力 P での沸点（または昇華点）。蒸気圧の曲線を逆に解く。臨界温度の目安より上なら null */
export function tBoil(ph: PhaseData, P: number): number | null {
  if (!ph.knots) return null;
  const lp = Math.log10(P);
  let lo = TMIN,
    hi = 2e5;
  if (lpv(ph, lo) > lp || lpv(ph, hi) < lp) return null;
  for (let i = 0; i < 80; i++) {
    const m = Math.sqrt(lo * hi);
    if (lpv(ph, m) < lp) lo = m;
    else hi = m;
  }
  const t = Math.sqrt(lo * hi);
  return ph.tcx != null && t > ph.tcx ? null : t;
}

/** 硫黄の固体: 斜方と単斜の境（状態図と同じ線）より高温側が単斜硫黄 */
export function sulfurForm(ph: PhaseData, T: number, P: number): '単斜硫黄' | '斜方硫黄' {
  if (!ph.s8) return '斜方硫黄';
  const a = ph.s8.tr,
    b = ph.s8.top,
    pa = 10 ** lpv(ph, a);
  const tl = P <= pa ? a : a + ((b[0] - a) * (P - pa)) / (b[1] - pa);
  return T > tl ? '単斜硫黄' : '斜方硫黄';
}

export const ST_JA: Readonly<Record<State, string>> = {
  sol: '固体',
  liq: '液体',
  sf: '超流動',
  gas: '気体',
  sc: '超臨界流体',
  unk: '不明',
};

/** λ 点ちょうどか（ヘリウムの状態の名前を「λ点」にする） */
export const atLambda = (z: number, T: number, P: number): boolean =>
  z === 2 && Math.abs(T - LAMT) < 1e-6 && Math.abs(P / LAMP - 1) < 1e-6;

/** 状態の名前。λ 点と硫黄の結晶の形を添える */
export function stateName(e: Pick<ElementData, 'z' | 'ph'>, st: State, T: number, P: number): string {
  if (atLambda(e.z, T, P)) return 'λ点（He I・He II・気体の共存）';
  return ST_JA[st] + (st === 'sol' && e.ph.s8 ? `（${sulfurForm(e.ph, T, P)}）` : '');
}

/**
 * 圧力 P で温度を 1〜1 万 K に動かしたときの状態の区切り [下の温度, 上の温度, 状態]（周期性の状態のバー）。
 * 対数の等間隔の点と、転移の温度の前後を調べ、状態の変わる温度を二分法で求める。T は今の温度（細い領域を見落とさないため）
 */
export function stateSegs(e: Pick<ElementData, 'ph'>, P: number, T: number): [number, number, State][] {
  const ph = e.ph,
    N = 240,
    ts: number[] = [];
  for (let i = 0; i <= N; i++) ts.push(10 ** ((4 * i) / N));
  if (ph.kind !== 'none') {
    const key: (number | null | undefined)[] = [ph.tt, ph.tm, ph.tc, ph.tcx, T];
    if (ph.kind === 'he') {
      key.push(heLambda(ph, P), ...heMeltTs(ph, P));
      if (P < (ph.pc ?? Infinity)) key.push(tBoil(ph, P));
    } else if (ph.kind === 'std') key.push(tMelt(ph, P), tBoil(ph, P));
    for (const t of key) if (t != null && t > 1 && t < 1e4) ts.push(t * (1 - 1e-7), t * (1 + 1e-7));
  }
  ts.sort((a, b) => a - b);
  const segs: [number, number, State][] = [];
  let a = ts[0],
    sa = phaseOf(e, a, P);
  for (let i = 1; i < ts.length; i++) {
    const b = ts[i],
      sb = phaseOf(e, b, P);
    if (sb === sa) continue;
    let x = ts[i - 1],
      y = b;
    for (let k = 0; k < 50 && y / x > 1 + 1e-9; k++) {
      const m = Math.sqrt(x * y);
      if (phaseOf(e, m, P) === sa) x = m;
      else y = m;
    }
    segs.push([a, y, sa]);
    a = y;
    sa = sb;
  }
  segs.push([a, 1e4, sa]);
  return segs;
}

/** 現在の圧力での転移の温度（ポップアップの文）。HTML を返さず、項目の並びを返す */
export function transitions(
  e: Pick<ElementData, 'ph' | 'sbe'>,
  P: number,
): { kind: 'he' | 'other'; parts: string[] } | null {
  const ph = e.ph,
    K = (T: number) => fmtKC(T);
  if (ph.kind === 'none') return null;
  if (ph.kind === 'melt') return { kind: 'other', parts: [`融点 ≈${K(ph.tm ?? 0)}`, '沸点 不明'] };
  if (ph.kind === 'he') {
    /* λ点と沸点が近いので小数第 3 位まで */
    const K3 = (T: number) => fmtKC(T, false, 3);
    const ms = heMeltTs(ph, P).sort((a, b) => a - b),
      tb = P < (ph.pc ?? Infinity) ? tBoil(ph, P) : null,
      L = ph.lam ?? [],
      parts: string[] = [];
    if (ms.length >= 2) parts.push(`固体の範囲 ${fmtKCRange(ms[0], ms[ms.length - 1], 3)}`);
    else if (ms.length) parts.push(`融点 ${K3(ms[0])}`);
    if (P >= L[0][0] && P <= L[L.length - 1][0]) parts.push(`λ点 ${K3(heLambda(ph, P))}`);
    if (tb != null) parts.push(`沸点 ${K3(tb)}`);
    if (!ms.length) parts.push('融点なし（固化には約 25 atm 以上が必要）');
    return { kind: 'he', parts };
  }
  const tb = tBoil(ph, P);
  if (P < (ph.pt ?? 0) || (tb != null && tb < (ph.tt ?? 0)))
    return tb != null
      ? { kind: 'other', parts: [`昇華点 ${ph.curve_est || ph.mpe || e.sbe ? '≈' : ''}${K(tb)}`] }
      : { kind: 'other', parts: [] };
  const parts = [`融点 ${ph.mpe ? '≈' : ''}${K(tMelt(ph, P) ?? 0)}`];
  if (ph.pc != null && P >= ph.pc) parts.push('沸点なし（臨界圧力より上）');
  else if (tb != null)
    parts.push(
      `沸点 ${ph.bpe || ph.curve_est ? '≈' : ''}${K(tb)}${ph.tc == null && tb > (ph.kto ?? Infinity) ? '（外挿）' : ''}`,
    );
  else if (ph.tcx != null) parts.push('沸点 不明（臨界温度の目安より上）');
  return { kind: 'other', parts };
}
