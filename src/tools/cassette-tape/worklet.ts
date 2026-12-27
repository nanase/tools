/** 元の音とテープの音を、同じ位置から鳴らす（AudioWorklet）。どの切り替えも、音を途切れさせずにつなぐ */
import type { Stereo } from './chunks';

export type Msg =
  | { song: number; src: Stereo; chunk: number }
  | { song: number; ver: number; c: number; d: Stereo }
  | { on: boolean }
  | { tape: boolean };
/** 画面へ知らせる、鳴らしている位置 */
export interface Pos {
  song: number;
  i: number;
  /** 音が出ているか */
  on: boolean;
}
interface Piece {
  ver: number;
  d: Stereo;
}
/** 1 曲分の音 */
interface Reel {
  song: number;
  src: Stereo;
  chunk: number;
  made: (Piece | undefined)[];
}
/** 消えていく前の音。base の位置から読み、k を 1 から 0 へ下げる。d が null なら元の音 */
interface Swap {
  d: Stereo | null;
  base: number;
  k: number;
}
/** 1 サンプルで進む割合: 再生と停止・元の音との切り替え・テープの音の入れ替え */
const OPEN = 0.004,
  MIX = 0.0022,
  SWAP = 1 / 440;

/** ワークレットの外（検査）でも動く */
export class Heads {
  private cur: Reel | null = null;
  private next: Reel | null = null;
  private i = 0;
  private on = false;
  private gain = 0;
  private tape = 1;
  private mix = 1;
  /** 入れ替えの途中の音。古い順に並び、それぞれ次の音（最後は今の音）へ替わる */
  private swaps: Swap[] = [];

  take(m: Msg): void {
    if ('src' in m) {
      const r: Reel = { song: m.song, src: m.src, chunk: m.chunk, made: [] };
      if (this.cur && this.gain > 0) this.next = r;
      else this.thread(r);
    } else if ('c' in m) {
      const p = { ver: m.ver, d: m.d };
      if (this.next?.song === m.song) this.next.made[m.c] = p;
      else if (this.cur?.song === m.song) this.put(this.cur, m.c, p);
    } else if ('on' in m) this.on = m.on;
    else this.tape = m.tape ? 1 : 0;
  }
  get pos(): Pos {
    return { song: this.cur?.song ?? 0, i: this.i, on: this.gain > 0 };
  }
  /** 曲を掛け替える */
  private thread(r: Reel): void {
    this.cur = r;
    this.next = null;
    this.i = 0;
    this.swaps = [];
  }
  private put(r: Reel, c: number, p: Piece): void {
    if (Math.floor(this.i / r.chunk) === c && this.gain > 0)
      this.swaps.push({ d: r.made[c]?.d ?? null, base: c * r.chunk, k: 1 });
    r.made[c] = p;
  }
  /** 1 サンプルを o の k 番目に書く */
  private step(r: Reel, o: Float32Array[], k: number): void {
    const { i } = this,
      n = r.src[0].length,
      c = Math.floor(i / r.chunk),
      j = i - c * r.chunk,
      p = r.made[c];
    if (!j) {
      /* 前の区切りと条件が違うか、繰り返しの継ぎ目なら（回転むらで位置がずれる）、前の区切りの余分な部分からつなぐ */
      const b = (c || Math.floor(n / r.chunk)) - 1,
        q = r.made[b];
      if (q && (!c || q.ver !== p?.ver)) this.swaps.push({ d: q.d, base: b * r.chunk, k: 1 });
    }
    for (let ch = 0; ch < o.length; ch++) {
      const x = r.src[ch][i];
      let y = p ? p.d[ch][j] : x;
      /* 新しい順に、消えていく音を重ねる。part は、その音が全体に占める割合 */
      if (this.swaps.length) {
        let part = 1,
          v = 0;
        for (let q = this.swaps.length - 1; q >= 0; q--) {
          const s = this.swaps[q];
          v += part * (1 - s.k) * y;
          part *= s.k;
          y = s.d ? (s.d[ch][(i - s.base + n) % n] ?? y) : x;
        }
        y = v + part * y;
      }
      o[ch][k] = this.gain * (x + (y - x) * this.mix);
    }
    for (const s of this.swaps) s.k -= SWAP;
    while (this.swaps.length && this.swaps[0].k <= 0) this.swaps.shift();
    this.i = i + 1 < n ? i + 1 : 0;
  }
  render(o: Float32Array[]): void {
    for (let k = 0; k < o[0].length; k++) {
      const goal = this.on && !this.next ? 1 : 0;
      this.gain += (goal - this.gain) * OPEN;
      if (!goal && this.gain < 1e-3) {
        this.gain = 0;
        if (this.next) this.thread(this.next);
      }
      this.mix += (this.tape - this.mix) * MIX;
      if (this.cur && this.gain > 0) this.step(this.cur, o, k);
      else for (const c of o) c[k] = 0;
    }
  }
}

/** 位置を通知する間隔 [サンプル] */
const REPORT = 1024;
if (typeof registerProcessor === 'function')
  registerProcessor(
    'cassette-tape',
    class extends AudioWorkletProcessor {
      private readonly heads = new Heads();
      private n = 0;
      constructor() {
        super();
        this.port.onmessage = (e: MessageEvent<Msg>) => this.heads.take(e.data);
      }
      process(_: Float32Array[][], outs: Float32Array[][]): boolean {
        this.heads.render(outs[0]);
        this.n += outs[0][0].length;
        if (this.n >= REPORT) {
          this.n = 0;
          this.port.postMessage(this.heads.pos);
        }
        return true;
      }
    },
  );
