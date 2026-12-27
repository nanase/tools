/** 曲と、手持ちの MIDI ファイルから作る曲（DOM に依存しない）。曲の出典は SOURCES.md */
import { type FNote, fold, monophonic } from '@lib/music/midi-file';
import type { PieceHead } from '@lib/music/piece';
import type { Smf } from '@lib/music/smf';
import { TempoMap } from '@lib/music/tempo';
import { evenLine, type Line, tableLine } from '@lib/music/transport';
import { LOW, TOP } from './tone';

export interface Note {
  /** 始まりと長さ [拍] */
  t: number;
  d: number;
  /** 鳴る音の MIDI の番号 */
  n: number;
}
export interface Song extends PieceHead {
  notes: Note[];
  line: Line;
  /** 曲の先頭からの時間 [s] → 拍 */
  beat: (s: number) => number;
}
interface Tune {
  v: string;
  name: string;
  /** 1 分あたりの拍（8 分音符）の数、1 小節の拍、弱起の拍 */
  bpm: number;
  bar: number;
  pickup: number;
  /** 「音:長さ」の列 */
  notes: string;
}
function tune(o: Tune): Song {
  let t = 0;
  const notes = o.notes
      .trim()
      .split(/\s+/)
      .map((x) => {
        const [n, d] = x.split(':').map(Number),
          y = { t, d, n };
        t += d;
        return y;
      }),
    k = 60 / o.bpm;
  return {
    v: o.v,
    name: o.name,
    by: '',
    notes,
    line: evenLine({ bar: o.bar, pickup: o.pickup, end: t, sec: (b) => b * k }),
    beat: (s) => s / k,
  };
}
/* グリーンスリーブスは、前半のミの上の音をファにする形。後半のソ・ファ♯・ミと、段の終わりのソ♯・ファ♯・ソ♯ はファ♯ */
const GREEN_END = '81:1.5 80:.5 81:1 83:2 80:1',
  GREEN_A = `84:2 86:1 88:1.5 89:.5 88:1 86:2 83:1 79:1.5 81:.5 83:1 84:2 81:1 ${GREEN_END}`,
  GREEN_B = '91:3 91:1.5 90:.5 88:1 86:2 83:1 79:1.5 81:.5 83:1',
  GREEN_CLOSE = '84:1.5 83:.5 81:1 80:1.5 78:.5 80:1 81:3 81:3',
  STAR_A = '72:2 72:2 79:2 79:2 81:2 81:2 79:4 77:2 77:2 76:2 76:2 74:2 74:2 72:4',
  STAR_B = '79:2 79:2 77:2 77:2 76:2 76:2 74:4',
  ODE = '83:2 83:2 84:2 86:2 86:2 84:2 83:2 81:2 79:2 79:2 81:2 83:2';
export const SONGS: readonly Song[] = [
  tune({
    v: 'green',
    name: 'グリーンスリーブス',
    bpm: 190,
    bar: 6,
    pickup: 1,
    notes: `81:1 ${GREEN_A} 76:2 81:1 84:2 86:1 88:1.5 89:.5 88:1 86:2 83:1 79:1.5 81:.5 83:1 ${GREEN_CLOSE}
      ${GREEN_B} 84:2 81:1 ${GREEN_END} 76:3 ${GREEN_B} ${GREEN_CLOSE}`,
  }),
  tune({
    v: 'ode',
    name: '歓喜の歌',
    bpm: 250,
    bar: 8,
    pickup: 0,
    notes: `${ODE} 83:3 81:1 81:4 ${ODE} 81:3 79:1 79:4`,
  }),
  tune({
    v: 'star',
    name: 'きらきら星',
    bpm: 240,
    bar: 8,
    pickup: 0,
    notes: `${STAR_A} ${STAR_B} ${STAR_B} ${STAR_A}`,
  }),
];

const EPS = 1e-6;
/** 選んだ 1 パートを、幅 shift で移してリコーダーの曲にする。パートが途中から入るときは、最初の音を先頭にする */
export function fileSong(smf: Smf, notes: readonly FNote[], shift: number, name: string): Song {
  const v = monophonic(notes),
    head = v[0]?.t ?? 0,
    tm = new TempoMap(smf.tempo),
    k = 60 / smf.bpm,
    t0 = tm.tau(head),
    out = v.map((x) => ({ t: x.t - head, d: x.d, n: fold(x.n + shift, LOW, TOP) })),
    last = out[out.length - 1],
    end = last ? last.t + last.d : 1;
  return {
    v: 'file',
    name,
    by: '',
    notes: out,
    line: tableLine({
      starts: [0, ...smf.starts.filter((b) => b > head + EPS).map((b) => b - head)].filter((b) => b < end),
      end,
      sec: (b) => (tm.tau(b + head) - t0) * k,
    }),
    beat: (s) => tm.beat(t0 + s / k) - head,
  };
}
