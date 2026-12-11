import { smfBytes } from '../smf-bytes';

/** チャンネル ch で、4 拍の小節ごとに和音を 1 つ鳴らすトラック。chords は小節ごとのノート番号 */
export function chordTrack(chords: number[][], ch = 0): number[][] {
  return chords.flatMap((ns) => [
    ...ns.map((n) => [0, 0x90 | ch, n, 100]),
    ...ns.map((n, i) => [i ? 0 : 1920, 0x80 | ch, n, 0]),
  ]);
}

/** chordTrack のトラック 1 本の SMF */
export function chordSmf(chords: number[][], ch = 0): Uint8Array {
  return smfBytes(0, 480, [chordTrack(chords, ch)]);
}
