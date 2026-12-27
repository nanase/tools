import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALLOW, type Allow } from '../../scripts/wording/allow';
import { checkFile } from '../../scripts/wording/check';
import { extract, JA } from '../../scripts/wording/extract';
import { pageIds, pageOf, readPending, targetFiles } from '../../scripts/wording/files';
import { commaNote, PATTERNS, readRules, WORDING } from '../../scripts/wording/rules';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const files = targetFiles(root);
const rules = readRules(read(WORDING));

/** 範囲を「種類: 文字列」で書く */
const spansOf = (path: string, src: string): string[] =>
  extract(path, src).spans.map((s) => `${s.kind}: ${src.slice(s.start, s.end).trim()}`);
const textsOf = (path: string, src: string): string[] => extract(path, src).texts.map((t) => t.text);
/** 見つけた語を「強さ 行 語」で書く */
const hits = (path: string, src: string): string[] =>
  checkFile(path, src, rules).map((f) => `${f.level} ${f.line} ${f.found}`);

describe('リポジトリの文言', () => {
  /* ファイルごとの結果をまとめて求め、下の 3 つの試験で使う */
  const used = new Set<Allow>(),
    errors = new Map<string, string[]>();
  for (const f of files) {
    const xs = checkFile(f, read(f), rules, { errorsOnly: true, used });
    if (xs.length)
      errors.set(
        f,
        xs.map((x) => `${f}:${x.line} ${x.found} → ${x.use}`),
      );
  }
  const pending = readPending(root);

  it('使わない語がない（未対応の一覧にあるファイルを除く）', () => {
    const skip = new Set(pending);
    expect([...errors].filter(([f]) => !skip.has(f)).flatMap(([, xs]) => xs)).toEqual([]);
  });

  it('未対応の一覧に、直し終えたファイルが残っていない（bun run wording --done で外す）', () => {
    expect(pending.filter((f) => !errors.has(f))).toEqual([]);
  });

  it('例外に、どこにも当たらない項目がない', () => {
    /* 注意の語は上で探していないので、例外のあるファイルだけ調べる */
    for (const f of files)
      if (ALLOW.some((a) => f === a.path || (a.path.endsWith('/') && f.startsWith(a.path))))
        checkFile(f, read(f), rules, { used });
    expect(ALLOW.filter((a) => !used.has(a))).toEqual([]);
  });
});

describe('design/wording.md の表', () => {
  it('2 つの表から、止める語と注意の語を読む', () => {
    const of = (word: string) => rules.find((r) => r.word === word);
    expect(of('模型')).toMatchObject({ use: 'モデル、3D モデル', level: 'error' });
    expect(of('標本')).toMatchObject({ use: 'サンプル', level: 'note' });
    expect(rules.every((r) => r.word && r.use)).toBe(true);
    expect(new Set(rules.map((r) => r.word)).size).toBe(rules.length);
  });

  it('正規表現と例外の名前が、表の 1 列目にある', () => {
    const words = new Set(rules.map((r) => r.word));
    expect([...Object.keys(PATTERNS), ...ALLOW.map((a) => a.word)].filter((w) => !words.has(w))).toEqual([]);
  });

  it('表に行を足すだけで、その語を調べる', () => {
    const [rule] = readRules(
      '## 使わない語\n\n| 避ける語 | 使う語 | 残す場合 |\n| --- | --- | --- |\n| 甲・乙 | 丙 | |\n',
    );
    expect('甲と乙と丙'.match(rule.re)).toEqual(['甲', '乙']);
  });

  it('文書の表の外では、文書自身も決まりを守る', () => {
    expect(checkFile(WORDING, read(WORDING), rules).filter((f) => f.level === 'error' || f.word === '読点')).toEqual(
      [],
    );
  });
});

