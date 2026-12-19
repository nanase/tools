/**
 * ブロックプログラムの盤・流れ・課題（DOM に触れない部分）。画面は client.ts、絵は art.ts、拍の割り振りは beat.ts。
 *
 * 盤は 6 列 5 行のマスで、マスの番号は左上から 0〜29。ブロックは文字列で書く。1 文字目が種類、2 文字目が出口の向き（> v < ^）。
 * - S: 開始、E: ゴール（向きなし）、0: 休符、1〜5: ド・レ・ミ・ソ・ラ
 * - Y: 分かれ目。2 文字目から 2〜4 個の向きを並べ、通るたびに次の向きを使う（最後の次は最初にもどる）。音を出さず、拍を使わない
 * - a〜z: 箱（保存した盤）。a は doc[1]、b は doc[2] を指す
 * 盤の集まり（Doc）の 0 番が全体の盤で、1 番から先が箱の中身
 */

/** 出口の向き（右・下・左・上） */
export const D = '>v<^';
/** 向きごとのマスの差（横・縦） */
export const V: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
/** 音の名前（0 は休符） */
export const NOTE_NAMES = '休ドレミソラ';
export const DIR_NAMES = ['右', '下', '左', '上'] as const;
export const ARROWS = ['→', '↓', '←', '↑'] as const;
export const COLS = 6;
export const ROWS = 5;
export const CELLS = COLS * ROWS;
/** 箱は a〜z の 26 個まで（doc の長さは 27 まで） */
export const MAX_DOC = 27;
/** この歩数で打ち切る（止まらない並びで固まらないように） */
export const MAX_STEPS = 512;

export type Board = Record<number, string>;
export type Doc = Board[];

/** エラーの文（状態の行に出す） */
export const ERR = {
  out: '矢印の先が外',
  empty: '矢印の先がつながっていない',
  noBox: '箱がない',
  self: '箱の中に同じ箱',
  start: '開始は 1 つだけ',
  limit: `${MAX_STEPS} 歩で打ち切り`,
} as const;

export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
/** 箱の番号 → 記号（1 → a） */
export const key = (i: number): string => String.fromCharCode(96 + i);
/** 箱の記号 → 番号（a → 1） */
export const num = (c: string): number => c.charCodeAt(0) - 96;
export const isBox = (c: string): boolean => /^[a-z]$/.test(c);
/** 画面に出す箱の名前（1 → A）。番号は回数に見えるので英字にする */
export const boxName = (i: number): string => String.fromCharCode(64 + i);
export const isNote = (c: string): boolean => /^[0-5]$/.test(c);
export const nameOf = (c: string): string =>
  c === 'S'
    ? '開始'
    : c === 'E'
      ? 'ゴール'
      : c === 'Y'
        ? '分かれ目'
        : isBox(c)
          ? `箱 ${boxName(num(c))}`
          : c === '0'
            ? '休み'
            : NOTE_NAMES[Number(c)];

/** 分かれ目の矢印の並び（向きの番号） */
export const swSeq = (x: string): number[] => [...x.slice(1)].map((c) => D.indexOf(c));

/** マス p から向き d に並べた s（例 "S123E"）。E には向きを付けない */
export const path = (p: number, s: string, d = '>'): Board =>
  Object.fromEntries([...s].map((x, i) => [p + i * [1, 6, -1, -6][D.indexOf(d)], x === 'E' ? x : x + d]));

/** 新しく置くブロック。d は出口の向き（分かれ目は 1 つ目の矢印） */
export const fresh = (c: string, d = 0): string =>
  c === 'E' ? 'E' : c === 'Y' ? `Y${D[d]}${D[d === 1 ? 0 : 1]}` : `${c}${D[d]}`;

/** 読み上げ用のマスの中身 */
export function describe(x: string | undefined): string {
  if (!x) return '空き';
  let s = nameOf(x[0]);
  if (x[0] === 'Y')
    s += `、${swSeq(x)
      .map((d) => DIR_NAMES[d])
      .join('・')}`;
  else if (x[1]) s += `、${DIR_NAMES[D.indexOf(x[1])]}`;
  return s;
}

