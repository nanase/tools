/** 惑星の映像に重ねる衛星の名前の置き場所。映像の端で切れないように内側へずらし、名前どうしが重ならないように分ける */
import { clampLoWins } from '../../num/clamp';

/** 映像の端から空ける幅 [px] */
const EDGE = 8;
/** planet.css の .pn-sl の、名前と注記の文字の大きさ [px] */
const NAME = 11;
const NOTE = 10;

/** 行の高さ（文字の大きさの倍率） */
const LINE = 1.2;
/** planet.css の .pn-edge の、文字の大きさと 2 行の高さ [px] */
const SIDE = 11.5;
const SIDE_H = 33.4;
/** 図の端の名前どうしの上下の間 [px] */
const SIDE_GAP = 0.6;
/** 図の端の名前から映像の端までの幅 [px] */
const SIDE_X = 10;

/** 全角を 1、半角（矢印と ′ ″ も）を 0.62 と数えた文字数 */
const units = (s: string): number => [...s].reduce((n, c) => n + (c > '\u2fff' ? 1 : 0.62), 0);

/** 名前と、その下の注記の幅の見積もり [px] */
export const labelWidth = (name: string, note = ''): number => Math.max(units(name) * NAME, units(note) * NOTE);

/** 名前と、その下の注記の高さ [px] */
export const labelHeight = (note: boolean): number => (note ? NAME + NOTE : NAME) * LINE;

/** 名前の中心の横の位置 [px]。w は名前の幅、W は映像の幅 */
export const labelX = (px: number, w: number, W: number): number => clampLoWins(px, w / 2 + EDGE, W - w / 2 - EDGE);

/** 名前を丸の上に出すか。up は出したい側。上か下の端で切れるなら反対側に出す。r は丸の半径 [px]、H は映像の高さ */
export function labelUp(up: boolean, py: number, r: number, note: boolean, H: number): boolean {
  const h = labelHeight(note) + 4;
  if (up) return py - r - h >= EDGE;
  return py + r + h > H - EDGE && py - r - h >= EDGE;
}

/** 名前どうしの間に空ける幅 [px] */
const GAP = 2;
/** いまの置き方から別の置き方へ移るときに、さらに空いているべき幅 [px]。境目で行き来させないため */
const SLACK = 8;
/** 再生中は、よりよい置き方がこの時間 [ms] 続けて空いてから移る。早送りで一瞬だけ動いて戻るのを防ぐため */
const HOLD = 400;
/** 図の端の名前を、いまと反対の向きへずらし直すのに要る、近さの差 [px] */
const TURN = 16;
/** 名前を元の位置から縦にずらしてよい長さ [px] の既定。注記つきの名前 1 つ分と少し */
const SHIFT = 32;

/** 名前の占める長方形。x は中心、y は上端 [px] */
export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelSpot {
  /** 前のフレームの置き方を引き継ぐための名前 */
  key: string;
  /** 名前の中心の横の位置と、名前の幅・高さ [px] */
  x: number;
  w: number;
  h: number;
  /** 丸の上に出すときの名前の下端 [px] */
  above: number;
  /** 丸の下に出すときの名前の上端 [px] */
  below: number;
  /** 上に出したいか */
  up: boolean;
  /** 縦にずらしてよい長さ [px] */
  shift?: number;
  /** 重なるときは動かさず、名前を出さない */
  fixed?: boolean;
}

/** 図の端の名前 1 つ */
export interface SideSpot {
  key: string;
  /** 名前の幅と、置きたい上端 [px] */
  w: number;
  base: number;
  /** 入りきらないときに残す順。小さいほど残す */
  rank: number;
}

/** 名前の置き方。up は丸の上か、moved は縦にずらしたか */
type Way = { up: boolean; moved: boolean };

/** 前のフレームの置き方。way の null は出さなかった名前、since はよりよい置き方が空き始めた時刻 [ms] */
type Kept = { way: Way | null; since?: number };

