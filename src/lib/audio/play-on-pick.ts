/**
 * 聴き比べのページで、止まっている間に試聴する音やサンプル音源を選んだら鳴らし始める。
 * 計算し直す選択では予約だけして、結果がそろってから鳴らす（前の条件の音を鳴らさない）。
 * 予約の後に Deck の pause が呼ばれたら（一時停止・画面を隠す操作・録音の開始）鳴らさない
 */
import type { Deck } from './deck';
import { pickAct } from './gesture';

export class PlayOnPick {
  /** 予約したときの deck.pauses。予約していなければ null */
  private reserved: number | null = null;

  /** deck は lib/audio/deck.ts の Deck か、同じ形のページ固有の Deck */
  constructor(private readonly deck: Pick<Deck, 'playing' | 'play' | 'ctx' | 'pauses'>) {}

  /**
   * 利用者の操作 e で何かを選んだ。next は、計算し直した音がそろってから鳴らす。
   * 予約したら true を返す（ページが計算を頼み直すきっかけに使う）
   */
  pick(e: Event, next = false): boolean {
    const { deck } = this;
    if (pickAct(e, deck.playing) !== 'start') return false;
    if (!next) {
      void deck.play();
      return false;
    }
    this.reserved = deck.pauses;
    /* iPhone の Safari は、押した操作の中で resume しないと鳴らない */
    void deck
      .ctx()
      ?.resume()
      .catch(() => {});
    return true;
  }

  /** 予約を解く */
  cancel(): void {
    this.reserved = null;
  }

  /** 音がそろった。予約があれば鳴らし始める */
  ready(): void {
    const at = this.reserved;
    this.reserved = null;
    if (at === this.deck.pauses && !this.deck.playing) void this.deck.play();
  }
}