/* ---------- 課題 ---------- */

export interface Task {
  /** 保存に使う名前（並べ替えても変えない） */
  id: string;
  title: string;
  /** 何の練習か（design/pages/block-program.md の表と同じ） */
  aim: string;
  /** 目標の音の並び（0 は休符、1〜5 はド〜ラ） */
  goal: string;
  /** ヒントの文。{c} はブロック c の小さな絵 */
  hint: string;
  /** お手本 */
  answer: Doc;
  /** お手本の全体の盤から初めの盤を作る差分。null はマスを空ける */
  diff: Record<number, string | null> | null;
  /** 点線で囲むマス */
  guide: number | null;
  /** 初めに選んでいるブロック */
  brush: string;
  /** お手本と別の初めの盤（差分はこれに当てる） */
  start?: Doc;
}

const abc = path(12, 'S123E');
const ab = path(12, 'S12E');
const t = (
  id: string,
  title: string,
  aim: string,
  goal: string,
  hint: string,
  answer: Doc,
  diff: Task['diff'],
  guide: number | null,
  brush: string,
  start?: Doc,
): Task => ({ id, title, aim, goal, hint, answer, diff, guide, brush, start });

/** 30 問。易しい順。1〜7 は並べ方、8〜16 は分かれ目、17〜24 は箱、25〜30 は組み合わせ */
export const TASKS: readonly Task[] = [
  t('bridge', '音の橋', 'ブロックを置く', '1234', '点線に {2}', [path(12, 'S1234E')], { 14: null }, 14, '2'),
  t(
    'rest',
    'ひと休み',
    '休符を使う',
    '12034',
    '点線に {0}',
    [{ ...path(6, 'S1203'), 10: '3v', 16: '4v', 22: 'E' }],
    { 9: null },
    9,
    '0',
  ),
  t(
    'down',
    '下へ曲がる',
    '向きを変える',
    '12345',
    '{3} を ↓ に',
    [{ ...path(6, 'S12'), ...path(9, '345E', 'v') }],
    { 9: '3>' },
    9,
    '3',
  ),
  t(
    'back',
    '帰り道',
    '動かして向きを決める',
    '54321',
    '{4} を点線へ、向きは ←',
    [{ ...path(17, 'S5432', '<'), 13: '2v', 19: '1<', 18: 'E' }],
    { 15: null, 9: '4>' },
    15,
    '4',
  ),
  t(
    'stairs',
    '折り返す階段',
    '消して並べ直す',
    '11223344',
    '{5} を消して階段の続き',
    [{ ...path(6, 'S1122'), 10: '2v', ...path(16, '3344E', '<') }],
    { 10: '5>', 15: null, 14: null, 13: null },
    10,
    '2',
  ),
  t(
    'zigzag',
    'ジグザグ',
    '曲がり角を自分で作る',
    '12345432',
    '右のはしで下へ、{E} まで',
    [{ ...path(0, 'S12345'), 5: '5v', 11: '4<', 10: '3<', 9: '2<', 8: 'E' }],
    { 4: null, 5: null, 11: null, 10: null, 9: null },
    4,
    '4',
  ),
  t(
    'shortcut',
    '近道',
    'いくつかの道から短い道を選ぶ',
    '1234',
    'いちばん短い道に',
    [{ 12: 'S>', 13: '1>', 14: '2>', 8: '5>', 9: '5>', 10: '5v', 15: '3>', 16: '4>', 17: 'E', 20: '3>', 21: '4^' }],
    { 14: '2^' },
    14,
    '2',
  ),
  t(
    'again',
    'もう一度',
    '分かれ目で回数を数える',
    '5551',
    '{Y} の矢印を 3 つに',
    [{ 7: 'S>', 8: '5>', 9: 'Y<<v', 15: '1v', 21: 'E' }],
    { 9: 'Y<v' },
    9,
    'Y',
  ),
  t(
    'ending',
    '終わりを変える',
    'くり返しの最後だけ変える',
    '123451231',
    '2 回目は下の {1} へ',
    [{ 6: 'S>', 7: '1>', 8: '2>', 9: '3v', 15: 'Y<v', 14: '4<', 13: '5^', 21: '1v', 27: 'E' }],
    { 21: null },
    21,
    '1',
  ),
  t(
    'square',
    '四角いリズム',
    '輪の中に休符を入れる',
    '120120120',
    '{Y} の 3 つ目は左の {E} へ',
    [{ 7: 'S>', 8: '1>', 9: '2v', 15: '0<', 14: 'Y^^<', 13: 'E' }],
    { 14: 'Y^^v' },
    14,
    'Y',
  ),
  t(
    'sometimes',
    'ときどき休む',
    '矢印の順で休む所を決める',
    '230334',
    '{Y} の 1 つ目を ↓ にして {0} へ',
    [{ 6: 'S>', 7: '2>', 8: '3>', 9: 'Yv<<>', 15: '0^', 10: '4>', 11: 'E' }],
    { 9: 'Y<<>' },
    9,
    'Y',
  ),
  t(
    'twoloops',
    '2 つの輪',
    '2 つの分かれ目を順に使う',
    '111345345',
    '{1} を 3 回、{3}{4}{5} を 2 回',
    [{ 6: 'S>', 7: '1>', 8: 'Y<<>', 9: '3>', 10: '4v', 16: '5<', 15: 'Y^v', 21: 'E' }],
    { 8: null, 15: null },
    8,
    'Y',
  ),
  t(
    'updown',
    '上と下のまわり道',
    '3 つの向きを使い分ける',
    '12342502',
    '{Y} を ↑ ↓ → に',
    [{ 12: 'S>', 13: '1>', 14: '2>', 9: '3<', 8: '4v', 21: '5<', 20: '0^', 16: 'E', 15: 'Y^v>' }],
    { 15: 'Y^>' },
    15,
    'Y',
  ),
  t(
    'thereback',
    '行って帰って',
    '矢印の順番を組み立てる',
    '12342502342',
    '{Y} を ↑ ↓ ↑ → に',
    [{ 12: 'S>', 13: '1>', 14: '2>', 9: '3<', 8: '4v', 21: '5<', 20: '0^', 16: 'E', 15: 'Y^v^>' }],
    { 15: 'Y^v>' },
    15,
    'Y',
  ),
  t(
    'roundout',
    'めぐってぬける',
    '1 周を超えて数える',
    '1345034',
    '右の {Y} を ← ← → に',
    [{ 12: 'S>', 13: '1>', 14: 'Y^v', 8: '3>', 9: '4v', 15: 'Y<<>', 20: '5>', 21: '0^', 16: 'E' }],
    { 15: 'Y<>' },
    15,
    'Y',
  ),
  t(
    'nested',
    '輪の中の輪',
    '輪を入れ子にする',
    '12223412223',
    '{2} を 3 回、それを 2 回',
    [{ 6: 'S>', 7: '1>', 8: '2>', 9: 'Y<<v', 15: '3<', 14: 'Y<v', 13: '4^', 20: 'E' }],
    { 9: 'Y<v', 14: null },
    14,
    'Y',
  ),
  t(
    'smallbox',
    '小さな箱',
    '箱づくりと使い回し',
    '123123',
    '箱づくりして同じ箱をもう 1 つ',
    [path(12, 'SaaE'), abc],
    null,
    null,
    '1',
    [abc],
  ),
  t(
    'fix',
    'ひとつ直す',
    '箱の中を直す',
    '5430543',
    '箱の中を直すと両方に反映',
    [path(12, 'Sa0aE'), path(12, 'S543E')],
    null,
    null,
    '1',
    [path(12, 'Sa0aE'), path(12, 'S513E')],
  ),
  t(
    'twoboxes',
    '2 つの箱',
    '箱を使い分ける',
    '12354123',
    '空の箱で {5}{4}、全体は {a}{b}{a}',
    [path(12, 'SabaE'), abc, path(12, 'S54E')],
    null,
    null,
    '1',
    [path(12, 'SaE'), abc],
  ),
  t(
    'boxloop',
    '箱の輪',
    '分かれ目で箱を何度も呼ぶ',
    '134013401340',
    '{Y} で箱を 3 回',
    [{ 7: 'S>', 8: 'a>', 9: 'Y<<v', 15: 'E' }, path(12, 'S1340E')],
    { 9: null },
    9,
    'Y',
  ),
  t(
    'boxinloop',
    '箱の中の輪',
    '箱の中でくり返す',
    '111231112',
    '箱 A の中で {1} を 3 回',
    [path(12, 'Sa3aE'), { 12: 'S>', 13: '1>', 14: 'Y<<>', 15: '2>', 16: 'E' }],
    null,
    null,
    'Y',
    [path(12, 'Sa3aE'), { 12: 'S>', 13: '1>', 15: '2>', 16: 'E' }],
  ),
  t(
    'boxinbox',
    '箱の中の箱',
    '箱を入れ子にする',
    '1212012120',
    '箱 B に {a} をもう 1 つ',
    [path(12, 'SbbE'), ab, path(12, 'Saa0E')],
    null,
    null,
    'a',
    [path(12, 'SbbE'), ab, path(12, 'Sa0E')],
  ),
  t(
    'echo',
    'こだま',
    '箱の入れ子と分かれ目',
    '1231234012312340',
    '箱づくりして {Y} で 2 回',
    [{ 7: 'S>', 8: 'b>', 9: 'Y<v', 15: 'E' }, abc, path(12, 'Saa40E')],
    null,
    null,
    '1',
    [path(12, 'Saa40E'), abc],
  ),
  t(
    'choosebox',
    '箱を選ぶ分かれ目',
    '分かれ目で別の箱へ進む',
    '512053405',
    '{Y} で {a} と {b} を順に',
    [{ 12: 'S>', 13: '5>', 14: 'Y^v>', 8: 'a<', 7: '0v', 20: 'b<', 19: '0^', 15: 'E' }, ab, path(12, 'S34E')],
    { 14: 'Y^>' },
    14,
    'Y',
  ),
  t(
    'tight',
    'ぎりぎりの盤',
    '限られた広さに収める',
    '12345543211234321',
    '折り返して {E} まで',
    [
      {
        ...path(0, 'S12345'),
        5: '5v',
        ...path(11, '543211', '<'),
        6: '1v',
        ...path(12, '23432'),
        17: '1v',
        23: 'E',
      },
    ],
    {
      11: null,
      10: null,
      9: null,
      8: null,
      7: null,
      6: null,
      12: null,
      13: null,
      14: null,
      15: null,
      16: null,
      17: null,
    },
    11,
    '5',
  ),
  t(
    'loopinbox',
    '外の輪と中の輪',
    '箱の中と外で分かれ目を使う',
    '12205122051220',
    '箱 A の中でも {Y}',
    [
      { 6: 'S>', 7: 'a>', 8: '0v', 14: 'Y<<v', 13: '5^', 20: 'E' },
      { 12: 'S>', 13: '1>', 14: '2>', 15: 'Y<>', 16: 'E' },
    ],
    null,
    null,
    'Y',
    [
      { 6: 'S>', 7: 'a>', 8: '0v', 14: 'Y<v', 13: '5^', 20: 'E' },
      { 12: 'S>', 13: '1>', 14: '2>', 16: 'E' },
    ],
  ),
  t(
    'deep',
    '3 段の入れ子',
    '箱を 3 段に重ねる',
    '121201212121201212',
    '{c} を 2 回、その中で {b} を 2 回',
    [path(12, 'SccE'), ab, path(12, 'SaaE'), path(12, 'Sb0bE')],
    null,
    null,
    'c',
    [path(12, 'ScE'), ab, path(12, 'SaaE'), path(12, 'Sb0E')],
  ),
  t(
    'sixtimes',
    '6 回のくり返し',
    '矢印の数より多くくり返す',
    '1212121212125',
    '{Y} の矢印は 4 つまで',
    [path(12, 'Sbb5E'), ab, { 12: 'S>', 13: 'a>', 14: 'Y<<>', 15: 'E' }],
    null,
    null,
    'Y',
    [path(12, 'Sa5E'), ab],
  ),
  t(
    'longsong',
    '長い曲',
    '長い曲を短い盤で鳴らす',
    '123123501231235055443012312350',
    'くり返す所を箱に',
    [{ ...path(12, 'Sbbcb'), 17: 'E' }, abc, path(12, 'Saa50E'), { ...path(6, 'S5544'), 11: '3v', 17: '0<', 16: 'E' }],
    null,
    null,
    'a',
    [{ 12: 'S>', 17: 'E' }, abc],
  ),
  t(
    'finale',
    'さいごの曲',
    'すべてを組み合わせる',
    '32123330222035503212333322321',
    '箱と {Y} で 1 曲',
    [
      { ...path(12, 'Sabcd'), 17: 'av', ...path(23, 'ef1', '<'), 20: 'E' },
      path(12, 'S3212E'),
      { 12: 'S>', 13: '3>', 14: 'Y<<>', 15: '0>', 16: 'E' },
      { 12: 'S>', 13: '2>', 14: 'Y<<>', 15: '0>', 16: 'E' },
      path(12, 'S3550E'),
      { 12: 'S>', 13: '3>', 14: 'Y<<<>', 15: 'E' },
      path(12, 'S2232E'),
    ],
    null,
    null,
    'a',
    [{ 12: 'S>', 20: 'E' }, path(12, 'S3212E')],
  ),
];

