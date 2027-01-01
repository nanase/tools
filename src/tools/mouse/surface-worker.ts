/** 面の模様を作る Worker。頼まれた種類を順に作って返す（surfaces.ts） */
import { type Mat, makeSurface } from './surface';

self.onmessage = (e: MessageEvent<Mat>) => {
  const s = makeSurface(e.data);
  self.postMessage(s, { transfer: [s.soft.buffer] });
};
