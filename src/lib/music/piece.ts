/**
 * 楽器のページ（ピアノ・オルガン・ギター・トランペット・ヴァイオリン・FM 音源）の曲に共通の型と補助（DOM に依存しない）。
 * 曲の一覧と音符のデータの形はページごとに違うので、ここには曲の選びに要る欄だけを置く。
 * 選んだ曲の扱いは piece-player.ts の PiecePlayer
 */
import type { Smf } from './smf';

/** 曲の一覧に出す欄（v は選択肢の値。ファイルの曲は 'file'） */
export interface PieceHead {
  v: string;
  name: string;
  /** 作曲者・出典 */
  by: string;
}

/** 速さを 1 分あたりの拍の数、小節を拍の数で表す曲（ピアノ・オルガン・ギター・FM 音源） */
export interface BeatPiece extends PieceHead {
  /** 1 分あたりの拍の数（標準のテンポ） */
  bpm: number;
  /** 1 小節の拍の数 */
  bar: number;
  /** 最初の小節の前の拍（弱起） */
  pickup: number;
}

/** 曲を選んだときに音符のデータを読み込む曲（ピアノ・オルガン・FM 音源） */
export interface LoadPiece<D> extends BeatPiece {
  /** 速さの表記（「出典」パネルに出す） */
  tempo: string;
  load: () => Promise<D>;
}

/** 曲の id から曲を引く関数（一覧にない id は先頭の曲） */
export const pieceFinder =
  <P extends PieceHead>(list: readonly P[]) =>
  (v: string): P =>
    list.find((p) => p.v === v) ?? list[0];

/** 手持ちの MIDI ファイルの 1 小節の拍の数（1 小節目の長さ。小節線が 1 つしかなければ 4） */
export const fileBar = (smf: Smf): number => (smf.starts.length > 1 ? smf.starts[1] - smf.starts[0] : 4);

/**
 * 曲の音符のデータの読み込み。読み込んだデータは曲の id ごとに覚える。
 * ファイルの曲（'file'）は選び直すたびに別のデータになるので、dropFile で捨てる。
 * 捨てる前に始めた読み込みの結果は、呼んだ側には返すが覚えない
 */
export class PieceCache<P extends PieceHead, D> {
  /** 曲の id → 読み込んだデータ */
  private readonly m = new Map<string, D>();
  /** dropFile を呼んだ回数（ファイルの曲の読み込みの途中で、曲が替わったかを見る） */
  private drops = 0;

  constructor(private readonly load: (pc: P) => Promise<D>) {}

  /** 曲のデータ（読めなければ null） */
  async get(pc: P): Promise<D | null> {
    let d = this.m.get(pc.v);
    if (!d) {
      const drops = this.drops;
      try {
        d = await this.load(pc);
      } catch {
        return null;
      }
      if (pc.v !== 'file' || drops === this.drops) this.m.set(pc.v, d);
    }
    return d;
  }

  /** 読み込み済みの曲のデータ（まだなら undefined） */
  peek(pc: P): D | undefined {
    return this.m.get(pc.v);
  }

  /** ファイルの曲のデータを捨てる（ファイルを開いた・パートを選び直したとき） */
  dropFile(): void {
    this.drops++;
    this.m.delete('file');
  }
}