/** 前の版（12 問）の保存の番号から課題の名前へ */
export const OLD_IDS = [
  'bridge',
  'rest',
  'down',
  'back',
  'stairs',
  'again',
  'square',
  'twoloops',
  'smallbox',
  'fix',
  'boxloop',
  'echo',
] as const;

/** 課題の初めの盤 */
export function initial(task: Task): Doc {
  const doc = clone(task.start ?? task.answer);
  for (const [i, x] of Object.entries(task.diff ?? {})) {
    if (x) doc[0][Number(i)] = x;
    else delete doc[0][Number(i)];
  }
  return doc;
}

/** むずかしいモードの初めの盤: ふつうのモードの初めの全体の盤から、開始とゴールだけを残す。箱は持たない */
export function hardInitial(task: Task): Doc {
  const b = initial(task)[0];
  return [Object.fromEntries(Object.entries(b).filter(([, x]) => x[0] === 'S' || x[0] === 'E'))];
}

/** 盤 k を新しい箱へ写し、盤 k を「開始 → 箱 → ゴール」にする。新しい箱の記号を返す */
export function wrap(doc: Doc, k: number): string {
  const c = key(doc.push(doc[k]) - 1);
  doc[k] = path(12, `S${c}E`);
  return c;
}

/** 箱 i を消す。どの盤からもその箱のブロックを取り除き、後ろの箱の記号を 1 つずつ詰める */
export function removeBox(doc: Doc, i: number): void {
  if (i < 1 || i >= doc.length) return;
  doc.splice(i, 1);
  for (const b of doc) {
    for (const [p, x] of Object.entries(b)) {
      if (!isBox(x[0])) continue;
      const n = num(x[0]);
      if (n === i) delete b[Number(p)];
      else if (n > i) b[Number(p)] = key(n - 1) + x.slice(1);
    }
  }
}

