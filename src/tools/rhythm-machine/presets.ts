/**
 * リズムマシンのプリセット。どれもふだんのパターン 3〜4 つと、フィル 2 つ（短いものと長いもの）を持つ。
 * 打点は 1 刻み 1 字で、. は空き、1・2・3 は弱・中・強。空の文字（''）はその楽器を鳴らさない。
 * - ふだんのパターン（pats）: 1 つ目は全部を書き、2 つ目からは 1 つ目との違い（書いた楽器の行だけ替える）を書く
 * - 短いフィル（fills[0]）: 1 つ目のパターンとの違いを書く。小節の終わりの 1 拍ほどだけをフィルにする
 * - 長いフィル（fills[1]）: 全部を書く。半小節から 1 小節まるごとのフィル
 * 名前はふだんのパターンが A から順に、続けて短いフィル・長いフィル。並び（song）はこの名前の字で書く。
 * 型はこのツールのために作ったもので、特定の曲を写したものではない
 */
import type { InstKey } from './kit';

export type Rows = Partial<Record<InstKey, string>>;

/** メニューの見出し（ジャンルのまとまり）。この順に並べる */
export const GROUPS = [
  { key: 'basic', name: '定番' },
  { key: 'rock', name: 'ロック・ポップ' },
  { key: 'dance', name: 'ダンス' },
  { key: 'groove', name: 'ファンク・ヒップホップ' },
  { key: 'jazz', name: 'ジャズ・カントリー' },
  { key: 'world', name: 'ラテン・ワールド' },
  { key: 'odd', name: '2 拍子・変拍子' },
] as const;

export type GroupKey = (typeof GROUPS)[number]['key'];

export interface Preset {
  /** 保存に使う鍵 */
  key: string;
  name: string;
  group: GroupKey;
  bpm: number;
  /** 1 小節の拍の数 */
  beats: number;
  /** 1 拍の刻みの数（4 は 16 分音符、3 は 3 連符、2 は 8 分音符） */
  sub: number;
  /** 拍子の表記。省けば beats/4 */
  meter?: string;
  /** ふだんのパターン（3〜4 つ） */
  pats: readonly Rows[];
  /** フィル: [短い, 長い] */
  fills: readonly [Rows, Rows];
  /** 並び。パターンの名前の字を小節の順に書く */
  song: string;
}

/** ふだんのパターンが 3 つの並びと 4 つの並び。短いフィルで 4 小節目を、長いフィルで 8 小節目を締める */
const SONG3 = 'AABDAACE';
const SONG4 = 'ABAECDCF';

