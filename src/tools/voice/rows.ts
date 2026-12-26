/** 子音の行と、口の動きの短い説明 */
import { type Cons, type Mora, parse } from './kana';

export const ROWS: readonly (readonly [string, string])[] = [
  ['a', 'あいうえお'],
  ['k', 'かきくけこ'],
  ['s', 'さしすせそ'],
  ['t', 'たちつてと'],
  ['n', 'なにぬねの'],
  ['h', 'はひふへほ'],
  ['m', 'まみむめも'],
  ['y', 'や ゆ よ'],
  ['r', 'らりるれろ'],
  ['w', 'わ    '],
  ['g', 'がぎぐげご'],
  ['z', 'ざじずぜぞ'],
  ['d', 'だ  でど'],
  ['b', 'ばびぶべぼ'],
  ['p', 'ぱぴぷぺぽ'],
];
export const V5 = ['a', 'i', 'u', 'e', 'o'] as const;
/** その行の、母音 v のかな（なければ空） */
export const kanaOf = (row: string, v: string): string =>
  (ROWS.find((r) => r[0] === row)?.[1] ?? '')[V5.indexOf(v as 'a')]?.trim() ?? '';
const HOW: Record<Cons, string> = {
  '': '',
  k: '舌の奥で\n閉じて開く',
  g: '舌の奥で\n閉じて開く',
  s: '舌の先の\nすき間の息',
  S: '舌の前の\nすき間の息',
  z: '舌の先の\nすき間の息',
  Z: '舌の前の\nすき間の息',
  t: '舌の先で\n閉じて開く',
  d: '舌の先で\n閉じて開く',
  C: '閉じてから\nすき間の息',
  T: '閉じてから\nすき間の息',
  n: '舌の先で\n閉じて鼻へ',
  h: 'のどの息',
  H: '舌の中ほどの\nすき間の息',
  F: '唇のすき間',
  b: '唇で\n閉じて開く',
  p: '唇で\n閉じて開く',
  m: '唇を閉じて\n鼻へ',
  y: '舌を上げた\n形から',
  r: '舌の先で\nはじく',
  w: '唇をすぼめた\n形から',
};
export const howOf = (m: Mora | undefined): string =>
  !m || m.v === '-' ? '' : m.v === 'N' ? '鼻へ抜く' : m.v === 'Q' ? '次の子音の\n形で待つ' : HOW[m.c];
/** 見本の文。text は高低の印つき（] のあとで下がる。空白は語の切れ目） */
export interface Sample {
  /** 選択欄に出す名前（なければ文そのもの） */
  name?: string;
  text: string;
}
export const GROUPS: readonly (readonly [string, readonly Sample[]])[] = [
  [
    'あいさつ',
    [
      { text: 'こんにちは' },
      { text: 'おはよう ございま]す' },
      { text: 'あり]がとう ございま]す' },
      { text: 'わたしは こ]えの もけいで]す' },
    ],
  ],
  [
    '質問',
    [{ text: 'これは な]んですか？' }, { name: 'そうですか。そうですか？', text: 'そ]うですか。 そ]うですか？' }],
  ],
  [
    '早口言葉',
    [
      { text: 'なま]むぎ なま]ごめ なまた]まご' },
      { text: 'すももも ももも もものうち' },
      { text: 'にわに]は に]わ にわとりがいる' },
      { text: 'とうきょう と]っきょ きょか]きょく' },
    ],
  ],
  [
    'ことわざ・俳句',
    [
      { text: 'さ]るも き]から おち]る' },
      { text: 'いしのうえ]にも さんねん' },
      { name: 'ふるいけや かわず とびこむ みずの おと（芭蕉）', text: 'ふるいけや、 かわずとびこ]む みずのおと]' },
      { name: 'いろは にほへと ちりぬるを（いろは歌）', text: 'いろ]は にお]えど、 ちりぬ]るを' },
    ],
  ],
  [
    '高さで変わる言葉',
    [
      { name: '雨と飴', text: 'あ]めが ふ]る。 あめをなめ]る。' },
      { name: '箸と橋と端', text: 'は]しで たべ]る。 はし]を わたる。 はしをある]く。' },
      { name: '牡蠣と柿', text: 'か]きを たべ]る。 かきをたべ]る。' },
    ],
  ],
  [
    '長さで変わる言葉',
    [
      { name: '着て・切って・聞いて', text: 'きて、 き]って、 きいて' },
      { name: '美容院と病院', text: 'びよ]ういん、 びょういん' },
    ],
  ],
  ['母音だけ', [{ text: 'あいう]えお' }, { text: 'あお]い いえ]' }]],
  [
    '子音のちがい',
    [
      { name: 'ぱ・ば・ま', text: 'ぱ]ぱ、 ば]ば、 ま]ま' },
      { name: 'さ行とざ行', text: 'さしす]せそ、 ざじず]ぜぞ' },
      { name: '6 種類の「ん」', text: 'しんぶん、 し]んねん、 ばんち、 しんごう、 しんあい' },
    ],
  ],
];
/** 高低の印を外した文と、拍ごとの高低 */
export function sample(s: Sample): [string, string] {
  let high = '';
  for (const w of s.text.split(/\s+/)) {
    const n = (x: string): number => parse(x).list.filter((m) => m.v !== '-').length,
      [a, b] = w.split(']'),
      all = n(w.replace(']', '')),
      k = b === undefined ? all : n(a);
    for (let i = 0; i < all; i++) high += (k === 1 && b !== undefined ? i === 0 : i > 0 && i < k) ? '1' : '0';
  }
  return [s.text.replaceAll(']', ''), high];
}
export const TEXTS: readonly (readonly [string, string])[] = GROUPS.flatMap((g) => g[1].map(sample));
export const one = (k: string): Mora => ({ ...parse(k).list[0], hi: true });