/** ブロックを置く・動かす。from が null なら新しく c を置く。動かした先に中身があれば入れ替える */
export function drop(b: Board, from: number | null, to: number, c: string, d = 0): void {
  const x = from == null ? fresh(c, d) : b[from];
  if (from != null) {
    if (b[to]) b[from] = b[to];
    else delete b[from];
  }
  b[to] = x;
}

/* ---------- 流れ ---------- */

/** 実行中の盤 1 つ分。k は盤の番号、p は今のマス、v はマスごとの通った回数 */
export interface Frame {
  k: number;
  p: number;
  v: Record<number, number>;
}
/** 1 歩で通ったブロック。trail は全体の盤からの盤の道筋、d は出た向き、n はそのマスを通った回数 */
export interface Mark {
  k: number;
  p: number;
  trail: number[];
  v: Record<number, number>;
  d?: number;
  n?: number;
}
export interface Machine {
  doc: Doc;
  stack: Frame[];
  /** 鳴らした音の並び */
  out: string;
  steps: number;
  error: string;
  done: boolean;
  /** 矢印の先が外か空きで止まった */
  broken?: boolean;
  mark?: Mark;
}

/** 盤 k に入る */
function enter(m: Machine, k: number): void {
  const b = m.doc[k];
  const starts = Object.keys(b ?? {}).filter((i) => b[Number(i)][0] === 'S');
  if (!b) m.error = ERR.noBox;
  else if (m.stack.some((f) => f.k === k)) m.error = ERR.self;
  else if (starts.length !== 1) m.error = ERR.start;
  else m.stack.push({ k, p: Number(starts[0]), v: {} });
}

