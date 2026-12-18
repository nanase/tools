/**
 * 数・単位・電子配置の書式と、温度・圧力のつまみの位置の換算。DOM に触れない
 */

const SUP: Readonly<Record<string, string>> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};
/** 数字と負号を上付きの字にする */
export const sup = (s: string | number): string =>
  String(s)
    .split('')
    .map((c) => SUP[c] ?? c)
    .join('');

/** 温度の表示（10 K 未満は小数 2 桁、100 K 未満は 1 桁） */
export const fmtT = (T: number): string => (T < 10 ? T.toFixed(2) : T < 100 ? T.toFixed(1) : T.toFixed(0));
/** 温度と単位。値がなければ「不明」、est なら ≈ を付ける */
export const fmtK = (T: number | null | undefined, est?: unknown): string =>
  T == null ? '不明' : `${est ? '≈' : ''}${fmtT(T)} K`;
/** 温度の小数の桁（fmtT と同じ） */
const decOf = (T: number): number => (T < 10 ? 2 : T < 100 ? 1 : 0);
/** セ氏の値だけ（単位なし）。dec は小数の桁 */
export function cNum(T: number, dec: number): string {
  const s = (T - 273.15).toFixed(dec);
  return (/^-0[.]?0*$/.test(s) ? s.slice(1) : s).replace('-', '−');
}
/** 温度を K と ℃ で並べる（例 1811 K（1538 ℃））。℃ は K と同じ小数の桁。値がなければ「不明」、est なら ≈ を付ける */
export function fmtKC(T: number | null | undefined, est?: unknown, dec?: number): string {
  if (T == null) return '不明';
  const d = dec ?? decOf(T);
  return `${est ? '≈' : ''}${T.toFixed(d)}\u00a0K（${cNum(T, d)}\u00a0℃）`;
}
/** 温度の範囲を K と ℃ で並べる（例 0.593〜0.817 K（−272.557〜−272.333 ℃）） */
export function fmtKCRange(a: number, b: number, dec: number): string {
  return `${a.toFixed(dec)}〜${b.toFixed(dec)}\u00a0K（${cNum(a, dec)}〜${cNum(b, dec)}\u00a0℃）`;
}
/** 「953 K」「273〜303 K」の形の文字列に ℃ を足す。合わない形はそのまま */
export function addC(s: string): string {
  const m = /^(\d+(?:[.]\d+)?)(?:〜(\d+(?:[.]\d+)?))?\s*K$/.exec(s.trim());
  if (!m) return s;
  const d = (m[1].split('.')[1] ?? '').length;
  return m[2] ? fmtKCRange(+m[1], +m[2], d) : fmtKC(+m[1], false, d);
}
/** セ氏温度 */
export function fmtC(T: number): string {
  const c = T - 273.15;
  return `${(Math.abs(c) < 100 ? c.toFixed(1) : c.toFixed(0)).replace('-', '−')} ℃`;
}

/** 圧力 atm。0.01〜1 万 atm は小数、ほかは指数の形 */
export function fmtP(P: number): string {
  if (P >= 0.01 && P < 1e4) return `${P >= 100 ? P.toFixed(0) : P >= 10 ? P.toFixed(1) : P.toPrecision(3)} atm`;
  const ex = Math.floor(Math.log10(P)),
    m = P / 10 ** ex;
  return `${m.toFixed(1)}×10${sup(ex)} atm`;
}
/** 圧力を Pa の単位で */
export function fmtPa(P: number): string {
  const pa = P * 101325;
  if (pa >= 1e6) return `${(pa / 1e6).toPrecision(3)} MPa`;
  if (pa >= 1e3) return `${(pa / 1e3).toPrecision(3)} kPa`;
  if (pa >= 0.01) return `${pa.toPrecision(3)} Pa`;
  const ex = Math.floor(Math.log10(pa));
  return `${(pa / 10 ** ex).toFixed(1)}×10${sup(ex)} Pa`;
}

