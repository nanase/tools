/** 図の中の要素を、目標の位置へ時間をかけて動かす。木や配列の図を描くデータ構造のページで共有する */
import { pixelRatio } from '../gfx/canvas';
import { clearedFigure } from './fig-canvas';

/** 要素 1 つの動き。fx・fy が出発点、tx・ty が目標、t0 が動き出した時刻 */
export interface Tween {
  x: number;
  y: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  t0: number;
  /** 最後に描いた回の番号。sweep が、描かれなかったものを消すのに使う */
  seen: number;
  /** 道すじのふくらみ [px] */
  arc: number;
}
/** 図の 1 行が持つ、キーごとの今の位置 */
export type TweenMap = Map<string, Tween>;

/** move へ渡す、キーごとの違い */
export interface MoveOpt {
  /** 初めて出るものを、これらのキーのどれかの位置から動き出させる。先に見つかった方を使う */
  from?: readonly string[];
  /** 道すじのふくらみ [px]。目標が変わった動きにだけ適用する */
  arc?: number;
}

/** begin へ渡す、1 回の描画の値。now・rate・snap は、ページの draw の引数と同じ */
export interface BeginOpt {
  /** 描く時刻 [ms] */
  now: number;
  /** 再生の速さ */
  rate: number;
  /** 動かさず、目標へ置く。fit のあとの move から反映する */
  snap: boolean;
  /** 動く長さの上限 [ms] */
  max?: number;
  /** 次の手順までに動き終える長さ [ms]。再生の速さで割って動く長さにする */
  span?: number;
}

/** 動きの進み方。u は経過の割合（0〜1）で、前半は 3 次で加速し、後半は対称に減速する */
export const ease = (u: number): number => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);

/**
 * 1 つの図の動きの状態。ページごとに 1 つ作り、その図の全部の行（比較のパネルを含む）が共有する。
 * 描く回の先頭で begin し、行ごとに fit・move・sweep を呼び、最後に moving を読む
 */
export class Tweener {
  private now = 0;
  private moveMs = 400;
  private snapNow = false;
  private baseSnap = false;
  private tickNo = 0;
  /** 今の回で、まだ動いているものがあるか */
  moving = false;

  /** 描く回の先頭で呼ぶ。動く長さを決め、moving を戻し、回の番号を進める */
  begin(o: BeginOpt): void {
    this.now = o.now;
    this.moveMs = Math.max(50, Math.min(o.max ?? 650, (o.span ?? 760) / o.rate));
    this.baseSnap = o.snap;
    this.moving = false;
    this.tickNo++;
  }

  /** キャンバスの大きさを合わせて消す。大きさが変わったら、このキャンバスの動きを飛ばす */
  fit(cv: HTMLCanvasElement, W: number, H: number): CanvasRenderingContext2D | null {
    this.snapNow = this.baseSnap;
    return clearedFigure(cv, W, H, pixelRatio(Infinity), () => {
      this.snapNow = true;
    });
  }

  /** 目標へ時間をかけて動かし、今の位置を返す。初めて出るものは目標に置くか、from の位置から動き出す */
  move(pos: TweenMap, key: string, tx: number, ty: number, opt: MoveOpt = {}): Tween {
    let p = pos.get(key);
    if (!p || this.snapNow) {
      const o = this.snapNow ? undefined : opt.from?.map((k) => pos.get(k)).find(Boolean);
      p = o
        ? { x: o.x, y: o.y, fx: o.x, fy: o.y, tx, ty, t0: this.now, seen: this.tickNo, arc: 0 }
        : { x: tx, y: ty, fx: tx, fy: ty, tx, ty, t0: -1e9, seen: this.tickNo, arc: 0 };
      pos.set(key, p);
    }
    if (p.tx !== tx || p.ty !== ty) {
      p.fx = p.x;
      p.fy = p.y;
      p.tx = tx;
      p.ty = ty;
      p.t0 = this.now;
      p.arc = opt.arc ?? 0;
    }
    const u = Math.min(1, (this.now - p.t0) / this.moveMs);
    if (u < 1) {
      const e = ease(u),
        dx = p.tx - p.fx,
        dy = p.ty - p.fy;
      if (p.arc) {
        const len = Math.hypot(dx, dy) || 1,
          bow = Math.sin(Math.PI * u) * p.arc;
        p.x = p.fx + dx * e + (-dy / len) * bow;
        p.y = p.fy + dy * e + (dx / len) * bow;
      } else {
        p.x = p.fx + dx * e;
        p.y = p.fy + dy * e;
      }
      this.moving = true;
    } else {
      p.x = p.tx;
      p.y = p.ty;
    }
    p.seen = this.tickNo;
    return p;
  }

  /** この回で move されなかったキーを消す。1 つの pos を接頭辞で分けて使うページなどは、これを使わず自分で消す */
  sweep(pos: TweenMap): void {
    for (const [k, p] of pos) if (p.seen !== this.tickNo) pos.delete(k);
  }
}