/** 盤 k の開始から流し始める */
export function begin(doc: Doc, k = 0): Machine {
  const m: Machine = { doc, stack: [], out: '', steps: 0, error: '', done: false };
  enter(m, k);
  return m;
}

/** 1 歩進める。分かれ目は音を出さず、拍を使わない */
export function tick(m: Machine): void {
  if (m.done || m.error) return;
  const f = m.stack[m.stack.length - 1],
    p = f.p,
    x = m.doc[f.k][p];
  if (!x) {
    m.error = p < 0 || p >= CELLS ? ERR.out : ERR.empty;
    m.broken = true;
    return;
  }
  m.mark = { k: f.k, p, trail: m.stack.map((a) => a.k), v: f.v };
  m.steps++;
  f.v[p] = (f.v[p] || 0) + 1;
  const c = x[0],
    n = f.v[p];
  if (c === 'E') {
    m.stack.pop();
    m.done = !m.stack.length;
  } else {
    /* 分かれ目は通るたびに次の矢印を使い、最後の次は最初にもどる */
    const d = D.indexOf(c === 'Y' ? x[1 + ((n - 1) % (x.length - 1))] : x[1]);
    m.mark.d = d;
    m.mark.n = n;
    f.p = (d === 0 && p % COLS === COLS - 1) || (d === 2 && p % COLS === 0) ? -1 : p + [1, COLS, -1, -COLS][d];
    if (isNote(c)) m.out += c;
    if (isBox(c)) enter(m, num(c));
  }
  if (!m.done && !m.error && m.steps >= MAX_STEPS) m.error = ERR.limit;
}