/**
 * 1 つの図の名前の置き場所を、置く順に決める。先に置いた名前は後の名前に動かされない。
 * 出したい側・反対側・縦にずらした所の順に探し、どこも重なるなら出さない。動かす先では、衛星の丸も避ける。
 * 再生中は前のフレームの置き方を覚えておき、別の置き方へは余裕をもって空いているときだけ移る。
 * 止まっているときは、前の置き方に依らず、いまの配置だけで決める
 */
export class LabelBoard {
  private boxes: LabelBox[] = [];
  /** 衛星の丸 */
  private dots: LabelBox[] = [];
  private H = 0;
  /** 再生中の時刻 [ms] */
  private now = 0;
  private last = new Map<string, Kept>();
  private kept = new Map<string, Kept>();
  /** 図の端の名前をずらした向き。1 が下、-1 が上 */
  private turns = new Map<string, number>();
  /** 片側の名前を上から詰めている状態と、詰めなくても入るようになった時刻 [ms] */
  private packs = new Map<boolean, number | null>();

  /** edge は、出したい側でない所へ置く名前が図の上下の端から空ける幅 [px] */
  constructor(private readonly edge = EDGE) {}

  /** 1 フレームを始める。H は図の高さ [px]、now は再生中の時刻 [ms]（止まっているときは null） */
  begin(H: number, now: number | null = null): void {
    this.H = H;
    this.dots = [];
    this.now = now ?? 0;
    this.boxes = [];
    this.last = now === null ? new Map() : this.kept;
    this.kept = new Map();
    if (now === null) {
      this.turns.clear();
      this.packs.clear();
    }
  }

  /** 衛星の丸の所。元の位置から動かす名前は、ここを避ける。r は半径 [px] */
  dot(x: number, y: number, r: number): void {
    this.dots.push({ x, y: y - r, w: 2 * r, h: 2 * r });
  }

  /** 長方形が、置いた名前のどれとも重ならないか。gx・gy は間に空ける幅 [px] */
  free(b: LabelBox, gx = GAP, gy = GAP): boolean {
    return !this.boxes.some((o) => overlaps(b, o, gx, gy));
  }

  /** 名前の置き場所を決めて埋める。出さないなら null */
  put(s: LabelSpot): { up: boolean; y: number } | null {
    const last = this.last.get(s.key);
    const old = last?.way;
    const ways: Way[] = [{ up: s.up, moved: false }];
    if (!s.fixed) ways.push({ up: !s.up, moved: false }, { up: s.up, moved: true }, { up: !s.up, moved: true });
    const same = (w: Way) => !!old && old.up === w.up && old.moved === w.moved;
    const find = (slack: (w: Way) => number) => {
      for (const way of ways) {
        const top = this.top(s, way, slack(way));
        if (top !== null) return { way, top };
      }
      return null;
    };
    /* 初めての名前と、いまの置き方で置けなくなった名前は、余裕がなくても空いていれば置く */
    let hit = find((w) => (!last || same(w) ? 0 : SLACK)) ?? (old ? find(() => 0) : null);
    let since: number | undefined;
    if (last && hit && !same(hit.way)) {
      const top = old ? this.top(s, old, 0) : null;
      since = last.since ?? this.now;
      /* いまの置き方のままでいられるなら、しばらく待ってから移る */
      if ((!old || top !== null) && this.now - since < HOLD) hit = old && top !== null ? { way: old, top } : null;
      else since = undefined;
    }
    this.kept.set(s.key, { way: hit?.way ?? null, since });
    if (!hit) return null;
    this.boxes.push({ x: s.x, y: hit.top, w: s.w, h: s.h });
    return { up: hit.way.up, y: hit.way.up ? hit.top + s.h : hit.top };
  }

