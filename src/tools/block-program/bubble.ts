/**
 * 箱の吹き出しの置き場所（DOM に触れない）。実行中に箱に入ると、全体の盤はそのままに、箱のブロックのそばへ中身の小さな盤を
 * 吹き出しで開く。置き場所は、盤の外へ出ない・開いている箱とゴールと箱を出たあとに進むマスを隠さない・ほかのブロックと吹き出しを
 * なるべく隠さない所から選ぶ。開いた先の箱の吹き出しまで見込んで選び、同じ入力なら毎回同じ場所になる
 */
import { type Board, COLS, type Doc, isBox, nextPos, num } from './model';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 吹き出しの内側の余白・枠線の太さ・見出しの高さ・マスの間・しっぽの長さ [px] */
export const BP = 6,
  BB = 1.5,
  BH = 24,
  BG = 4,
  TAIL = 10;

/** 吹き出しの大きさ。中身のうちブロックのある範囲だけを切り出す。bc はマスの大きさ */
export interface BubbleSize {
  c0: number;
  r0: number;
  cols: number;
  rows: number;
  bc: number;
  W: number;
  H: number;
}
export function bubbleSize(b: Board | undefined, bc: number): BubbleSize {
  const ps = Object.keys(b ?? {}).map(Number);
  if (!ps.length) ps.push(12);
  const cs = ps.map((p) => p % COLS),
    rs = ps.map((p) => Math.floor(p / COLS));
  const c0 = Math.min(...cs),
    c1 = Math.max(...cs),
    r0 = Math.min(...rs),
    r1 = Math.max(...rs);
  const cols = c1 - c0 + 1,
    rows = r1 - r0 + 1;
  return {
    c0,
    r0,
    cols,
    rows,
    bc,
    W: 2 * (BP + BB) + cols * bc + (cols - 1) * BG,
    H: 2 * BB + BH + BP + rows * bc + (rows - 1) * BG,
  };
}

/** 吹き出し R（大きさ S）の中のマス p の矩形 */
export function cellInBubble(R: Rect, S: BubbleSize, p: number): Rect {
  return {
    x: R.x + BB + BP + ((p % COLS) - S.c0) * (S.bc + BG),
    y: R.y + BB + BH + (Math.floor(p / COLS) - S.r0) * (S.bc + BG),
    w: S.bc,
    h: S.bc,
  };
}

const area = (r: Rect): number => r.w * r.h;
function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
export const grow = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });

export type Side = 'sb' | 'sa' | 'sr' | 'sl';
interface Cand {
  side: Side;
  x: number;
  y: number;
  bias: number;
}
/** 置き場所を選ぶ材料 */
export interface Ctx {
  /** 盤の範囲 */
  bd: { x0: number; y0: number; x1: number; y1: number };
  /** マスの大きさ */
  bc: number;
  /** 1 行の高さ（マスとマスの間を含む） */
  step: number;
  /** 隠さない所（開いている箱のブロック・ゴール） */
  keep: Rect[];
  /** なるべく隠さない所（ゴール・箱を出たあとに進むマス） */
  imp: Rect[];
  /** ほかのブロック */
  filled: Rect[];
  /** ほかの吹き出し */
  bubbles: Rect[];
  /** ほかの吹き出しの見出し */
  heads?: Rect[];
  /** 開いている箱の道筋 */
  chain: number[];
}

/** 候補: 箱のブロックの下・上・右・左。間に 1 マスあけた所も候補にし、しっぽを伸ばしてつなぐ */
function candidates(a: Rect, S: BubbleSize, ctx: Ctx): Cand[] {
  const bd = ctx.bd;
  const cl = (v: number, lo: number, hi: number): number => (hi < lo ? lo : Math.max(lo, Math.min(hi, v)));
  const out: Cand[] = [];
  const xs = [
    [a.x + a.w / 2 - S.W / 2, 0],
    [a.x - 12, 0.02],
    [a.x + a.w + 12 - S.W, 0.02],
  ];
  const ys = [
    [a.y + a.h / 2 - S.H / 2, 0],
    [a.y - BH - 6, 0.02],
    [a.y + a.h + 12 - S.H, 0.02],
  ];
  for (const [off, ob] of [
    [0, 0],
    [ctx.step, 0.12],
  ]) {
    for (const [x0, b] of xs) {
      const x = cl(x0, bd.x0, bd.x1 - S.W);
      out.push({ side: 'sb', x, y: a.y + a.h + TAIL + off, bias: b + ob });
      out.push({ side: 'sa', x, y: a.y - TAIL - S.H - off, bias: b + ob + 0.08 });
    }
    for (const [y0, b] of ys) {
      const y = cl(y0, bd.y0, bd.y1 - S.H);
      out.push({ side: 'sr', x: a.x + a.w + TAIL + off, y, bias: b + ob + 0.05 });
      out.push({ side: 'sl', x: a.x - TAIL - S.W - off, y, bias: b + ob + 0.08 });
    }
  }
  return out;
}

