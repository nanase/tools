/**
 * ページの AudioContext の出口（destination）の手前へ AudioWorklet を挟み、出ていく音を取り出す。
 * scripts/loudness.ts（ラウドネス）と scripts/audio-golden.ts（音の出力の記録）が使う。
 *
 * 取り出すもの
 * - 100 ms ごとの K 特性の二乗平均とピーク（どちらの使い手も）
 * - 左右の PCM（pcm を求めたときだけ）
 *
 * tap・seedRandom・freezeDate はページの中で動く。toString() で文字列にして渡すので、外の名前を参照しない
 */
import { kWeight } from './loudness-meter';

/** 100 ms ごとの値。[K 特性の二乗平均（チャンネルの和）, ピーク] */
export type Block = [number, number];

/** ページの中の __lu が返す、AudioContext ごとの PCM */
export interface PcmDump {
  /** 標本化周波数 [Hz] */
  fs: number;
  /** 1 チャンネルのサンプル数 */
  n: number;
  /** 左のサンプル、右のサンプルの順に並べた Float32（リトルエンディアン）の base64 */
  b64: string;
}

/** ワークレットのプロセッサ。pcm が真なら、100 ms ごとの左右のサンプルも送る */
export function tapProcessor(pcm: boolean): string {
  return `${kWeight.toString()}
class LuTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.f = kWeight(sampleRate);
    this.s = [0, 0, 0, 0].map(() => [0, 0]);
    this.sub = Math.round(sampleRate * 0.1);
    this.y = new Float64Array(128);
    this.n = 0; this.k = 0; this.pk = 0;
    ${pcm ? 'this.l = new Float32Array(this.sub + 128); this.r = new Float32Array(this.sub + 128);' : ''}
  }
  process(inputs) {
    const inp = inputs[0];
    for (let ch = 0; ch < 2 && inp.length; ch++) {
      const x = inp[Math.min(ch, inp.length - 1)];
      ${pcm ? 'if (ch) this.r.set(x, this.n); else this.l.set(x, this.n);' : ''}
      for (let j = 0; j < 2; j++) {
        const f = this.f[j], s = this.s[ch * 2 + j];
        for (let i = 0; i < x.length; i++) {
          const v = j ? this.y[i] : x[i], y = f.b0 * v + s[0];
          s[0] = f.b1 * v - f.a1 * y + s[1];
          s[1] = f.b2 * v - f.a2 * y;
          this.y[i] = y;
        }
      }
      for (let i = 0; i < x.length; i++) {
        this.k += this.y[i] * this.y[i];
        const a = Math.abs(x[i]);
        if (a > this.pk) this.pk = a;
      }
    }
    this.n += 128;
    if (this.n >= this.sub) {
      ${
        pcm
          ? `const l = this.l.slice(0, this.n), r = this.r.slice(0, this.n);
      this.port.postMessage([this.k / this.n, this.pk, l, r], [l.buffer, r.buffer]);
      this.l.fill(0); this.r.fill(0);`
          : 'this.port.postMessage([this.k / this.n, this.pk]);'
      }
      this.n = 0; this.k = 0; this.pk = 0;
    }
    return true;
  }
}
registerProcessor('lu-tap', LuTap);`;
}

/**
 * ページの中で動く。ページの AudioNode の connect を差し替え、本物の AudioContext の destination へ向かう線を
 * 計測のワークレットを通してつなぐ。OfflineAudioContext は差し替えない。
 * モノラルの出力は左右に同じ音として数える。window.__lu に取り出す関数を置く
 *
 * - reset()    ここまでの記録を捨てる（PCM はここから取り始める）
 * - take()     AudioContext ごとの Block の列
 * - takePcm(i) i 番目の AudioContext の PCM（PcmDump）
 */
export function tap(proc: string, withPcm: boolean): void {
  const url = URL.createObjectURL(new Blob([proc], { type: 'application/javascript' })),
    /* 元の connect。重なった型のどれにも合うよう、引数をゆるく受ける形にする */
    conn = AudioNode.prototype.connect as unknown as (
      this: AudioNode,
      d: AudioNode | AudioParam,
      ...r: number[]
    ) => AudioNode,
    taps = new Map<BaseAudioContext, GainNode>(),
    recs: { blk: [number, number][]; from: number; pcm: Float32Array[][]; fs: number }[] = [];
  const tapOf = (ac: BaseAudioContext) => {
    let g = taps.get(ac);
    if (g) return g;
    g = ac.createGain();
    conn.call(g, ac.destination);
    taps.set(ac, g);
    const rec = { blk: [] as [number, number][], from: 0, pcm: [] as Float32Array[][], fs: ac.sampleRate };
    recs.push(rec);
    void ac.audioWorklet.addModule(url).then(() => {
      const n = new AudioWorkletNode(ac, 'lu-tap', {
        numberOfOutputs: 0,
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
      });
      n.port.onmessage = (e) => {
        rec.blk.push([e.data[0], e.data[1]]);
        if (withPcm) rec.pcm.push([e.data[2], e.data[3]]);
      };
      conn.call(g, n);
    });
    return g;
  };
  AudioNode.prototype.connect = function (this: AudioNode, dest: AudioNode | AudioParam, ...rest: number[]) {
    if (dest instanceof AudioDestinationNode && !(dest.context instanceof OfflineAudioContext)) {
      conn.call(this, tapOf(dest.context), rest[0] ?? 0, 0);
      return dest;
    }
    return conn.call(this, dest, ...rest);
  } as unknown as typeof AudioNode.prototype.connect;
  Object.assign(window, {
    __lu: {
      reset: () => {
        for (const r of recs) {
          r.from = r.blk.length;
          r.pcm = [];
        }
      },
      take: () => recs.map((r) => r.blk.slice(r.from)),
      takePcm: (i: number) => {
        const r = recs[i];
        if (!r) return null;
        const n = r.pcm.reduce((s, p) => s + (p[0] as Float32Array).length, 0),
          all = new Float32Array(n * 2);
        let at = 0;
        for (const p of r.pcm) {
          all.set(p[0] as Float32Array, at);
          all.set(p[1] as Float32Array, n + at);
          at += (p[0] as Float32Array).length;
        }
        const bytes = new Uint8Array(all.buffer);
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { fs: r.fs, n, b64: btoa(s) };
      },
    },
  });
}

/**
 * ページの中で動く。Math.random を種付きの乱数（mulberry32）に替える。scripts/behavior-page.ts の prelude と同じ式なので、
 * 同じ種なら同じ列になる。lib/num/rng.ts の random も読み込み時に Math.random を拾うので、読み込みの前に流せば全体が固定される
 */
export function seedRandom(seed: number): void {
  let s = seed >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * ページの中で動く。日時を epoch [ms] から始めて、実時間の速さで進める。AudioContext の時計は音声のスレッドが実時間で
 * 進めるので、時計を止められない。日時を使って音を作るページ（JJY の標準電波など）が、いつ測っても同じ日時から始まるようにする
 */
export function freezeDate(epoch: number): void {
  const RealDate = Date,
    t0 = performance.now();
  const now = () => epoch + (performance.now() - t0);
  const FakeDate = function (this: unknown, ...a: unknown[]) {
    const d = a.length ? new RealDate(...(a as [number])) : new RealDate(now());
    return new.target ? d : d.toString();
  } as unknown as DateConstructor;
  Object.assign(FakeDate, { now, parse: RealDate.parse, UTC: RealDate.UTC, prototype: RealDate.prototype });
  window.Date = FakeDate;
}
