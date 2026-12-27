/**
 * 効果音の作り置き。サンプルの列を作る関数の結果を、種類ごとに 1 度だけ AudioBuffer にして持つ
 * （振り子時計・変速機・リレーのページ）。標本化周波数は最初に作ったときの AudioContext のもの
 */

export class SfxBank<K = string> {
  private readonly bufs = new Map<K, AudioBuffer>();

  /** key の効果音。まだ無ければ make(標本化周波数) で作って持つ */
  get(ac: BaseAudioContext, key: K, make: (fs: number) => Float32Array): AudioBuffer {
    let b = this.bufs.get(key);
    if (!b) {
      const y = make(ac.sampleRate);
      b = ac.createBuffer(1, y.length, ac.sampleRate);
      b.getChannelData(0).set(y);
      this.bufs.set(key, b);
    }
    return b;
  }
}
