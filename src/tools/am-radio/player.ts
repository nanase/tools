/**
 * AM ラジオの番組を鳴らす: <audio>（番組・B 局・C 局）→ worklet.ts（放送から受信まで）→ 音量 → 制限器 → 出力。
 * 読み込みと再生の決まりは lib/radio/player.ts（FM ラジオと同じ）。ここでは、ワークレットへ送る条件と、混信の局の番組を決める
 */
import { type PlayerOptions, RadioPlayer, type Source } from '@lib/radio/player';
import { musicUrl, type TrackId } from '@lib/radio/tracks';
import type { LinkInput, Snap } from './link';
import { SIDES, snapBuffers } from './link';
import type { LinkMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export type { PlayerError } from '@lib/radio/player';

const BASE = import.meta.env.BASE_URL;

/** 送信機へ入れる倍率。AM の送信機に合わせて番組の大きさをそろえる（FM ラジオの倍率とは別） */
export const AM_GAIN: Readonly<Record<TrackId, number>> = { jazz: 1.15, techno: 1, piano: 1, voice: 1.2 };
/** 音量の前で足す倍率 [dB]。AGC で大きさのそろった受信音を、既定の音量で −26 LUFS 前後にする（`bun run loudness am-radio`） */
const OUT_DB = -6;
/** この変調度より深くしても、音量は上げない（下の depthDb） */
const DEPTH_REF = 0.8;
/** 混信の局の番組を読み始める位置 [s]。同じ曲が重なっても、同じ所を鳴らさない */
const SIDE_START = 47.3;

/** B 局（k = 0）と C 局（k = 1）の番組。A 局と同じ番組にならないように選ぶ */
export function sideTrack(k: number, main: Source): TrackId {
  const want: TrackId = k ? 'voice' : 'techno';
  return main === want ? 'jazz' : want;
}

export class Player extends RadioPlayer<LinkMsg, Snap> {
  private params: LinkInput = {};
  private rawOn = false;
  /** 利用者の音量 [dB] と、変調度で下げている分 [dB] */
  private userDb: number;
  private depth = 0;

  constructor(o: PlayerOptions<Snap>) {
    super({ ...o, db: o.db + OUT_DB }, 'am-link', workletUrl, SIDES);
    this.userDb = o.db;
  }

  override vol(db: number): void {
    this.userDb = db;
    super.vol(db + OUT_DB + this.depth);
  }

  /**
   * 変調度を既定（80 %）より深くした分だけ、出口の音量を下げる [dB]。受信した音の大きさは変調度に比例するので、
   * 過変調の場面だけがほかより 5 dB ほど大きく鳴る。歪みは残したまま、大きさをほかの場面にそろえる
   */
  private depthDb(): number {
    return -20 * Math.log10(Math.max(1, (this.params.m ?? DEPTH_REF) / DEPTH_REF));
  }

  /** 送信機へ入れる倍率 */
  override get gain(): number {
    return this.source === 'file' ? 1 : AM_GAIN[this.source];
  }
  /** 出ている混信の局のうち、番組を読めなかった局の名前（「B 局」「B 局と C 局」）。なければ '' */
  get lost(): string {
    return ['B 局', 'C 局'].filter((_, k) => this.sideLost(k)).join('と ');
  }
  /** 音の標本化周波数 [Hz]。表示用の断片の音と包絡線はこの速さで、電波は UP 倍 */
  get fs(): number {
    return this.acRate;
  }

  /** k 番の混信の局が出ているか（強さが 0 でない） */
  private sideOn(k: number): boolean {
    const x = this.params.intf?.[k];
    return !!x && (x.a ?? 0) > 0;
  }
  protected sideUrl(k: number): string {
    return this.sideOn(k) ? musicUrl(BASE, sideTrack(k, this.source)) : '';
  }
  protected override sideStart(k: number): number {
    return (k + 1) * SIDE_START;
  }
  protected configure(): void {
    this.post({ set: this.withGains({ ...this.params, gain: this.gain }) });
    this.post({ raw: this.rawOn });
  }
  protected recycle(s: Snap): void {
    this.post({ back: s }, snapBuffers(s));
  }
  protected sourceChanged(): void {
    this.post({ set: this.withGains({ gain: this.gain, intf: this.params.intf }) });
  }

  /** 混信の局へ、その番組の倍率を添える */
  private withGains(p: LinkInput): LinkInput {
    if (!p.intf) return p;
    return { ...p, intf: p.intf.map((x, k) => ({ ...x, gain: AM_GAIN[sideTrack(k, this.source)] })) };
  }

  /** 変調・電波・受信機の条件を替える */
  set(p: LinkInput): void {
    Object.assign(this.params, p);
    if (this.node) this.post({ set: this.withGains(p) });
    this.syncSides();
    const d = this.depthDb();
    if (d !== this.depth) {
      this.depth = d;
      super.vol(this.userDb + OUT_DB + d);
    }
  }

  /** 原音を出す（true）か、受信した音を出すか */
  raw(on: boolean): void {
    this.rawOn = on;
    this.post({ raw: on });
  }
}