/** 点: 盤の外へ出る所、開いている箱のブロック、ゴールと箱を出たあとに進むマス、ほかのブロック、ほかの吹き出しを覆う面積 */
function scoreRect(R: Rect, ctx: Ctx): number {
  const inb = overlap(R, { x: ctx.bd.x0, y: ctx.bd.y0, w: ctx.bd.x1 - ctx.bd.x0, h: ctx.bd.y1 - ctx.bd.y0 });
  let s = (area(R) - inb) * 200;
  for (const p of ctx.keep) s += overlap(R, p) * 80;
  for (const p of ctx.imp) s += overlap(R, p) * 60;
  for (const p of ctx.heads ?? []) s += overlap(R, p) * 60;
  for (const c of ctx.filled) s += overlap(R, c) * 1.5;
  for (const b of ctx.bubbles) s += overlap(R, b) * 3;
  return s;
}

/** 吹き出しの中のゴールと、開く箱を出たあとに進むマス */
export function impIn(b: Board, R: Rect, S: BubbleSize, open: number): Rect[] {
  const nx = nextPos(b, open);
  return Object.keys(b)
    .filter((p) => b[Number(p)][0] === 'E' || Number(p) === nx)
    .map((p) => cellInBubble(R, S, Number(p)));
}

export interface Placed {
  c: Cand;
  S: BubbleSize;
  R: Rect;
  score: number;
}
/** 箱 k の吹き出しの置き場所。a は箱のブロック、look は先読みする深さ、shrink は収まらないときに縮めてよいか */
export function bestBubble(doc: Doc, a: Rect, k: number, ctx: Ctx, look: number, shrink: boolean): Placed {
  const S1 = bubbleSize(doc[k], ctx.bc);
  let best: Placed | null = null;
  /* 箱の中の箱の吹き出しだけ、収まらないときに縮める。縮めるほど点を足す */
  for (const z of shrink ? [1, 0.86, 0.74] : [1]) {
    const S = bubbleSize(doc[k], Math.round(ctx.bc * z));
    for (const c of candidates(a, S, ctx)) {
      const R = { x: c.x, y: c.y, w: S.W, h: S.H };
      let sc = scoreRect(R, ctx) + c.bias * area(R) + (1 - z) * S1.W * S1.H * 8;
      if (look > 0 && (!best || sc < best.score)) {
        const b = doc[k] ?? {};
        for (const p of Object.keys(b).map(Number)) {
          if (!isBox(b[p][0])) continue;
          const kk = num(b[p][0]);
          if (kk === k || ctx.chain.includes(kk) || !doc[kk]) continue;
          const ca = cellInBubble(R, S, p);
          const sub = bestBubble(
            doc,
            ca,
            kk,
            {
              ...ctx,
              keep: [...ctx.keep, ca],
              imp: [...ctx.imp, ...impIn(b, R, S, p)],
              heads: [...(ctx.heads ?? []), { x: R.x, y: R.y, w: R.w, h: BH }],
              bubbles: [...ctx.bubbles, R],
              chain: [...ctx.chain, k],
            },
            look - 1,
            true,
          );
          sc += sub.score * 0.8;
        }
      }
      if (!best || sc < best.score) best = { c, S, R, score: sc };
    }
  }
  if (!best) throw new Error('吹き出しの候補がない');
  return best;
}

/** しっぽ: 吹き出しの外枠からの座標で、先を箱のブロックの縁に置く */
export function tailSVG(side: Side, a: Rect, R: Rect, S: BubbleSize): { tip: [number, number]; svg: string } {
  const cx = a.x + a.w / 2 - R.x,
    cy = a.y + a.h / 2 - R.y;
  const bx = Math.max(14, Math.min(S.W - 14, cx)),
    by = Math.max(14, Math.min(S.H - 14, cy));
  let tip: [number, number], b1: number[], b2: number[], i1: number[], i2: number[];
  if (side === 'sb') {
    tip = [cx, a.y + a.h + 2 - R.y];
    b1 = [bx - 7, 0.75];
    b2 = [bx + 7, 0.75];
    i1 = [bx - 6, 2.5];
    i2 = [bx + 6, 2.5];
  } else if (side === 'sa') {
    tip = [cx, a.y - 2 - R.y];
    b1 = [bx - 7, S.H - 0.75];
    b2 = [bx + 7, S.H - 0.75];
    i1 = [bx - 6, S.H - 2.5];
    i2 = [bx + 6, S.H - 2.5];
  } else if (side === 'sr') {
    tip = [a.x + a.w + 2 - R.x, cy];
    b1 = [0.75, by - 7];
    b2 = [0.75, by + 7];
    i1 = [2.5, by - 6];
    i2 = [2.5, by + 6];
  } else {
    tip = [a.x - 2 - R.x, cy];
    b1 = [S.W - 0.75, by - 7];
    b2 = [S.W - 0.75, by + 7];
    i1 = [S.W - 2.5, by - 6];
    i2 = [S.W - 2.5, by + 6];
  }
  const f = (p: number[]): string => p.map((v) => v.toFixed(1)).join(',');
  return {
    tip,
    svg: `<svg class="bp-btail" aria-hidden="true"><polygon points="${f(b1)} ${f(tip)} ${f(b2)} ${f(i2)} ${f(i1)}"/><polyline points="${f(b1)} ${f(tip)} ${f(b2)}"/></svg>`,
  };
}