describe('抜き出し', () => {
  it('.ts を文字列とコメントに分ける', () => {
    const src = [
      "import a from './甲';",
      '/** 乙の説明 */',
      "const u = 'https://example.com/'; // 丙",
      `const t = \`丁 \${n ? "戊" : ""} 己\`;`,
      "const r = /庚'/; // 辛",
    ].join('\n');
    expect(spansOf('src/a.ts', src)).toEqual([
      'ui: ./甲',
      'ui: 丁',
      'ui: 戊',
      'ui: 己',
      'com: /** 乙の説明 */',
      'com: // 丙',
      'com: // 辛',
    ]);
    expect(textsOf('src/a.ts', src)).toContain('丁 {…} 己');
    /* 画面に出ない scripts/ と test/ は、コメントだけ */
    expect(spansOf('scripts/a.ts', src)).toEqual(['com: /** 乙の説明 */', 'com: // 丙', 'com: // 辛']);
  });

  it('シェーダの文字列の中のコメントは、コメントに数える', () => {
    const src = 'const s = `\n  // 甲\n  float a = 1.0;\n`;';
    expect(spansOf('src/a.ts', src)).toEqual(['com: // 甲']);
    expect(textsOf('src/a.ts', src)).toEqual([]);
  });

  it('ツールの一覧の検索語は調べない', () => {
    const src = "const LIST = [{ id: 'a', d: '甲', k: '乙' }];";
    expect(spansOf('src/data/tools.ts', src)).toEqual(['ui: 甲']);
    expect(spansOf('src/data/other.ts', src)).toEqual(['ui: 甲', 'ui: 乙']);
  });

  it('.astro を、本文・属性・式とコメントに分ける', () => {
    const src = [
      '---',
      "const a = '甲'; // 乙",
      '---',
      '<p title="丙">丁<b>戊</b>{a && <i>己{/* 庚 */}</i>}</p>',
      '<!-- 辛 -->',
      '<style>/* 壬 */</style>',
      "<script>f('癸');</script>",
    ].join('\n');
    const all = spansOf('src/a.astro', src);
    expect(all.filter((s) => s.startsWith('ui'))).toEqual(['ui: 甲', 'ui: 丙', 'ui: 丁', 'ui: 戊', 'ui: 己', 'ui: 癸']);
    expect(all.filter((s) => s.startsWith('com')).sort()).toEqual(
      ['com: // 乙', 'com: /* 庚 */', 'com: /* 壬 */', 'com: <!-- 辛 -->'].sort(),
    );
  });

  it('.astro の文言は、強調・数式・式をまたいで 1 つの文にする', () => {
    const src =
      '<p>{n}の甲は<b>乙</b>で{n} <math><mi>x</mi><mtext>丙</mtext></math> です。</p><ul><li>丁</li><li>戊</li></ul>';
    expect(textsOf('src/a.astro', src)).toEqual(['の甲は乙で{…} 〔式〕 です。', '丙', '丁', '戊']);
  });

  it('.astro の文言に、属性の式とコメントを混ぜない', () => {
    const src = '<p>詳しくは<a href={url} title="丁">設定</a>を{/* 乙 */}見る</p>';
    expect(textsOf('src/a.astro', src)).toEqual(['詳しくは設定を見る', '丁']);
  });

  it('不等号に挟まれた文を、タグとして消さない', () => {
    expect(textsOf('src/a.ts', "const a = '<b>a</b> < 5 の値で b > 3 のとき';")).toEqual(['a < 5 の値で b > 3 のとき']);
  });

  it('.md は表をセルごとに分け、記法を外す', () => {
    const src = '- [甲](a.md)と`乙`\n| 丙 | 丁 |\n';
    expect(textsOf('a.md', src)).toEqual(['甲と乙', '丙', '丁']);
  });

  it('src/ の .astro と .ts の日本語は、正規表現とキーを除いて 1 度ずつ抜き出す', () => {
    /* 全ファイルは重いので、書き方の違うページを選ぶ */
    for (const f of [
      'src/pages/abs.astro',
      'src/tools/moon/Theory.astro',
      'src/tools/z-transform/chapters.ts',
      'src/pages/index.astro',
    ]) {
      const src = read(f),
        n = new Uint8Array(src.length);
      for (const s of extract(f, src).spans) for (let i = s.start; i < s.end; i++) n[i]++;
      expect(
        Array.from(n).flatMap((c, i) => (c > 1 || (c === 0 && JA.test(src[i])) ? [src.slice(i - 5, i + 10)] : [])),
        f,
      ).toEqual([]);
    }
  });
});

