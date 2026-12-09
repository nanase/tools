/**
 * 楽器の音の出口: 音源 → 音量 → リミッタ → 出力。
 * リミッタは、フルスケールを超えそうなときだけ働く安全のためのもの
 */

/** dB → 振幅の倍率 */
const gainOf = (db: number): number => 10 ** (db / 20);

export class MasterOut {
  private readonly gain: GainNode;

  /** src を、音量 db [dB] とリミッタを通して ac の出力へつなぐ */
  constructor(
    private readonly ac: AudioContext,
    src: AudioNode,
    db: number,
  ) {
    this.gain = ac.createGain();
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.15;
    this.gain.gain.value = gainOf(db);
    src.connect(this.gain).connect(lim).connect(ac.destination);
  }

  /** 音量を変える（なめらかに） */
  vol(db: number): void {
    this.gain.gain.setTargetAtTime(gainOf(db), this.ac.currentTime, 0.01);
  }
}
