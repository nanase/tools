/**
 * 図の中の名前の置き場所。弾の道・ほかの名前・点・操作部のどれとも重ならない所を選ぶ。
 * 弾が動いている間も同じ側に置き続け、重なったときだけ、消して別の側に出し直す（滑らせない）
 */

/** 四角の左・上・右・下 */
export type Box = [number, number, number, number];

export interface LabelOptions {
  /** 左・上に置くことを優先する */
  side?: 'left' | 'up';
  /** 点から名前までの空き [px] */
  gap?: number;
  alpha?: number;
}
interface Request extends LabelOptions {
  key: string;
  text: string;
  x: number;
  y: number;
  color: string;
}
interface Spot {
  dir: number;
  step: number;
}
interface State extends Spot {
  /** 出し直してからの濃さ */
  shown: number;
  /** 避けたい線（天体の軌道など）に重なっている時間 [秒] */
  over: number;
}
export interface Placed {
  text: string;
  color: string;
  alpha: number;
  box: Box;
  /** 点から離れて置いたときの、引き出し線の両端 */
  lead?: [number, number, number, number];
}

export const FONT = 12.5;
const H = FONT * 1.5;
const DIRS = 12;
const STEPS = [0, 10, 24, 42, 64];
/** 線との空き [px]。新しく置くときは、すぐ重ならないように広めに取る */
const KEEP = 3;
const ROOM = 8;
/** 画面の端との空き [px] */
const EDGE = 6;

const hits = (a: Box, b: Box): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** 線分が四角を通るか */
export function crosses(b: Box, x0: number, y0: number, x1: number, y1: number): boolean {
  if (Math.max(x0, x1) < b[0] || Math.min(x0, x1) > b[2] || Math.max(y0, y1) < b[1] || Math.min(y0, y1) > b[3])
    return false;
  let lo = 0,
    hi = 1;
  for (const [p, d, a, c] of [
    [x0, x1 - x0, b[0], b[2]],
    [y0, y1 - y0, b[1], b[3]],
  ]) {
    if (d === 0) {
      if (p < a || p > c) return false;
      continue;
    }
    const u = (a - p) / d,
      v = (c - p) / d;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
  }
  return lo <= hi;
}

export class Labels {
  /** 必ず避ける線（弾の道）と、できれば避ける線。線分ごとに x0・y0・x1・y1 */
  readonly path: number[] = [];
  readonly faint: number[] = [];
  /** 必ず避ける四角（点・つまみ・操作部） */
  readonly boxes: Box[] = [];
  private asked: Request[] = [];
  private readonly states = new Map<string, State>();

  /** @param width 文字の幅を測る */
  constructor(private readonly width: (s: string) => number) {}

  begin(): void {
    this.path.length = 0;
    this.faint.length = 0;
    this.boxes.length = 0;
    this.asked = [];
  }
  /** 点を、名前が避けるものに加える */
  point(x: number, y: number, r: number): void {
    this.boxes.push([x - r, y - r, x + r, y + r]);
  }
  /** 点 (x, y) の名前を頼む。先に頼んだものから場所を選ぶ。key が同じ名前は、前と同じ側に置く */
  add(key: string, text: string, x: number, y: number, color: string, o: LabelOptions = {}): void {
    if ((o.alpha ?? 1) >= 0.05) this.asked.push({ key, text, x, y, color, ...o });
  }

  /** 頼まれた名前を w × h の図の中に置く。dt は前のコマからの秒数 */
  place(w: number, h: number, dt: number): Placed[] {
    const out: Placed[] = [],
      used = new Set<string>();
    for (const q of this.asked) {
      used.add(q.key);
      const s = this.settle(q, w, h, dt);
      if (!s) {
        this.states.delete(q.key);
        continue;
      }
      this.states.set(q.key, s);
      const box = this.boxAt(q, s);
      this.boxes.push(box);
      const p: Placed = { text: q.text, color: q.color, alpha: (q.alpha ?? 1) * s.shown, box };
      if (s.step > 1) {
        const x = Math.max(box[0], Math.min(box[2], q.x)),
          y = Math.max(box[1], Math.min(box[3], q.y)),
          d = Math.hypot(x - q.x, y - q.y);
        p.lead = [q.x + ((x - q.x) * 7) / d, q.y + ((y - q.y) * 7) / d, x, y];
      }
      out.push(p);
    }
    for (const k of this.states.keys()) if (!used.has(k)) this.states.delete(k);
    return out;
  }

  private settle(q: Request, w: number, h: number, dt: number): State | null {
    const old = this.states.get(q.key);
    if (old && this.free(this.boxAt(q, old), w, h, KEEP)) {
      const over = this.touches(this.boxAt(q, old)) ? old.over + dt : 0;
      if (over < 0.5) return { ...old, over, shown: Math.min(1, old.shown + dt / 0.15) };
    }
    let best: Spot | null = null,
      least = Infinity;
    for (let step = 0; step < STEPS.length; step++)
      for (let dir = 0; dir < DIRS; dir++) {
        const cost = step * 1.6 + this.turn(dir, q.side),
          b = this.boxAt(q, { dir, step });
        if (cost >= least || !this.free(b, w, h, ROOM)) continue;
        const total = cost + (this.touches(b) ? 4 : 0);
        if (total < least) {
          least = total;
          best = { dir, step };
        }
      }
    if (!best) return null;
    if (old && old.dir === best.dir && old.step === best.step) return { ...old, over: 0 };
    return { ...best, shown: 0, over: 0 };
  }

  /** 優先する側からの離れ方。右・左・上下・斜めの順に選ぶ */
  private turn(dir: number, side?: 'left' | 'up'): number {
    const want = side === 'left' ? DIRS / 2 : side === 'up' ? (DIRS * 3) / 4 : 0,
      d = Math.abs(((dir - want + DIRS * 1.5) % DIRS) - DIRS / 2);
    return d === 0 ? 0 : d === DIRS / 2 ? 0.8 : 1 + Math.abs(d - DIRS / 4) * 0.3;
  }

  private boxAt(q: Request, s: Spot): Box {
    const a = (s.dir * 2 * Math.PI) / DIRS,
      c = Math.cos(a),
      n = Math.sin(a),
      w = this.width(q.text),
      d = (q.gap ?? 8) + STEPS[s.step],
      full = (v: number): number => Math.max(-1, Math.min(1, v * 2)),
      x = q.x + c * d + (full(c) * w) / 2,
      y = q.y + n * d + (full(n) * H) / 2;
    return [x - w / 2, y - H / 2, x + w / 2, y + H / 2];
  }

  /** 四角の内側に、避けるものがないか */
  private free(b: Box, w: number, h: number, room: number): boolean {
    if (b[0] < EDGE || b[1] < EDGE || b[2] > w - EDGE || b[3] > h - EDGE) return false;
    if (this.boxes.some((o) => hits(b, o))) return false;
    return !this.meets(this.path, [b[0] - room, b[1] - room, b[2] + room, b[3] + room]);
  }
  private touches(b: Box): boolean {
    return this.meets(this.faint, b);
  }
  private meets(lines: readonly number[], b: Box): boolean {
    for (let i = 0; i < lines.length; i += 4)
      if (crosses(b, lines[i], lines[i + 1], lines[i + 2], lines[i + 3])) return true;
    return false;
  }
}
