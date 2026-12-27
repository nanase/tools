/** 伴奏の和音。小節ごとに書き、弾く人が鳴らした音の位置から引く。和音の付け方は自作 */
interface Harmony {
  /** 主音（持続音に使う） */
  key: string;
  /** 初めの小節の前の拍数と、1 小節の拍数 */
  pick: number;
  bar: number;
  /** 小節の並び。「,D@2」は、その小節の 2 拍目（0 から数える）で替わる和音 */
  ch: string;
}
const HARMONY: Record<string, Harmony> = {
  grace: { key: 'G', pick: 1, bar: 3, ch: 'G G C G G Em D G G C G G G,D@2 G' },
  home: {
    key: 'Db',
    pick: 0,
    bar: 4,
    ch: 'Db Ab Db Ab,Db@2 Gb,Ab@2,Bbm@3 Gb,Ab@1,Bbm@2 Gb,Ab@2,Bbm@3 Gb,Ab@1,Bbm@2 Db Ab Db Ebm,Db@2',
  },
  joy: {
    key: 'D',
    pick: 0,
    bar: 4,
    ch: 'D A D D,A@2 D A D A,D@2 A,D@2 A,D@2 A,D@2,A@3 D,A@1,D@3 D A D A,D@2',
  },
  star: { key: 'C', pick: 0, bar: 4, ch: 'C F,C@2 F,C@2 G,C@2 C,F@2 C,G@2 C,F@2 C,G@2 C F,C@2 F,C@2 G,C@2' },
  auld: { key: 'F', pick: 1, bar: 4, ch: 'F C F Bb F C Bb,C@3 F F C F Bb F C Bb,C@3 F' },
  derry: {
    key: 'Eb',
    pick: 1.5,
    bar: 4,
    ch: 'Eb Ab Eb Bb Eb Ab,G@1.5,Cm@2 Eb,Bb@2 Eb Eb,Gm@2 Eb Eb,Gm@2 Bb Eb,Ab@2 Eb Eb,Ab@2 Eb',
  },
};
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const root = (s: string): number => (PC[s[0]] + (s[1] === 'b' ? 11 : 0)) % 12;
/** 旋律より下に置いた和音（MIDI の番号）。いちばん低い根音と、近い所に集めた 3 音 */
const voicing = (s: string): number[] => {
  const r = root(s),
    low = r < 5 ? 48 + r : 36 + r;
  return [low, ...[0, s.endsWith('m') ? 3 : 4, 7].map((d) => 52 + ((r + d - 52 + 120) % 12))].sort((a, b) => a - b);
};
/** 持続音。主音と 5 度 */
export const drone = (song: string | undefined): number[] => {
  const r = root(HARMONY[song ?? '']?.key ?? 'C'),
    low = r < 5 ? 48 + r : 36 + r;
  return [low, low + 7, low + 12];
};
/** 曲の先頭から at 拍の位置の和音の名前 */
export const chordName = (song: string, at: number): string => {
  const h = HARMONY[song],
    q = at - h.pick,
    bars = h.ch.split(' ');
  if (q < 0) return h.key;
  const i = Math.min(bars.length - 1, Math.floor(q / h.bar + 1e-6)),
    b = q - i * h.bar;
  let name = '';
  for (const c of bars[i].split(',')) {
    const [n, s] = c.split('@');
    if (+(s ?? 0) <= b + 1e-6) name = n;
  }
  return name;
};
export const chordAt = (song: string, at: number): number[] => voicing(chordName(song, at));
