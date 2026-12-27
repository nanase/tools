/**
 * フィルタの試聴（biquad・fir・iir）の出力側。音量 → フィルタ → 解析ノード → 出力、の組み立てのうち、3 ページで同じ部分。
 * - makeProbe: 音量ノードと解析ノードを作り、解析ノードを出力につなぐ
 * - setVolume: 音量 [dB] をなめらかに変える
 * - probeMeter: 解析ノードの時間波形を測るレベル計
 * - playOrToast: 再生・停止ボタンの本体。level.ts の playWithMeter はメッセージを呼ぶ側に任せるが、3 ページの文言が同じなので、ここで出す
 */

import { dbToAmp } from '@lib/num/db';
import { toast } from '@lib/ui/toast';
import { LevelMeter, levelDb, type PlayHost, playWithMeter } from './level';
import { drawLv } from './level-meter';

/** 試聴の出力。フィルタは gain と an のあいだにページがつなぐ */
export interface Probe {
  ctx: AudioContext;
  gain: GainNode;
  an: AnalyserNode;
  /** an の時間波形を読む入れ物 */
  buf: Float32Array<ArrayBuffer>;
}

/** 解析ノードの窓の長さ（サンプル） */
const FFT = 2048;

/** 音量ノード（volDb [dB] で始める）と解析ノードを作り、解析ノードを出力につなぐ。音源とフィルタはページがつなぐ */
export function makeProbe(ctx: AudioContext, volDb: number): Probe {
  const p: Probe = { ctx, gain: ctx.createGain(), an: ctx.createAnalyser(), buf: new Float32Array(FFT) };
  p.an.fftSize = FFT;
  p.an.connect(ctx.destination);
  p.gain.gain.value = dbToAmp(volDb);
  return p;
}

/** 音量を volDb [dB] にする（20 ms でなめらかに） */
export function setVolume(p: Probe, volDb: number): void {
  p.gain.gain.setTargetAtTime(dbToAmp(volDb), p.ctx.currentTime, 0.02);
}

/** 鳴らしている音（now が返す試聴の出力。無ければ null）の大きさを測って、レベル計に出す */
export function probeMeter(now: () => Probe | null): LevelMeter {
  return new LevelMeter(() => {
    const p = now();
    if (!p) return null;
    p.an.getFloatTimeDomainData(p.buf);
    return levelDb(p.buf);
  }, drawLv);
}

/** 再生・停止ボタンの本体。再生装置を開けなかったらメッセージを出す */
export async function playOrToast(on: boolean, host: PlayHost, meter: LevelMeter): Promise<void> {
  if (!(await playWithMeter(on, host, meter))) toast('この環境では音を鳴らせません。');
}
