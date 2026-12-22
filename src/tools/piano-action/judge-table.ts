/**
 * 整調の値ごとに、打鍵がうまくいくか（ほかの値は標準）。bun run data:piano-action-table で作る。手で書き換えない。
 * 「値:強く・弱く・連打」の順で、- は正常、b はブロッキング、m は空振り、2 は 2 度打ち、f は連打できない、s は押し直す間によっては連打できない
 */
import type { Trouble, Verdict } from './judge';
import type { RegKey } from './params';

const RAW: Record<RegKey, string> = {
  dip: '8:-2f 8.5:--f 9:--- 9.5:--- 10:--- 10.5:--- 11:--- 11.5:--s 12:--f',
  blow: '40:--s 42:--- 44:--s 45:--- 46:--- 47:--- 48:--- 49:--- 50:--- 52:--- 54:--- 56:m-m',
  letoff: '-1:bbb -0.5:bbb 0:bbb 0.5:bbb 1:b-b 1.5:b-b 2:--- 2.5:--- 3:--- 4:--- 5:--- 6:--- 8:--- 10:--- 12:---',
  drop: '0:--- 0.5:--- 1:--- 1.5:--- 2:--- 2.5:--- 3:--- 3.5:--- 4:--- 5:--- 6:--- 8:--- 10:---',
  check: '8:--- 10:--- 12:--- 14:--- 15:--- 16:--- 18:--- 20:--- 25:--s 30:--f 35:--f 40:--f 45:--f',
  spring:
    '5:--f 10:--f 20:--s 30:--s 40:--f 50:--f 60:--- 70:--- 80:--- 90:--- 100:--- 110:--- 120:--- 140:--- 160:--- 180:--- 200:---',
};
const MEAN: Record<string, Trouble> = { '-': '', b: 'block', m: 'miss', 2: 'hit2', f: 'fail', s: 'shaky' };
const read = (s: string): [number, Verdict][] =>
  s.split(' ').map((c) => {
    const [x, v] = c.split(':');
    return [Number(x), [MEAN[v[0]], MEAN[v[1]], MEAN[v[2]]]];
  });
export const TABLE = Object.fromEntries(Object.entries(RAW).map(([k, s]) => [k, read(s)])) as Record<
  RegKey,
  [number, Verdict][]
>;
