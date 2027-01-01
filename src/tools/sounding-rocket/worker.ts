/** 飛行の計算を裏で行う。先に標高（heights）を受け取り、条件（Setup）ごとに記録を返す */
import { type FlightData, fly, type Setup } from './flight';
import { Relief } from './land';

export type Ask = { heights: Float32Array[] } | Setup;

let relief: Relief | undefined;
self.onmessage = ({ data }: MessageEvent<Ask>) => {
  if ('heights' in data) {
    relief = new Relief(data.heights);
    return;
  }
  const { rec, ...rest } = fly(data, relief && ((x, z) => (relief as Relief).at(x, z)));
  self.postMessage({ rec, ...rest } satisfies FlightData, { transfer: [rec.buffer] });
};
