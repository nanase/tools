/**
 * 語の検査の規則。避ける語と使う語は design/wording.md の表から読み、ここには語の探し方だけを書く。
 *
 * 表の語をそのまま探せばよいときは、ここに書かなくてよい（「・」で区切った語をそれぞれ探す）。
 * 活用する語と、別の語の一部に当たる語だけ、表の 1 列目と同じ名前で正規表現を足す
 */
import type { Kind } from './extract';

export const WORDING = 'design/wording.md';

/** error は止める語、note は文脈で決める語 */
export type Level = 'error' | 'note';

/** 表の見出しと、検査の強さ */
const HEADS: Record<string, Level> = { 使わない語: 'error', 文脈で決める語: 'note' };

/** 前後が漢字でない 1 字の語。帯域・矢印・原子核などに当たらないようにする */
const alone = (c: string, after = ''): RegExp => new RegExp(`(?<![一-龠々×])${c}(?![一-龠々${after}])`, 'g');

/** 名詞の終わり。直後が助詞か、日本語でない字（引用符・句読点・行末など） */
const END = '(?=[をがはのにへと]|[^ぁ-んァ-ヶー一-龠々]|$)';

export const PATTERNS: Record<string, RegExp> = {
  '符号器・復号器': /(?<!号化)符号器|復号器/g,
  乱数の種: /(?:乱数|決まった|固定)の?種(?![一-龠])/g,
  '押した所・指した所': /(?:押した|触れた|指した|なぞった|選んだ|クリックした)所/g,
  ページを送る: /ページを送[らりるれろっ]/g,
  '数を入れてください・読めない値': /[数値]を入れてください|読めない値/g,
  もとに戻す: /もとに戻[さしすせそ]/g,
  選択を解く: /選択を解[かきくけい]/g,
  '入り切り・入・切': /入り切り|(?<![一-龠])入・切|入\/切/g,
  くり返す: /(?<!っ)くり返/g,
  'かけ算・けた':
    /かけ算|(?:[0-9０-９数何i] ?|[のを上下] ?)けた(?![ぁ-ん]*ま[まし])(?=[のがをにへはかず目数]|[^ぁ-んァ-ヶー一-龠々]|$)/g,
  'この枠・しくみの枠':
    /この枠(?!線)|(?:閉じた|開いた|しくみの|計算結果の|表示の|設定の|入力の|浮かぶ|動作原理と式の|出典の|演奏の|MIDI の)枠(?![一-龠線])/g,
  '見出しの帯・上部の帯': /(?:見出し|上部|時間|色温度)の帯(?![一-龠])/g,
  札: alone('札'),
  '升・升目': /(?<![一-龠])升(?:目(?!付)|(?![一-龠]))/g,
  地の色: /(?<![一-龠])地の色/g,
  知らせ: new RegExp(`(?<!お)知らせ${END}`, 'g'),
  正本: alone('正本'),
  控え: new RegExp(`(?<![一-龠])控え${END}`, 'g'),
  控える: /(?<![一-龠])控え[るたてずまよな]/g,
  置き場: /置き場(?!所)/g,
  受け持つ: /受け持[たちつてとっ]/g,
  直に: /(?<![一-龠])直に|じかに/g,
  取りやめる: /取りやめ/g,
  '流し直す・コマンドを打つ': /流し直[さしすせそ]|` ?を打[たちつっ]/g,
  標本: /標本(?!化|平均|分散|標準|空間)/g,
  核: alone('核'),
  枠: alone('枠', '線'),
  帯: alone('帯'),
  印: alone('印'),
  棒: alone('棒', 'グ'),
  枝: alone('枝', '分'),
  版: alone('版'),
  写し: /(?<![一-龠大])写し(?![たてまい出込])/g,
  頭: alone('頭'),
  '効く・効かせる': /(?<![一-龠])効[かきくけい]/g,
};

export interface Rule {
  /** 表の 1 列目。許可の一覧でもこの名前を使う */
  word: string;
  use: string;
  level: Level;
  re: RegExp;
}

const quote = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** design/wording.md の表から規則を作る */
export function readRules(md: string): Rule[] {
  const rules: Rule[] = [];
  let level: Level | undefined,
    row = 0;
  for (const l of md.split('\n')) {
    const h = /^#+ (.+)$/.exec(l);
    if (h) {
      level = HEADS[h[1]];
      row = 0;
    }
    /* 表の最初の 2 行は見出しと罫線 */
    if (!level || !l.startsWith('|') || ++row <= 2) continue;
    const [word, use] = l
      .split('|')
      .slice(1, 3)
      .map((c) => c.trim());
    const re = PATTERNS[word] ?? new RegExp(word.split('・').map(quote).join('|'), 'g');
    rules.push({ word, use, level, re });
  }
  return rules;
}

/** 読点の決まりを外れる文。どちらも例外が多いので、注意にとどめる */
const SENTENCE: [RegExp, string][] = [
  /* 「〜では、」「〜には、」は条件を分ける読点のことが多いので除く */
  [/^[^、。「」（]{1,12}(?:(?<![でにと])は|(?<![でにと])も)、[^、。]{3,32}$/, '短い主題のすぐ後の読点を外す'],
  [/^(?=.{1,45}$)[^、]*、[^、]*、/, '45 字までの文に読点が 2 つ以上。外しても読める読点がないか見直す'],
];

/** 文の読点を調べ、直し方を返す。問題がなければ undefined */
export function commaNote(sentence: string): string | undefined {
  /* 「ただし、」などのつなぎの語の読点は数えない */
  const s = sentence.replace(
    /^(?:ただし|しかし|また|または|あるいは|もしくは|まず|次に|たとえば|例えば|したがって|そのため|このため)、/,
    '',
  );
  return SENTENCE.find(([re]) => re.test(s))?.[1];
}

/** 語の検査で見つけたもの */
export interface Finding {
  level: Level;
  kind: Kind;
  path: string;
  line: number;
  /** 最後の行。読点の多い文が複数行にわたるとき、line と違う */
  to: number;
  /** 見つけた語か、読点の多い文 */
  found: string;
  use: string;
  /** 規則の名前。読点は「読点」 */
  word: string;
}
