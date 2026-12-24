/**
 * 押している鍵の並び（DOM に依存しない）。指（ポインタの番号）とキーボードの鍵を別々に数え、最後に押した音を鳴らす。
 * 離したときは、まだ押している中で最後の音へ戻る
 */
export class Held {
  private readonly keys = new Map<string, number>();
  /** 鳴らす音（なければ 0） */
  get now(): number {
    return [...this.keys.values()].at(-1) ?? 0;
  }
  /** id で音 m を押す。鳴らす音が変わったら true */
  press(id: string, m: number): boolean {
    if (this.keys.get(id) === m) return false;
    this.keys.delete(id);
    this.keys.set(id, m);
    return true;
  }
  has(id: string): boolean {
    return this.keys.has(id);
  }
  /** id を離す。鳴らす音が変わったら（なくなったときも）true */
  release(id: string): boolean {
    const was = this.now;
    return this.keys.delete(id) && this.now !== was;
  }
  /** 頭が head の id をすべて離す。鳴らす音が変わったら true */
  releaseAll(head: string): boolean {
    const was = this.now;
    for (const id of [...this.keys.keys()]) if (id.startsWith(head)) this.keys.delete(id);
    return this.now !== was;
  }
}
