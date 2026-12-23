/**
 * 楽器の音の出口: 音源 → 音量 → リミッタ → 出力。
 * リミッタは、フルスケールを超えそうなときだけ働く安全のためのもの。DynamicsCompressorNode は出力を自動で
 * 約 1.7 dB 持ち上げるので、大きな音が続くとフルスケールをわずかに超える。trim [dB] でその分を下げられる
 */
import { dbToAmp } from '@lib/num/db';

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
    lim.attack.value = 0.002;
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
