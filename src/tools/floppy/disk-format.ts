/**
 * 3.5 インチ 2HD（1.44 MB）のディスクの寸法・1 周の中の並び・MFM・FAT12 の配置。
 * 値の出典は SOURCES.md にある
 */

/** 片面のトラックの数、1 トラックのセクタの数、ディスク全体のセクタの数 */
export const TRACKS = 80,
  SPT = 18,
  SECTORS = 2 * TRACKS * SPT;
/** 1 周の時間 [ms]（300 rpm）と、1 周に入るバイト数（500 kbit/s）・ビット数 */
export const REV = 200,
  RAW = 12500,
  BITS = RAW * 8;
/** 1 バイトが通る時間 [ms] */
export const BYTE_MS = REV / RAW;
/** トラックの間隔と幅 [mm] */
export const PITCH = 0.1875,
  TRACK_W = 0.115;

/** 上から見た面。0 が下、1 が上 */
export type Side = 0 | 1;
/** トラック track の中心の半径 [mm]。上の面は 1.5 mm 内側に寄る */
export const radius = (track: number, side: Side): number => (side ? 38 : 39.5) - PITCH * track;
/** 1 ビットの長さ [mm] */
export const bitLength = (track: number, side: Side): number => (2 * Math.PI * radius(track, side)) / BITS;

/**
 * 1 周の並び（バイト）。先頭に HEAD_GAP があり、その後にセクタが SEC_LEN ずつ続く。
 * セクタの中は、同期 12・マーク 4・アドレス 4・検査 2・隙間 22・同期 12・マーク 4・データ 512・検査 2・隙間 108
 */
export const HEAD_GAP = 146,
  SEC_LEN = 682,
  ID_OFF = 12,
  DATA_OFF = 60,
  /** 隙間を除いたセクタの長さ */
  SEC_USED = 574;
/** セクタ s（1 から）の始まる位置 [バイト] */
export const sectorStart = (s: number): number => HEAD_GAP + SEC_LEN * (s - 1);

export interface Address {
  track: number;
  side: Side;
  /** 1 から始まる */
  sector: number;
}
/** 通し番号からトラック・面・セクタへ。同じトラックの下の面と上の面を読んでから、次のトラックへ移る */
export const toAddress = (n: number): Address => ({
  track: Math.floor(n / (2 * SPT)),
  side: Math.floor(n / SPT) % 2 ? 1 : 0,
  sector: (n % SPT) + 1,
});
export const toNumber = ({ track, side, sector }: Address): number => (track * 2 + side) * SPT + sector - 1;

/** CRC-16-CCITT（初期値 FFFF） */
export function crc16(bytes: readonly number[]): number {
  let r = 0xffff;
  for (const b of bytes) {
    r ^= b << 8;
    for (let i = 0; i < 8; i++) r = r & 0x8000 ? ((r << 1) ^ 0x1021) & 0xffff : (r << 1) & 0xffff;
  }
  return r;
}

/** バイトの役目 */
export type Part = 'gap' | 'sync' | 'id' | 'crc' | 'data';
export interface TrackBytes {
  bytes: Uint8Array;
  parts: Part[];
  /** 同期のマークの A1 で、反転を 1 か所抜くバイトは 1 */
  missing: Uint8Array;
}
/** 1 周分のバイト。data(s) はセクタ s の中身 */
export function trackBytes(track: number, side: Side, data: (s: number) => readonly number[]): TrackBytes {
  const bytes = new Uint8Array(RAW).fill(0x4e),
    parts = Array<Part>(RAW).fill('gap'),
    missing = new Uint8Array(RAW);
  const put = (at: number, list: readonly number[], part: Part): void => {
    bytes.set(list, at);
    parts.fill(part, at, at + list.length);
  };
  const zeros = Array<number>(12).fill(0),
    block = (at: number, mark: number, body: readonly number[], part: Part): void => {
      const head = [0xa1, 0xa1, 0xa1, mark],
        crc = crc16([...head, ...body]);
      put(at, zeros, 'sync');
      put(at + 12, head, 'sync');
      missing.fill(1, at + 12, at + 15);
      put(at + 16, body, part);
      put(at + 16 + body.length, [crc >> 8, crc & 255], 'crc');
    };
  for (let s = 1; s <= SPT; s++) {
    const at = sectorStart(s),
      body = data(s);
    block(at, 0xfe, [track, side, s, 2], 'id');
    block(
      at + DATA_OFF - 16,
      0xfb,
      Array.from({ length: 512 }, (_, i) => body[i] ?? 0),
      'data',
    );
  }
  return { bytes, parts, missing };
}

/**
 * 磁化が反転する位置を半ビット単位で並べる（2k がビット k の先頭、2k+1 が真ん中）。
 * 1 はビットの真ん中、続く 0 は境目で反転する（MFM）
 */
export function transitions({ bytes, missing }: Pick<TrackBytes, 'bytes' | 'missing'>): Uint32Array {
  const out: number[] = [];
  const bit = (k: number): number => (bytes[k >> 3] >> (7 - (k & 7))) & 1;
  for (let k = 0; k < bytes.length * 8; k++) {
    if (bit(k)) out.push(2 * k + 1);
    else if (k > 0 && !bit(k - 1) && !(missing[k >> 3] && (k & 7) === 5)) out.push(2 * k);
  }
  return Uint32Array.from(out);
}

/** 1.44 MB の標準の配置: 起動 1・FAT 9 が 2 組・ファイルの一覧 14・ファイルの中身 2847 セクタ */
export const FAT = 1,
  ROOT = 19,
  DATA = 33;
/** ファイルの続きをたどるのに読む FAT のセクタ（通し番号）。1 か所の番号は 12 ビットで、2 つのセクタにまたがることもある */
export function fatSectors(sectors: readonly number[]): number[] {
  const out = new Set<number>();
  for (const s of sectors) {
    const at = Math.floor((s - DATA + 2) * 1.5);
    out.add(FAT + (at >> 9)).add(FAT + ((at + 1) >> 9));
  }
  return [...out].sort((a, b) => a - b);
}
