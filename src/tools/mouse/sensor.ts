/** 面を撮るイメージセンサと、2 枚の画像のずれからマウスの動きを求める計算 */
import { look, type Mat, type Surface, SWIPE, swipe } from './surface';

export interface Spec {
  /** 1 辺の画素の数 */
  readonly n: number;
  /** 1 秒に撮る枚数の上限 */
  readonly fps: number;
  /** 見積もった位置から探す範囲 [画素] */
  readonly reach: number;
  /** 直前の速さから次の位置を見積もるか */
  readonly guess: boolean;
}
/** 画素の間隔 [µm]。等倍で写すので、面の上の長さと同じ */
export const PITCH = 60;
export const SPECS = {
  /** ADNS-2610 の値 */
  slow: { n: 18, fps: 1500, reach: 3, guess: false },
  /** PAW3335 の値 */
  fast: { n: 30, fps: 12000, reach: 1, guess: true },
} as const satisfies Record<string, Spec>;
export type SpecKey = keyof typeof SPECS;
/** 速さ v [m/s] で動くときに 1 秒に撮る枚数。1 枚の間の動きがおよそ 2 画素に収まるように増やす */
export const fpsAt = (s: Spec, v: number): number =>
  s.guess ? Math.min(s.fps, Math.max(1500, (v * 1e6) / 110)) : s.fps;

export class Shot {
  readonly px: Float32Array;
  constructor(readonly n: number) {
    this.px = new Float32Array(n * n);
  }
}

let noiseState = 1;
/** ノイズの乱数を決まった並びに戻す（テスト用） */
export const seedNoise = (s = 1): void => {
  noiseState = s;
};
/** 受光と読み出しのノイズ。標準偏差はおよそ 1 */
function grain(): number {
  let s = 0;
  for (let i = 0; i < 3; i++) {
    noiseState = (Math.imul(noiseState, 1103515245) + 12345) & 0x7fffffff;
    s += noiseState / 0x7fffffff - 0.5;
  }
  return s * 2;
}
/** ノイズの大きさ。受ける光が 0〜1 のときの値 */
const NOISE = 0.0028;
interface Faint {
  /** 一様な光 */
  readonly base: number;
  /** ほこり */
  readonly dust: number;
  /** 拭き跡 */
  readonly wipe: number;
  /** マウスの中からの映り込み */
  readonly own: number;
}
/** ガラス板と鏡で、センサへ戻るわずかな光の内訳 */
const FAINT: Partial<Record<Mat, Faint>> = {
  glass: { base: 0.05, dust: 0.06, wipe: 0.007, own: 0.003 },
  mirror: { base: 0.07, dust: 0.1, wipe: 0.007, own: 0.008 },
};
/** 表面の陰影がはっきり写らない面か */
export const isFaint = (m: Mat): boolean => m in FAINT;
/** マウスと一緒に動く映り込み。u・v は画像の中の位置（−1〜1） */
const own = (u: number, v: number): number =>
  Math.exp(-((u + 0.35) ** 2 + (v - 0.2) ** 2) * 5) -
  0.7 * Math.exp(-((u - 0.5) ** 2 + (v + 0.4) ** 2) * 9) +
  0.25 * Math.sin(5 * u + 2 * v);
/** 映り込みの表。1 辺の画素の数ごとに 1 度だけ計算する */
const owns = new Map<number, Float64Array>();
function ownOf(n: number): Float64Array {
  const h = (n - 1) / 2,
    t =
      owns.get(n) ??
      Float64Array.from({ length: n * n }, (_, i) => own(((i % n) - h) / h, (Math.floor(i / n) - h) / h));
  owns.set(n, t);
  return t;
}

/** 中心 (x, y) [µm] の面を撮る。lift は面からの高さ [mm] で、離れるほど受ける光が減る */
export function shoot(out: Shot, s: Surface, x: number, y: number, lift = 0): Shot {
  const { n, px } = out,
    h = (n - 1) / 2,
    o = h * PITCH,
    k = lift < 0.05 ? 1 : Math.max(0, 1 - lift / 1.5) ** 2,
    f = FAINT[s.mat],
    glint = ownOf(n),
    /* 拭き跡は画像の中ではまっすぐとみなす */
    wx = x - SWIPE.x,
    wy = y - SWIPE.y,
    d = Math.hypot(wx, wy),
    gx = (wx / d) * PITCH,
    gy = (wy / d) * PITCH;
  let i = 0;
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      let v = look(s, x - o + c * PITCH, y - o + r * PITCH);
      if (f) v = f.base + f.dust * v + f.wipe * swipe(d + (c - h) * gx + (r - h) * gy) + f.own * glint[i];
      px[i++] = 0.03 * (1 - k) + k * v + NOISE * grain();
    }
  return out;
}

/** 画像を画面に出すときの明るさの倍率。暗い画像ほど上げる（センサの自動露光に当たる） */
export function gain({ px }: Shot): number {
  let s = 0;
  for (const v of px) s += v;
  return Math.min(6, Math.max(1, 0.36 / Math.max(0.01, s / px.length)));
}