/** 物性値の一般の書式（大きい・小さい値は指数の形） */
export function fmtG(v: number): string {
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1e5 || a < 0.01) {
    let ex = Math.floor(Math.log10(a));
    let ms = (a / 10 ** ex).toFixed(1);
    if (ms === '10.0') {
      ex++;
      ms = '1.0';
    }
    ms = ms.replace(/\.0$/, '');
    return `${v < 0 ? '−' : ''}${ms}×10${sup(ex)}`;
  }
  const s = a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a >= 1 ? a.toFixed(2) : a.toPrecision(2);
  return (v < 0 ? '−' : '') + s;
}
/** 目盛りの数（大きい・小さい値は 10 の累乗） */
export function fmtTick(v: number): string {
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e5 || a < 0.01)) return `10${sup(Math.round(Math.log10(a)))}`;
  return String(v).replace('-', '−');
}

/** NUBASE2020 の 1 年（365.2422 日）の秒 */
export const YR = 365.2422 * 86400;
/** 半減期（秒）を読みやすい単位で。cell なら欄の中の短い形（数と単位の間を詰め、指数の仮数を 2 桁） */
export function fmtHL(sec: number, cell = false): string {
  const sp = cell ? '' : ' ',
    n = (v: number) => String(+v.toPrecision(3));
  if (sec < 1) return `${n(sec * 1000)}${sp}ミリ秒`;
  if (sec < 60) return `${n(sec)}${sp}秒`;
  if (sec < 3600) return `${n(sec / 60)}${sp}分`;
  if (sec < 86400) return `${n(sec / 3600)}${sp}時間`;
  if (sec < YR) return `${n(sec / 86400)}${sp}日`;
  const y = sec / YR;
  if (y < 1e4) return `${n(y)}${sp}年`;
  const dm = cell ? 2 : 3;
  let ex = Math.floor(Math.log10(y)),
    m = +(y / 10 ** ex).toPrecision(dm);
  if (m >= 10) {
    m = +(m / 10).toPrecision(dm);
    ex++;
  }
  return `${m}×10${sup(ex)}${sp}年`;
}
/** 小さい欄の半減期: 短い単位（ms・s・min・h・d・y） */
export function fmtHLs(sec: number): string {
  const n = (v: number) => String(+v.toPrecision(2)),
    sp = ' ';
  if (sec < 1) return `${n(sec * 1000)}${sp}ms`;
  if (sec < 60) return `${n(sec)}${sp}s`;
  if (sec < 3600) return `${n(sec / 60)}${sp}min`;
  if (sec < 86400) return `${n(sec / 3600)}${sp}h`;
  if (sec < YR) return `${n(sec / 86400)}${sp}d`;
  const y = sec / YR;
  if (y < 1e4) return `${n(y)}${sp}y`;
  let ex = Math.floor(Math.log10(y)),
    m = +(y / 10 ** ex).toPrecision(2);
  if (m >= 10) {
    m = 1;
    ex++;
  }
  return `${m}×10${sup(ex)}${sp}y`;
}

/** 電子配置の HTML（4s2 → 4s<sup>2</sup>、8p{1/2}1 → 8p<sub>1/2</sub><sup>1</sup>） */
export const cfgHtml = (c: string): string =>
  c
    .replace(/([spdfg])\{(\d\/\d)\}(\d+)/g, '$1<sub>$2</sub><sup>$3</sup>')
    .replace(/([spdfg])(\d+)/g, '$1<sup>$2</sup>');

/** 貴ガスの記号 → 原子番号（電子配置の [Ne] を展開する） */
const NOBLE: Readonly<Record<string, number>> = { He: 2, Ne: 10, Ar: 18, Kr: 36, Xe: 54, Rn: 86, Og: 118 };
/** 殻の名前 */
export const SHELLS = 'KLMNOPQRS';
/**
 * 電子配置 → 殻ごとの電子の数（K, L, M, …）。[貴ガス] は cfgOf で引いた電子配置に置き換える
 */
