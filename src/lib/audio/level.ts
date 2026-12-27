/**
 * 再生中の音の大きさを測って、レベル計に出す部品（biquad・fir・iir・pole-zero の試聴が使う）。
 * - levelDb: 時間波形の大きさ [dBFS]（実効値を √2 倍した AES17 の値）
 * - whiteNoiseLoop: 白色雑音を 2 秒ぶん敷いて繰り返す音源
 * - LevelMeter: 毎フレーム測って減衰をつけ、描く
 * - playWithMeter: 再生・停止ボタン（#playBtn）の本体。鳴らす前に再生装置を開き、レベル計を動かす・止める。
 *   開けなかったらメッセージを出すのは呼ぶ側。pole-zero は再生を PzAudio（ワークレット）が担い、suspend も遅らせるので、これを使わず
 *   LevelMeter だけを使う
 */
import { powerDb } from '@lib/num/db';
import { random } from '@lib/num/rng';
import { $ } from '@lib/ui/dom';
import { type FrameLoop, frameLoop } from '@lib/ui/frame-loop';

/** 時間波形の大きさ [dBFS]（実効値を √2 倍した AES17 の値）。無音は −∞ */
export function levelDb(buf: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return powerDb((2 * s) / buf.length);
}

/** 白色雑音（一様乱数）を 2 秒ぶん敷いて繰り返す音源。まだ start していない */
export function whiteNoiseLoop(c: AudioContext): AudioBufferSourceNode {
  const n = c.sampleRate * 2,
    b = c.createBuffer(1, n, c.sampleRate),
    d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = b;
  src.loop = true;
  return src;
}

/** 1 フレームに下がる量の上限 [dB]（ピークを少しの間残す） */
const FALL = 0.6;

/** 毎フレーム測って、前の値から FALL だけ減衰させた値を描く */
export class LevelMeter {
  private readonly loop: FrameLoop;
  private level = -Infinity;

  /**
   * @param read 今の大きさ [dBFS]。null なら描かず、次のフレームも予約しない
   * @param draw 値をレベル計に描く
   */
  constructor(
    private readonly read: () => number | null,
    private readonly draw: (v: number) => void,
  ) {
    this.loop = frameLoop(this.tick, { maxDt: Infinity });
  }

  /** 次のフレームから測り始める。始まっていれば何もしない */
  start(): void {
    this.loop.start();
  }

  /** 測るのをやめる（表示はそのまま） */
  stop(): void {
    this.loop.cancel();
  }

  /** 表示を空に戻す */
  clear(): void {
    this.level = -Infinity;
    this.draw(-Infinity);
  }

  /** false を返すと、次のフレームを頼まない */
  private readonly tick = (): boolean => {
    const v = this.read();
    if (v === null) return false;
    this.level = Math.max(v, this.level - FALL);
    this.draw(this.level);
    return true;
  };
}

/** playWithMeter が頼む、ページ側の再生装置と状態 */
export interface PlayHost {
  /** 開いている再生装置（まだ無ければ undefined） */
  ctx(): AudioContext | undefined;
  /** 再生装置を開く。開けなければ偽になる値（null など）を返す */
  open(): unknown;
  /** 鳴らしているかどうかの、ページの持つ状態を更新する */
  setPlaying(on: boolean): void;
}

/**
 * 再生・停止ボタンの本体。鳴らす側は、まだ開いていなければ開いて resume し、レベル計を動かす。止める側は suspend して表示を空にする。
 * 再生装置を開けなかったら何も変えず、false を返す
 */
export async function playWithMeter(on: boolean, host: PlayHost, meter: LevelMeter): Promise<boolean> {
  if (on && !host.ctx() && !host.open()) return false;
  host.setPlaying(on);
  $('#playBtn').setAttribute('aria-pressed', String(on));
  meter.stop();
  if (on) {
    await host.ctx()?.resume();
    meter.start();
  } else {
    await host.ctx()?.suspend();
    meter.clear();
  }
  return true;
}
