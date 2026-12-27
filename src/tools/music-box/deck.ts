/** 開いている曲と、曲ごとの編集の記録。DOM に触れない */
import { copy, same, type Work } from './work';

/** 取り消しで戻す 1 回分。sel は選んでいた歯、more は曲の取得元ごとに一緒に戻すもの */
export interface Step<T> {
  work: Work;
  sel: number;
  more: T | null;
  /** 編集前の曲も替えたときの、替える前の曲 */
  base: Work | null;
  /** 1 周の時間と刻みも一緒に変えたか。偽なら、取り消しても今の値を残す */
  all: boolean;
}
export interface Slot<T> {
  work: Work;
  /** 編集する前の曲 */
  base: Work;
  undo: Step<T>[];
}
/** 取り消せる回数 */
const DEPTH = 200;

export class Deck<T> {
  id = '';
  private readonly slots = new Map<string, Slot<T>>();
  private cur: Slot<T>;

  constructor(first: Work) {
    this.cur = { work: first, base: first, undo: [] };
  }
  get work(): Work {
    return this.cur.work;
  }
  get base(): Work {
    return this.cur.base;
  }
  get canUndo(): boolean {
    return this.cur.undo.length > 0;
  }
  /** 編集前と違うか */
  get changed(): boolean {
    return !same(this.cur.work, this.cur.base);
  }
  /** 曲を開く。初めて開くときだけ make を呼ぶ */
  open(id: string, make: () => { work: Work; base?: Work }): void {
    let s = this.slots.get(id);
    if (!s) {
      const { work, base } = make();
      s = { work, base: base ?? copy(work), undo: [] };
      this.slots.set(id, s);
    }
    this.id = id;
    this.cur = s;
  }
  /** 覚えている曲を忘れる（次に開くときは作り直す） */
  forget(id: string): void {
    this.slots.delete(id);
  }
  /** 今の曲を id の曲として保存したことにして、それを開く。keep なら元の曲も今の姿のまま残す */
  saveAs(id: string, keep: boolean): void {
    const { work, undo } = this.cur;
    if (!keep) this.slots.delete(this.id);
    /* バックアップの曲は、元の曲と別にする。MIDI の範囲と編集前の曲は、保存した曲には関わらない */
    this.cur = {
      work: copy(work),
      base: copy(work),
      undo: undo.map((s) => ({ ...s, work: copy(s.work), more: null, base: null })),
    };
    this.slots.set(id, this.cur);
    this.id = id;
  }
  /** 今の姿を覚えてから変える。all は、1 周の時間と刻みも変えるとき */
  edit(fn: (w: Work) => void, sel: number, more: T | null = null, all = false): void {
    this.cur.undo.push({ work: copy(this.cur.work), sel, more, base: null, all });
    if (this.cur.undo.length > DEPTH) this.cur.undo.shift();
    fn(this.cur.work);
  }
  /** 編集前の曲を替えて、今の曲もそれにする（MIDI の範囲を選び直したとき） */
  replace(w: Work, sel: number, more: T | null): void {
    const { base } = this.cur;
    this.edit((x) => Object.assign(x, copy(w)), sel, more, true);
    const step = this.cur.undo.at(-1);
    if (step) step.base = base;
    this.cur.base = copy(w);
  }
  back(): Step<T> | undefined {
    const s = this.cur.undo.pop();
    if (!s) return s;
    const { rev, div } = this.cur.work;
    this.cur.work = s.all ? s.work : { ...s.work, rev, div };
    if (s.base) this.cur.base = s.base;
    return s;
  }
}
