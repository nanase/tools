/**
 * コード進行の演奏の弾き始め: 音の準備（AudioContext とワークレットの読み込み）を待つ間の取りやめ。
 * バンド（band.ts の Player）と MIDI ファイル（midi-play.ts の MidiPlay）が使う
 */
import { asleep } from '@lib/ui/device';

export class StartWait {
  /** 待っている弾き始め（待っていなければ null） */
  private cur: object | null = null;

  /** 音の準備を待っている弾き始めがあるか */
  get waiting(): boolean {
    return this.cur !== null;
  }

  /** 待っている弾き始めを取りやめる */
  cancel(): void {
    this.cur = null;
  }

  /**
   * ready を呼んで音の準備を待ち、鳴らせるかを返す。弾かないときは null:
   * 待つ間に取りやめたときと、待つ間にスマートフォンやタブレットで画面が隠れて、準備ができても隠れたままのとき
   */
  async run(ready: () => Promise<boolean>): Promise<boolean | null> {
    const mine = {};
    this.cur = mine;
    const ok = await ready();
    if (this.cur !== mine) return null;
    this.cur = null;
    return asleep() ? null : ok;
  }
}
