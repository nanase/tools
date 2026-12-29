/** エンジンの音の表を裏で計算する */
import { NODES, render } from './engine-bank';

addEventListener('message', (e: MessageEvent<number>) => {
  const on = NODES.map((rpm) => render(rpm, true, e.data)),
    off = NODES.map((rpm) => render(rpm, false, e.data));
  (postMessage as (m: unknown, t: Transferable[]) => void)(
    { on, off },
    [...on, ...off].map((x) => x.buffer),
  );
});