export const PRESETS: readonly Preset[] = [
  /* ---------- 定番（試作の 6 つ。この順で先頭に置く） ---------- */
  {
    key: 'eight',
    name: '8 ビート',
    group: 'basic',
    bpm: 116,
    beats: 4,
    sub: 4,
    pats: [
      { closedHat: '3.2.2.2.3.2.2.2.', snare: '....3.......3...', kick: '3.....2.3.......' },
      { closedHat: '3.2.2.2.3.2.2...', openHat: '..............2.', kick: '3.....2.3.2.....' },
      { closedHat: '', ride: '3.2.2.2.3.2.2.2.', kick: '3.....2.3..2....' },
    ],
    fills: [
      { closedHat: '3.2.2.2.3.2.....', snare: '....3.......212.', lowTom: '...............3' },
      {
        closedHat: '3.2.2.2.........',
        snare: '....3..1223.....',
        highTom: '...........22...',
        lowTom: '..............23',
        kick: '3.....2.2...2...',
      },
    ],
    song: SONG3,
  },
  {
    key: 'sixteen',
    name: '16 ビート',
    group: 'basic',
    bpm: 102,
    beats: 4,
    sub: 4,
    pats: [
      {
        closedHat: '31212121312121.1',
        openHat: '..............2.',
        snare: '....3..1....3..1',
        kick: '3..2..2..23...2.',
      },
      {
        closedHat: '31212121312.2...',
        openHat: '...........2..2.',
        snare: '....3..1....3.1.',
        kick: '3..2..2...32..2.',
      },
      { closedHat: '', openHat: '', ride: '3.2.3.2.3.2.3.2.', kick: '3..2..2.3..2..2.' },
    ],
    fills: [
      { closedHat: '31212121312121..', openHat: '', snare: '....3..1....2.33' },
      {
        closedHat: '31212121........',
        snare: '....3..1.23..1.3',
        highTom: '........2..2....',
        lowTom: '............3.2.',
        kick: '3..2..2.3....2..',
      },
    ],
    song: SONG3,
  },
  {
    key: 'four',
    name: '4 つ打ち',
    group: 'basic',
    bpm: 124,
    beats: 4,
    sub: 4,
    pats: [
      {
        closedHat: '2...2...2...2...',
        openHat: '..2...2...2...2.',
        snare: '....3.......3...',
        kick: '3...3...3...3...',
      },
      { closedHat: '2..12..12..12..1', rim: '.......1.....1..' },
      { snare: '', clap: '....3.......3...', tambourine: '2121212121212121' },
    ],
    fills: [
      { openHat: '..2...2...2.....', snare: '....3.......2222' },
      {
        closedHat: '2...2...2.......',
        openHat: '..2...2...2.....',
        snare: '....3...2.2.2233',
        kick: '3...3...3...3...',
        lowTom: '...........1..2.',
      },
    ],
    song: SONG3,
  },
  {
    key: 'shuffle',
    name: 'シャッフル',
    group: 'basic',
    bpm: 106,
    beats: 4,
    sub: 3,
    pats: [
      { closedHat: '3.22.23.22.2', snare: '...3....13..', kick: '3....23....2' },
      { closedHat: '3.22.23.22..', openHat: '...........2', kick: '3....23..3..' },
      { closedHat: '', ride: '3.23.23.23.2', kick: '3....23..2..' },
    ],
    fills: [
      { closedHat: '3.22.23.2...', snare: '...3.....123' },
      {
        closedHat: '3.22.2......',
        snare: '...3..312..3',
        highTom: '.........22.',
        lowTom: '...........2',
        kick: '3....23..2..',
      },
    ],
    song: SONG3,
  },
  {
    key: 'bossa',
    name: 'ボサノヴァ',
    group: 'basic',
    bpm: 84,
    beats: 4,
    sub: 4,
    pats: [
      { closedHat: '2121312121213121', rim: '2..2..2...2..2..', kick: '2..23..22..23..2' },
      { rim: '..2.2...2..2..2.' },
      { closedHat: '', ride: '2.2.3.2.2.2.3.2.' },
    ],
    fills: [
      {
        closedHat: '212131212121....',
        rim: '2..2..2...2.....',
        highTom: '............2...',
        lowTom: '..............2.',
      },
      {
        closedHat: '212131212.2.....',
        rim: '2..2..2...2.....',
        snare: '.........1...12.',
        highTom: '...........22...',
        lowTom: '...............2',
        kick: '2..23..22...2..2',
      },
    ],
    song: SONG3,
  },
  {
    key: 'waltz',
    name: 'ワルツ',
    group: 'basic',
    bpm: 142,
    beats: 3,
    sub: 4,
    pats: [
      { closedHat: '3.1.2.1.2.1.', snare: '....2...2...', kick: '3...........' },
      { snare: '....2...2.1.', kick: '3.......1...' },
      { closedHat: '', ride: '3.1.2.1.2.1.' },
    ],
    fills: [
      { closedHat: '3.1.2.1.....', snare: '....2...2.12' },
      {
        closedHat: '3.1.........',
        snare: '....2.21....',
        highTom: '........2...',
        lowTom: '..........22',
        kick: '3.....1.....',
      },
    ],
    song: SONG3,
  },

  /* ---------- ロック・ポップ ---------- */
  {
    key: 'rock',
    name: 'ロック',
    group: 'rock',
    bpm: 128,
    beats: 4,
    sub: 4,
    pats: [
      { closedHat: '3.2.2.2.3.2.2.2.', snare: '....3.......3...', kick: '3.....2.3.2.....' },
      { closedHat: '', ride: '3.2.2.2.3.2.2.2.', kick: '3.2...2.3.2.....' },
      { closedHat: '2121212121212121', kick: '3.....2.3.....2.' },
    ],
    fills: [
      {
        closedHat: '3.2.2.2.3.2.....',
        highTom: '.............2..',
        lowTom: '..............2.',
        floorTom: '...............3',
      },
      {
        snare: '3.2.2.2.2222....',
        highTom: '............3...',
        lowTom: '.............2..',
        floorTom: '..............33',
        kick: '3.......3.......',
      },
    ],
    song: SONG3,
  },
  {
    key: 'half',
    name: 'ハーフタイム',
    group: 'rock',
    bpm: 140,
    beats: 4,
    sub: 4,
    pats: [
      { closedHat: '3.2.3.2.3.2.3.2.', snare: '........3......1', kick: '3......2..2.....' },
      {
        closedHat: '3.2.3.2.3.2.3...',
        openHat: '..............2.',
        snare: '........3..1...1',
        kick: '3......2..2..2..',
      },
      { closedHat: '', ride: '3.2.3.2.3.2.3.2.', kick: '3......2..2...2.' },
    ],
    fills: [
      { closedHat: '3.2.3.2.3.2.....', snare: '........3...1.23' },
      {
        closedHat: '3.2.3.2.........',
        snare: '........3..1.233',
        highTom: '..........2.....',
        lowTom: '............2...',
        kick: '3......2........',
      },
    ],
    song: SONG3,
  },
  {
    key: 'ballad68',
    name: '6/8 のバラード',
    group: 'rock',
    bpm: 52,
    beats: 2,
    sub: 3,
    meter: '6/8',
    pats: [
      { closedHat: '311211', snare: '...3..', kick: '3.....' },
      { kick: '3....2' },
      { closedHat: '', ride: '311211', kick: '3..1..' },
    ],
    fills: [
      { closedHat: '311...', snare: '...312' },
      { snare: '21....', highTom: '..2...', lowTom: '...21.', floorTom: '.....3', kick: '3.....' },
    ],
    song: SONG3,
  },

  /* ---------- ダンス ---------- */
  {
    key: 'disco',
    name: 'ディスコ',
    group: 'dance',
    bpm: 118,
    beats: 4,
    sub: 4,
    pats: [
      {
        closedHat: '2...2...2...2...',
        openHat: '..3...3...3...3.',
        snare: '....3.......3...',
        kick: '3...3...3...3...',
      },
      { clap: '....2.......2...', tambourine: '2121212121212121' },
      { openHat: '', closedHat: '3121312131213121' },
      { cowbell: '..2...2...2...2.' },
    ],
    fills: [
      { openHat: '..3...3...3.....', snare: '....3.......2222' },
      { closedHat: '2...2...........', snare: '....2...22.2.233', kick: '3...3...3...3...' },
    ],
    song: SONG4,
  },
  {
    key: 'breakbeat',
    name: 'ブレイクビーツ',
    group: 'dance',
    bpm: 92,
    beats: 4,
    sub: 4,
    pats: [
      { ride: '3.2.3.2.3.2.3.2.', snare: '....3..1.1..3...', kick: '3..2......3..2..' },
      { snare: '....3..1.1..3..2', kick: '3..2...2..3.....' },
      { ride: '', closedHat: '3121312131213121', kick: '3..2......3..2..' },
    ],
    fills: [
      { ride: '3.2.3.2.3.2.....', snare: '....3..1.1..2233' },
      {
        ride: '3.2.3.2.........',
        snare: '....3..1..2.3.33',
        highTom: '........2..2....',
        floorTom: '.............2..',
        kick: '3..2....3.......',
      },
    ],
    song: SONG3,
  },
  {
    key: 'dnb',
    name: 'ドラムンベース',
    group: 'dance',
    bpm: 172,
    beats: 4,
    sub: 4,
    pats: [
      { closedHat: '3.2.3.2.3.2.3.2.', snare: '....3.......3...', kick: '3.........3.....' },
      { snare: '....3..1....3...', kick: '3.........32....' },
      { closedHat: '', ride: '3.2.3.2.3.2.3.2.' },
    ],
    fills: [
      { closedHat: '3.2.3.2.3.2.....', snare: '....3.......3233' },
      { snare: '3.1.2.1.3.2.3233', kick: '3.........3.....' },
    ],
    song: SONG3,
  },

  /* ---------- ファンク・ヒップホップ ---------- */
  {
    key: 'funk',
    name: 'ファンク',
    group: 'groove',
    bpm: 96,
    beats: 4,
    sub: 4,
    pats: [
      {
        closedHat: '31213121312131.1',
        openHat: '..............2.',
        snare: '....3..1.1..3..1',
        kick: '3.2...2...3..2..',
      },
      { snare: '....3..1.1..3.1.', clap: '....2.......2...', kick: '3.2...2..32...2.' },
      { closedHat: '3.2.3.2.3.2.3.2.', openHat: '', snare: '....3..1.1..3...', kick: '3.2...2..3....2.' },
    ],
    fills: [
      { closedHat: '31213121312.....', openHat: '', snare: '....3..1.1..2.33' },
      {
        closedHat: '31213121........',
        snare: '....3..1..2.2.33',
        highTom: '........22......',
        lowTom: '...........2....',
        floorTom: '.............2..',
        kick: '3.2...2.3.......',
      },
    ],
    song: SONG3,
  },
  {
    key: 'hiphop',
    name: 'ヒップホップ',
    group: 'groove',
    bpm: 90,
    beats: 4,
    sub: 4,
    pats: [
      { closedHat: '3.2.3.2.3.2.3.2.', snare: '....3.......3...', kick: '3......2..3.....' },
      { kick: '3..2...2..3...2.' },
      { closedHat: '3.2.3.2.3.2.3.21', snare: '....3.......3..1' },
    ],
    fills: [
      { closedHat: '3.2.3.2.3.2.....', snare: '....3.......3.11', rim: '.............2..' },
      { closedHat: '3.2.3.2.........', snare: '....3..1.1..3.23', kick: '3......2..3.....' },
    ],
    song: SONG3,
  },
  {
    key: 'trap',
    name: 'トラップ',
    group: 'groove',
    bpm: 140,
    beats: 4,
    sub: 4,
    pats: [
      { closedHat: '3121312131213121', snare: '........3.......', kick: '3......2..3.....' },
      { closedHat: '3121312131212222', kick: '3......2..3..2..' },
      { snare: '', clap: '........3.......', kick: '3.....2...2.....' },
    ],
    fills: [
      { closedHat: '312131213121....', snare: '........3...2233' },
      { closedHat: '2222222222222222', snare: '........3.2.2.33', kick: '3......2........' },
    ],
    song: SONG3,
  },

  /* ---------- ジャズ・カントリー ---------- */
  {
    key: 'swing',
    name: 'スウィング',
    group: 'jazz',
    bpm: 150,
    beats: 4,
    sub: 3,
    pats: [
      { ride: '3..2.13..2.1', closedHat: '...3.....3..', kick: '1..1..1..1..' },
      { snare: '.....1.....1' },
      { snare: '..1..2..1...' },
    ],
    fills: [
      { ride: '3..2.13.....', snare: '.........123' },
      { closedHat: '...3.....3..', snare: '3.12.12.12.3', kick: '1.....1.....' },
    ],
    song: SONG3,
  },
  {
    key: 'train',
    name: 'トレインビート',
    group: 'jazz',
    bpm: 112,
    beats: 4,
    sub: 4,
    pats: [
      { snare: '1121312111213121', kick: '3.......3.......' },
      { closedHat: '....2.......2...' },
      { snare: '2121312121213121', kick: '3...3...3...3...' },
    ],
    fills: [{ snare: '1121312111212233' }, { snare: '3121312131213333', kick: '3...3...3...3...' }],
    song: SONG3,
  },

  /* ---------- ラテン・ワールド ---------- */
  {
    key: 'samba',
    name: 'サンバ',
    group: 'world',
    bpm: 100,
    beats: 4,
    sub: 4,
    pats: [
      { tambourine: '3121312131213121', rim: '2.2..2.2.2..2.2.', kick: '2..13..22..13..2' },
      { cowbell: '3.2...2.3.2...2.' },
      { tambourine: '3.2.3.2.3.2.3.2.', rim: '', cowbell: '..2...2...2...2.' },
    ],
    fills: [
      { tambourine: '312131213121....', snare: '............2233' },
      {
        tambourine: '31213121........',
        snare: '........2.2.2.33',
        highTom: '.........2......',
        lowTom: '...........2....',
        floorTom: '.............3..',
        kick: '2..13..22.......',
      },
    ],
    song: SONG3,
  },
  {
    key: 'son',
    name: 'クラーベ',
    group: 'world',
    bpm: 100,
    beats: 4,
    sub: 4,
    pats: [
      {
        rim: '3..3..3...3.3...',
        cowbell: '3...2...3...2...',
        highTom: '....3.....2.2...',
        lowTom: '..............22',
        kick: '......3.....2...',
      },
      { cowbell: '3.2.3.2.3.2.3.2.' },
      { tambourine: '3.213.213.213.21' },
    ],
    fills: [
      { cowbell: '3...2...3.......', highTom: '....3.....2.2.2.', lowTom: '.............2.3' },
      {
        rim: '3..3..3...3.3...',
        highTom: '3.2.2.2.........',
        lowTom: '........3.2.2...',
        floorTom: '..............33',
        kick: '......3.........',
      },
    ],
    song: SONG3,
  },
  {
    key: 'reggae',
    name: 'レゲエ',
    group: 'world',
    bpm: 74,
    beats: 4,
    sub: 3,
    pats: [
      { closedHat: '2.12.12.12.1', rim: '......3.....', kick: '......3.....' },
      { closedHat: '2.12.12.1..1', openHat: '.........2..', rim: '......3...2.' },
      { kick: '3..3..3..3..' },
    ],
    fills: [
      { closedHat: '2.12.12.1...', snare: '.........123' },
      {
        closedHat: '2.12.1......',
        rim: '......3.....',
        snare: '........1.23',
        highTom: '.......2....',
        lowTom: '.........2..',
        kick: '......3.....',
      },
    ],
    song: SONG3,
  },
  {
    key: 'afrobeat',
    name: 'アフロビート',
    group: 'world',
    bpm: 110,
    beats: 4,
    sub: 4,
    pats: [
      {
        closedHat: '3121.121312131.1',
        openHat: '....2.........2.',
        snare: '....3..1.1..3...',
        kick: '3..2..3...2..3..',
      },
      { cowbell: '3.2.2.3.2.2.3.2.' },
      { closedHat: '', openHat: '', ride: '3.2.3.2.3.2.3.2.', rim: '..2..2....2..2..' },
      { snare: '....3..1.1..3..1', kick: '3..2..3..2..3...' },
    ],
    fills: [
      { closedHat: '3121.121312131..', openHat: '....2...........', snare: '....3..1.1..2.33' },
      {
        snare: '....3..1.1..2.33',
        highTom: '2.2.............',
        lowTom: '......2.........',
        floorTom: '........2.2.....',
        kick: '3..2..3...2.....',
      },
    ],
    song: SONG4,
  },

  /* ---------- 2 拍子・変拍子 ---------- */
  {
    key: 'march',
    name: 'マーチ',
    group: 'odd',
    bpm: 112,
    beats: 2,
    sub: 4,
    pats: [
      { snare: '2.1.3.1.', kick: '3...2...' },
      { snare: '2.113.11' },
      { snare: '3.1.3.1.', crash: '1...1...', kick: '3...3...' },
    ],
    fills: [{ snare: '2.1.2233' }, { snare: '3.212233', kick: '3...3...' }],
    song: SONG3,
  },
  {
    key: 'polka',
    name: 'ポルカ',
    group: 'odd',
    bpm: 120,
    beats: 2,
    sub: 4,
    pats: [
      { closedHat: '..1...1.', snare: '..2...2.', kick: '3...2...' },
      { snare: '..2..12.', kick: '3...2...' },
      { snare: '', clap: '..2...2.', tambourine: '21112111' },
    ],
    fills: [{ snare: '..2..233' }, { snare: '2.2.2233', kick: '3.......' }],
    song: SONG3,
  },
  {
    key: 'five',
    name: '5 拍子',
    group: 'odd',
    bpm: 150,
    beats: 5,
    sub: 2,
    meter: '5/4',
    pats: [
      { closedHat: '3121213121', snare: '....3...3.', kick: '3.....3...' },
      { kick: '3..2..3...' },
      { closedHat: '', ride: '3.2.2.3.2.', kick: '3.....3..2' },
    ],
    fills: [
      { closedHat: '31212131..', snare: '....3...23' },
      { snare: '2.2.2.....', highTom: '......2.2.', floorTom: '.........3', kick: '3.........' },
    ],
    song: SONG3,
  },
];

/** 拍子の表記（6/8・5/4 など） */
export const meterOf = (p: Preset): string => p.meter ?? `${p.beats}/4`;
