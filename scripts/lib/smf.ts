/** SMF（フォーマット 1）を書く。scripts/fm-synthesizer-songs.ts と fm-songs/lib.ts が使う。時刻は 4 分音符を 1 とする拍 */

export const PPQ = 480;

/** イベント */
export interface Ev {
  /** 拍 */
  b: number;
  /** 同じ拍での並び（小さいほど先） */
  o: number;
  bytes: number[];
}

export const vlq = (v: number): number[] => {
  const out = [v & 0x7f];
  for (let x = v >> 7; x > 0; x >>= 7) out.unshift((x & 0x7f) | 0x80);
  return out;
};
export const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
export const text = (s: string) => [...new TextEncoder().encode(s)];

function track(evs: Ev[]): number[] {
  const s = [...evs].sort((x, y) => x.b - y.b || x.o - y.o);
  const out: number[] = [];
  let t = 0;
  for (const e of s) {
    const tk = Math.max(t, Math.round(e.b * PPQ));
    out.push(...vlq(tk - t), ...e.bytes);
    t = tk;
  }
  out.push(0, 0xff, 0x2f, 0);
  return [...text('MTrk'), ...u32(out.length), ...out];
}

export function smf(tracks: Ev[][]): Uint8Array {
  const head = [...text('MThd'), ...u32(6), 0, 1, 0, tracks.length, PPQ >> 8, PPQ & 255];
  return new Uint8Array([...head, ...tracks.flatMap(track)]);
}
