/** かなの文を、拍（モーラ）の並びに直す（DOM に依存しない） */
import type { Form, Vowel } from './vowels';

export type Cons =
  | ''
  | 'k'
  | 'g'
  | 's'
  | 'S'
  | 'z'
  | 'Z'
  | 't'
  | 'C'
  | 'T'
  | 'd'
  | 'n'
  | 'h'
  | 'H'
  | 'F'
  | 'b'
  | 'p'
  | 'm'
  | 'y'
  | 'r'
  | 'w';
export interface Mora {
  /** 画面に出すかな */
  kana: string;
  c: Cons;
  /** 拗音（きゃ など）: 子音のあとに「い」の形を通る */
  pal: boolean;
  /** 母音。N は撥音、Q は促音、- は休み */
  v: Vowel | 'N' | 'Q' | '-';
  /** 休みの長さ（拍） */
  rest: number;
  /** 高いか（アクセント） */
  hi: boolean;
  /** 文の終わりで上げる */
  ask?: boolean;
  /** 前に語の切れ目（空白か休み）がある */
  br?: boolean;
  /** 前の母音をそのまま伸ばす（長音） */
  long?: boolean;
  /** 母音を声なしで出す（無声化） */
  mute?: boolean;
  /** 母音の形を直に決めるとき */
  f?: Form;
}
/** 声を使わない子音 */
export const VLESS: ReadonlySet<Cons> = new Set<Cons>(['k', 's', 'S', 't', 'C', 'T', 'h', 'H', 'F', 'p']);
const ROW: Record<string, [Cons, string]> = {
  '': ['', 'あいうえお'],
  k: ['k', 'かきくけこ'],
  g: ['g', 'がぎぐげご'],
  s: ['s', 'さ すせそ'],
  z: ['z', 'ざ ずぜぞ'],
  t: ['t', 'た  てと'],
  d: ['d', 'だ  でど'],
  n: ['n', 'なにぬねの'],
  h: ['h', 'は  へほ'],
  b: ['b', 'ばびぶべぼ'],
  p: ['p', 'ぱぴぷぺぽ'],
  m: ['m', 'まみむめも'],
  y: ['y', 'や ゆ よ'],
  r: ['r', 'らりるれろ'],
  w: ['w', 'わ    '],
};
const V: Vowel[] = ['a', 'i', 'u', 'e', 'o'],
  ONE = new Map<string, [Cons, Vowel]>();
for (const [c, s] of Object.values(ROW)) for (const [i, k] of [...s].entries()) if (k !== ' ') ONE.set(k, [c, V[i]]);
for (const [k, c, v] of [
  ['し', 'S', 'i'],
  ['ち', 'C', 'i'],
  ['つ', 'T', 'u'],
  ['じ', 'Z', 'i'],
  ['ぢ', 'Z', 'i'],
  ['づ', 'z', 'u'],
  ['ひ', 'H', 'i'],
  ['ふ', 'F', 'u'],
  ['を', '', 'o'],
  ['ゔ', 'b', 'u'],
  ['ゐ', '', 'i'],
  ['ゑ', '', 'e'],
] as const)
  ONE.set(k, [c, v]);
