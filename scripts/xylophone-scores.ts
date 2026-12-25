/**
 * src/tools/xylophone/scores/*.ts（木琴と鉄琴のページで演奏する曲の音符）を、同じディレクトリの *.mid から作る。
 * bun run data:xylophone-scores で実行する。
 *
 * MIDI は Mutopia Project の楽譜を LilyPond で変換したもの。板はどの譜表の音も同じように叩くので、同じ時刻・同じ高さの音は
 * 1 つにまとめる。楽器の音域へ移す幅は、ここではなく src/tools/xylophone/songs.ts で決める
 */
import { build, type Kind, type Piece } from './score-midi';

const kind: Kind = {
  dir: new URL('../src/tools/xylophone/scores/', import.meta.url),
  path: 'src/tools/xylophone/scores',
  script: 'scripts/xylophone-scores.ts',
  staves: [
    { name: '1 段目', lo: 33, hi: 108 },
    { name: '2 段目', lo: 33, hi: 108 },
  ],
  mergeAcross: true,
  dynamics: false,
};

const mutopia = (id: number) => `https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=${id}`;
/** 加工の段落の終わり。テンポと強弱の扱いは score-midi.ts が書き足す */
const common = '時刻と長さを 4 分音符の 1/480 に寄せ、同じ時刻の同じ高さの音を 1 つにまとめた。';
const PIANO: [number, number][] = [
  [1, 0],
  [2, 1],
];
/** ジムノペディで、1 オクターブ上げる低い音の上限（B1）。ビブラフォンの音域に収めるため */
const GYMNO_LOW = 35;

const pieces: Piece[] = [
  {
    name: 'bwv1007',
    title: 'J. S. バッハ「無伴奏チェロ組曲 第 1 番 ト長調 BWV 1007」より 前奏曲',
    source: [
      '音符は Mutopia Project の楽譜（Andreas Scherer 作成、底本 Schirmer 1916、Mutopia-2018/01/19-517、',
      `${mutopia(517)}）の MIDI から変換した。`,
    ],
    changes: [`変更: ${common}`],
    license: 'pd',
    tracks: [[1, 0]],
    meter: [4, 4],
    pickup: 0,
  },
  {
    name: 'bwv846',
    title: 'J. S. バッハ「平均律クラヴィーア曲集 第 1 巻」より 前奏曲 第 1 番 ハ長調 BWV 846',
    source: [
      '音符は Mutopia Project の楽譜（Tobias Erbsland 作成、底本 Unknown、Mutopia-2011/09/12-5、',
      `${mutopia(5)}）の MIDI から変換した。.ly の記録では Shay Rojansky が入力し、`,
      'Han-Wen Nienhuys と Tobias Erbsland が編集した。',
    ],
    changes: [`変更: ${common}`],
    license: 'pd',
    tracks: [
      [2, 0],
      [1, 1],
    ],
    meter: [4, 4],
    pickup: 0,
  },
  {
    name: 'entertainer',
    title: 'S. ジョプリン「ジ・エンターテイナー」の右手',
    source: [
      '音符は Mutopia Project の楽譜（Chris Sawer 作成、底本 1902 年の初版の複製、Mutopia-2016/11/25-263、',
      `${mutopia(263)}）の MIDI から変換した。MIDI は反復を展開している。`,
    ],
    changes: ['変更: 右手の段だけを使い、前奏から 2 つ目の主題の反復まで（小節 1〜68）にした。', common],
    license: 'pd',
    tracks: [[1, 0]],
    meter: [2, 4],
    pickup: 0,
    order: [[1, 68]],
  },
  {
    name: 'gymnopedie1',
    title: 'E. サティ「ジムノペディ 第 1 番」',
    source: [
      '音符は Mutopia Project の楽譜（Evin Robertson 作成、底本 Dover Edition、Mutopia-2014/12/14-37、',
      `${mutopia(37)}）の MIDI から変換した。`,
    ],
    changes: [
      '変更: 反復を省き、第 2 括弧へ進んだ（小節 1〜31、40〜47）。左手の B1 以下の低音を 1 オクターブ上げた。',
      common,
    ],
    license: 'pd',
    tracks: PIANO,
    meter: [3, 4],
    pickup: 0,
    order: [
      [1, 31],
      [40, 47],
    ],
    edit: (ns, log) => {
      const low = ns.filter((x) => x.n <= GYMNO_LOW);
      log(`1 オクターブ上げた低音 ${low.length} 個`);
      return ns.map((x) => (x.n <= GYMNO_LOW ? { ...x, n: x.n + 12 } : x));
    },
  },
  {
    name: 'old-french-song',
    title: 'P. I. チャイコフスキー「子供のアルバム 作品 39」より「古いフランスの歌」',
    source: [
      '音符は Mutopia Project の楽譜（David McNamara 作成、底本 Schirmer 1904、Mutopia-2015/11/27-2080、',
      `${mutopia(2080)}）の MIDI から変換した。`,
    ],
    changes: [`変更: ${common}`],
    license: 'pd',
    tracks: PIANO,
    meter: [2, 4],
    pickup: 0.5,
  },
  {
    name: 'minuet',
    title: 'C. ペツォールト「メヌエット ト長調 BWV Anh. 114」の右手',
    source: [
      '音符は Mutopia Project の楽譜（Allen Garvin 作成、底本 Bach-Gesellschaft、Mutopia-2017/01/19-75、',
      `${mutopia(75)}）の MIDI から変換した。`,
    ],
    changes: ['変更: 右手の段だけを使った。', common],
    license: 'pd',
    tracks: [[1, 0]],
    meter: [3, 4],
    pickup: 0,
  },
  {
    name: 'wooden-soldiers',
    title: 'P. I. チャイコフスキー「子供のアルバム 作品 39」より「木の兵隊の行進」',
    source: [
      '音符は Mutopia Project の楽譜（作成者は匿名、底本 Schirmer 1904、Mutopia-2015/01/17-1806、',
      `${mutopia(1806)}）の MIDI から変換した。`,
    ],
    changes: [`変更: ${common}`],
    license: 'pd',
    tracks: PIANO,
    meter: [2, 4],
    pickup: 0,
  },
];

for (const p of pieces) build(p, kind);