export function shellCounts(c: string, cfgOf: (z: number) => string): number[] {
  const cnt: number[] = [];
  const add = (cfg: string): void => {
    for (const t of cfg.trim().split(/\s+/)) {
      const m = t.match(/^\[(\w+)\]$/);
      if (m) {
        add(cfgOf(NOBLE[m[1]]));
        continue;
      }
      const k = t.match(/^(\d+)[spdfg](?:\{\d\/\d\})?(\d+)$/);
      if (k) cnt[+k[1] - 1] = (cnt[+k[1] - 1] ?? 0) + +k[2];
    }
  };
  add(c);
  return Array.from(cnt, (v) => v ?? 0);
}
/**
 * 電子配置 → 殻ごとの副殻の並び（['1s2'], ['2s2', '2p6'], …）。副殻は s・p・d・f・g の順。
 * 8p{1/2}2 のような分かれた副殻はそのまま残す
 */
export function shellParts(c: string, cfgOf: (z: number) => string): string[][] {
  const out: string[][] = [];
  const add = (cfg: string): void => {
    for (const t of cfg.trim().split(/\s+/)) {
      const m = t.match(/^\[(\w+)\]$/);
      if (m) {
        add(cfgOf(NOBLE[m[1]]));
        continue;
      }
      const k = t.match(/^(\d+)[spdfg]/);
      if (!k) continue;
      const n = +k[1] - 1;
      out[n] = [...(out[n] ?? []), t];
    }
  };
  add(c);
  const L = 'spdfg';
  return Array.from(out, (v) =>
    (v ?? []).sort((a, b) => L.indexOf(a.replace(/^\d+/, '')[0]) - L.indexOf(b.replace(/^\d+/, '')[0])),
  );
}
/** 殻ごとの電子の数の文（K 2・L 8・M 1） */
export const shellText = (sh: readonly number[]): string => sh.map((n, i) => `${SHELLS[i]} ${n}`).join('・');

/* ---------- 温度と圧力のつまみ（0〜1000 の位置） ---------- */
const TA = Math.asinh(10000);
/** 温度: asinh の目盛りで 0〜1 万 K */
export const pos2T = (p: number): number => Math.sinh((p / 1000) * TA);
export const T2pos = (T: number): number => (Math.asinh(T) / TA) * 1000;
/** 圧力: 10⁻¹⁵〜10³ atm の対数 */
export const PMIN = -15,
  PMAX = 3;
export const pos2P = (p: number): number => 10 ** (PMIN + ((PMAX - PMIN) * p) / 1000);
export const P2pos = (P: number): number => ((Math.log10(P) - PMIN) / (PMAX - PMIN)) * 1000;
/** 目盛りのすぐ近く（0.75 以内）に来たら、切りのよい値に合わせる */
export function snap(v: number, list: readonly number[], toPos: (x: number) => number, pos: number): number {
  for (const s of list) if (Math.abs(toPos(s) - pos) <= 0.75) return s;
  return v;
}

/** 温度の読み上げ（298.15 ケルビン（25.0 度）） */
export const tSpeech = (T: number): string =>
  `${+T.toPrecision(5)} ケルビン（${fmtC(T).replace('−', 'マイナス ').replace(' ℃', ' 度')}）`;
/** 圧力の読み上げ（1.00 気圧・3.0 かける 10 の マイナス 15 乗 気圧） */
export function pSpeech(P: number): string {
  if (P >= 0.01 && P < 1e4) return fmtP(P).replace(' atm', ' 気圧');
  const ex = Math.floor(Math.log10(P));
  return `${(P / 10 ** ex).toFixed(1)} かける 10 の ${ex < 0 ? `マイナス ${-ex}` : ex} 乗 気圧`;
}
