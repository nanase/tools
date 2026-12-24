/** 曲。著作権の切れた旋律を、12 の音に合わせてこのページで起こした */
export interface Ev {
  /** 始まり・長さ [拍] */
  t: number;
  d: number;
  /** 音の番号 */
  i: number;
}
export interface Song {
  id: string;
  name: string;
  by: string;
  /** 1 分あたりの拍数 */
  bpm: number;
  ev: Ev[];
  len: number;
}
/** 音の番号と階名。sol・la は 1 オクターブ下 */
const NO: Record<string, number> = { S: 0, L: 1, d: 2, r: 3, m: 4, f: 5, s: 6, l: 7, t: 8, D: 9, R: 10, M: 11 };
/** "d1.5 m0.5 …" の並びを読む。- は休み */
function line(s: string): Ev[] {
  const o: Ev[] = [];
  let t = 0;
  for (const w of s.trim().split(/\s+/)) {
    if (w === '|') continue;
    const d = Number(w.slice(1));
    if (w[0] !== '-') o.push({ t, d, i: NO[w[0]] });
    t += d;
  }
  return o;
}
const lenOf = (s: string): number =>
  s
    .trim()
    .split(/\s+/)
    .reduce((a, w) => a + (w === '|' ? 0 : Number(w.slice(1))), 0);
const song = (id: string, name: string, by: string, bpm: number, ...parts: string[]): Song => ({
  id,
  name,
  by,
  bpm,
  ev: parts.flatMap(line).sort((a, b) => a.t - b.t),
  len: Math.max(...parts.map(lenOf)),
});
export const SONGS: readonly Song[] = [
  song(
    'home',
    '埴生の宿',
    'ビショップ',
    84,
    `d.5 r.5 | m1.5 f.5 f1.5 s.5 | s2 m1 s1 | f1.5 m.5 f1 r1 | m3 d.5 r.5 | m1.5 f.5 f1.5 s.5 | s2 m1 s1 | f1.5 m.5 f1 r1 | d3 s1 |
     D1.5 t.5 l1.5 s.5 | s2 m1 s1 | f1.5 m.5 f1 r1 | m3 s1 | D1.5 t.5 l1.5 s.5 | s2 m1 s1 | f1.5 m.5 f1 r1 | d4`,
    `-1 | d2 L2 | d4 | L2 S2 | d3 -1 | d2 L2 | d4 | L2 S2 | S3 -1 |
     m2 f2 | d4 | L2 S2 | d3 -1 | m2 f2 | d4 | L2 S2 | S4`,
  ),
  song(
    'largo',
    '家路',
    'ドヴォルザーク',
    66,
    `m1.5 s.5 s2 | m1.5 r.5 d2 | r1 m1 s1.5 m.5 | r4 | m1.5 s.5 s2 | m1.5 r.5 d2 | r1 m1 r1.5 d.5 | d4 |
     l1.5 D.5 D2 | t1 s1 l2 | l1 D1 t1 s1 | l4 | m1.5 s.5 s2 | m1.5 r.5 d2 | r1 m1 r1.5 d.5 | d4`,
    `d4 | L4 | d2 d2 | S4 | d4 | L4 | L2 S2 | S4 | f4 | m2 f2 | f2 m2 | f4 | d4 | L4 | L2 S2 | S4`,
  ),
  song(
    'auld',
    '蛍の光',
    'スコットランド民謡',
    96,
    `S1 | d1.5 d.5 d1 m1 | r1.5 d.5 r1 m1 | d1.5 d.5 m1 s1 | l3 l1 | s1.5 m.5 m1 d1 | r1.5 d.5 r1 m1 | d1.5 L.5 L1 S1 | d3 l1 |
     s1.5 m.5 m1 d1 | r1.5 d.5 r1 l1 | s1.5 m.5 m1 s1 | l3 D1 | s1.5 m.5 m1 d1 | r1.5 d.5 r1 m1 | d1.5 L.5 L1 S1 | d4`,
    `-1 | -4 | S4 | -4 | f3 -1 | d2 -2 | S4 | -4 | m3 -1 | d2 -2 | S4 | d2 -2 | f3 m1 | d2 -2 | S4 | -4 | m4`,
  ),
  song(
    'four',
    '4 音の合図',
    'このページの自作',
    100,
    `d1 m1 s2 | r1 m1 d2 | m1 s1 m1 r1 | d4 | s1 m1 r1 m1 | s2 m2 | r1 d1 r1 m1 | d4`,
    `-2 d2 | -4 | -4 | m4 | -4 | d4 | -4 | s4`,
  ),
];
