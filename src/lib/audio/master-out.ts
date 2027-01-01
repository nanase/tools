/**
 * 楽器の音の出口: 音源 → 音量 → リミッタ → 出力。
 * リミッタは、フルスケールを超えそうなときだけ働く安全のためのもの。DynamicsCompressorNode は出力を自動で
 * 約 1.7 dB 持ち上げるので、大きな音が続くとフルスケールをわずかに超える。trim [dB] でその分を下げられる
 */
import { dbToAmp } from '@lib/num/db';

/**
 * 作ってからリミッタが落ち着くまでの時間 [s]。リミッタは、音量を大きく下げた状態で動き始める。
 * この間はアタックを長くして下げないようにする。大きな音は抑えないので、大きな打音はこの時間の後に鳴らす
 */
export const SETTLE = 0.02;

export class MasterOut {
  private readonly gain: GainNode;

  /** src を、音量 db [dB] とリミッタを通して ac の出力へつなぐ */
  constructor(
    private readonly ac: AudioContext,
    src: AudioNode,
    db: number,
    trim = 0,
  ) {
    this.gain = ac.createGain();
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 1;
    lim.attack.setValueAtTime(0.002, ac.currentTime + SETTLE);
    prime(ac, lim);
    lim.release.value = 0.15;
    this.gain.gain.value = dbToAmp(db);
    src.connect(this.gain).connect(lim);
    if (trim) {
      const after = ac.createGain();
      after.gain.value = dbToAmp(trim);
      lim.connect(after).connect(ac.destination);
    } else lim.connect(ac.destination);
  }

  /** 音量を変える（なめらかに） */
  vol(db: number): void {
    this.gain.gain.setTargetAtTime(dbToAmp(db), this.ac.currentTime, 0.01);
  }
}

/**
 * 聞こえない大きさ（−100 dBFS）の音をリミッタに短く通す。無音の間はブラウザがリミッタの計算を飛ばすことがあり、
 * 最初の音が届くまで落ち着かない
 */
function prime(ac: AudioContext, lim: DynamicsCompressorNode): void {
  const c = ac.createConstantSource();
  c.offset.value = 1e-5;
  /* Firefox は、入力のチャンネル数が変わるとリミッタを最初の状態に戻す */
  lim.channelCount = 2;
  lim.channelCountMode = 'explicit';
  c.connect(lim);
  c.start();
  c.stop(ac.currentTime + 5 * SETTLE);
}
