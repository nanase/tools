/**
 * MIDI で押している鍵の積み（DOM に依存しない）: 1 音ずつ鳴らす楽器（トランペット・ヴァイオリン）が、
 * 押したまま別の鍵を押したときと、鍵を離したときに、どの音を鳴らすかを決める。
 * いちばん新しく押した鍵が鳴り、離すと、まだ押している最後の鍵へ戻る
 */

/** 鍵を離したあとにすることの区分 */
export type Release =
  /** 押していない鍵だった: 何もしない */
  | { kind: 'none' }
  /** 鳴っていない鍵を離した: 鳴らしている音のまま */
  | { kind: 'keep' }
  /** 鳴っている鍵を離した: 残りのうち最後の鍵へ戻す */
  | { kind: 'back'; n: number }
  /** すべて離した */
  | { kind: 'empty' };

export class NoteStack {
  private readonly keys: number[] = [];

  /** 押している鍵があるか */
  get held(): boolean {
    return this.keys.length > 0;
  }

  /** 鍵 n を押す（押していた鍵を押し直したら、最後へ移す） */
  push(n: number): void {
    const i = this.keys.indexOf(n);
    if (i >= 0) this.keys.splice(i, 1);
    this.keys.push(n);
  }

  /** 鍵 n を離す */
  release(n: number): Release {
    const i = this.keys.indexOf(n);
    if (i < 0) return { kind: 'none' };
    this.keys.splice(i, 1);
    const top = this.keys.at(-1);
    if (top === undefined) return { kind: 'empty' };
    return i === this.keys.length ? { kind: 'back', n: top } : { kind: 'keep' };
  }
}
