/** 音の変わり方の一覧。選ぶと、その変化の分だけ図と調整が出る */
import type { ParamDef } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';
import { AZI, BIAS, DIRT, DROP, DUB, FOLD, GAP, LEVEL, LOW, PRINT, WOW } from './params';
import { STD, type Tape } from './tape';

export type CauseId =
  | 'none'
  | 'level'
  | 'low'
  | 'bias'
  | 'gap'
  | 'dirt'
  | 'azi'
  | 'wow'
  | 'drop'
  | 'fold'
  | 'print'
  | 'dub';
/** 図の幅の分のテープが通り過ぎる時間 [s]。どの変化でも同じにして、見た目の速さをそろえる */
export const PASS = 7;
/** デッキの中の、変化が起きる所 */
export type Place = 'all' | 'head' | 'capstan' | 'tape' | 'reel';

/** 調整する値 */
interface Knob {
  def: ParamDef;
  /** 値の入る所 */
  key: keyof Tape;
  /** 値を key の単位に直す倍率 */
  per?: number;
  /** 実物に近い値。def.v はこれより強い。def.v が実物でもありうる値なら書かない */
  real?: number;
}
export interface Cause {
  id: CauseId;
  name: string;
  /** メニューの説明と、いつ起きるか */
  note: string;
  when: string;
  place: Place;
  knob?: Knob;
  /** 図に出す長さ [s] */
  span: number;
  /** 図では高い音だけを見せるか */
  high?: boolean;
  /** 図の中の一言 */
  say: string;
  /** この値を超えたときの一言 */
  over?: readonly [number, string];
}

export const CAUSES: readonly Cause[] = [
  {
    id: 'none',
    name: 'ふつうのテープ',
    note: '調整の合ったデッキで録音・再生する',
    when: '',
    place: 'all',
    span: 0.012,
    say: '磁気の向きと強さが音の波形を写している',
  },
  {
    id: 'level',
    name: '録音レベルが高すぎる',
    note: '磁気が飽和して音が歪む',
    when: '録音時',
    place: 'head',
    knob: { def: LEVEL, key: 'level', real: 6 },
    span: 0.012,
    say: '大きい音の磁気が上限に達して飽和する',
  },
  {
    id: 'low',
    name: '録音レベルが低すぎる',
    note: 'テープのヒスノイズが目立つ',
    when: '録音時',
    place: 'head',
    knob: { def: LOW, key: 'level', real: -12 },
    span: 0.012,
    say: '弱い磁気が磁性体のノイズに埋もれる',
  },
  {
    id: 'bias',
    name: 'バイアスが合わない',
    note: '弱いと歪み、強いと高い音が減る',
    when: '録音時',
    place: 'head',
    knob: { def: BIAS, key: 'bias', real: 80 },
    span: 0.012,
    say: '弱いバイアスでは小さい音の磁気が残らない',
    over: [100, '強すぎるバイアスで高い音の磁気が弱まる'],
  },
  {
    id: 'gap',
    name: 'ヘッドのすき間が広い',
    note: '細かい磁気の縞が打ち消し合い、高い音が消える',
    when: '再生時',
    place: 'head',
    knob: { def: GAP, key: 'gap', real: 3 },
    span: 0.0011,
    high: true,
    say: '向きの違う磁気がすき間に一緒に入り、打ち消し合う',
  },
  {
    id: 'dirt',
    name: 'ヘッドの汚れ',
    note: 'テープが浮き、音がこもる',
    when: '再生時',
    place: 'head',
    knob: { def: DIRT, key: 'space', real: 1 },
    span: 0.0016,
    high: true,
    say: '細かい磁気の縞ほど離れたヘッドまで届かない',
  },
  {
    id: 'azi',
    name: 'ヘッドの傾き',
    note: '録音時と角度が違い、高い音が減る',
    when: '再生時',
    place: 'head',
    knob: { def: AZI, key: 'azi', per: 60, real: 0.1 },
    span: 0.0016,
    high: true,
    say: '傾いたすき間がいくつもの縞を一度に読む',
  },
  {
    id: 'wow',
    name: '回転むら',
    note: 'テープの速さが揺れ、音の高さが揺れる',
    when: '再生時',
    place: 'capstan',
    knob: { def: WOW, key: 'wow', real: 0.2 },
    span: PASS,
    say: '速く送ると音が高く、遅く送ると低くなる',
  },
  {
    id: 'drop',
    name: '磁性体のはがれ',
    note: 'はがれた部分で音が途切れる',
    when: '保管と扱い',
    place: 'tape',
    knob: { def: DROP, key: 'drop', real: 10 },
    span: 0.16,
    say: '磁性体のはがれた部分には読み取る磁気がない',
  },
  {
    id: 'fold',
    name: 'しわ',
    note: 'しわの部分だけヘッドから浮く',
    when: '保管と扱い',
    place: 'tape',
    knob: { def: FOLD, key: 'fold', real: 10 },
    span: 0.16,
    say: 'しわの山がヘッドから離れ、音がこもる',
  },
  {
    id: 'print',
    name: '転写',
    note: '無音の部分に前後の音がかすかに聞こえる',
    when: '保管と扱い',
    place: 'reel',
    knob: { def: PRINT, key: 'print', real: -55 },
    span: PASS,
    say: '巻いて重なった隣の層へ大きい音の磁気が移る',
  },
  {
    id: 'dub',
    name: 'ダビングの繰り返し',
    note: 'ダビングのたびに高い音が減り、ノイズが増える',
    when: '保管と扱い',
    place: 'all',
    knob: { def: DUB, key: 'dub' },
    span: 0.0024,
    high: true,
    say: '前のテープのノイズやこもりも一緒に録音される',
  },
];
export const causeOf = (id: CauseId): Cause => CAUSES.find((c) => c.id === id) ?? CAUSES[0];
export const CAUSE_ITEMS: readonly PickItem<CauseId>[] = CAUSES.map((c) => ({
  v: c.id,
  name: c.name,
  note: c.note,
  tag: c.when,
}));

/** 写すときに使う、少しずれた別のデッキ。仮の値 */
const COPY_DECK: Partial<Tape> = { azi: 6, wow: 0.1, gap: 2.4 };
/** 変化 c の値を v にしたテープ */
export function tapeOf(c: Cause, v: number): Tape {
  const { knob } = c;
  if (!knob) return STD;
  return { ...STD, ...(c.id === 'dub' && v > 0 ? COPY_DECK : {}), [knob.key]: v * (knob.per ?? 1) };
}
/** 値 v が、実物に近い値より、ふつうのテープから離れているか */
export function strong(k: Knob, v: number): boolean {
  if (k.real === undefined) return false;
  const way = Math.sign(k.def.v - k.real),
    /* バイアスのように両側へずれる値は、ふつうの値からの離れ方で比べる */
    usual = STD[k.key] / (k.per ?? 1),
    side = k.key === 'bias' ? Math.abs(v - usual) - Math.abs(k.real - usual) : way * (v - k.real);
  return side > 1e-9;
}
/** 図の中の一言 */
export const sayOf = (c: Cause, v: number): string => (c.over && v > c.over[0] ? c.over[1] : c.say);
