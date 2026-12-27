/** 「曲の保存」の行: 名前を付けて保存し、曲の欄の「自分の曲」に並べる。上書きと削除は、もう一度押して確かめる */
import { perfNow } from '@lib/num/clock';
import { $, setText } from '@lib/ui/dom';
import {
  cleanName,
  defaultName,
  dropMine,
  loadMine,
  MAX_MINE,
  MINE_STORE,
  type Mine,
  putMine,
  writeMine,
} from './mine';
import { unpack, type Work } from './work';

/** 曲の欄の値の接頭辞。後ろに名前が付く */
const HEAD = 'm:';
/** 確かめている間の長さ [ms] と、ダブルクリックを 2 回目に数えないための間隔 */
const ASK_MS = 4000,
  ASK_GAP = 300;

export interface ShelfHost {
  /** 今の曲 */
  work: () => Work;
  /** 名前を空にして保存したときに使う名前の候補（なければ「曲 1」など） */
  hint: () => string;
  /** 保存した曲を、曲の欄で選んだ */
  saved: (id: string) => void;
  /** 開いている曲を消した */
  dropped: (id: string) => void;
}
export class Shelf {
  private list: Mine[] = [];
  private broken = false;
  private asked: { kind: 'over' | 'drop'; name: string; at: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly group = document.createElement('optgroup');
  private readonly input = $<HTMLInputElement>('#mbx-name');
  private readonly put = $<HTMLButtonElement>('#mbx-save');
  private readonly del = $<HTMLButtonElement>('#mbx-del');
  private readonly say = $('#mbx-saved');

  constructor(
    private readonly sel: HTMLSelectElement,
    private readonly o: ShelfHost,
  ) {
    this.group.label = '自分の曲';
    this.read();
    this.fill('');
    this.input.addEventListener('input', () => this.calm());
    this.input.addEventListener('keydown', (e) => {
      /* 変換を確定する Enter は保存しない（Safari は isComposing を立てず keyCode 229 で送ることがある）。押し続けの繰り返しも受けない */
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (!e.repeat) this.save();
    });
    /* キーを押し続けただけで、2 度目の確かめまで進まないようにする */
    for (const b of [this.put, this.del])
      b.addEventListener('keydown', (e) => {
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
      });
    this.put.addEventListener('click', () => this.save());
    this.del.addEventListener('click', () => this.drop());
    addEventListener('storage', (e) => {
      if (e.key !== MINE_STORE && e.key !== null) return;
      this.read();
      this.fill(this.open());
      this.calm();
    });
  }
  /** 曲の欄の値 id が指す、保存した曲。なければ null */
  find(id: string): Work | null {
    return id.startsWith(HEAD) ? unpack(this.list.find((m) => HEAD + m.name === id)?.work) : null;
  }
  /** 曲を替えたとき: 名前の欄を合わせる */
  show(): void {
    this.input.value = this.open();
    this.input.placeholder = cleanName(this.o.hint()) || defaultName(this.list);
    setText(this.say, '');
    this.calm();
  }
  /** 開いている自分の曲の名前。ほかの曲なら空 */
  private open(): string {
    const v = this.sel.value;
    return v.startsWith(HEAD) ? v.slice(HEAD.length) : '';
  }
  private read(): void {
    const l = loadMine();
    this.broken = l === null;
    this.list = l ?? [];
  }
  /** 曲の欄に並べ直す。keep は、ほかのタブで消されても残す、開いている曲 */
  private fill(keep: string): void {
    const names = this.list.map((m) => m.name),
      v = this.sel.value;
    if (keep && !names.includes(keep)) names.push(keep);
    this.group.replaceChildren(
      ...names.map((n) => {
        const o = document.createElement('option');
        o.value = HEAD + n;
        o.textContent = n;
        return o;
      }),
    );
    if (names.length) this.sel.prepend(this.group);
    else this.group.remove();
    this.sel.value = v;
  }
  /** 確かめるのをやめて、ボタンの文字を戻す */
  private calm(): void {
    clearTimeout(this.timer);
    this.asked = null;
    this.label();
  }
  private label(): void {
    const n = cleanName(this.input.value) || cleanName(this.input.placeholder),
      a = this.asked;
    setText(this.put, a?.kind === 'over' ? '上書きする？' : this.list.some((m) => m.name === n) ? '上書き' : '保存');
    setText(this.del, a?.kind === 'drop' ? '削除する？' : '削除');
    this.del.disabled = !this.open();
  }
  /** 同じ操作を続けて 2 回押したら真 */
  private sure(kind: 'over' | 'drop', name: string): boolean {
    const a = this.asked,
      now = perfNow();
    if (a?.kind === kind && a.name === name) {
      if (now - a.at < ASK_GAP) return false;
      this.calm();
      return true;
    }
    this.calm();
    this.asked = { kind, name, at: now };
    this.timer = setTimeout(() => this.calm(), ASK_MS);
    this.label();
    return false;
  }
  private write(list: Mine[]): boolean {
    if (writeMine(list)) {
      this.list = list;
      return true;
    }
    setText(this.say, 'ブラウザに保存できませんでした。空きが足りないか、保存を許可していない設定です。');
    return false;
  }
  private save(): void {
    this.read();
    if (this.broken) {
      setText(this.say, '前に保存した曲を読み取れないため、保存しませんでした。');
      return;
    }
    const name = cleanName(this.input.value) || cleanName(this.input.placeholder) || defaultName(this.list),
      again = this.list.some((m) => m.name === name);
    setText(this.say, '');
    if (again && !this.sure('over', name)) return;
    const next = putMine(this.list, name, this.o.work());
    if (!next) {
      setText(this.say, `保存できるのは ${MAX_MINE} 曲までです。使わない曲を削除してください。`);
      return;
    }
    if (!this.write(next)) return;
    this.fill('');
    this.sel.value = HEAD + name;
    this.o.saved(HEAD + name);
    this.show();
    setText(this.say, `「${name}」を${again ? '上書き' : '保存'}しました。`);
  }
  private drop(): void {
    const name = this.open();
    setText(this.say, '');
    if (!name || !this.sure('drop', name)) return;
    this.read();
    if (this.broken || !this.write(dropMine(this.list, name))) return;
    this.fill('');
    this.o.dropped(HEAD + name);
    setText(this.say, `「${name}」を削除しました。`);
  }
}
