/**
 * MIDI から作る曲の音符を、64 文字の符号で固定長に詰めた文字列（曲データ）と、その読み書き（DOM に依存しない）。
 * 曲データを持つ .ts は scripts/ の楽譜の生成スクリプト（score-midi.ts・chaconne.ts）が作り、読み出しはこのモジュールを使う。
 * LilyPond から作るヴァイオリンとトランペットの楽譜の数値の約束は score-codes.ts にある
 */

/** 64 文字の表。位取りは 64 進で、上の桁から書く */
export const CODE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** 時刻と長さの単位（1 拍 = 4 分音符を分ける数） */
export const DIV = 480;

/** 符号の文字列を数に戻す。64 文字の表にない文字は例外 */
export const unpack = (s: string): number =>
  [...s].reduce((x, c) => {
    const i = CODE.indexOf(c);
    if (i < 0) throw new Error(`符号にない文字 ${JSON.stringify(c)}`);
    return x * 64 + i;
  }, 0);

/** 数を w 文字の符号にする。表せない値は例外 */
export function pack(v: number, w: number): string {
  if (!Number.isInteger(v) || v < 0 || v >= 64 ** w) throw new Error(`符号にできない値 ${v}（${w} 文字）`);
  let s = '';
  for (let k = 0; k < w; k++, v = Math.floor(v / 64)) s = CODE[v % 64] + s;
  return s;
}

/** 曲データの長さが、1 音の文字数 width の倍数でなければ例外 */
export function checkLength(data: string, width: number): void {
  if (data.length % width)
    throw new Error(`1 音の文字数の倍数でない曲データ（${data.length} 文字。1 音は ${width} 文字）`);
}

/** 曲データから戻した音符。時刻と長さは 4 分音符を 1 とする拍、h は譜表・鍵盤、v はベロシティ（ある曲だけ） */
export interface PackedNote {
  t: number;
  d: number;
  n: number;
  h: number;
  v?: number;
}

/**
 * 曲データを音符の列に戻す。1 音は、前の音からの間（3 文字）、長さ（3）、音の高さ（2）、h（1）で、
 * 時刻と長さは 1/DIV 拍。ベロシティを持つ曲（vel）は、続けてベロシティ（2）が付く
 */
export function unpackNotes(data: string, vel: boolean): PackedNote[] {
  const out: PackedNote[] = [],
    width = vel ? 11 : 9;
  checkLength(data, width);
  let t = 0;
  for (let i = 0; i < data.length; i += width) {
    t += unpack(data.slice(i, i + 3));
    out.push({
      t: t / DIV,
      d: unpack(data.slice(i + 3, i + 6)) / DIV,
      n: unpack(data.slice(i + 6, i + 8)),
      h: unpack(data[i + 8]),
      ...(vel ? { v: unpack(data.slice(i + 9, i + 11)) } : {}),
    });
  }
  return out;
}