/** 止まるまで進める */
export function runAll(doc: Doc): Machine {
  const m = begin(clone(doc));
  while (!m.done && !m.error) tick(m);
  return m;
}

/** 動きを見るための写し（盤は共有し、流れの状態だけを写す） */
export const probe = <M extends Machine>(m: M): M => ({
  ...m,
  stack: clone(m.stack),
  mark: m.mark ? clone(m.mark) : undefined,
});

/** 課題の目標どおりに鳴らしてゴールしたか */
export const match = (m: Machine, task: Task): boolean => m.done && !m.error && m.out === task.goal;

/** 止まったときの結果 */
export type Verdict = { kind: 'error' | 'miss' | 'success'; text: string };
export function verdict(m: Machine, goal: string): Verdict | null {
  if (m.error) return { kind: 'error', text: m.error };
  if (!m.done) return null;
  if (m.out === goal) return { kind: 'success', text: '達成' };
  const first = [...goal].findIndex((v, i) => v !== m.out[i]);
  if (first >= 0 && first < m.out.length) return { kind: 'miss', text: `${first + 1} つ目がちがう` };
  if (m.out.length < goal.length) return { kind: 'miss', text: `${goal.length - m.out.length} つ足りない` };
  return { kind: 'miss', text: `${m.out.length - goal.length} つ多い` };
}

