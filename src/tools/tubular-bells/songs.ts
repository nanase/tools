/** 演奏する曲。音符は手で打ち込み、どの音も楽器の音域（C4〜F5）に入る高さに移してある。出典は SOURCES.md */
import type { StruckNote, StruckSong } from '@lib/music/struck-player';
import { evenLine } from '@lib/music/transport';

export type SongId = 'west' | 'joy' | 'ode' | 'carol';
export interface Song extends StruckSong {
  id: SongId;
  name: string;
  by: string;
  /** 1 小節の拍の数。小節の先頭でペダルを踏み替える */
  bar: number;
}
const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/**
 * 「d5:2 c#5:1.5 r | …」の形の声部を音符にする。「:」の後は長さ [拍] で、省くと前の音と同じ。r は休み、| は小節線（読み飛ばす）。
 * v は叩く強さ、t は始まりの拍
 */
export function voice(s: string, v = 1, t = 0): StruckNote[] {
  const o: StruckNote[] = [];
  let d = 1;
  for (const w of s.trim().split(/[\s|]+/)) {
    const m = /^(?:r|([a-g])([#b]?)(\d))(?::([\d.]+))?$/.exec(w);
    if (!m) throw new Error(`音符を読めません: ${w}`);
    const [, name, acc, oct, len] = m;
    if (len) d = Number(len);
    if (name) o.push({ t, d, v, n: 12 * (Number(oct) + 1) + STEP[name] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) });
    t += d;
  }
  return o;
}
function song(head: Pick<Song, 'id' | 'name' | 'by' | 'bpm' | 'bar'>, end: number, ...voices: StruckNote[][]): Song {
  return {
    ...head,
    notes: voices.flat().sort((a, b) => a.t - b.t),
    line: evenLine({ bar: head.bar, pickup: 0, end, sec: (b) => (b * 60) / head.bpm }),
  };
}

/** 正時の 4 つの並びと、時を告げる 3 つの鐘 */
const WEST = 'f4:1 a4 g4 c4:2 | f4:1 g4 a4 f4:2 | a4:1 f4 g4 c4:2 | c4:1 g4 a4 f4:2',
  HOURS = 'r:5 f4 f4 f4',
  JOY = `d5:2 c#5:1.5 b4:.5 | a4:3 g4:1 | f#4:2 e4 | d4:3 a4:1 | b4:3 b4:1 | c#5:3 c#5:1 | d5:3 d5:1 | d5 c#5 b4 a4 |
    a4:1.5 g4:.5 f#4:1 d5 | d5 c#5 b4 a4 | a4:1.5 g4:.5 f#4:1 f#4 | f#4 f#4 f#4 f#4:.5 g4 | a4:3 g4:.5 f#4 |
    e4:1 e4 e4 e4:.5 f#4 | g4:3 f#4:.5 e4 | d4:1 d5:2 b4:1 | a4:1.5 g4:.5 f#4:1 g4 | f#4:2 e4 | d4:4`,
  ODE_A = 'a4:1 a4 bb4 c5 | c5 bb4 a4 g4 | f4 f4 g4 a4 |',
  ODE_END = 'g4:1.5 f4:.5 f4:2',
  ODE = `${ODE_A} a4:1.5 g4:.5 g4:2 | ${ODE_A} ${ODE_END} |
    g4:1 g4 a4 f4 | g4 a4:.5 bb4 a4:1 f4 | g4 a4:.5 bb4 a4:1 g4 | f4 g4 c4:2 | ${ODE_A} ${ODE_END}`,
  /** 4 つの音の繰り返しと、5 小節目から重ねる低い声部 */
  CAROL = `${'eb5:1 d5:.5 eb5 c5:1 | '.repeat(16)}c5:3`,
  CAROL_LOW = 'c5:3 bb4 ab4 g4 | ab4 g4 f4 c4 | f4 g4 ab4 g4 | c4';
export const SONGS: readonly Song[] = [
  song(
    { id: 'west', name: 'ウェストミンスターの鐘', by: '作曲者不詳', bpm: 80, bar: 5 },
    40,
    voice(WEST),
    voice(HOURS, 1, 20),
  ),
  song({ id: 'joy', name: 'もろびとこぞりて', by: 'メーソン編', bpm: 116, bar: 4 }, 76, voice(JOY)),
  song({ id: 'ode', name: '歓喜の歌', by: 'ベートーヴェン', bpm: 112, bar: 4 }, 64, voice(ODE)),
  song(
    { id: 'carol', name: 'キャロル・オブ・ザ・ベル', by: 'レオントーヴィチ', bpm: 152, bar: 3 },
    51,
    voice(CAROL, 0.8),
    voice(CAROL_LOW, 0.95, 12),
  ),
];
export const songOf = (id: string): Song => SONGS.find((s) => s.id === id) ?? SONGS[0];