/** 小さいかなが付いたときの子音の変わり方 */
const PAL: Partial<Record<Cons, Cons>> = { h: 'H' },
  SMALL: Record<string, Vowel> = { ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' },
  YA: Record<string, Vowel> = { ゃ: 'a', ゅ: 'u', ょ: 'o' };
/** 前の字に付けて読めない小さいかなは、大きいかなとして読む */
const FULL: Record<string, string> = {
  ぁ: 'あ',
  ぃ: 'い',
  ぅ: 'う',
  ぇ: 'え',
  ぉ: 'お',
  ゃ: 'や',
  ゅ: 'ゆ',
  ょ: 'よ',
  ゎ: 'わ',
  ゕ: 'か',
  ゖ: 'け',
};
/** ひらがなにそろえる。1 字で書いた濁点・半濁点は前の字へ付け、付かなければ捨てる */
export const hira = (s: string): string =>
  s
    .replace(/゛/g, '\u3099')
    .replace(/゜/g, '\u309a')
    .normalize('NFKC')
    .replace(/\u3099|\u309a/g, '')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** 「う」を伸ばす音にしない語: 動詞の終わりの「う」と、助詞「の」のあとの語の頭（「うえ」「うち」など。「きのう」は除く） */
const OU =
  /(?<=おも|かよ|さそ|まよ)う(?!び)|(?<=[ぁ-がぎ-ん]の)う(?=ち|え|た|で|しろ|み[のをへにがは])|(?<=きの)う(?=え[にのへ])/g;
/** 語の終わりの形と、その高低（岡田 1991 の決まりのうち、文末によく出るもの） */
const TAIL: readonly (readonly [RegExp, string])[] = [
  [/ませんでした(か|ね|よ)?$/, '110000'],
  [/(です|ます)(か|ね|よ)?$/, '10'],
  [/(でした|ました)(か|ね|よ)?$/, '100'],
  [/ません(か)?$/, '110'],
  [/ましょー?う?$/, '110'],
];
/** 読めない文字があれば bad に入れる。high は拍ごとの高低（1・0 の並び。なければ語の終わりの形から決める） */
export function parse(text: string, high = ''): { list: Mora[]; bad: string } {
  const list: Mora[] = [];
  let bad = '',
    gap = true;
  /* あいさつの「は」は「わ」と読む */
  const s = hira(text)
      .replace(/こんにちは|こんばんは/g, (k) => `${k.slice(0, -1)}わ`)
      /* 3 文字以上の語の終わりの「は」「へ」と「では」「には」「とは」は、助詞として「わ」「え」と読む（笑い声の「あはは」は除く） */
      .replace(/([ぁ-んー]{2}|(?<![ぁ-んー])[でにと])([はへ])(?=[\s、,。.?？!！]|$)/g, (k, a: string, b: string) =>
        b === 'へ' ? `${a}え` : a.endsWith('は') ? k : `${a}わ`,
      ),
    keep = new Set([...s.matchAll(OU)].map((m) => m.index));
  for (let q = 0; q < s.length; q++) {
    const k = s[q],
      last = list.at(-1),
      one = ONE.get(k),
      put = (m: Pick<Mora, 'kana' | 'c' | 'v'> & Partial<Mora>): void => {
        list.push({ pal: false, rest: 0, hi: true, ...(gap && m.v !== '-' ? { br: true } : {}), ...m });
        gap = m.v === '-';
      };
    if (one) {
      const [c, v] = one,
        /* 同じ母音の続き・「おう」・「えい」は、前の母音を伸ばして読む。伸ばした音のあとは伸ばさない（「けいえい」） */
        long =
          !gap &&
          last &&
          !last.long &&
          c === '' &&
          k !== 'を' &&
          'aiueo'.includes(last.v) &&
          last.v !== '-' &&
          !keep.has(q) &&
          (last.v === v || (last.v === 'o' && v === 'u') || (last.v === 'e' && v === 'i'));
      put(long ? { kana: k, c, v: last.v, long } : { kana: k, c, v });
    } else if (k in YA && last && last.v !== '-' && (last.v === 'i' || 'ふてで'.includes(last.kana))) {
      last.pal = !['S', 'C', 'Z'].includes(last.c);
      last.c = PAL[last.c] ?? last.c;
      last.v = YA[k];
      last.kana += k;
    } else if (k in SMALL && last && last.v === SMALL[k] && last.kana !== 'う') {
      /* 「ねぇ」のように同じ母音が続くときは、伸ばす音にする */
      put({ kana: k, c: '', v: last.v, long: true });
    } else if (k in SMALL && last && last.kana !== 'ー' && 'aiueo'.includes(last.v)) {
      if (last.kana === 'う') last.c = 'w';
      if ('てで'.includes(last.kana)) last.c = last.kana === 'て' ? 't' : 'd';
      last.v = SMALL[k];
      last.kana += k;
      /* 「ノルウェー」の「う」は、小さい「ぇ」が付くまでは伸ばす音に見える */
      last.long = false;
    } else if (k === 'ん') put({ kana: k, c: '', v: 'N' });
    else if (k === 'っ') put({ kana: k, c: '', v: 'Q' });
    else if (/[ー〜~]/.test(k)) {
      if (last && last.v !== '-' && last.v !== 'Q')
        put({ kana: 'ー', c: '', v: last.v, ...(last.v === 'N' ? {} : { long: true }) });
    } else if (/[、,・]/.test(k)) {
      if (last && last.v !== '-') put({ kana: '、', c: '', v: '-', rest: 1.6, hi: false });
    } else if (/[。.!！？?\n]/.test(k)) {
      const said = list.findLast((m) => m.v !== '-');
      if (said && /[?？]/.test(k)) said.ask = true;
      if (last && last.v !== '-') put({ kana: /[?？]/.test(k) ? '？' : '。', c: '', v: '-', rest: 2.6, hi: false });
    } else if (/\s/.test(k)) gap = true;
    else if (/[「」『』()（）]/.test(k)) continue;
    else {
      const m = ONE.get(FULL[k]);
      if (m) put({ kana: k, c: m[0], v: m[1] });
      else bad += k;
    }
  }
  /* 高低: 指定がなければ、語ごとに 1 拍目を低く、あとを高くする（平板）。文末の形は高低も決める */
  let n = 0;
  for (let i = 0; i < list.length; ) {
    let e = i + 1;
    while (e < list.length && !list[e].br && list[e].v !== '-') e++;
    if (list[i].v !== '-') {
      const w = list.slice(i, e),
        t = w.map((m) => m.kana).join(''),
        hit = TAIL.map(([x, y]) => [x.exec(t), y] as const).find((x) => x[0]);
      let low = w.length;
      if (hit?.[0]) low = w.length - [...t.slice(hit[0].index).replace(/[ゃゅょ]/g, '')].length + hit[1].indexOf('0');
      w.forEach((m, j) => {
        m.hi = high[n] ? high[n] === '1' : j > 0 && j < low;
        n++;
      });
    } else list[i].hi = false;
    i = e;
  }
  /* 無声化: 声を使わない子音にはさまれた「い」「う」と、文末の低い「す」。高さが下がる直前の拍と、続けて 2 つ目は除く（岡田 1991） */
  list.forEach((m, i) => {
    const next = list[i + 1],
      prev = list[i - 1],
      end = !next || next.v === '-';
    if ((m.v !== 'i' && m.v !== 'u') || !VLESS.has(m.c) || m.pal || m.ask || prev?.mute || (m.hi && !end && !next.hi))
      return;
    if (end ? m.c === 's' && !m.hi && !!prev && prev.v !== '-' : VLESS.has(next.c) && !next.br) m.mute = true;
  });
  return { list, bad };
}
