/** スティックとバスドラムのビータの動き。叩いた時刻と場所から決める */
import { cross, type M4, norm, type P3 } from '@lib/gfx/solid';
import { type PieceId, pieceOf } from './pieces';

interface Stroke {
  /** 当たる時刻 [s] */
  t: number;
  pos: P3;
  /** 面の向き */
  n: P3;
}
/** 当たる前の振り下ろしと、当たった後に跳ね返る高さ・速さ、休む位置へ戻り始める時間 [s・mm] */
const SWING = 0.28,
  LIFT = 130,
  BOUNCE = 0.07,
  HOLD = 1.2,
  RETURN = 0.5;
const mix = (a: P3, b: P3, u: number): P3 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];

/** 先が pos から面の向き n へ up だけ離れたスティックの行列。k は 0 が左、1 が右 */
export function stickAt(k: number, pos: P3, n: P3, up: number): M4 {
  const y = norm([k ? 0.42 : -0.42, 0.3 + up * 0.0022, 0.95]),
    x = norm(cross(y, [0, 1, 0])),
    z = cross(x, y),
    d = up + 5;
  return new Float32Array([
    ...[...x, 0],
    ...[...y, 0],
    ...[...z, 0],
    ...[pos[0] + n[0] * d, pos[1] + n[1] * d, pos[2] + n[2] * d, 1],
  ]);
}

/** 時刻の順になる所に入れる。ビートで先の打を予約している間に、手で叩くことがある */
export function insert<T>(list: T[], x: T, at: (q: T) => number): void {
  const i = list.findIndex((q) => at(q) > at(x));
  list.splice(i < 0 ? list.length : i, 0, x);
}

/** 左右のスティック */
export class Hands {
  private readonly lists: [Stroke[], Stroke[]] = [[], []];
  private last = 1;
  /** 叩く。hand が無ければ、楽器の位置に合わせるか、交互に叩く */
  strike(id: PieceId, s: Stroke, hand?: number): void {
    this.last = hand ?? (id === 'hat' || id === 'ride' ? 1 : id === 'crash' || id === 'snare' ? 0 : 1 - this.last);
    const L = this.lists[this.last ? 1 : 0];
    insert(L, s, (q) => q.t);
    if (L.length > 12) L.shift();
  }
  /** 時刻 t より先の打を取り消す */
  cut(t: number): void {
    for (const L of this.lists) L.splice(0, L.length, ...L.filter((q) => q.t <= t));
  }
  clear(): void {
    for (const L of this.lists) L.length = 0;
  }
  /** 時刻 t の、左右のスティックの行列。still なら休む位置に置く */
  at(t: number, still: boolean): { mats: M4[]; busy: boolean } {
    let busy = false;
    const mats = this.lists.map((L, k) => {
      const rest: P3 = [k ? 330 : -330, 760, 440],
        past = L.filter((q) => q.t <= t).at(-1),
        next = L.find((q) => q.t > t);
      if (still || (!past && !next)) return stickAt(k, rest, [0, 1, 0], 0);
      const span = next ? (past ? Math.min(SWING, (next.t - past.t) * 0.75) : SWING) : 0;
      if (next) busy = true;
      if (next && next.t - t < span) {
        const u = 1 - (next.t - t) / span,
          pos = mix(past?.pos ?? rest, next.pos, u * u * (3 - 2 * u));
        return stickAt(k, pos, next.n, Math.min(LIFT, 500 * span) * (1 - u * u));
      }
      if (!past) return stickAt(k, rest, [0, 1, 0], 0);
      const age = t - past.t,
        back = Math.max(0, Math.min(1, (age - HOLD) / RETURN));
      if (back < 1) busy = true;
      return stickAt(k, mix(past.pos, rest, back), past.n, LIFT * (1 - Math.exp(-age / BOUNCE)));
    });
    return { mats, busy };
  }
}

/** ビータの当たり具合 k（0 で離れた位置、1 で膜に触れた位置）での、頭と柄の行列 */
export function beaterAt(k: number): { head: M4; shaft: M4 } {
  const x = pieceOf('kick').c[0],
    turn = 0.75 * (1 - k),
    py = 205,
    pz = 63,
    y = py + Math.cos(turn) * 165 * 0.75,
    z = pz + Math.sin(turn) * 165 - 40 * k,
    along = norm([0, y - py, z - pz]),
    side = norm(cross([1, 0, 0], along));
  return {
    head: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
    shaft: new Float32Array([1, 0, 0, 0, ...along, 0, ...side, 0, x, py, pz, 1]),
  };
}