/** 箱を出たあとに流れが進むマス（その箱のブロックの向きの隣）。盤の外なら null */
export function nextPos(b: Board | undefined, p: number): number | null {
  const x = b?.[p];
  const d = x ? D.indexOf(x[1]) : -1;
  const q = d < 0 ? -1 : stepTo(p, d);
  return q < 0 ? null : q;
}

/** マス p から向き d へ進んだ先。盤の外なら -1 */
export function stepTo(p: number, d: number): number {
  if ((d === 0 && p % COLS === COLS - 1) || (d === 2 && p % COLS === 0)) return -1;
  const q = p + [1, COLS, -1, -COLS][d];
  return q >= 0 && q < CELLS ? q : -1;
}

/**
 * 盤 k の空きマス p に新しく置くブロックの向き。流れ込む元の流れをそのまま進める向きにする。
 * 1. 盤 k を開始から流して p で途切れるなら、その歩の向き（実際に通る道を優先する）
 * 2. 隣のブロックの矢印（分かれ目はどれかの矢印）が p を指していれば、その向き。開始を先に、残りは左・上・右・下の隣の順
 * 3. どれもなければ右。右が盤の外なら左（盤の内側）
 */
export function autoDir(doc: Doc, k: number, p: number): number {
  const b = doc[k];
  if (!b || b[p]) return 0;
  const m = begin(clone(doc), k);
  while (!m.done && !m.error) tick(m);
  const top = m.stack[m.stack.length - 1];
  if (m.broken && top && top.k === k && top.p === p && m.mark?.d != null) return m.mark.d;
  const from: { d: number; start: boolean }[] = [];
  for (const d of [0, 1, 2, 3]) {
    /* 向き d で p に入るブロックは、p から逆向きに 1 つ戻ったマスにある */
    const q = stepTo(p, (d + 2) % 4);
    const x = q >= 0 ? b[q] : undefined;
    if (!x || x[0] === 'E') continue;
    const outs = x[0] === 'Y' ? swSeq(x) : [D.indexOf(x[1])];
    if (outs.includes(d)) from.push({ d, start: x[0] === 'S' });
  }
  const pick = from.find((f) => f.start) ?? from[0];
  if (pick) return pick.d;
  return p % COLS === COLS - 1 ? 2 : 0;
}

/** 開始とゴールがあるか（箱づくりの前に確かめる） */
export const hasEnds = (b: Board): boolean =>
  Object.values(b).some((x) => x[0] === 'S') && Object.values(b).some((x) => x[0] === 'E');

/* ---------- 保存した盤の読み込み ---------- */

const CELL_RE = /^(?:E|[S0-5a-z][>v<^]|Y[>v<^]{2,4})$/;

/** 保存した盤の集まりを確かめて返す。形が崩れていれば null */
export function readDoc(v: unknown): Doc | null {
  if (!Array.isArray(v) || !v.length || v.length > MAX_DOC) return null;
  const doc: Doc = [];
  for (const b of v) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
    const out: Board = {};
    for (const [i, x] of Object.entries(b as Record<string, unknown>)) {
      const p = Number(i);
      if (!Number.isInteger(p) || p < 0 || p >= CELLS || typeof x !== 'string' || !CELL_RE.test(x)) return null;
      if (isBox(x[0]) && num(x[0]) >= v.length) return null;
      out[p] = x;
    }
    doc.push(out);
  }
  return doc;
}
