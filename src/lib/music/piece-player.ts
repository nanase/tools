/**
 * 楽器のページ（ピアノ・オルガン・ギター・トランペット・ヴァイオリン・FM 音源）の曲の選択と、手持ちの MIDI ファイルの曲。
 * 曲の欄（#piece）に前回選んだ曲を戻し、MIDI ファイルを開く画面（midi-file-box.ts）を付け、
 * 選んでいる曲（一覧の曲か、ファイルから作った曲）を答える。曲を選んだら保存し、選んだ曲を先頭から弾く
 */
import { store } from '../ui/store';
import { storedOneOf } from '../ui/stored';
import type { FilePart } from './midi-file';
import { MidiFileBox, type MidiFileOpt } from './midi-file-box';
import type { PieceHead } from './piece';
import type { Smf } from './smf';

export interface PiecePlayerOptions<P extends PieceHead, F extends { piece: P }> extends Omit<MidiFileOpt, 'changed'> {
  /** 曲の欄（選択肢はページが出しておく） */
  select: HTMLSelectElement;
  /** 曲の id → 曲（一覧にない id は先頭の曲） */
  pieceOf: (v: string) => P;
  /** 選んだパートからファイルの曲を作る（parts は 1 つ以上） */
  fileSong: (smf: Smf, parts: FilePart[], box: MidiFileBox) => F;
  /** 作った曲を選んでいる曲にする（既定は piece のまま）。ファイルの曲にページの設定を重ねるとき */
  toPiece?: (file: F) => P;
  /** ファイルの曲の作り直しが要る条件の値（変わったら次の current() で作り直す。changed は呼ばない。ギターの調弦とフレットの数） */
  key?: () => string;
  /** 曲を選び直した・ファイルを開いた・パートを選び直したとき（呼ぶ前に、作ってあるファイルの曲を捨てる）。演奏を止めて曲の読み込みを始める */
  changed: () => void;
  /** 利用者が曲を選んだ操作の中で、音を使える状態にする */
  ready: () => unknown;
  /** 選んだ曲を先頭から弾く */
  playNew: () => void;
}

/**
 * 曲の選択。コンストラクタで曲の欄に前回の曲を戻し、MIDI ファイルを開く画面と、曲を選んだときの受け口を付ける。
 * ファイルの曲は、選んでいる間に current() で初めて作り、ファイルを開き直す・パートを選び直す（changed）まで同じ曲を返す
 */
export class PiecePlayer<P extends PieceHead, F extends { piece: P }> {
  /** MIDI ファイルを開く画面（音域の図の描き直しなど、ページが直接操作する部分のため） */
  readonly fileBox: MidiFileBox;
  /** 作ってあるファイルの曲と、作ったときの key */
  private cur: { file: F; key: string } | null = null;
  /** revision の値 */
  private rev = 0;

  constructor(private readonly o: PiecePlayerOptions<P, F>) {
    const sel = o.select,
      v = storedOneOf(
        'c:p-piece',
        [...sel.options].map((x) => x.value),
      );
    if (v !== undefined) sel.value = v;
    this.fileBox = new MidiFileBox(sel, {
      pick: o.pick,
      inst: o.inst,
      divs: o.divs,
      range: o.range,
      defaults: o.defaults,
      say: o.say,
      changed: () => this.changed(),
    });
    sel.addEventListener('change', (e) => {
      store('c:p-piece', sel.value);
      /* 選んだ曲を先頭から弾く（MIDI ファイルを読み込んだときなど、利用者が選んだのでなければ弾かない）。音は押した操作の中で動かす */
      if (e.isTrusted) void o.ready();
      this.changed();
      if (e.isTrusted) o.playNew();
    });
  }

  /** 選んでいる曲。ファイルの曲でパートを 1 つも選んでいなければ null */
  current(): P | null {
    const box = this.fileBox,
      { smf } = box;
    if (!box.active() || !smf) return this.o.pieceOf(this.o.select.value);
    const parts = box.selected();
    if (!parts.length) return null;
    const key = this.o.key?.() ?? '';
    if (this.cur?.key !== key) this.cur = { file: this.o.fileSong(smf, parts, box), key };
    return (this.o.toPiece ?? ((f) => f.piece))(this.cur.file);
  }

  /**
   * 選んでいる曲の番号。曲を選び直す・ファイルを開く・パートを選び直すたびに増える。曲の読み込みの前と後で違えば、
   * 読み込んだ曲はもう選んでいない（ファイルの曲はどれも曲の欄の値が 'file' で、current() が呼ぶたびに
   * 別のオブジェクトを返すページもあるので、値やオブジェクトでは見分けられない）
   */
  get revision(): number {
    return this.rev;
  }

  /** 作ってある、ファイルから作った曲（まだ作っていなければ null） */
  get file(): F | null {
    return this.cur?.file ?? null;
  }

  private changed(): void {
    this.cur = null;
    this.rev++;
    this.o.changed();
  }
}
