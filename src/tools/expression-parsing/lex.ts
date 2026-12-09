/** 式の字句解析。文字の列をトークンに分け、1 手ずつ記録する */

import { type Op, SYM } from './defs';

export type TokKind = 'num' | 'op' | 'neg' | '(' | ')';
export interface Tok {
  t: TokKind;
  txt: string;
  v?: number;
  op?: Op;
  /** 省略した × を補った字句 */
  imp?: boolean;
}
export interface LexFrame {
  /** 読んでいる文字の範囲 */
  ci: number;
  cj: number;
  /** ここまでにできた字句の数 */
  n: number;
  say: string;
  /** 今できた字句 */
  hot: number;
  bad: boolean;
}
export function lexIt(src: string): { s: string; toks: Tok[]; F: LexFrame[]; err: string | null } {
  const s = src.normalize('NFKC').replace(/\*\*/g, '^').replace(/[×✕]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
  const toks: Tok[] = [],
    F: LexFrame[] = [];
  let err: string | null = null;
  const snap = (ci: number, cj: number, say: string, hot = -1, bad = false) => {
    F.push({ ci, cj, n: toks.length, say, hot, bad });
  };
  const prevVal = (): boolean => {
    const p = toks[toks.length - 1];
    return !!p && (p.t === 'num' || p.t === ')');
  };
  const add = (t: Tok): number => toks.push(t) - 1;
  const implied = (): number => add({ t: 'op', op: '·', imp: true, txt: '×' });
  snap(-1, -1, '左から 1 文字ずつ読み取り');
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === ' ') {
      snap(i, i, '空白を読み飛ばし');
      i++;
    } else if (/[0-9.]/.test(c)) {
      let j = i;
      while (j + 1 < s.length && /[0-9.]/.test(s[j + 1])) {
        snap(i, j, `${s.slice(i, j + 1)} → まだ数の途中`);
        j++;
      }
      const txt = s.slice(i, j + 1),
        v = Number(txt);
      if (Number.isNaN(v)) {
        err = `${txt} は読めない数`;
        snap(i, j, `エラー: ${err}`, -1, true);
        break;
      }
      if (toks[toks.length - 1]?.t === ')') snap(i, i, ') の後の × を補う', implied());
      snap(i, j, `${txt} で 1 つの数`, add({ t: 'num', v, txt }));
      i = j + 1;
    } else if ('+-*/^'.includes(c)) {
      if (c === '-' && !prevVal()) snap(i, i, '− は符号', add({ t: 'neg', op: 'neg', txt: '−' }));
      else {
        const op = c as Op;
        snap(i, i, `${SYM[op]} は演算子`, add({ t: 'op', op, txt: SYM[op] }));
      }
      i++;
    } else if (c === '(' || c === ')') {
      if (c === '(' && prevVal()) snap(i, i, '( の前の × を補う', implied());
      snap(i, i, `${c} は括弧`, add({ t: c, txt: c }));
      i++;
    } else {
      err = `${c} は読めない文字`;
      snap(i, i, `エラー: ${err}`, -1, true);
      break;
    }
  }
  if (!err) snap(s.length, s.length, `字句 ${toks.length} 個`);
  return { s, toks, F, err };
}
