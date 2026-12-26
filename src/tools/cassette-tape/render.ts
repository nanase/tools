/** テープの音を作る Worker。再生している所から先に、CHUNK ずつ作って返す */
import { type Ask, CHUNK, evenOut, looped, type Made, type Stereo, TAIL } from './chunks';
import { play } from './tape';

type Wish = Extract<Ask, { ver: number }>;
let song = 0,
  src: Stereo | null = null,
  want: Wish | null = null,
  busy = false;
const post = (m: Made): void => self.postMessage(m, { transfer: [m.d[0].buffer, m.d[1].buffer] });
/** 届いている頼みを受け取る。後から来た頼みがあれば want が替わる */
const breathe = (): Promise<void> => new Promise((r) => setTimeout(r));
self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data;
  if ('src' in m) ({ song, src } = m);
  else {
    want = m;
    if (!busy) void run();
  }
};
/** いちばん新しい頼みだけを作る。値を続けて動かしている間の、途中の値は飛ばす */
async function run(): Promise<void> {
  busy = true;
  while (want) {
    await breathe();
    const m: Wish = want;
    want = null;
    if (src && m.song === song) await make(src, m);
  }
  busy = false;
}
async function make(x: Stereo, m: Wish): Promise<void> {
  const n = x[0].length / CHUNK,
    first = Math.floor(m.at / CHUNK) % n,
    g = evenOut(x, m.t);
  for (let i = 0; i < n && !want; i++) {
    const c = (first + i) % n,
      d = x.map((s, ch) => {
        const { y } = play(looped(s), m.t, ch, c * CHUNK, CHUNK + TAIL);
        return g === 1 ? y : y.map((v) => v * g);
      }) as Stereo;
    post({ song: m.song, ver: m.ver, c, d });
    await breathe();
  }
}