  /**
   * 図の片側の端の名前の上端を決めて埋める。それぞれ base に近い所へ上下にずらし、入りきらなければ上から詰め直す。
   * lo〜hi に詰めても入らない名前は、rank の大きいものから null にする
   */
  putSides(spots: readonly SideSpot[], left: boolean, W: number, lo: number, hi: number): (number | null)[] {
    const box = (s: SideSpot, y: number): LabelBox => {
      const x = left ? SIDE_X + s.w / 2 : W - SIDE_X - s.w / 2;
      return { x, y, w: s.w, h: SIDE_H };
    };
    const fixed = this.boxes;
    /** 順に置いていき、1 つでも置けなければ null */
    const lay = (list: readonly SideSpot[], seek: (s: SideSpot, ok: (y: number) => boolean) => number | null) => {
      this.boxes = [...fixed];
      const ys = new Map<SideSpot, number>();
      for (const s of list) {
        const y = seek(s, (v) => v >= lo && v <= hi && this.free(box(s, v), GAP, SIDE_GAP));
        if (y === null) return null;
        ys.set(s, y);
        this.boxes.push(box(s, y));
      }
      return ys;
    };
    let ys = lay(spots, (s, ok) => this.nearest(s, ok, lo, hi));
    if (ys) {
      /* 詰めた名前を散らすのも、しばらく待ってから */
      const since = this.packs.get(left);
      if (since === undefined || (since !== null && this.now - since >= HOLD)) this.packs.delete(left);
      else {
        this.packs.set(left, since ?? this.now);
        ys = null;
      }
    } else this.packs.set(left, null);
    const keep = [...spots].sort((a, b) => a.rank - b.rank);
    while (!ys) {
      const list = [...keep].sort((a, b) => a.base - b.base);
      ys = lay(list, (_, ok) => {
        for (let y = lo; y <= hi; y++) if (ok(y)) return y;
        return null;
      });
      keep.pop();
    }
    for (const s of spots) {
      const y = ys.get(s);
      this.turns.set(s.key, y === undefined ? 0 : Math.sign(y - s.base));
    }
    return spots.map((s) => ys.get(s) ?? null);
  }

  /** base にいちばん近い空き。前のフレームでずらした向きを優先する */
  private nearest(s: SideSpot, ok: (y: number) => boolean, lo: number, hi: number): number | null {
    const seek = (dir: number) => {
      for (let y = s.base; y >= lo && y <= hi; y += 2 * dir) if (ok(y)) return y;
      return null;
    };
    const turn = this.turns.get(s.key) ?? 0;
    const far = (y: number | null, dir: number) =>
      y === null ? Number.POSITIVE_INFINITY : Math.abs(y - s.base) - (turn === dir ? TURN : 0);
    const [up, down] = [seek(-1), seek(1)];
    return far(up, -1) <= far(down, 1) ? up : down;
  }

  /** この置き方での名前の上端。置けないなら null */
  private top(s: LabelSpot, way: Way, slack: number): number | null {
    const home = way.up ? s.above - s.h : s.below;
    if (!way.moved) {
      const ok = this.free({ x: s.x, y: home, w: s.w, h: s.h }, GAP + slack, GAP + slack);
      return ok && (way.up === s.up || this.fits(s, home)) ? home : null;
    }
    /* 重なる名前の向こう側へ、丸から離れる向きに順に送る。横は常に余裕を見て、元の位置との間で行き来させない */
    let y = home;
    for (;;) {
      const box = { x: s.x, y, w: s.w, h: s.h };
      const o = this.boxes.find((b) => overlaps(box, b, GAP + SLACK, GAP));
      if (!o) break;
      y = way.up ? o.y - GAP - s.h : o.y + o.h + GAP;
      if (Math.abs(y - home) > (s.shift ?? SHIFT)) return null;
    }
    return this.fits(s, y) || (y === home && way.up === s.up) ? y : null;
  }

  /** 上端が y へ動かした名前が、図に収まり、衛星の丸に乗らないか */
  private fits({ x, w, h }: LabelSpot, y: number): boolean {
    if (y < this.edge || y + h > this.H - this.edge) return false;
    return !this.dots.some((d) => overlaps({ x, y, w, h }, d, 0, 0));
  }
}

/** 間に gx・gy [px] を空けても 2 つの長方形が重なるか（計算の丸めの分は見逃す） */
const overlaps = (a: LabelBox, b: LabelBox, gx: number, gy: number): boolean =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gx - 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6 - gy;

/** 図の端の名前と、その下の離れの値の幅の見積もり [px] */
export const sideWidth = (name: string, sep: string): number => Math.max(units(`${name} →`), units(sep)) * SIDE;
