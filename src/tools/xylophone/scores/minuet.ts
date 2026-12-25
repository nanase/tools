/**
 * C. ペツォールト「メヌエット ト長調 BWV Anh. 114」の右手の音符。
 * scripts/xylophone-scores.ts で minuet.mid から作る（直接編集しない）。
 *
 * 音符は Mutopia Project の楽譜（Allen Garvin 作成、底本 Bach-Gesellschaft、Mutopia-2017/01/19-75、
 * https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=75）の MIDI から変換した。
 * 変更: 右手の段だけを使った。
 * 時刻と長さを 4 分音符の 1/480 に寄せ、同じ時刻の同じ高さの音を 1 つにまとめた。強弱とテンポは使わない。
 *
 * 原作はパブリックドメイン（Mutopia の表記は Public Domain）。このファイルと minuet.mid も著作権を主張しない。
 */
import { unpackNotes } from '@lib/music/score-pack';
import type { ScoreNote } from './types';

/** 1 拍（4 分音符）を 480 に分けた時刻・長さ。1 音 9 文字: 前の音からの間（3）、長さ（3）、音の高さ（2）、譜表（1） */
const DATA =
  'AAAAHgBKAAHgADwBDAADwADwBFAADwADwBHAADwADwBIAADwAHgBKAAHgAHgBDAAHgAHgBDAAHgAHgBMAAHgADwBIAADwADwBKAADwADwBMA' +
  'ADwADwBOAADwAHgBPAAHgAHgBDAAHgAHgBDAAHgAHgBIAAHgADwBKAADwADwBIAADwADwBHAADwADwBFAADwAHgBHAAHgADwBIAADwADwBHA' +
  'ADwADwBFAADwADwBDAADwAHgBCAAHgADwBDAADwADwBFAADwADwBHAADwAC4BDAAC4AA2BHAAA4AWgBFAAWgAHgBKAAHgADwBDAADwADwBFA' +
  'ADwADwBHAADwADwBIAADwAHgBKAAHgAHgBDAAHgAHgBDAAHgAHgBMAAHgADwBIAADwADwBKAADwADwBMAADwADwBOAADwAHgBPAAHgAHgBDA' +
  'AHgAHgBDAAHgAHgBIAAHgADwBKAADwADwBIAADwADwBHAADwADwBFAADwAHgBHAAHgADwBIAADwADwBHAADwADwBFAADwADwBDAADwAHgBFA' +
  'AHgADwBHAADwADwBFAADwADwBDAADwADwBCAADwAWgBDAAWgAHgBTAAHgADwBPAADwADwBRAADwADwBTAADwADwBPAADwAHgBRAAHgADwBKA' +
  'ADwADwBMAADwADwBOAADwADwBKAADwAHgBPAAHgADwBMAADwADwBOAADwADwBPAADwADwBKAADwAHgBJAAHgADwBHAADwADwBJAADwAHgBFA' +
  'AHgADwBFAADwADwBHAADwADwBJAADwADwBKAADwADwBMAADwADwBOAADwAHgBPAAHgAHgBOAAHgAHgBMAAHgAHgBOAAHgAHgBFAAHgAHgBJA' +
  'AHgAWgBKAAWgAHgBKAAHgADwBDAADwADwBCAADwAHgBDAAHgAHgBMAAHgADwBDAADwADwBCAADwAHgBDAAHgAHgBKAAHgAHgBIAAHgAHgBHA' +
  'AHgADwBFAADwADwBDAADwADwBCAADwADwBDAADwAHgBFAAHgADwA-AADwADwBAAADwADwBCAADwADwBDAADwADwBFAADwADwBHAADwAHgBIA' +
  'AHgAHgBHAAHgAHgBFAAHgADwBHAADwADwBKAADwAHgBDAAHgAHgBCAAHgAWgA7AAAAAWgA-AAAAAWgBDA';

/** テンポの変化: [拍, 基本のテンポに対する比]。最初の項より前の比は 1 */
export const TEMPO: readonly [number, number][] = [];

/** 音符（129 音、32 小節。3/4 拍子） */
export function notes(): ScoreNote[] {
  return unpackNotes(DATA, false);
}
