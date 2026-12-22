/**
 * FM ラジオの番組を鳴らす: <audio>（番組・B 局）→ worklet.ts（放送から受信まで）→ 音量 → 制限器 → 出力。
 * 読み込みと再生の決まりは lib/radio/player.ts。ここでは、ワークレットへ送る条件とフィルタの係数を決める
 */
import { type PlayerOptions, RadioPlayer } from '@lib/radio/player';
import { musicUrl } from '@lib/radio/tracks';
import { EDGE_FROM, edgeTaps, type Filters, ifTaps, type LinkParams } from './link';
import { type Snap, snapBuffers } from './measure';
import { intfTrack } from './tracks';
import { UP } from './tx';
import type { LinkMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export type { PlayerError } from '@lib/radio/player';

const BASE = import.meta.env.BASE_URL;

export class Player extends RadioPlayer<LinkMsg, Snap> {
  private params: Partial<LinkParams> = {};
  private rawOn = false;
  /** ワークレットへ送ったフィルタの係数の条件 */
  private ifbw = Number.NaN;
  private edge = Number.NaN;

  constructor(o: PlayerOptions<Snap>) {
    super(o, 'fm-link', workletUrl, 1);
  }

  /** B 局が出ているのに、その番組を読めなかった */
  get intfLost(): boolean {
    return this.sideLost(0);
  }
  /** 計算の標本化周波数 [Hz]。表示用の断片もこの速さ */
  get rate(): number {
    return this.acRate * UP;
  }

  protected sideUrl(): string {
    return this.params.intf ? musicUrl(BASE, intfTrack(this.source)) : '';
  }
  protected configure(): void {
    this.post({ set: { ...this.params, gain: this.gain }, filters: this.filters() });
    this.post({ raw: this.rawOn });
  }
  protected recycle(s: Snap): void {
    this.post({ back: s }, snapBuffers(s));
  }
  protected sourceChanged(): void {
    this.post({ set: { gain: this.gain } });
  }

  /** 条件が変わって作り直す分の、フィルタの係数。音のスレッドで作らないように、ここで作って送る */
  private filters(): Partial<Filters> {
    const { ifbw, intf } = this.params,
      f: Partial<Filters> = {};
    if (ifbw !== undefined && ifbw !== this.ifbw) {
      this.ifbw = ifbw;
      f.ifTaps = ifTaps(ifbw, this.rate);
    }
    if (intf && Math.abs(intf.off) >= EDGE_FROM && intf.off !== this.edge) {
      this.edge = intf.off;
      f.edge = edgeTaps(intf.off, this.rate);
    }
    return f;
  }

  /** 変調・電波・受信機の条件を替える */
  set(p: Partial<LinkParams>): void {
    Object.assign(this.params, p);
    if (this.node) this.post({ set: p, filters: this.filters() });
    this.syncSides();
  }

  /** 原音を出す（true）か、受信した音を出すか */
  raw(on: boolean): void {
    this.rawOn = on;
    this.post({ raw: on });
  }
}
