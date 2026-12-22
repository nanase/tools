/** 表示用のスペクトル（ハン窓、2048・4096 点の FFT）。計算は AM ラジオと同じ src/lib/radio/spectrum.ts */
export { audioSpectrum as mpxSpectrum, rfSpectrum } from '@lib/radio/spectrum';

/** どちらのスペクトルも 2048 点で返す */
export const RF_POINTS = 2048;
