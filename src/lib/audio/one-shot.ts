/**
 * 作った波形を 1 回だけ鳴らして、次に鳴らすときに前の音を消す再生（雷鳴・残響のページ）。
 * AudioBufferSourceNode と音量の GainNode を組み、鳴っている間だけ持つ。止めるときは音量を絞ってから止める。
 * AudioContext の作り方・出口のつなぎ方は呼ぶ側が決める
 */

interface Live {
  s: AudioBufferSourceNode;
  g: GainNode;
}

export class OneShot {
  private live: Live[] = [];

  /** fade: 前の音を消す時間 [s]（stop() で時間を省いたとき） */
  constructor(private readonly fade: number) {}

  /**
   * ch（標本化周波数 fs）を gain 倍して dest へ流す。前に鳴らした音は消す。
   * at は鳴らし始める時刻（ac の目盛り [s]）。offset を渡すと、波形のその位置 [s] から鳴らす
   */
  play(
    ac: BaseAudioContext,
    ch: readonly Float32Array[],
    fs: number,
    dest: AudioNode,
    gain: number,
    at: number,
    offset?: number,
  ): void {
    const buf = ac.createBuffer(ch.length, ch[0].length, fs);
    this.stop(ac);
    ch.forEach((x, k) => {
      buf.copyToChannel(x as Float32Array<ArrayBuffer>, k);
    });
    const s = ac.createBufferSource(),
      g = ac.createGain();
    s.buffer = buf;
    s.connect(g);
    g.gain.value = gain;
    g.connect(dest);
    if (offset === undefined) s.start(at);
    else s.start(at, offset);
    const item = { s, g };
    this.live.push(item);
    s.onended = () => {
      this.live = this.live.filter((u) => u !== item);
    };
  }

  /** 鳴っている音を、fade 秒かけて絞って止める */
  stop(ac: BaseAudioContext | null, fade = this.fade): void {
    if (!ac) return;
    const t = ac.currentTime;
    for (const { s, g } of this.live) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + fade);
      s.stop(t + fade + 0.01);
    }
    this.live = [];
  }

  /** 鳴っている音の大きさを変える */
  setGain(ac: BaseAudioContext | null, v: number): void {
    if (!ac) return;
    for (const { g } of this.live) g.gain.setTargetAtTime(v, ac.currentTime, 0.02);
  }
}
