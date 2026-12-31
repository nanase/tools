/** 「動きの検出」の計算。前の画像と今の画像を縦横に 1 画素ずつずらして比べ、一番よく合う位置を探す */
import { gap, isFaint, PITCH, Shot, shoot } from './sensor';
import type { Surface } from './surface';

/** 画像の 1 辺の画素の数 */
export const N = 18;
/** 比べる範囲 [画素]。縦横に −R〜R */
export const R = 4;
/** 1 列に比べる位置の数 */
export const K = 2 * R + 1;
/** 「全位置を比較」で 1 秒に比べる位置の数 */
const SCAN = 34;
/** 引き継ぐ動きがないときに、順に使う動き [画素] */
const MOVES = [
  [3, -2],
  [-2, 3],
  [4, 1],
  [-3, -3],
  [1, 4],
  [-4, 2],
  [2, -4],
  [-1, -3],
] as const;
export type Move = readonly [number, number];

export const indexOf = (x: number, y: number): number => (y + R) * K + x + R;

export class Match {
  /** 前の画像と今の画像 */
  readonly prev = new Shot(N);
  readonly now = new Shot(N);
  /** 位置ごとの差と、その最大値 */
  readonly gaps = new Float32Array(K * K);
  worst = 1;
  /** 比べ終わった位置 */
  readonly seen: boolean[] = Array.from({ length: K * K }, () => false);
  /** 実際の動きと、一番よく合う位置 [画素]。陰影が弱いと食い違うことがある */
  real: Move = [0, 0];
  best: Move = [0, 0];
  /** 今の画像を置いた位置 [画素] */
  at: Move = [0, 0];
  found = false;
  /** 直前のマウス操作の向きを引き継いだか */
  handed = false;
  private scanned = -1;
  private turn = 0;
  private x = 40000;
  private y = 21000;

  /** 作ったら hand で画像を撮る */
  constructor(private surface: Surface) {}
  get scanning(): boolean {
    return this.scanned >= 0;
  }
  /** 撮る位置 [µm] と直前に動かした向きを引き継ぐ。動かしていなければ決まった動きを使う */
  hand(s: Surface, x: number, y: number, dir: Move): void {
    this.surface = s;
    this.x = x;
    this.y = y;
    const l = Math.hypot(...dir);
    if (l < 0.05) {
      this.next();
      return;
    }
    this.take([Math.round((3.6 * dir[0]) / l), Math.round((3.6 * dir[1]) / l)], true);
  }
  /** 面を替え、決まった動きの初めから使う */
  lay(s: Surface): void {
    this.surface = s;
    this.turn = 0;
    this.next();
  }
  /** 別の位置で、次の決まった動きを撮る */
  next(): void {
    this.x += 9300;
    this.y += 5100;
    this.take(MOVES[this.turn++ % MOVES.length], false);
  }
  private take(real: Move, handed: boolean): void {
    this.real = real;
    this.handed = handed;
    shoot(this.prev, this.surface, this.x, this.y);
    shoot(this.now, this.surface, this.x + real[0] * PITCH, this.y + real[1] * PITCH);
    let low = Number.POSITIVE_INFINITY;
    this.worst = 0;
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const v = gap(this.prev, this.now, x, y);
        this.gaps[indexOf(x, y)] = v;
        this.worst = Math.max(this.worst, v);
        if (v < low) {
          low = v;
          this.best = [x, y];
        }
      }
    this.seen.fill(false);
    this.found = false;
    this.scanned = -1;
    this.put(real[0] > 0 ? -R : R, real[1] > 0 ? -R : R);
  }
  /**
   * 今の画像を (x, y) に置いて比べる。答えが出たら true を返す。
   * 陰影が弱い面では、すべての位置を比べ終わるまで答えを出さない
   */
  put(x: number, y: number): boolean {
    this.at = [x, y];
    this.seen[indexOf(x, y)] = true;
    if (this.found) return false;
    this.found = isFaint(this.surface.mat) ? this.seen.every(Boolean) : x === this.best[0] && y === this.best[1];
    return this.found;
  }
  scan(): void {
    this.scanned = 0;
  }
  stop(): void {
    this.scanned = -1;
  }
  /** すべての位置を一度に比べる（動きを減らす設定） */
  finish(): boolean {
    this.scanned = -1;
    this.seen.fill(true);
    return this.put(...this.best);
  }
  /** 比較を dt 秒進める。答えが出たら true を返す */
  step(dt: number): boolean {
    if (!this.scanning) return false;
    const from = Math.floor(this.scanned);
    this.scanned = Math.min(K * K, this.scanned + dt * SCAN);
    for (let i = from; i < Math.floor(this.scanned); i++) {
      this.at = [(i % K) - R, Math.floor(i / K) - R];
      this.seen[i] = true;
    }
    return this.scanned >= K * K ? this.finish() : false;
  }
}
