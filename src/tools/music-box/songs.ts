/** 内蔵の曲。旋律は著作権の保護期間が終わったもので、円筒 1 周に収まるように短く編曲した。出典は SOURCES.md にある */

export interface Note {
  /** 始まり [拍の単位] */
  t: number;
  /** 音の高さ（MIDI の番号） */
  n: number;
}
export interface Song {
  id: string;
  name: string;
  by: string;
  /** 曲の長さと、1 拍・1 小節・最初の不完全な小節の長さ。単位は曲ごとに決めた最小の音符 */
  len: number;
  beat: number;
  bar: number;
  lead: number;
  /** 編集で 1 拍を分ける数の初めの値 */
  div: number;
  /** 1 周の時間 [秒] */
  rev: number;
  notes: Note[];
}

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/**
 * 'c5 d5:2 -' のように書いた 1 声部を読む。長さは次に書くまで引き継ぎ、- は休符、| は読みやすくするための区切り。
 * 小さなオルゴールの音域に合わせて、書いた高さより 1 オクターブ上で鳴らす
 */
function line(s: string, t0 = 0, d0 = 1): Note[] {
  let t = t0,
    d = d0;
  const out: Note[] = [];
  for (const w of s.trim().split(/[\s|]+/)) {
    const [p, l] = w.split(':');
    if (l) d = Number(l);
    const m = /^([a-g])(#?)(\d)$/.exec(p);
    if (m) out.push({ t, n: 12 * (Number(m[3]) + 2) + STEP[m[1]] + (m[2] ? 1 : 0) });
    t += d;
  }
  return out;
}
const song = (head: Omit<Song, 'notes'>, ...voices: Note[][]): Song => ({
  ...head,
  notes: voices.flat().sort((a, b) => a.t - b.t || a.n - b.n),
});

/* エリーゼのために: 主題の終わり方が違う 2 回分と、左手の分散和音 */
const THEME = 'e5 d#5 e5 b4 d5 c5 | a4 - - c4 e4 a4 | b4 - -',
  FIRST = `${THEME} e4 g#4 b4 |`,
  LAST = `${THEME} e4 c5 b4 |`,
  LEFT = 'a3 e4 - - - - | g#3 e4 - - - - | a3 e4';

export const SONGS: readonly Song[] = [
  song(
    { id: 'joy', name: '主よ、人の望みの喜びよ', by: 'バッハ', len: 69, beat: 3, bar: 9, lead: 0, div: 3, rev: 24 },
    line(
      '- g4 a4 b4 d5 c5 c5 e5 d5 | d5 g5 f#5 g5 d5 b4 g4 a4 b4 | c5 d5 e5 d5 c5 b4 a4 b4 g4 | f#4 g4 a4 d4 f#4 a4 c5 b4 a4 |' +
        'b4 g4 a4 b4 d5 c5 c5 e5 d5 | d5 g5 f#5 g5 d5 b4 g4 a4 b4 | e4 d5 c5 b4 a4 g4 d4 g4 f#4 | g4',
    ),
    line('g3 g3 c4 | b3 g3 e4 | c4 b3 c4 | d4 - f#4 | g3 g3 c4 | b3 g3 e4 | c4 d4 a3 | g3', 0, 3),
    line('b3 d4 g4', 64),
  ),
  song(
    { id: 'star', name: 'きらきら星', by: 'フランスの民謡', len: 50, beat: 1, bar: 4, lead: 0, div: 2, rev: 24 },
    line(
      'c5 c5 g5 g5 | a5 a5 g5:2 | f5:1 f5 e5 e5 | d5 d5 c5:2 | g5:1 g5 f5 f5 | e5 e5 d5:2 | g5:1 g5 f5 f5 | e5 e5 d5:2 |' +
        'c5:1 c5 g5 g5 | a5 a5 g5:2 | f5:1 f5 e5 e5 | d5 d5 c5:2',
    ),
    line('c4 e4 | f4 e4 | d4 c4 | f4 e4 | e4 d4 | c4 g4 | e4 d4 | c4 g4 | c4 e4 | f4 e4 | d4 c4 | g4 c4', 0, 2),
    line('- e4 - g4 | - c5 - g4 | - f4 - e4 | - g4 - g4', 32),
  ),
  song(
    {
      id: 'elise',
      name: 'エリーゼのために',
      by: 'ベートーヴェン',
      len: 121,
      beat: 2,
      bar: 6,
      lead: 2,
      div: 2,
      rev: 24,
    },
    line(
      `e5 d#5 | ${FIRST} c5 - - e4 e5 d#5 | ${LAST} a4 - - b4 c5 d5 | e5 - - g4 f5 e5 | d5 - - f4 e5 d5 | c5 - - e4 d5 c5 |` +
        `b4 - - e4 e5 d#5 | ${FIRST} c5 - - e4 e5 d#5 | ${LAST} a4`,
    ),
    line(LEFT, 8),
    line(LEFT, 32),
    line('c4 g4 - - - - | g3 g4 - - - - | a3 e4 - - - - | g#3 e4', 50),
    line(LEFT, 80),
    line(`${LEFT} a4`, 104),
  ),
  song(
    { id: 'canon', name: 'カノン', by: 'パッヘルベル', len: 50, beat: 1, bar: 4, lead: 0, div: 2, rev: 24 },
    line(
      'f#5:2 e5 | d5 c#5 | b4 a4 | b4 c#5 | d5 f#5 | a5 g5 | f#5 d5 | f#5 e5 |' +
        'd5:1 f#5 a5 g5 | f#5 d5 f#5 e5 | d5 b4 d5 a5 | g5 b5 a5 g5 | f#5:2',
    ),
    line('d4 a4 | b4 f#4 | g4 d4 | g4 a4 | d4 a4 | b4 f#4 | g4 d4 | g4 a4 | d4 a4 | b4 f#4 | g4 d4 | g4 a4 | d4', 0, 2),
  ),
  song(
    { id: 'wieg', name: '子守歌', by: 'ブラームス', len: 49, beat: 1, bar: 3, lead: 1, div: 2, rev: 36 },
    line(
      'e5:.5 e5 | g5:1.5 e5:.5 e5:1 | g5:2 e5:.5 g5 | c6:1 b5:1.5 a5:.5 | a5:1 g5 d5:.5 e5 | f5:1 d5 d5:.5 e5 | f5:2 d5:.5 f5 |' +
        'b5 a5 g5:1 b5 | c6:2 c5:.5 c5 | c6:2 a5:.5 f5 | g5:2 e5:.5 c5 | f5:1 g5 a5 | g5:2 c5:.5 c5 | c6:2 a5:.5 f5 |' +
        'g5:2 e5:.5 c5 | f5:1 e5 d5 | c5:2',
    ),
    line(
      'c4 g4 e4 | c4 g4 e4 | f4 a4 - | c4 g4 e4 | d4 g4 f4 | d4 g4 f4 | d4 g4 f4 | c4 g4 e4 | f4 a4 - | c4 g4 e4 |' +
        'd4 g4 f4 | c4 g4 e4 | f4 a4 - | c4 g4 e4 | d4 g4 f4 | c4 e4 g4',
      1,
    ),
  ),
];
