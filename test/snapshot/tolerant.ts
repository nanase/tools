/**
 * スナップショットを、数の許容誤差つきで照合する。
 *
 * 同じ計算でも、Math.sin・exp・pow などの最後のビットは CPU と OS で違う（arm64 と x64、macOS と Linux）。
 * そこで、スナップショットの文字列を「数」と「数を除いた骨格」に分ける。骨格は完全に一致させ、数は相対 REL まで違ってよいとする。
 * 許容内の数は期待値に置き換えてから toMatchFileSnapshot に渡すので、差分には許容を超えた数だけが出る。-u で書き直しても、許容内の数は変わらない
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect } from 'vitest';

/** 数の相対の許容誤差の既定値。環境の差（1e-9〜1e-7）は吸収し、計算の変更（多くは 1e-6 より大きい）は拾う */
export const REL = 1e-6;

/**
 * 16 進のハッシュ（英字と数字が混ざる 6 文字以上）か、数。ハッシュは数として読まず、骨格に残す
 */
const TOKEN = /\b(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{6,}\b|-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/g;
const isHash = (t: string): boolean => /[a-f]/.test(t) && !/^-?[\d.]+e[+-]?\d+$/.test(t);

/** 文字列の中の数を、現れた順に返す */
export function numbersIn(s: string): number[] {
  const out: number[] = [];
  for (const m of s.matchAll(TOKEN)) if (!isHash(m[0])) out.push(Number(m[0]));
  return out;
}

/** 数を # に置き換えた骨格 */
export const skeleton = (s: string): string => s.replace(TOKEN, (t) => (isHash(t) ? t : '#'));

/** 先頭から骨格で n 文字ぶん。数の長さが変わっても切れ目が動かず、数の途中でも切らない */
export function headOf(s: string, n: number): string {
  let out = '',
    k = 0,
    last = 0;
  for (const m of s.matchAll(TOKEN)) {
    const text = s.slice(last, m.index);
    if (k + text.length >= n) return out + text.slice(0, n - k);
    out += text + m[0];
    k += text.length + (isHash(m[0]) ? m[0].length : 1);
    last = m.index + m[0].length;
    if (k >= n) return out;
  }
  return out + s.slice(last, last + n - k);
}

/**
 * 数だけが並ぶ配列（[] と、要約の {min … max …}）の中では、配列の最大の絶対値の GROUP_REL までの差も許す。
 * 環境の差による誤差はその値ではなく、配列の大きな値に比例して出るため（0 に近い要素や、打ち消し合う平均）
 */
export const GROUP_REL = 1e-8;

const PIECE = new RegExp(`${TOKEN.source}|[[\\]{}:"]`, 'g');

/** 行の中の数（ハッシュを除く）ごとに、比べるときの尺度（属する配列の最大の絶対値。配列の外なら 0）を返す */
function scales(line: string): number[] {
  type Group = { idx: number[]; max: number; mixed: boolean };
  const stack: Group[] = [],
    nums: number[] = [],
    out: number[] = [];
  const close = (g: Group | undefined): void => {
    if (g && !g.mixed) for (const i of g.idx) out[i] = g.max;
  };
  for (const m of line.matchAll(PIECE)) {
    const t = m[0],
      top = stack[stack.length - 1];
    if (t === '[' || t === '{') stack.push({ idx: [], max: 0, mixed: false });
    else if (t === ']' || t === '}') close(stack.pop());
    else if (t === ':' || t === '"') {
      if (top) top.mixed = true;
    } else if (!isHash(t)) {
      const v = Number(t);
      out.push(0);
      nums.push(v);
      if (top) {
        top.idx.push(nums.length - 1);
        if (Number.isFinite(v)) top.max = Math.max(top.max, Math.abs(v));
      }
    }
  }
  return out;
}

/**
 * 許容。rel は数ごとの相対、group は属する配列の最大の絶対値に対する割合。
 * 節ごとに広げた許容（環境の差が育つ計算）では、整数の字面どうし（個数・番号・回数）は広げずにそのまま比べる
 */
interface Tol {
  rel: number;
  group: number;
  wide: boolean;
}
const BASE: Tol = { rel: REL, group: GROUP_REL, wide: false };
const tolOf = (t: Tolerance | undefined): Tol =>
  t === undefined ? BASE : typeof t === 'number' ? { rel: t, group: t, wide: true } : { ...t, wide: true };
const INT = /^-?\d+$/;

const close = (a: number, b: number, tol: Tol, scale: number): boolean =>
  a === b ||
  (Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.abs(a - b) <= Math.max(tol.rel * Math.max(Math.abs(a), Math.abs(b)), tol.group * scale));

/** 骨格が同じ行どうしで、許容内の数を期待値の字面に置き換える。骨格が違えば受け取った行のまま */
function mergeLine(exp: string, got: string, tol: Tol): string {
  if (exp === got || skeleton(exp) !== skeleton(got)) return got;
  const want = [...exp.matchAll(TOKEN)].map((m) => m[0]).filter((t) => !isHash(t)),
    scale = scales(exp);
  let i = 0;
  return got.replace(TOKEN, (t) => {
    if (isHash(t)) return t;
    const k = i++,
      w = want[k];
    if (tol.wide && INT.test(w) && INT.test(t)) return t;
    /* 1e999 のように Infinity になる字面は、数でなく文字として比べる */
    const a = Number(w),
      b = Number(t);
    return Number.isFinite(a) && Number.isFinite(b) && close(a, b, tol, scale[k]) ? w : t;
  });
}

/** 「## 題」で区切った節。同じ題が続けて出たら、2 つ目からは番号を付けて分ける */
function sections(s: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let cur: string[] = [];
  out.set('', cur);
  for (const line of s.split('\n')) {
    if (line.startsWith('## ')) {
      cur = [];
      let key = line;
      for (let n = 2; out.has(key); n++) key = `${line}\u0000${n}`;
      out.set(key, cur);
    }
    cur.push(line);
  }
  if (!out.get('')?.length) out.delete('');
  return out;
}

/**
 * 節の題（「## 」の後ろ）ごとに広げる許容。書いていない節は REL と GROUP_REL。
 * 数 t なら rel と group をどちらも t にする。group を別に決めるときは { rel, group } で渡す
 */
export type Tolerance = number | { readonly rel: number; readonly group: number };
export type Tolerances = Readonly<Record<string, Tolerance>>;

/**
 * 期待値に、受け取った文字列の許容内の数を寄せる。節（## 題）ごとに、行の数が同じなら行どうしを比べる。
 * 行の数が違う節と、期待値に無い節は受け取ったまま
 */
export function mergeTolerant(expected: string, received: string, per: Tolerances = {}): string {
  const exp = sections(expected);
  const parts: string[] = [];
  for (const [key, lines] of sections(received)) {
    const e = exp.get(key),
      title = key.slice(3).split('\u0000')[0],
      tol = tolOf(Object.hasOwn(per, title) ? per[title] : undefined);
    parts.push((e && e.length === lines.length ? lines.map((l, i) => mergeLine(e[i], l, tol)) : lines).join('\n'));
  }
  return parts.join('\n');
}

/** toMatchFileSnapshot の代わり。path はテストのファイルからの相対 */
export async function matchTolerant(received: string, path: string, per: Tolerances = {}): Promise<void> {
  const file = resolve(dirname(expect.getState().testPath ?? ''), path);
  const merged = existsSync(file) ? mergeTolerant(readFileSync(file, 'utf8'), received, per) : received;
  await expect(merged).toMatchFileSnapshot(path);
}
