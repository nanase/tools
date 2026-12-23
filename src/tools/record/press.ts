/** 曲を溝の形にする Worker。長い曲でも画面を止めないため */
import { type Cut, cutSong } from './cut';

self.onmessage = (e: MessageEvent<{ L: Float32Array; R: Float32Array }>) => {
  const c = cutSong(e.data.L, e.data.R);
  postMessage(c satisfies Cut, { transfer: [c.L.buffer, c.R.buffer, c.loud.buffer] });
};
