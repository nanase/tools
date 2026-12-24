/** 写真の読み込み。要る段だけを取りに行き、同じものは 1 度しか読まない */
import type { Subject } from './subjects';

const BASE = import.meta.env.BASE_URL;
/** 1 段の写真。動く被写体があれば、消した背景・もとの写真・切り抜きの 3 枚になる */
export interface Slide {
  base: ImageBitmap;
  mover?: ImageBitmap;
  mask?: ImageBitmap;
}
async function load(file: string): Promise<ImageBitmap> {
  const r = await fetch(`${BASE}image-stabilizer/${file}.webp`);
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

/** 写真の読み込みの状態 */
export type Loaded = 'ready' | 'waiting' | 'lost';

export class Slides {
  private readonly got = new Map<string, Slide | null>();
  /** 読めなかった段。retry() を呼ぶまで読み直さない */
  private readonly lost = new Set<string>();

  /** 読み終えたか、読めなかったら呼ぶ */
  constructor(private readonly changed: () => void) {}

  /** その段の写真。まだなら読み始めて、今の状態を返す */
  get(s: Subject, level: number): Slide | Exclude<Loaded, 'ready'> {
    const key = `${s.id}-${level}`,
      hit = this.got.get(key);
    if (hit !== undefined) return hit ?? (this.lost.has(key) ? 'lost' : 'waiting');
    this.got.set(key, null);
    const parts = s.speed ? [key, `${key}-car`, `${key}-mask`] : [key];
    Promise.all(parts.map(load)).then(
      ([base, mover, mask]) => {
        this.got.set(key, { base, mover, mask });
        this.changed();
      },
      () => {
        this.lost.add(key);
        this.changed();
      },
    );
    return 'waiting';
  }
  /** 読めなかった段があれば、次に要るときにもう一度読む */
  retry(): void {
    for (const key of this.lost) this.got.delete(key);
    this.lost.clear();
  }
}