describe('語の検査', () => {
  it('種類・行・語を返す', () => {
    const src = "/* 札を描く */\nconst a = '簡単な模型';\nconst b = '結果の枠';";
    expect(checkFile('src/a.ts', src, rules).map((f) => [f.level, f.kind, f.line, f.found])).toEqual([
      ['error', 'com', 1, '札'],
      ['error', 'ui', 2, '模型'],
      ['note', 'ui', 3, '枠'],
    ]);
  });

  it.each([
    '標本化定理と標本平均',
    '帯域と側波帯',
    '枠線と窓枠',
    '原子核と核種',
    '矢印と×印',
    '棒グラフ',
    '枝分かれ',
    '日本語版と出版',
    '改札と名札',
    'お知らせと知らせる',
    '控えめ',
    '置き場所',
    '手を付けた',
    'つけたまま',
    '効果',
    '垂直に',
    '念頭に置く',
    '電球を点けたとき',
    '板をひっくり返す',
    '補正本体と修正本数',
  ])('別の語の一部には当たらない: %s', (s) => {
    expect(hits('a.md', s)).toEqual([]);
  });

  it.each([
    ['8 けたの数', 'けた'],
    ['上のけたから借りる', 'けた'],
    ['押した所へ移動', '押した所'],
    ['電流を入り切りする', '入り切り'],
    ['`bun run build` を打つ', '` を打つ'],
    ['控えを残す', '控え'],
    ['同じ設定をくり返す', 'くり返'],
    ['選択を解く', '選択を解く'],
  ])('%s から「%s」を見つける', (s, word) => {
    expect(checkFile('a.md', s, rules).filter((f) => f.level === 'error')).toMatchObject([
      { found: expect.stringContaining(word) },
    ]);
  });

  it('文字列の末尾にある語も見つける', () => {
    expect(hits('src/a.ts', "const a = ['8 けた', '1 になる知らせ', `控え`];")).toEqual([
      'error 1 8 けた',
      'error 1 知らせ',
      'error 1 控え',
    ]);
  });

  it('動詞の「控える」は、量を抑える意味もあるので注意にする', () => {
    expect(hits('a.md', '音量を控える')).toEqual(['note 1 控える']);
  });

  it('エラーの語の中の 1 字を、注意で重ねて出さない', () => {
    expect(hits('a.md', 'しくみの枠を開く')).toEqual(['error 1 しくみの枠']);
  });
});

describe('読点の注意', () => {
  it.each([
    ['周波数は、17 挺の平均です', '短い主題'],
    ['光が曲がり、色ごとに分かれ、跳ね返る', '読点が 2 つ以上'],
  ])('%s', (s, why) => {
    expect(commaNote(s)).toContain(why);
  });

  it.each([
    '周波数は 17 挺の平均です',
    '舗装した道では、滑りが増えます',
    'ただし、角が丸いと、値が変わります',
    'または、値を直接入力します',
  ])('出さない: %s', (s) => {
    expect(commaNote(s)).toBeUndefined();
  });
});

describe('読点の注意の行', () => {
  it('複数行の文言では、その文のある行に付ける', () => {
    const src = '<p>\n  光が進みます。\n  光が曲がり、色ごとに分かれ、跳ね返る。\n</p>';
    expect(checkFile('src/a.astro', src, rules).map((f) => [f.word, f.line, f.to])).toEqual([['読点', 3, 3]]);
  });

  it('文が複数行にわたれば、最後の行まで含める', () => {
    const src = '<p>光が曲がり、\n色ごとに分かれ、\n跳ね返る。</p>';
    expect(checkFile('src/a.astro', src, rules).map((f) => [f.word, f.line, f.to])).toEqual([['読点', 1, 3]]);
  });
});

describe('ページのファイル', () => {
  const ids = pageIds(files);
  it.each([
    ['src/pages/piano.astro', 'piano'],
    ['src/tools/piano-action/client.ts', 'piano-action'],
    ['design/pages/piano.md', 'piano'],
    ['test/piano-action.test.ts', 'piano-action'],
    ['test/chord-progression-midi.test.ts', 'chord-progression'],
    ['src/lib/math.ts', undefined],
    ['design/page.md', undefined],
  ])('%s → %s', (path, id) => {
    expect(pageOf(path, ids)).toBe(id);
  });
});
