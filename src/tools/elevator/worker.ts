/** 混み具合ごとの待ち時間を、画面を止めずに計算する */
import { type Job, measure } from './sweep';

self.onmessage = (e: MessageEvent<Job>) => {
  self.postMessage(measure(e.data));
};
