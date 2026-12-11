import { smfBytes } from '../smf-bytes';

/** チャンネル ch で、4 拍の小節ごとに和音を 1 つ鳴らす SMF。chords は小節ごとのノート番号 */
export function chordSmf(chords: number[][], ch = 0): Uint8Array {
  const bar = (ns: number[]) => [
    ...ns.map((n) => [0, 0x90 | ch, n, 100]),
    ...ns.map((n, i) => [i ? 0 : 1920, 0x80 | ch, n, 0]),
  ];
  return smfBytes(0, 480, [chords.flatMap(bar)]);
}
