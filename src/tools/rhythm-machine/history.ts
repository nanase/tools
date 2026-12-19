/**
 * 取り消しの履歴。対象はパターンの中身・棚・曲の並び・使うフィル・曲の切り替え（プリセットと「自分のリズム」）。
 * テンポ・自動のフィルの間隔・クラッシュ・楽器の消音は、曲の切り替えを戻すときだけ戻す（ふだんの操作では履歴に入れない）
 */
import { initial, type Pat, type Song } from './song';

interface Snap {
  pats: Pat[];
  song: number[];
  fillId: number | null;
  nextId: number;
  preset: number;
  sel: number;
  /** 曲を切り替える前の設定（切り替えのときだけ） */
  bpm?: number;
  every?: number;
  crash?: boolean;
  mutes?: boolean[];
  title?: string | null;
}

/** 覚えておく数 */
const MAX = 80;

interface Entry {
  snap: string;
  /** 並びを変えた操作の order（新しい並びの各位置にあった元の位置。song.ts の applyEdit） */
  order?: number[];
}

export class History {
  private readonly stack: Entry[] = [];

  get size(): number {
    return this.stack.length;
  }

  /** 変える前の曲を覚える。preset は曲を切り替える前（テンポ・間隔・クラッシュ・消音・名前も覚える） */
  push(s: Song, sel: number, preset = false): void {
    const h: Snap = { pats: s.pats, song: s.song, fillId: s.fillId, nextId: s.nextId, preset: s.preset, sel };
    if (preset) Object.assign(h, { bpm: s.bpm, every: s.every, crash: s.crash, mutes: s.mutes, title: s.title });
    this.stack.push({ snap: JSON.stringify(h) });
    if (this.stack.length > MAX) this.stack.shift();
  }

  /** 直前に覚えた操作が並びを変えたときの order を添える（取り消しで演奏の位置を合わせるのに使う） */
  setOrder(order: readonly number[]): void {
    const e = this.stack.at(-1);
    if (e) e.order = order.slice();
  }

  clear(): void {
    this.stack.length = 0;
  }

  /**
   * 1 つ戻す。曲の切り替えを戻すときと、プリセットが違うときは、拍子ごと組み直した新しい曲を返す（rebuilt）。
   * 戻すものがなければ null。それ以外は s をその場で書き換える。
   * order は、戻した並びの各位置が戻す前の並びのどこにあったか（なかった所は -1）。並びを変えた操作のときだけ返す
   */
  undo(s: Song): { song: Song; sel: number; rebuilt: boolean; order: number[] | null } | null {
    const e = this.stack.pop();
    if (!e) return null;
    const h = JSON.parse(e.snap) as Snap;
    let t = s;
    const rebuilt = h.preset !== s.preset || h.bpm !== undefined;
    if (rebuilt) {
      t = initial(h.preset);
      t.mutes = h.mutes ?? s.mutes;
      t.title = h.bpm !== undefined ? (h.title ?? null) : s.title;
    }
    Object.assign(t, { pats: h.pats, song: h.song, fillId: h.fillId, nextId: h.nextId });
    if (h.bpm !== undefined) Object.assign(t, { bpm: h.bpm, every: h.every, crash: h.crash });
    const order = !rebuilt && e.order ? h.song.map((_, i) => (e.order as number[]).indexOf(i)) : null;
    return { song: t, sel: t.pats.some((p) => p.id === h.sel) ? h.sel : t.pats[0].id, rebuilt, order };
  }
}
