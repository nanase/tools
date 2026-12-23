/** 拡大の図に描くトラックの中身: ファイルの文字を並べたセクタと、磁化の反転の位置。作ったものは覚えておく */
import {
  type Address,
  BITS,
  DATA,
  DATA_OFF,
  ROOT,
  type Side,
  SPT,
  sectorStart,
  type TrackBytes,
  toNumber,
  trackBytes,
  transitions,
} from './disk-format';

export interface Track extends TrackBytes {
  flips: Uint32Array;
  /** UTF-8 で 2 バイト以上になる文字。最初のバイトに文字と長さ、続きのバイトは空の文字 */
  wide: ReadonlyMap<number, readonly [char: string, bytes: number]>;
}
/** 何も書いていないセクタの中身（MS-DOS の書式化で入る値） */
const FREE = Array<number>(512).fill(0xf6),
  FAT_HEAD = [0xf0, 0xff, 0xff],
  ENTRY = [...'FLOPPY  TXT '].map((c) => c.charCodeAt(0));
/** 覚えておくトラックの数 */
const KEEP = 6;

/** 見た目の 1 文字ごとに分ける。いくつかの符号でできた絵文字も 1 つにまとめる */
const letters = (s: string): string[] =>
  'Segmenter' in Intl ? Array.from(new Intl.Segmenter('ja').segment(s), (x) => x.segment) : [...s];
/** text をくり返して 1 セクタを埋める。文字の途中では切らない */
export function fillSector(text: string): { bytes: number[]; wide: [at: number, char: string, bytes: number][] } {
  const enc = new TextEncoder(),
    chars = letters(`${text || ' '} `).map((c) => [c, [...enc.encode(c)]] as const),
    bytes: number[] = [],
    wide: [number, string, number][] = [];
  for (let i = 0; ; i = (i + 1) % chars.length) {
    const [c, u] = chars[i];
    if (bytes.length + u.length > 512) return { bytes, wide };
    if (u.length > 1) wide.push([bytes.length, c, u.length]);
    bytes.push(...u);
  }
}

export class Tracks {
  private readonly cache = new Map<string, Track>();
  private fill = fillSector('');
  /** ファイルが占めるセクタ */
  private used: ReadonlySet<number> = new Set();

  /** ファイルの中身と置き場所を変える */
  set(text: string, used: ReadonlySet<number>): void {
    this.fill = fillSector(text);
    this.used = used;
    this.cache.clear();
  }

  get(track: number, side: Side): Track {
    const key = `${track}/${side}`,
      hit = this.cache.get(key);
    if (hit) return hit;
    const at = (sector: number): number => toNumber({ track, side, sector } satisfies Address),
      isFile = (n: number): boolean => n >= DATA && this.used.has(n);
    const t = trackBytes(track, side, (s) => {
      const n = at(s);
      return n < ROOT ? FAT_HEAD : n < DATA ? ENTRY : isFile(n) ? this.fill.bytes : FREE;
    });
    const wide = new Map<number, readonly [string, number]>();
    for (let s = 1; s <= SPT; s++)
      if (isFile(at(s)))
        for (const [o, c, n] of this.fill.wide)
          for (let i = 0; i < n; i++) wide.set(sectorStart(s) + DATA_OFF + o + i, [i ? '' : c, n]);
    const made = { ...t, flips: transitions(t), wide };
    if (this.cache.size >= KEEP) this.cache.clear();
    this.cache.set(key, made);
    return made;
  }
}

/** 位置 h（半ビット）以上で最初の反転の番号 */
export function flipFrom(flips: Uint32Array, h: number): number {
  let a = 0,
    b = flips.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (flips[m] < h) a = m + 1;
    else b = m;
  }
  return a;
}
/** 磁化の向きが変わる間隔に対する、山の幅の目安（半ビット単位）。SOURCES.md の「信号の山の幅」 */
const PULSE = 0.95;
/** 読み出した信号の高さ。反転 1 回ごとに山と谷が交互に出る（ローレンツ型の山を足す）。h は半ビット */
export function signalAt(flips: Uint32Array, h: number): number {
  const REACH = 16;
  let v = 0;
  for (let i = flipFrom(flips, h - REACH); i < flips.length && flips[i] < h + REACH; i++) {
    const u = (h - flips[i]) / PULSE;
    v += (i % 2 ? -1 : 1) / (1 + u * u);
  }
  return v;
}
/** 1 周の半ビットの数 */
export const HALVES = 2 * BITS;
