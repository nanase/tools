/**
 * 雷鳴のページの音を鳴らす: 作った左右の波形（音圧 [Pa]）を AudioBufferSourceNode で流す。
 * 光った時刻を決めてから、届くまでの時間だけ待って鳴らす（待たずに・途中から鳴らすこともできる）。
 * 出口に速いリミッタを置き、近い雷の「バリッ」の山だけを抑える
 */

import { makeContext } from '@lib/audio/context';
import { OneShot } from '@lib/audio/one-shot';

/** 鳴らし直すときに前の音を消す時間 [s] */
const FADE = 0.05;
/** 光るまでの余裕 [s] */
const LEAD = 0.05;

export class ThunderAudio {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private readonly shot = new OneShot(FADE);
  /** AudioContext を作れなかった（音は無く、時計だけ進める） */
  private silent = false;

  get fs(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  /** AudioContext の無い環境では null（音は鳴らさず、光と図だけ進める） */
  private context(): AudioContext | null {
    if (!this.ctx) {
      const c = makeContext();
      if (!c) {
        this.silent = true;
        return null;
      }
      this.ctx = c;
      this.out = c.createGain();
      const lim = c.createDynamicsCompressor();
      lim.threshold.value = -3;
      lim.knee.value = 0;
      lim.ratio.value = 20;
      lim.attack.value = 0.001;
      lim.release.value = 0.2;
      this.out.connect(lim).connect(c.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** 先に AudioContext を作る（標本化周波数を知るため。押した操作の中で呼ぶ） */
  open(): number {
    this.context();
    return this.fs;
  }

  /**
   * 左右の波形 yl・yr [Pa]（標本化周波数 fs）を gain 倍して鳴らす。y[0] は光ってから wait [s] 後（負なら途中から）。
   * 戻り値は光った時刻（AudioContext の目盛り [s]）
   */
  play(yl: Float32Array, yr: Float32Array, fs: number, wait: number, gain: number): number {
    const c = this.context(),
      flash = this.now() + LEAD;
    if (!c) return flash;
    if (wait >= 0) this.shot.play(c, [yl, yr], fs, this.out as GainNode, gain, flash + wait);
    else this.shot.play(c, [yl, yr], fs, this.out as GainNode, gain, flash, -wait);
    return flash;
  }

  stop(fade = FADE): void {
    this.shot.stop(this.ctx, fade);
  }

  /** 鳴らしている音の大きさを変える（音量を動かしたとき） */
  gain(v: number): void {
    this.shot.setGain(this.ctx, v);
  }

  /** 今の時刻（AudioContext の目盛り [s]） */
  now(): number {
    if (this.ctx) return this.ctx.currentTime;
    return this.silent ? performance.now() / 1000 : 0;
  }

  /** 画面が隠れたら止める（スリープの後に時計が先走らないように） */
  suspend(): void {
    this.stop(0.005);
    void this.ctx?.suspend();
  }
}
