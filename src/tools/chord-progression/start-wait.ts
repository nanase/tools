/**
 * コード進行の弾き始めと試聴: 音の準備（AudioContext とワークレットの読み込み）を待つ間の取りやめ。
 * バンド（band.ts の Player）と MIDI ファイル（midi-play.ts の MidiPlay）の演奏と、試聴（play.ts）が使う
 */
import { asleep } from '@lib/ui/device';

export class StartWait {
  /** 弾き始め（試聴を含む）の通し番号 */
  private seq = 0;
  /** 待っている弾き始めの番号（待っていなければ 0） */
  private pending = 0;

  /** 音の準備を待っている弾き始めがあるか */
  get waiting(): boolean {
    return this.pending !== 0;
  }

  /** 待っている弾き始めを取りやめる */
  cancel(): void {
    this.pending = 0;
  }

  /**
   * ready を呼んで音の準備を待ち、鳴らせるかを返す（ready が例外を投げたら false）。弾かないときは null:
   * 待つ間に取りやめたときと、準備ができた時点でスマートフォンやタブレットの画面が隠れているとき
   */
  async run(ready: () => Promise<boolean>): Promise<boolean | null> {
    const id = ++this.seq;
    this.pending = id;
    const ok = await ready().catch(() => false);
    if (this.pending !== id) return null;
    this.pending = 0;
    /* 鳴らせなかったことは、画面が隠れていても知らせる */
    return ok && asleep() ? null : ok;
  }
}