/** b を (dx, dy) 画素ずらして a に重ねたときの、1 画素あたりの差の 2 乗 */
export function gap(a: Shot, b: Shot, dx: number, dy: number): number {
  const { n } = a,
    x0 = Math.max(0, dx),
    x1 = Math.min(n, n + dx),
    y0 = Math.max(0, dy),
    y1 = Math.min(n, n + dy),
    area = (x1 - x0) * (y1 - y0);
  if (x1 <= x0 || y1 <= y0) return 1;
  let s = 0;
  for (let y = y0; y < y1; y++) {
    let p = y * n + x0,
      q = (y - dy) * n + x0 - dx;
    for (let x = x0; x < x1; x++) {
      const d = a.px[p++] - b.px[q++];
      s += d * d;
    }
  }
  return s / area;
}

/** 画像の中の明るさのばらつき（標準偏差）。小さいと、ずれを比べる手がかりがない */
export function detail({ px }: Shot): number {
  let s = 0,
    q = 0;
  for (const v of px) {
    s += v;
    q += v * v;
  }
  s /= px.length;
  return Math.sqrt(Math.max(0, q / px.length - s * s));
}
/** ばらつきがこれより小さければ検出しない */
const ENOUGH = 0.0045;
/** ばらつきがこれより小さいと、模様がノイズや映り込みに負けやすい */
const FAIR = 0.022;

/** 隣り合う 3 か所の差から求める、1 画素未満のずれ（−0.5〜0.5） */
export function subPixel(l: number, c: number, r: number): number {
  const d = l + r - 2 * c;
  return d > 1e-9 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0;
}

/** ok: 読み取れた。weak: 陰影が弱い。plain: 陰影が写らない。fast: 速すぎて重ならない。lift: 面から離れた */
export type State = 'ok' | 'weak' | 'plain' | 'fast' | 'lift';

/** 撮影した画像だけから、動いた量を足していく */
export class Tracker {
  /** 求めた位置 [µm] */
  x = 0;
  y = 0;
  state: State = 'ok';
  /** 最後に撮った画像 */
  now: Shot;
  /** 最後に重ならなかった 2 枚（前の画像・今の画像）と、その回数 */
  readonly missed: readonly [Shot, Shot];
  misses = 0;
  /** 比べる元の画像 */
  private ref: Shot;
  private spare: Shot;
  private fresh = true;
  /** 元の画像からのずれと、1 枚の間のずれ [画素] */
  private px = 0;
  private py = 0;
  private vx = 0;
  private vy = 0;
  /** 見失った後に広く探す、残りの枚数 */
  private lost = 0;

  constructor(readonly spec: Spec) {
    const { n } = spec;
    this.now = new Shot(n);
    this.ref = new Shot(n);
    this.spare = new Shot(n);
    this.missed = [new Shot(n), new Shot(n)];
  }

  /** 1 枚撮って、元の画像と比べる */
  step(s: Surface, x: number, y: number, lift: number): void {
    const { spec, now } = this;
    shoot(now, s, x, y, lift);
    const d = detail(now);
    if (d < ENOUGH) {
      this.state = lift > 0.3 ? 'lift' : 'plain';
      this.fresh = true;
      this.vx = this.vy = 0;
      return;
    }
    this.state = d < FAIR ? 'weak' : 'ok';
    if (this.fresh) {
      this.keep();
      this.fresh = false;
      return;
    }
    const R = this.lost > 0 ? Math.max(3, spec.reach) : spec.reach,
      gx = spec.guess ? Math.round(this.px + this.vx) : 0,
      gy = spec.guess ? Math.round(this.py + this.vy) : 0;
    let best = Number.POSITIVE_INFINITY,
      bx = 0,
      by = 0;
    for (let j = gy - R; j <= gy + R; j++)
      for (let i = gx - R; i <= gx + R; i++) {
        const g = gap(this.ref, now, i, j);
        if (g < best) {
          best = g;
          bx = i;
          by = j;
        }
      }
    if (best > 0.55 * d * d || Math.max(Math.abs(bx), Math.abs(by)) > spec.n / 2) {
      this.miss(d);
      return;
    }
    if (this.lost > 0) this.lost--;
    const g = (i: number, j: number): number => gap(this.ref, now, i, j),
      fx = bx + subPixel(g(bx - 1, by), best, g(bx + 1, by)),
      fy = by + subPixel(g(bx, by - 1), best, g(bx, by + 1));
    this.vx = fx - this.px;
    this.vy = fy - this.py;
    this.x += this.vx * PITCH;
    this.y += this.vy * PITCH;
    this.px = fx;
    this.py = fy;
    /* 重なりが減る前に、元の画像を撮り直す */
    const far = spec.guess
      ? Math.max(Math.abs(fx), Math.abs(fy)) > 3
      : Math.max(Math.abs(fx) + Math.abs(this.vx), Math.abs(fy) + Math.abs(this.vy)) > 2.6;
    if (far) this.keep();
  }

  /** どこに重ねても合わない。この間の動きは失われる */
  private miss(d: number): void {
    this.lost = 12;
    if (d >= FAIR) {
      this.state = 'fast';
      this.missed[0].px.set(this.ref.px);
      this.missed[1].px.set(this.now.px);
      this.misses++;
    }
    this.keep();
    this.vx = this.vy = 0;
  }

  /** いまの画像を、比べる元の画像にする */
  private keep(): void {
    const t = this.ref;
    this.ref = this.now;
    this.now = this.spare;
    this.spare = t;
    this.now.px.set(this.ref.px);
    this.px = this.py = 0;
  }
}
