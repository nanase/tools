/** 音源を用意し、元の音と 3 形式の壊れた音を同じ位置で切り替えて鳴らす */
import { Deck } from '@lib/audio/deck';
import { makeMusic } from '@lib/audio/sample-music';
import type { Result } from './hurt';
import { FMTS, type Fmt, FS, type Src } from './model';
import { DUR, type SoundId } from './params';
import { type Cap, capOf, safe } from './safe';

const LEN = DUR * FS;
export const decoder = (): OfflineAudioContext => new OfflineAudioContext(1, 1, FS);

/** 復号した音の先頭を 1 つのチャンネルにまとめ、大きさをそろえる。4 秒に足りなければ繰り返す */
export function mono(b: AudioBuffer): Float32Array {
  const n = Math.min(b.length, LEN),
    x = new Float32Array(LEN);
  if (!n) throw new Error('empty');
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) x[i] += d[i];
  }
  let m = 0;
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(x[i]));
  const k = m > 0 ? 0.7 / m : 1;
  for (let i = 0; i < n; i++) x[i] *= k;
  for (let i = n; i < LEN; i++) x[i] = x[i - n];
  return x;
}
export async function sound(id: SoundId): Promise<Float32Array> {
  if (id === 'sine')
    return Float32Array.from(
      { length: LEN },
      (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / FS) * Math.min(1, i / 900, (LEN - i) / 900),
    );
  if (id === 'drums' || id === 'pluck') return makeMusic(id, FS, DUR)[0].map((v) => v * 0.75);
  const r = await fetch(`${import.meta.env.BASE_URL}audio-corruption/${id}.m4a`);
  if (!r.ok) throw new Error(String(r.status));
  return mono(await decoder().decodeAudioData(await r.arrayBuffer()));
}

/** 聴く音。clean は元の音 */
export type Key = 'clean' | Fmt;
const KEYS: readonly Key[] = ['clean', ...FMTS];
/** 繰り返しの継ぎ目で音が跳ねないように、両端をなだらかにする長さ [標本] */
const EDGE = 400;

export class Player {
  readonly deck = new Deck();
  private cap: Cap = { rms: 0, peak: 0, loud: 0 };
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** 繰り返す範囲 [標本] */
  constructor(
    private readonly t0: number,
    private readonly t1: number,
  ) {}
  /** 元の音を渡し、壊れた音の上限を決める */
  source(x: Float32Array): void {
    this.cap = capOf(x);
  }
  /** 結果を音に入れる。なぞっている間は続けて呼ばれるので、最後の 1 回だけ入れる */
  set(src: Readonly<Record<Fmt, Src>>, res: Readonly<Record<Fmt, Result>>): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.deck.set(
        [this.cut(src.pcm.clean), ...FMTS.map((f) => this.cut(safe(res[f].y, this.cap, res[f].spans)))],
        FS,
      );
    }, 90);
  }
  private cut(y: Float32Array): Float32Array {
    const z = new Float32Array(this.t1 - this.t0);
    z.set(y.subarray(this.t0, Math.min(this.t1, y.length)));
    for (let i = 0; i < EDGE; i++) {
      z[i] *= i / EDGE;
      z[z.length - 1 - i] *= i / EDGE;
    }
    return z;
  }
  select(k: Key): void {
    this.deck.select(KEYS.indexOf(k));
  }
  /** 鳴っている位置 [標本]。止まっていれば null */
  now(): number | null {
    return this.deck.playing ? this.t0 + this.deck.pos() * FS : null;
  }
}
