import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'funk',
  name: '九番街ストラット',
  genre: 'ファンク',
  credit:
    'このページのために作った 8 パートの曲です（スラップベース・クラビネット・ミュートギター・ブラスセクション・アルトサックス・シンセリード・エレクトリックピアノ・ドラム）。',
};

const BPM = 108;
/** 16 分の裏を遅らせる量（拍）。わずかな跳ね */
const SW = 0.03;
/** 小節と 16 分の位置（0〜15）から拍へ */
const at = (bar: number, p: number) => bar * 4 + Math.floor(p / 2) * 0.5 + (p % 2 ? 0.25 + SW : 0);
const S16 = 0.25;

// ---- 和音 ----
type Q = '9' | '7#9' | 'maj7' | 'm7' | 'm7b5';
interface Ch {
  r: number;
  q: Q;
}
/** 根音を除いた上の声（優先の順: 3・7・9・5） */
const UP: Record<Q, number[]> = {
  '9': [4, 10, 14, 7],
  '7#9': [4, 10, 15, 7],
  maj7: [4, 11, 14, 7],
  m7: [3, 10, 14, 7],
  m7b5: [3, 10, 6, 0],
};
const c = (name: string): Ch => {
  const m = /^([A-G][#b]?)(.*)$/.exec(name);
  if (!m) throw new Error(name);
  return { r: nn(`${m[1]}4`) % 12, q: m[2] as Q };
};
const tr = (ch: Ch, k: number): Ch => ({ r: (ch.r + k + 12) % 12, q: ch.q });
/** 中心の周り 1 オクターブに n 音を置く（共通音は同じ高さに残る） */
const voice = (ch: Ch, n: number, center: number): number[] =>
  UP[ch.q]
    .slice(0, n)
    .map((iv) => {
      const pc = (ch.r + iv) % 12;
      let x = center - 6 + ((((pc - (center - 6)) % 12) + 12) % 12);
      if (x >= center + 6) x -= 12;
      return x;
    })
    .sort((a, b) => a - b);
/** ベースの根音（E1〜D#2） */
const low = (ch: Ch) => 28 + ((ch.r - 4 + 12) % 12);
/** 旋律の音の下に和音の音を 3 つ置く（和音にない音はオクターブで重ねる） */
const harmonize = (top: number, ch: Ch): number[] => {
  const set = new Set([ch.r, ...UP[ch.q].map((iv) => (ch.r + iv) % 12)]);
  if (!set.has(top % 12)) return [top, top - 12];
  const out = [top];
  for (let x = top - 1; out.length < 4 && x > top - 13; x--) if (set.has(x % 12)) out.push(x);
  return out;
};

// ---- 旋律（16 分の位置・音名・長さ（16 分）・ベロシティ） ----
type Mel = [number, string, number, number];
const THEME: Mel[][] = [
  [
    [2, 'B4', 1, 92],
    [3, 'D5', 1, 96],
    [4, 'E5', 3, 112],
    [8, 'D5', 1, 92],
    [9, 'E5', 1, 96],
    [10, 'G5', 2, 108],
    [12, 'E5', 2, 100],
    [14, 'D5', 2, 96],
  ],
  [
    [0, 'B4', 4, 104],
    [6, 'A4', 1, 88],
    [7, 'B4', 2, 96],
  ],
  [
    [2, 'B4', 1, 92],
    [3, 'D5', 1, 96],
    [4, 'E5', 3, 112],
    [8, 'G5', 1, 96],
    [9, 'A5', 1, 100],
    [10, 'B5', 3, 114],
    [14, 'A5', 1, 96],
    [15, 'G5', 1, 92],
  ],
  [[0, 'E5', 6, 108]],
  [
    [0, 'G5', 1, 104],
    [1, 'A5', 1, 96],
    [2, 'B5', 2, 112],
    [4, 'A5', 1, 98],
    [5, 'G5', 1, 94],
    [6, 'E5', 2, 104],
    [8, 'G5', 1, 96],
    [9, 'E5', 1, 90],
    [10, 'D5', 2, 100],
    [12, 'E5', 4, 108],
  ],
  [
    [2, 'D5', 1, 90],
    [3, 'E5', 1, 96],
    [4, 'B4', 4, 104],
  ],
  [
    [2, 'B4', 1, 92],
    [3, 'D5', 1, 96],
    [4, 'E5', 2, 110],
    [6, 'G5', 1, 98],
    [7, 'E5', 1, 92],
    [8, 'A5', 3, 112],
    [11, 'G5', 1, 96],
    [12, 'E5', 2, 100],
    [14, 'D5', 2, 96],
  ],
  [[0, 'E5', 8, 110]],
];
const THEME2: Mel[][] = [
  [
    [0, 'E5', 1, 100],
    [2, 'B4', 1, 90],
    [3, 'D5', 1, 96],
    [4, 'E5', 2, 112],
    [6, 'G5', 1, 100],
    [7, 'A5', 1, 100],
    [8, 'B5', 4, 116],
    [12, 'A5', 1, 96],
    [13, 'G5', 1, 92],
    [14, 'E5', 2, 100],
  ],
  [
    [0, 'G5', 2, 104],
    [2, 'E5', 1, 92],
    [3, 'D5', 1, 92],
    [4, 'E5', 4, 108],
  ],
  [
    [0, 'E5', 1, 100],
    [2, 'B4', 1, 90],
    [3, 'D5', 1, 96],
    [4, 'E5', 2, 112],
    [6, 'G5', 1, 100],
    [7, 'A5', 1, 100],
    [8, 'B5', 2, 114],
    [10, 'B5', 1, 100],
    [11, 'A5', 1, 96],
    [12, 'B5', 4, 116],
  ],
  [
    [0, 'A5', 1, 100],
    [1, 'G5', 1, 96],
    [2, 'E5', 2, 104],
    [4, 'G5', 2, 100],
    [6, 'E5', 2, 98],
    [8, 'D5', 1, 92],
    [9, 'E5', 7, 108],
  ],
  [
    [0, 'B5', 2, 116],
    [3, 'B5', 1, 104],
    [4, 'A5', 1, 100],
    [5, 'G5', 1, 98],
    [6, 'A5', 2, 108],
    [8, 'G5', 1, 100],
    [9, 'E5', 1, 96],
    [10, 'G5', 2, 108],
    [12, 'E5', 2, 100],
    [14, 'D5', 2, 96],
  ],
  [
    [0, 'E5', 2, 110],
    [3, 'E5', 1, 100],
    [4, 'D5', 1, 96],
    [5, 'B4', 1, 92],
    [6, 'D5', 2, 104],
    [8, 'E5', 4, 112],
  ],
  [
    [0, 'B5', 2, 116],
    [3, 'B5', 1, 104],
    [4, 'A5', 1, 100],
    [5, 'G5', 1, 98],
    [6, 'A5', 2, 108],
    [8, 'B5', 1, 108],
    [9, 'A5', 1, 100],
    [10, 'G5', 1, 100],
    [11, 'A5', 1, 104],
    [12, 'B5', 4, 116],
  ],
  [
    [2, 'G5', 1, 104],
    [3, 'E5', 1, 100],
    [4, 'G5', 1, 104],
    [5, 'A5', 1, 108],
    [6, 'B5', 4, 118],
  ],
];
/** サックスのソロ（E のブルース） */
const SOLO: Mel[][] = [
  [
    [2, 'E5', 1, 98],
    [3, 'G5', 1, 100],
    [4, 'A5', 2, 110],
    [6, 'G5', 1, 96],
    [7, 'E5', 1, 94],
    [8, 'D5', 2, 100],
    [10, 'E5', 4, 108],
  ],
  [
    [2, 'B5', 2, 112],
    [4, 'A5', 1, 100],
    [5, 'G5', 1, 96],
    [6, 'A5', 2, 106],
    [8, 'E5', 6, 108],
  ],
  [
    [0, 'D5', 2, 100],
    [2, 'E5', 1, 96],
    [3, 'G5', 1, 100],
    [4, 'A5', 1, 104],
    [5, 'Bb5', 1, 106],
    [6, 'B5', 6, 118],
    [12, 'A5', 1, 100],
    [13, 'G5', 1, 96],
    [14, 'E5', 2, 100],
  ],
  [
    [0, 'G5', 2, 104],
    [2, 'E5', 2, 98],
    [4, 'D5', 1, 94],
    [5, 'E5', 1, 96],
    [6, 'D5', 1, 92],
    [7, 'B4', 1, 92],
    [8, 'A4', 2, 96],
    [10, 'B4', 6, 104],
  ],
  [
    [0, 'Bb4', 1, 96],
    [1, 'B4', 1, 100],
    [2, 'D5', 1, 100],
    [3, 'E5', 1, 104],
    [4, 'G5', 1, 104],
    [5, 'A5', 1, 106],
    [6, 'Bb5', 1, 108],
    [7, 'B5', 3, 118],
    [10, 'A5', 1, 100],
    [11, 'G5', 1, 96],
    [12, 'E5', 4, 106],
  ],
  [
    [2, 'B5', 2, 114],
    [4, 'B5', 1, 104],
    [5, 'A5', 1, 100],
    [6, 'B5', 2, 112],
    [8, 'A5', 1, 102],
    [9, 'G5', 1, 98],
    [10, 'E5', 1, 96],
    [11, 'G5', 1, 100],
    [12, 'A5', 4, 110],
  ],
  [
    [0, 'B5', 1, 112],
    [1, 'A5', 1, 104],
    [2, 'G5', 1, 100],
    [3, 'E5', 1, 98],
    [4, 'D5', 1, 96],
    [5, 'E5', 1, 98],
    [6, 'G5', 2, 106],
    [8, 'E5', 1, 98],
    [9, 'D5', 1, 94],
    [10, 'B4', 2, 100],
    [12, 'A4', 1, 94],
    [13, 'B4', 1, 96],
    [14, 'D5', 2, 102],
  ],
  [[0, 'E5', 8, 112]],
];
/** サビのブラス（A9・A9 と C9・B7#9 の 2 小節ずつ） */
const HORN_A: Mel[][] = [
  [
    [0, 'E5', 2, 112],
    [3, 'G5', 2, 100],
    [6, 'A5', 3, 110],
    [10, 'G5', 1, 95],
    [11, 'E5', 2, 100],
    [14, 'G5', 2, 105],
  ],
  [
    [0, 'A5', 4, 112],
    [6, 'G5', 1, 92],
    [7, 'E5', 1, 92],
    [8, 'C#5', 2, 100],
    [10, 'E5', 2, 106],
  ],
];
const HORN_C: Mel[][] = [
  [
    [0, 'G5', 2, 110],
    [3, 'Bb5', 3, 104],
    [8, 'G5', 1, 96],
    [10, 'E5', 2, 100],
    [13, 'G5', 3, 108],
  ],
  [
    [0, 'A5', 1, 112],
    [3, 'A5', 1, 108],
    [6, 'A5', 3, 116],
    [12, 'F#5', 1, 100],
    [13, 'D#5', 2, 104],
  ],
];
/** サビの合いの手（E9 の 2 小節） */
const FILL_E: Mel[][] = [
  [
    [2, 'B4', 1, 94],
    [3, 'D5', 1, 98],
    [4, 'E5', 2, 106],
    [6, 'G5', 1, 100],
    [7, 'G#5', 1, 100],
    [8, 'B5', 4, 114],
    [12, 'A5', 1, 98],
    [13, 'G5', 1, 96],
    [14, 'E5', 2, 102],
  ],
  [
    [0, 'D5', 1, 98],
    [1, 'E5', 1, 100],
    [2, 'D5', 1, 94],
    [3, 'B4', 1, 92],
    [4, 'A4', 2, 98],
    [6, 'B4', 6, 106],
  ],
];
const FILL_E2: Mel[][] = [
  [
    [0, 'E5', 1, 104],
    [1, 'G5', 1, 100],
    [2, 'A5', 1, 104],
    [3, 'B5', 1, 108],
    [4, 'D6', 2, 114],
    [6, 'B5', 2, 106],
    [8, 'A5', 1, 100],
    [9, 'G5', 1, 96],
    [10, 'A5', 6, 110],
  ],
];
/** ブリッジの旋律（Cmaj7 Bm7 Am7 D9 Gmaj7 Cmaj7 F#m7b5 B7#9） */
const BRIDGE_MEL: Mel[][] = [
  [
    [0, 'G5', 6, 104],
    [6, 'E5', 2, 94],
    [8, 'D5', 2, 92],
    [10, 'E5', 6, 100],
  ],
  [
    [0, 'F#5', 4, 104],
    [4, 'D5', 4, 96],
    [8, 'B4', 4, 94],
    [12, 'D5', 2, 96],
    [14, 'E5', 2, 100],
  ],
  [
    [0, 'E5', 6, 102],
    [6, 'C5', 2, 92],
    [8, 'B4', 2, 90],
    [10, 'A4', 4, 94],
    [14, 'C5', 2, 96],
  ],
  [
    [0, 'E5', 4, 102],
    [4, 'F#5', 2, 100],
    [6, 'A5', 4, 108],
    [10, 'F#5', 2, 98],
    [12, 'E5', 4, 100],
  ],
  [
    [0, 'D5', 6, 100],
    [6, 'B4', 2, 92],
    [8, 'F#5', 6, 106],
    [14, 'G5', 2, 104],
  ],
  [
    [0, 'G5', 4, 108],
    [4, 'E5', 4, 100],
    [8, 'B5', 6, 114],
    [14, 'A5', 2, 104],
  ],
  [
    [0, 'A5', 4, 110],
    [4, 'C6', 4, 116],
    [8, 'A5', 2, 104],
    [10, 'F#5', 2, 100],
    [12, 'E5', 4, 102],
  ],
  [
    [0, 'D#5', 4, 104],
    [4, 'F#5', 2, 104],
    [6, 'A5', 2, 108],
    [8, 'B5', 2, 112],
    [10, 'A5', 2, 106],
    [12, 'D5', 2, 108],
    [14, 'D#5', 2, 112],
  ],
];
/** ブラスが主題を吹く間のサックスの合いの手 */
const SAX_ANS: Mel[][] = [
  [
    [10, 'G5', 1, 96],
    [11, 'A5', 1, 98],
    [12, 'B5', 2, 108],
    [14, 'A5', 1, 96],
    [15, 'G5', 1, 92],
  ],
  [
    [8, 'E5', 1, 96],
    [9, 'G5', 1, 98],
    [10, 'B5', 1, 104],
    [11, 'D6', 3, 112],
    [14, 'B5', 2, 100],
  ],
];

// ---- ベース（16 分の位置・根音からの半音・ベロシティ・長さ（16 分））。ベロシティ 50 未満はデッドノート ----
type BN = [number, number, number, number];
const RIFF: BN[][] = [
  [
    [0, 0, 112, 1.6],
    [2, 0, 40, 0.4],
    [3, 12, 110, 0.8],
    [4, 10, 88, 1],
    [6, 12, 104, 0.8],
    [7, 0, 40, 0.4],
    [8, 0, 106, 1.2],
    [10, 7, 92, 1],
    [11, 10, 94, 1],
    [12, 12, 112, 0.8],
    [14, 3, 96, 0.7],
    [15, 4, 100, 1],
  ],
  [
    [0, 0, 112, 1.6],
    [3, 12, 110, 0.8],
    [5, 0, 40, 0.4],
    [6, 7, 96, 1],
    [7, 10, 96, 1],
    [8, 12, 106, 0.8],
    [10, 0, 42, 0.4],
    [11, 0, 104, 1],
    [12, 3, 92, 0.7],
    [13, 4, 96, 0.7],
    [14, 7, 100, 0.8],
    [15, 10, 100, 0.8],
  ],
];
const BASS_SOLO: BN[][] = [
  [
    [0, 0, 115, 1],
    [1, 0, 40, 0.3],
    [2, 12, 110, 0.6],
    [3, 0, 45, 0.3],
    [4, 10, 100, 0.6],
    [5, 12, 110, 0.6],
    [6, 0, 40, 0.3],
    [7, 15, 105, 0.9],
    [8, 16, 110, 1],
    [10, 12, 110, 1],
    [11, 0, 40, 0.3],
    [12, 7, 100, 0.9],
    [13, 10, 105, 0.9],
    [14, 12, 115, 1],
    [15, 0, 40, 0.3],
  ],
  [
    [0, 0, 115, 0.8],
    [1, 0, 40, 0.3],
    [2, 0, 110, 0.8],
    [3, 12, 115, 0.6],
    [4, 0, 40, 0.3],
    [5, 12, 110, 0.6],
    [6, 0, 40, 0.3],
    [7, 12, 110, 0.6],
    [8, 10, 105, 0.9],
    [9, 7, 100, 0.9],
    [10, 5, 100, 0.9],
    [11, 3, 100, 0.9],
    [12, 4, 105, 0.9],
    [13, 7, 105, 0.9],
    [14, 10, 110, 0.9],
    [15, 11, 110, 0.9],
  ],
  [
    [0, 12, 118, 1.5],
    [2, 24, 115, 0.6],
    [3, 22, 110, 0.6],
    [4, 19, 105, 0.8],
    [5, 17, 105, 0.8],
    [6, 15, 105, 0.8],
    [7, 12, 110, 0.8],
    [8, 0, 115, 0.8],
    [9, 0, 40, 0.3],
    [10, 12, 110, 0.6],
    [11, 0, 40, 0.3],
    [12, 19, 105, 0.8],
    [13, 22, 110, 0.8],
    [14, 24, 118, 2],
  ],
  [
    [2, 22, 105, 0.8],
    [3, 24, 110, 0.8],
    [4, 22, 100, 0.8],
    [5, 19, 100, 0.8],
    [6, 17, 100, 0.8],
    [7, 15, 100, 0.8],
    [8, 12, 110, 1],
    [10, 10, 105, 0.9],
    [11, 7, 100, 0.9],
    [12, 5, 100, 0.9],
    [13, 3, 100, 0.9],
    [14, 0, 115, 2],
  ],
  [
    [0, 0, 115, 1],
    [2, 0, 40, 0.3],
    [3, 12, 112, 0.6],
    [4, 0, 40, 0.3],
    [5, 15, 108, 0.6],
    [6, 16, 110, 0.8],
    [8, 12, 112, 0.6],
    [9, 0, 40, 0.3],
    [10, 0, 108, 0.8],
    [11, 12, 112, 0.6],
    [12, 10, 104, 0.8],
    [13, 7, 100, 0.8],
    [14, 0, 40, 0.3],
    [15, 10, 104, 0.8],
  ],
  [
    [0, 12, 116, 1],
    [1, 0, 40, 0.3],
    [2, 12, 110, 0.5],
    [3, 10, 104, 0.6],
    [4, 12, 112, 0.6],
    [6, 7, 104, 0.8],
    [7, 0, 40, 0.3],
    [8, 5, 100, 0.8],
    [9, 7, 104, 0.8],
    [10, 10, 106, 0.8],
    [11, 12, 112, 0.8],
    [12, 15, 110, 0.6],
    [13, 16, 112, 0.6],
    [14, 19, 116, 1.6],
  ],
  [
    [0, 0, 118, 0.6],
    [1, 12, 112, 0.5],
    [2, 0, 45, 0.3],
    [3, 12, 112, 0.5],
    [4, 0, 116, 0.6],
    [5, 12, 112, 0.5],
    [6, 0, 45, 0.3],
    [7, 12, 114, 0.5],
    [8, 0, 118, 0.6],
    [9, 12, 112, 0.5],
    [10, 0, 45, 0.3],
    [11, 12, 114, 0.5],
    [12, 0, 118, 0.6],
    [13, 12, 114, 0.5],
    [14, 0, 45, 0.3],
    [15, 12, 116, 0.5],
  ],
  [
    [0, 24, 120, 1],
    [2, 22, 112, 0.8],
    [3, 19, 110, 0.8],
    [4, 17, 108, 0.8],
    [5, 15, 108, 0.8],
    [6, 12, 110, 0.8],
    [7, 10, 106, 0.8],
    [8, 7, 106, 0.8],
    [9, 5, 104, 0.8],
    [10, 3, 106, 0.8],
    [11, 4, 108, 0.8],
    [12, 0, 120, 3],
  ],
];

// ---- 伴奏の型（16 分ずつ） ----
const CLAV_A = ['S.sS..Ls.S.sL.Ss', 'L.sS.sS..SLs.S.s'];
const CLAV_B = ['S..S..S.L.sS.sS.', '.sS.L.S..S.sS.L.'];
const CLAV_SPARSE = ['S.......S..S....', '..S.....S.......'];
const GTR_A = ['g.g.Gg.gg.g.Gg.g', 'g.ggGg.gg.gGG.g.'];
const GTR_B = ['G.g.G.gGg.g.G.gg', 'G.g.G.gGg.gGG.g.'];

// ---- 打楽器 ----
const K = 36,
  SN = 38,
  SS = 37,
  CH = 42,
  OH = 46,
  CR = 49,
  CR2 = 57,
  TB = 54,
  RB = 53;
const TOMS = [50, 48, 47, 45, 43, 41];
const KICK_A = ['x..x..x...xx....', 'x..x...x..x..x..'];
const SNARE_A = ['....X..g.g..X..g', '..g.X..g.g.gX.g.'];
const KICK_B = ['x..x..x.x.x..x..', 'x..x..x.x..x.x..'];
const SNARE_B = ['....X..g...gX.g.', '....X..g.g..X.gg'];

export default function build(): Uint8Array {
  const s = new Song('Ninth Avenue Strut', BPM, { seed: 1 });
  s.jitter = 0.008;
  s.vj = 5;

  const bass = s.part('Slap Bass', 0, 36, 108, 64);
  const clav = s.part('Clavinet', 1, 7, 84, 44);
  const gtr = s.part('Muted Guitar', 2, 28, 110, 88);
  const brass = s.part('Brass Section', 3, 61, 92, 70);
  const sax = s.part('Alto Sax', 4, 65, 116, 58);
  const lead = s.part('Synth Lead', 5, 81, 108, 64);
  const ep = s.part('E.Piano', 6, 4, 84, 50);
  const dr = s.part('Drums', 9, 0, 100, 64);

  // ---- 部品 ----
  const bassBar = (bar: number, ch: Ch, riff: BN[], g = 1, from = 0, until = 16) => {
    const r = low(ch);
    for (const [p, o, v, d] of riff) {
      if (p < from || p >= until) continue;
      const dead = v < 50;
      bass.note(at(bar, p), d * S16 * 0.9, r + o, dead ? v : v * g);
    }
  };
  /** ブリッジのベース（8 分中心で次の根音へ寄る） */
  const bassWalk = (bar: number, ch: Ch, next: Ch) => {
    const r = low(ch),
      third = UP[ch.q][0],
      nr = low(next);
    const approach = nr > r ? nr - 1 : nr + 1;
    bass.note(at(bar, 0), 0.7, r, 108);
    bass.note(at(bar, 3), 0.1, r, 40);
    bass.note(at(bar, 4), 0.2, r + 12, 104);
    bass.note(at(bar, 6), 0.4, r + 7, 96);
    bass.note(at(bar, 8), 0.4, r + third + 12, 100);
    bass.note(at(bar, 10), 0.2, r + 12, 104);
    bass.note(at(bar, 11), 0.1, r, 40);
    bass.note(at(bar, 12), 0.4, r + 7, 96);
    bass.note(at(bar, 14), 0.4, approach + (approach < r - 2 ? 12 : 0), 100);
  };
  const clavBar = (bar: number, ch: Ch, pat: string, g = 1) => {
    const st = voice(ch, 3, 66),
      lo = 48 + ch.r,
      line = [0, -2, 0, 3];
    let li = 0;
    for (let p = 0; p < 16; p++) {
      const x = pat[p];
      if (x === 'S') clav.chord(at(bar, p), 0.13, st, (p % 4 === 0 ? 96 : 88) * g);
      else if (x === 's') clav.chord(at(bar, p), 0.06, st, 40 * g);
      else if (x === 'L') clav.note(at(bar, p), 0.16, lo + line[li++ % 4], 86 * g);
    }
  };
  const gtrBar = (bar: number, ch: Ch, pat: string, g = 1) => {
    const v = voice(ch, 3, 74).slice(1);
    for (let p = 0; p < 16; p++) {
      const x = pat[p];
      if (x === 'G') gtr.chord(at(bar, p), 0.1, v, 92 * g);
      else if (x === 'g') gtr.chord(at(bar, p), 0.05, v, 36 * g);
    }
  };
  const brassHit = (b: number, ch: Ch, d: number, v: number) => brass.chord(b, d, voice(ch, 4, 68), v);
  const brassMel = (bar: number, mel: Mel[], ch: Ch, k = 0, g = 1) => {
    for (const [p, n, d, v] of mel) brass.chord(at(bar, p), d * S16 * 0.9, harmonize(nn(n) + k, ch), v * g);
  };
  /** 旋律（長い音はしゃくり上げる） */
  const melody = (pt: Part, bar: number, mel: Mel[], k = 0, g = 1, scoop = true) => {
    for (const [p, n, d, v] of mel) {
      const b = at(bar, p);
      if (scoop && d >= 3) {
        pt.bend(b - 0.01, -0.22);
        pt.bend(b + 0.06, -0.08);
        pt.bend(b + 0.12, 0);
      }
      pt.note(b, d * S16 * 0.94, nn(n) + k, v * g);
    }
  };
  const epBar = (bar: number, ch: Ch, g = 1) => {
    const v = voice(ch, 4, 62);
    ep.chord(at(bar, 0), 1.4, v, 74 * g);
    ep.chord(at(bar, 6), 2.3, v, 66 * g);
  };

  // ---- 打楽器 ----
  interface DOpt {
    k?: string;
    s?: string;
    hat?: 'h16' | 'open8' | 'h8' | 'none';
    open?: boolean;
    g?: number;
    side?: boolean;
    tamb?: boolean;
    ghost?: boolean;
    until?: number;
  }
  const drumBar = (bar: number, o: DOpt) => {
    const g = o.g ?? 1,
      until = o.until ?? 16;
    for (let p = 0; p < until; p++) {
      const b = at(bar, p);
      if (o.k && o.k[p] !== '.') dr.note(b, 0.2, K, (p % 4 === 0 ? 112 : 98) * g);
      const sx = o.s?.[p];
      if (sx === 'X') dr.note(b, 0.2, o.side ? SS : SN, (o.side ? 92 : 108) * g);
      else if (sx === 'g' && o.ghost !== false) dr.note(b, 0.1, SN, 28, { vj: 6 });
      const hat = o.hat ?? 'h16';
      if (hat === 'h16') {
        if (o.open && p === 14) dr.note(b, 0.3, OH, 72 * g);
        else dr.note(b, 0.1, CH, (p % 4 === 0 ? 86 : p % 4 === 2 ? 66 : 42) * g);
      } else if (hat === 'open8') {
        if (p % 4 === 0) dr.note(b, 0.1, CH, 84 * g);
        else if (p % 4 === 2) dr.note(b, 0.3, OH, 70 * g);
        else if (p % 2 === 1) dr.note(b, 0.1, CH, 34 * g);
      } else if (hat === 'h8' && p % 2 === 0) dr.note(b, 0.1, CH, (p % 4 === 0 ? 80 : 58) * g);
      if (o.tamb && p % 2 === 0) dr.note(b, 0.1, TB, (p % 4 === 2 ? 74 : 46) * g);
    }
  };
  const groove = (bar: number, i: number, o: DOpt = {}) => drumBar(bar, { k: KICK_A[i % 2], s: SNARE_A[i % 2], ...o });
  const grooveB = (bar: number, i: number, o: DOpt = {}) =>
    drumBar(bar, { k: KICK_B[i % 2], s: SNARE_B[i % 2], hat: 'open8', ...o });
  const crash = (b: number, v = 108, n = CR) => {
    dr.note(b, 0.5, n, v);
    dr.note(b, 0.2, K, 112);
  };
  /** 小節の途中からのフィル（スネア・タム） */
  const fill = (bar: number, from: number, kind: 'snare' | 'toms' | 'mix') => {
    for (let p = from; p < 16; p++) {
      const t = (p - from) / Math.max(1, 15 - from),
        v = 70 + 40 * t,
        b = at(bar, p);
      if (kind === 'snare' || (kind === 'mix' && p < from + (16 - from) / 2)) dr.note(b, 0.1, SN, v);
      else dr.note(b, 0.15, TOMS[Math.min(5, Math.floor(t * 6))], v);
      if (p % 4 === 0) dr.note(b, 0.2, K, 100);
    }
  };

  // ---- 曲 ----
  const E9 = c('E9');
  let bar = 0;

  // 前奏（8）: ドラム → ベース → クラビネット → ギター → ブラスの呼び込み
  for (let i = 0; i < 8; i++) {
    const B = bar + i;
    if (i === 0) drumBar(B, { k: KICK_A[0], hat: 'h16', g: 0.85 });
    else if (i === 7) {
      groove(B, i, { until: 8 });
      fill(B, 8, 'mix');
    } else groove(B, i, { open: i % 2 === 1, ghost: i >= 2 });
    if (i === 1) fill(B, 14, 'snare');
    if (i >= 2) bassBar(B, E9, RIFF[i % 2], i < 4 ? 0.9 : 1);
    if (i >= 4) clavBar(B, E9, CLAV_A[i % 2], i < 6 ? 0.85 : 1);
    if (i >= 6) gtrBar(B, E9, GTR_A[i % 2]);
  }
  brassHit(at(bar + 7, 6), c('E7#9'), 0.2, 104);
  brassHit(at(bar + 7, 10), c('E7#9'), 0.2, 108);
  brassHit(at(bar + 7, 14), c('E7#9'), 0.45, 114);
  bar += 8;

  // 主題 A1（16）: サックスの主題 → 変奏はブラスが重なる
  const aSection = (
    B0: number,
    ch: Ch,
    k: number,
    o: { solo?: boolean; brassTheme?: boolean; tamb?: boolean; synth?: boolean },
  ) => {
    crash(at(B0, 0));
    for (let i = 0; i < 16; i++) {
      const B = B0 + i;
      const last = i === 15,
        mid = i === 7;
      if (last) {
        groove(B, i, { until: 8, tamb: o.tamb });
        fill(B, 8, 'toms');
      } else if (mid) {
        groove(B, i, { until: 12, tamb: o.tamb });
        fill(B, 12, 'snare');
      } else groove(B, i, { open: i % 2 === 1, tamb: o.tamb });
      if (i === 8) crash(at(B, 0), 96, CR2);
      bassBar(B, ch, RIFF[i % 2], 1, 0, last ? 12 : 16);
      clavBar(B, ch, (o.solo || o.brassTheme ? CLAV_B : CLAV_A)[i % 2]);
      gtrBar(B, ch, (o.solo ? GTR_B : GTR_A)[i % 2], 0.95);
    }
    // 旋律
    if (o.solo) {
      for (let i = 0; i < 8; i++) melody(sax, B0 + i, SOLO[i], k);
      for (let i = 0; i < 8; i++) {
        brassMel(B0 + 8 + i, THEME[i], ch, k, 0.95);
        if (i % 2 === 1) melody(sax, B0 + 8 + i, SAX_ANS[(i >> 1) % 2], k, 0.92);
      }
    } else {
      for (let i = 0; i < 8; i++) {
        if (o.synth) {
          melody(lead, B0 + i, THEME[i], k, 1);
          melody(sax, B0 + i, THEME[i], k - 12, 0.95);
        } else melody(sax, B0 + i, THEME[i], k);
        // ブラスの応答句
        if (i % 2 === 1) {
          const hc = tr(c('E7#9'), k);
          brassHit(at(B0 + i, 10), hc, 0.25, 98);
          brassHit(at(B0 + i, 12), hc, 0.2, 92);
          brassHit(at(B0 + i, 14), hc, 0.5, 112);
        }
      }
      for (let i = 0; i < 8; i++) {
        if (o.synth) {
          melody(lead, B0 + 8 + i, THEME2[i], k, 1);
          melody(sax, B0 + 8 + i, THEME2[i], k - 12, 0.95);
        } else melody(sax, B0 + 8 + i, THEME2[i], k);
        if (i >= 4) brassMel(B0 + 8 + i, THEME2[i], ch, k, 0.85);
        else if (i % 2 === 1) {
          brassHit(at(B0 + 8 + i, 10), ch, 0.2, 96);
          brassHit(at(B0 + 8 + i, 14), ch, 0.5, 108);
        }
      }
    }
  };
  aSection(bar, E9, 0, {});
  bar += 16;

  // サビ B（8）: 動く進行とブラスのライン
  const bSection = (B0: number, k: number, fills: Part) => {
    const chart = ['A9', 'A9', 'E9', 'E9', 'C9', 'B7#9', 'E9', 'E9'].map((n) => tr(c(n), k));
    crash(at(B0, 0));
    for (let i = 0; i < 8; i++) {
      const B = B0 + i,
        ch = chart[i];
      if (i < 7) {
        grooveB(B, i, { tamb: k !== 0 });
        if (i === 3) dr.note(at(B, 14), 0.3, CR2, 84);
        if (i === 4) crash(at(B, 0), 100);
        bassBar(B, ch, RIFF[i % 2]);
        clavBar(B, ch, CLAV_B[i % 2], 0.95);
        gtrBar(B, ch, GTR_B[i % 2]);
      }
      if (i === 2 || i === 6) epBar(B, ch, 0.8);
    }
    brassMel(B0, HORN_A[0], chart[0], k);
    brassMel(B0 + 1, HORN_A[1], chart[1], k);
    brassMel(B0 + 4, HORN_C[0], chart[4], k);
    brassMel(B0 + 5, HORN_C[1], chart[5], k);
    melody(fills, B0 + 2, FILL_E[0], k);
    melody(fills, B0 + 3, FILL_E[1], k);
    melody(fills, B0 + 6, FILL_E2[0], k);
    // 最後の小節は全員でキメ
    const B = B0 + 7,
      hc = tr(c('E7#9'), k),
      lr = low(hc);
    for (const [p, d] of [
      [3, 0.2],
      [6, 0.2],
      [10, 0.2],
      [14, 0.4],
    ] as const) {
      const b = at(B, p);
      brassHit(b, hc, d, 112);
      clav.chord(b, 0.12, voice(hc, 3, 66), 96);
      gtr.chord(b, 0.1, voice(hc, 3, 74).slice(1), 94);
      bass.note(b, d, lr + (p === 14 ? 12 : 0), 112);
      dr.note(b, 0.2, K, 110);
      dr.note(b, 0.2, SN, 100);
      if (p === 14) dr.note(b, 0.4, CR2, 96);
    }
    bass.note(at(B, 0), 0.4, lr, 110);
    dr.note(at(B, 0), 0.1, CH, 80);
  };
  bSection(bar, 0, sax);
  bar += 8;

  // ブレイク（4）: 全員で 1 つ打って止まる → ドラムだけ → ベースだけ
  {
    const hc = c('E7#9');
    crash(at(bar, 0), 116);
    brassHit(at(bar, 0), hc, 0.6, 118);
    clav.chord(at(bar, 0), 0.2, voice(hc, 3, 66), 100);
    gtr.chord(at(bar, 0), 0.2, voice(hc, 3, 74).slice(1), 96);
    bass.note(at(bar, 0), 0.6, 28, 118);
    bass.note(at(bar, 0), 0.6, 40, 100);
    sax.note(at(bar, 0), 0.6, nn('G5'), 110);
    // ドラムのソロ
    for (const [p, n, v] of [
      [8, SN, 104],
      [10, SN, 60],
      [11, SN, 96],
      [12, TOMS[0], 100],
      [13, TOMS[0], 80],
      [14, TOMS[2], 100],
      [15, TOMS[4], 104],
    ] as const)
      dr.note(at(bar, p), 0.15, n, v);
    dr.note(at(bar, 8), 0.2, K, 104);
    dr.note(at(bar, 14), 0.2, K, 100);
    drumBar(bar + 1, { k: 'x..x..x.x..x..x.', s: '..g.X.gg.g.gXgXg', hat: 'h16', g: 1.05 });
    dr.note(at(bar + 1, 15), 0.3, OH, 74);
    // ベースだけ
    bassBar(bar + 2, E9, RIFF[0], 1.05);
    bassBar(bar + 3, E9, BASS_SOLO[1], 1.0);
    dr.note(at(bar + 3, 12), 0.1, SN, 70);
    dr.note(at(bar + 3, 13), 0.1, SN, 80);
    dr.note(at(bar + 3, 14), 0.1, SN, 95);
    dr.note(at(bar + 3, 15), 0.1, SN, 108);
  }
  bar += 4;

  // 主題 A2（16）: サックスのソロ → ブラスの主題とサックスの合いの手
  aSection(bar, E9, 0, { solo: true });
  bar += 16;

  // ブリッジ（8）: エレクトリックピアノとシンセリード、サイドスティックで静かに
  {
    const chart = ['Cmaj7', 'Bm7', 'Am7', 'D9', 'Gmaj7', 'Cmaj7', 'F#m7b5', 'B7#9'].map(c);
    for (let i = 0; i < 8; i++) {
      const B = bar + i,
        ch = chart[i],
        next = chart[i + 1] ?? E9;
      if (i < 6)
        drumBar(B, { k: 'x.....x...x.....', s: '....X..g....X..g', hat: 'h8', side: i < 4, g: 0.8 + i * 0.03 });
      else if (i === 6) drumBar(B, { k: 'x..x..x...x.....', s: '....X..g.g..X.gg', hat: 'h16', g: 0.95 });
      if (i === 0) dr.note(at(B, 0), 0.6, CR, 80);
      if (i === 4) dr.note(at(B, 0), 0.6, RB, 70);
      epBar(B, ch, 0.9 + i * 0.02);
      if (i < 7) bassWalk(B, ch, next);
      gtrBar(B, ch, GTR_A[i % 2], 0.7);
      if (i >= 4 && i < 7) clavBar(B, ch, CLAV_SPARSE[i % 2], 0.8);
      melody(lead, B, BRIDGE_MEL[i], 0, 0.95);
    }
    // 最後の小節: B7#9 のキメとフィル
    const B = bar + 7,
      hc = chart[7];
    for (const [p, d, v] of [
      [0, 0.3, 108],
      [3, 0.2, 104],
      [6, 0.6, 114],
    ] as const) {
      const b = at(B, p);
      brassHit(b, hc, d, v);
      clav.chord(b, 0.12, voice(hc, 3, 66), 92);
      bass.note(b, d, low(hc), 112);
      crash(b, 96);
    }
    fill(B, 8, 'toms');
  }
  bar += 8;

  // ベースソロ（8）: ドラムを薄くし、クラビネットとブラスは少しだけ
  for (let i = 0; i < 8; i++) {
    const B = bar + i;
    if (i === 7) {
      drumBar(B, { k: KICK_A[1], s: '....X...........', hat: 'h16', g: 0.75, until: 12 });
      fill(B, 12, 'snare');
    } else drumBar(B, { k: KICK_A[i % 2], s: '....X.......X...', hat: 'h16', g: 0.72, ghost: false });
    bassBar(B, E9, BASS_SOLO[i], 1.06);
    if (i % 2 === 0 && i < 6) clavBar(B, E9, CLAV_SPARSE[(i >> 1) % 2], 0.85);
    gtrBar(B, E9, GTR_A[i % 2], 0.6);
  }
  crash(at(bar, 0), 96);
  brassHit(at(bar + 3, 14), c('E7#9'), 0.4, 100);
  brassHit(at(bar + 5, 10), E9, 0.2, 96);
  brassHit(at(bar + 5, 14), E9, 0.4, 104);
  bar += 8;

  // つなぎ（2）: Bb9 → B9 → C9 → C#9 → D7#9 と半音で上がって G へ転調
  {
    const steps: [number, number, string, number][] = [
      [0, 0, 'Bb9', 1.4],
      [0, 8, 'B9', 1.4],
      [1, 0, 'C9', 0.3],
      [1, 3, 'C#9', 0.3],
      [1, 6, 'D7#9', 1.4],
    ];
    for (const [i, p, n, d] of steps) {
      const b = at(bar + i, p),
        ch = c(n);
      brassHit(b, ch, d, 104 + i * 6);
      clav.chord(b, 0.14, voice(ch, 3, 66), 94);
      gtr.chord(b, 0.12, voice(ch, 3, 74).slice(1), 92);
      ep.chord(b, d, voice(ch, 4, 62), 72);
      bass.note(b, Math.min(d, 1), low(ch), 112);
      crash(b, 92 + i * 8, i ? CR : CR2);
    }
    drumBar(bar, { hat: 'h16', g: 0.7 });
    dr.note(at(bar, 4), 0.2, SN, 96);
    dr.note(at(bar, 12), 0.2, SN, 100);
    fill(bar + 1, 8, 'mix');
    melody(
      sax,
      bar + 1,
      [
        [8, 'A4', 1, 96],
        [9, 'C5', 1, 100],
        [10, 'D5', 1, 104],
        [11, 'F5', 1, 108],
        [12, 'F#5', 1, 110],
        [13, 'A5', 1, 112],
        [14, 'C6', 2, 116],
      ],
      0,
      1,
      false,
    );
  }
  bar += 2;

  // 主題 A3（16）: G へ転調。シンセリードとサックスのオクターブ、タンバリンを足す
  const G9 = c('G9');
  aSection(bar, G9, 3, { synth: true, tamb: true });
  bar += 16;

  // サビ B2（8）: G で。合いの手はシンセリード
  bSection(bar, 3, lead);
  bar += 8;

  // 終わり（6）: G9 のバンプでソロ → 全員のキメ → 最後の和音
  {
    crash(at(bar, 0), 116);
    for (let i = 0; i < 4; i++) {
      const B = bar + i;
      groove(B, i, { open: i % 2 === 1, tamb: true });
      bassBar(B, G9, RIFF[i % 2]);
      clavBar(B, G9, CLAV_A[i % 2]);
      gtrBar(B, G9, GTR_B[i % 2], 0.95);
      melody(lead, B, SOLO[4 + i], 3);
      melody(sax, B, SOLO[4 + i], 3 - 12, 0.95);
      if (i % 2 === 1) {
        brassHit(at(B, 10), G9, 0.2, 98);
        brassHit(at(B, 14), G9, 0.45, 110);
      }
    }
    // キメ
    const B = bar + 4,
      hc = c('G7#9');
    for (const [p, d] of [
      [0, 0.3],
      [3, 0.2],
      [6, 0.2],
      [10, 0.4],
    ] as const) {
      const b = at(B, p);
      brassHit(b, hc, d, 114);
      clav.chord(b, 0.12, voice(hc, 3, 66), 98);
      gtr.chord(b, 0.1, voice(hc, 3, 74).slice(1), 94);
      bass.note(b, d, low(hc) + (p === 10 ? 12 : 0), 114);
      dr.note(b, 0.2, K, 112);
      dr.note(b, 0.2, SN, 104);
      if (p === 0) dr.note(b, 0.5, CR, 108);
    }
    for (let p = 12; p < 16; p++) dr.note(at(B, p), 0.1, TOMS[p - 12], 90 + (p - 12) * 6);
    // 最後の和音
    const end = at(bar + 5, 0);
    brass.chord(end, 5.5, [...voice(hc, 4, 68), nn('G5')], 118);
    clav.chord(end, 0.3, voice(hc, 3, 66), 104);
    gtr.chord(end, 0.4, voice(hc, 3, 74).slice(1), 98);
    ep.chord(end, 6, voice(hc, 4, 62), 84);
    bass.note(end, 3, low(hc), 120);
    bass.bend(end + 1.5, 0);
    bass.ramp(11, end + 2, end + 3, 127, 90);
    for (let x = 0; x <= 8; x++) bass.bend(end + 1.6 + x * 0.15, -x / 8);
    lead.note(end, 5.5, nn('G6'), 112);
    sax.note(end, 5.5, nn('D6'), 108);
    lead.bend(end + 4, 0);
    crash(end, 122);
    dr.note(end, 1, CR2, 110);
  }

  return s.bytes();
}
