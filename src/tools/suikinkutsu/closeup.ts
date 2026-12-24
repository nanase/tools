/** 「水面の拡大」: 落ちた 1 滴を、泡のできる前後だけさらに遅くして見せる */
import { $, setText } from '@lib/ui/dom';
import type { Hit } from './engine';
import { Photo, shotAt } from './photo';

/** 縦に入る長さ [mm] と、水面の高さ（下からの割合） */
const SPAN = 52,
  LEVEL = 0.55;
/** 1 滴を見せる長さ [s]。その間に着いた次のしずくは見せない */
const SHOW_S = 2.5;
/** 泡ができるまで・泡が鳴っている間にかける時間 [s] と、鳴っている間に見せる実際の長さ [ms] */
const BEFORE_S = 0.55,
  RING_S = 1.2,
  RING_MS = 9;

/** 着いてから u 秒後に見せる、実際の時間 [ms] と、泡の揺れを進める時間 [s]。at は泡ができる時刻 [ms] */
export function slowed(u: number, at: number): [ms: number, ring: number] {
  if (u < 0) return [u * 40, 0];
  if (u < BEFORE_S) return [(u / BEFORE_S) * at, 0];
  const v = u - BEFORE_S;
  if (v < RING_S) return [at + (v / RING_S) * RING_MS, ((v / RING_S) * RING_MS) / 1e3];
  return [at + RING_MS + (v - RING_S) * 105, RING_MS / 1e3 + (v - RING_S) * 0.105];
}

export class Closeup {
  private readonly photo: Photo;
  private hit: Hit | null = null;
  constructor(private readonly cv: HTMLCanvasElement) {
    this.photo = new Photo(cv);
  }
  init(): Promise<void> {
    return this.photo.init();
  }
  /** しずくが着いた */
  land(h: Hit, now: number): void {
    if (!this.hit || now - this.hit.t > SHOW_S) this.hit = h;
  }
  /** now は今の時刻 [s]、fall はしずくの落ちる高さ [m] */
  draw(now: number, fall: number, dpr: number): void {
    const { cv, hit } = this,
      put = (s: ReturnType<typeof shotAt>, ph: number): void =>
        this.photo.draw(s, cv.clientWidth, cv.clientHeight, dpr, SPAN, LEVEL, ph);
    if (!hit) {
      put(shotAt({ gap: 1, bubbles: [] }, fall, 400, 0), 0);
      setText($('#sk-ph-t'), '');
      return;
    }
    const { bubbles } = hit.drop,
      at = 1e3 * (bubbles[0]?.at ?? 0.024),
      [ms, ring] = slowed(now - hit.t, at),
      b = bubbles.findLast((q) => q.at * 1e3 <= ms),
      ph = Math.PI * (b?.f ?? 0) * ring;
    put(shotAt(hit.drop, fall, ms, ph), ph);
    setText($('#sk-ph-t'), b ? `泡の音 ${(Math.round(b.f / 10) * 10).toLocaleString('ja')} Hz` : '1 滴をゆっくり再生');
  }
}
