/** 映像の下に出す短い文 */
import type { Press } from './desk';
import type { Beat } from './flow';
import { FACE, isDigit } from './keys';
import { type Ev, N } from './machine';

export const bits = (v: number): string => v.toString(2).padStart(4, '0');

const PLACES = ['一', '十', '百', '千', '一万', '十万', '百万', '千万', '一億'];
/** レジスタの i けた目が何の位か。e は小数点より下のけた数 */
export function placeName(i: number, e: number): string {
  const p = N - 1 - i - e;
  return p < 0 ? `小数第 ${-p} 位` : `${PLACES[p] ?? ''}の位`;
}
/** 加算器を通した回数 */
export function tally(evs: readonly Ev[]): { add: number; sub: number } {
  const n = { add: 0, sub: 0 };
  for (const { t } of evs) if (t === 'add' || t === 'sub') n[t]++;
  return n;
}
/** 実際の速さで押した後の 1 行 */
export function pressLine(p: Press | null, error: 'over' | 'zero' | null): string {
  if (error) return `${error === 'zero' ? '0 では割れません' : '8 けたを超えました'}。C で戻ります`;
  if (!p) return 'キーを押すと計算できます';
  if (isDigit(p.key)) return `${p.key} → ${bits(Number(p.key))}`;
  const { add, sub } = tally(p.evs),
    n = [add && `足し算 ${add} 回`, sub && `引き算 ${sub} 回`].filter(Boolean).join('・');
  return n ? `${n}・約 ${Number(p.secs.toPrecision(1))} 秒` : '';
}
/** ゆっくり再生の 1 行 */
export function caption(b: Beat): string {
  switch (b.kind) {
    case 'scan':
      return `D${b.d} の走査で「${FACE[b.key]}」のキーを検出`;
    case 'code':
      return isDigit(b.key) ? `「${b.key}」を BCD の ${bits(Number(b.key))} へ` : `「${FACE[b.key]}」の手順を開始`;
    case 'light':
      return b.error ? 'エラーの点滅' : '7 セグメントの形に変換';
    case 'ev':
      return b.step ? passLine(b.ev, b.at) : moveLine(b.ev);
  }
}
/** 足し算と引き算では位の名前、くり返しでは何回目か */
function passHead(ev: Ev, i: number): string {
  if (ev.why === 'add' || ev.why === 'sub') return placeName(i, ev.s.A.e);
  return `${ev.n} 回目の${ev.t === 'add' ? '足し算' : '引き算'}`;
}
function passLine(ev: Ev, at: number): string {
  const s = ev.d?.[at];
  if (!s || ev.t === 'cmp') return '引けるかどうかの確認';
  const c = ev.d?.[at - 1]?.carry,
    head = passHead(ev, s.i);
  if (ev.t === 'add')
    return `${head}: ${s.x} + ${s.y}${c ? ' + 桁上がり 1' : ''} = ${s.x + s.y + (c ?? 0)}${s.carry ? '（桁上がり）' : ''}`;
  return `${head}: ${s.carry ? '10 + ' : ''}${s.x} − ${s.y}${c ? ' − 桁借り 1' : ''} = ${s.out}`;
}
const MOVE: Readonly<Record<Ev['why'], string>> = {
  key: '',
  align: '',
  clear: '表示を消去',
  point: '次の数字から小数点以下',
  minus: '次の数の符号を負に',
  ce: '入れた数を消去',
  justify: 'A を左詰め',
  load: '左の数を A、右の数を B へ',
  order: '大きいほうを A に入れ替え',
  add: '',
  sub: '',
  muladd: '',
  divsub: '',
  divtest: '',
  mulcopy: '先に入れた数を C へ移し、A を 0 に',
  mulnext: 'A と C を右へずらし、次のけたへ',
  divcopy: '割られる数を C へ移し、A を 0 に',
  divnext: '引けないので、A と C を左へ',
  norm: '答えを 8 けたに調整',
  keep: '答えを C に保持',
  over: '8 けたを超過',
  zero: '割る数が 0 なので中止',
  show: 'A を右詰め',
  mark: 'B を小数点の位置の印に使用',
};
function moveLine(ev: Ev): string {
  if (ev.why === 'key') return ev.t === 'shl' ? 'A を左へ 1 けた移動' : '新しい数字を A の右端へ';
  if (ev.why === 'align')
    return ev.t === 'swap' ? '小数点をそろえるために A と B を交換' : '小数点がそろうまで A を右へ';
  return MOVE[ev.why];
}
/** 動きに当たる「しくみ」の工程の番号。当たる工程がなければ 0 */
export function howNo(b: Beat): number {
  if (b.kind === 'scan') return 1;
  if (b.kind === 'code') return isDigit(b.key) ? 2 : 0;
  if (b.kind === 'light') return 7;
  if (/^(mul|div)/.test(b.ev.why)) return 6;
  if (!b.step) return 0;
  return b.ev.t === 'sub' || b.ev.t === 'cmp' ? 5 : b.step.fix ? 4 : 3;
}
