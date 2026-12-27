/**
 * 図: 赤と黒の丸の木を描く。x は中順の順位、y は深さで、回転ではノードが時間をかけて入れ替わる。
 * 入れるキーと探しているキーはラベルにして、今比べているノードの上に出す。
 * 比較のパネルはパネルごとのキャンバスに小さな木を描く
 */
import { Tweener, type TweenMap } from '@lib/algo/tweener';
import { cssVars } from '@lib/ui/theme';
import { type Frame, inspect, type Shape, type Trace } from './model';

/** 図の 1 行 */
export interface Cell {
  trace: Trace;
  /** パネルの見出し（比較） */
  name: string;
  /** 比較のパネルのキャンバス */
  cv?: HTMLCanvasElement;
  /** ノードとラベルの今の位置（アニメーション） */
  pos: TweenMap;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface DrawOpt {
  cmp: boolean;
  frameOf: (c: Cell) => Frame;
  /** 描く時刻 [ms] */
  now: number;
  /** 速さ [回/秒] */
  rate: number;
  snap: boolean;
  /** なぞっているノード */
  hover: number | null;
  /** 図の左上に出す文（単独） */
  say: string;
  /** NIL の葉を描く */
  nil: boolean;
  /** 追加の工程の初めで、まだ 1 手も進めていない（空の木に案内を出す） */
  start: boolean;
}

const C = {
  ink: '',
  ink2: '',
  grid: '',
  bad: '',
  accent: '',
  sans: '',
  cmp: '',
  mov: '',
  done: '',
  wait: '',
  node: '',
  line: '',
  screen: '',
  onMov: '',
  onDone: '',
  red: '',
  blk: '',
  blkLine: '',
  onRed: '',
  onBlk: '',
};
export function readColors(): void {
  const v = cssVars();
  C.ink = v('--ink');
  C.ink2 = v('--ink-2');
  C.grid = v('--grid');
  C.bad = v('--warn');
  C.accent = v('--accent');
  C.sans = v('--sans');
  C.cmp = v('--ds-cmp');
  C.mov = v('--ds-mov');
  C.done = v('--ds-done');
  C.wait = v('--ds-wait');
  C.node = v('--rb-node');
  C.line = v('--ds-line');
  C.screen = v('--screen');
  C.onMov = v('--ds-on-mov');
  C.onDone = v('--ds-on-done');
  C.red = v('--rb-red');
  C.blk = v('--rb-blk');
  C.blkLine = v('--rb-blk-line');
  C.onRed = v('--rb-on-red');
  C.onBlk = v('--rb-on-blk');
}
function text(
  g: CanvasRenderingContext2D,
  t: string,
  x: number,
  y: number,
  color: string,
  size = 13,
  weight = 700,
  al: CanvasTextAlign = 'center',
): void {
  g.font = `${weight} ${size}px ${C.sans}`;
  g.textAlign = al;
  g.fillStyle = color;
  g.fillText(t, x, y);
}

/* ---------- 大きさ ---------- */
const narrowOf = (W: number): boolean => W < 620;
/** 比較のパネルの図の高さ */
const CMP_H = 236;
/** 根の丸の中心と、木の下端から図の下端まで */
const TOP = 78;
const BOTTOM = 46;
/** 図の高さ。木の段数によらず一定にし、深い木は段の間を詰める */
const oneHeight = (W: number): number => (W < 480 ? 340 : narrowOf(W) ? 440 : 484);

/* ---------- 動き ---------- */
const tw = new Tweener();

/* ---------- 形 ---------- */
const shapes = new WeakMap<Frame, Shape>();
export function shapeOf(f: Frame): Shape {
  let v = shapes.get(f);
  if (!v) {
    v = inspect(f);
    shapes.set(f, v);
  }
  return v;
}

/* ---------- なぞる ---------- */
let hits: { x: number; y: number; r: number; k: number }[] = [];
/** (x, y) にあるノード */
export function hitAt(x: number, y: number): number | null {
  let best: number | null = null,
    bd = Infinity;
  for (const q of hits) {
    const d = Math.hypot(x - q.x, y - q.y);
    if (d <= Math.max(q.r + 4, 12) && d < bd) {
      bd = d;
      best = q.k;
    }
  }
  return best;
}

/* ---------- 木 ---------- */
interface TreeOpt {
  mini: boolean;
  hover: number | null;
  nil: boolean;
}
function drawTree(g: CanvasRenderingContext2D, c: Cell, f: Frame, Z: Rect, o: TreeOpt): void {
  const t = c.trace,
    s = shapeOf(f),
    N = s.order.length,
    rows = Math.max(3, t.maxH),
    sp = Math.min(o.mini ? 40 : 70, Z.w / Math.max(N, o.mini ? 6 : 8)),
    dy = Math.min(o.mini ? 40 : narrowOf(Z.w) ? 56 : 74, Z.h / Math.max(rows - 1, 1)),
    /* 中順で隣り合うノードは必ず深さが違うので、丸は横の間隔より大きくしても重ならない */
    r = Math.max(2.5, Math.min(o.mini ? 10.5 : 17, sp * 0.86, dy * 0.4)),
    x0 = Z.x + (Z.w - N * sp) / 2,
    size = r >= 15 ? 15 : r >= 12 ? 13.5 : r >= 8.6 ? 11.5 : o.mini && r >= 6.4 ? 9.5 : 0,
    /** 段の間が狭い木では、ラベルを小さくしてノードから離す */
    tight = dy < 54,
    P = new Map<number, { x: number; y: number }>();
  s.order.forEach((k, i) => {
    P.set(k, tw.move(c.pos, `n${k}`, x0 + (i + 0.5) * sp, Z.y + s.depth[k] * dy, { from: ['q'] }));
  });
  const fam = (k: number): '' | 'self' | 'kin' => {
    const h = o.hover;
    if (h == null || !(h in f.N)) return '';
    if (k === h) return 'self';
    return s.parent[k] === h || s.parent[h] === k ? 'kin' : '';
  };
  /* 根から今のノードまでの道 */
  const path = new Set<number>();
  for (let k = f.cur?.at ?? null; k !== null; k = s.parent[k] ?? null) path.add(k);
  /* 枝。赤が続く枝は破線、今の道は太い線 */
  g.lineCap = 'round';
  for (const k of s.order) {
    const n = f.N[k],
      a = P.get(k) as { x: number; y: number };
    for (const ch of [n.l, n.r]) {
      if (ch === null) continue;
      const b = P.get(ch) as { x: number; y: number },
        rr = n.c === 1 && f.N[ch].c === 1,
        on = path.has(k) && path.has(ch);
      g.setLineDash(rr ? [5, 4] : []);
      g.strokeStyle = rr ? C.bad : on ? C.cmp : C.line;
      g.lineWidth = rr ? 3 : on ? (o.mini ? 2.4 : 4) : o.mini ? 1.2 : 1.6;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  }
  g.setLineDash([]);
  /* NIL の葉。黒の高さを数えるときの終わり */
  if (o.nil && r >= 6) {
    const q = Math.max(2.5, Math.min(r * 0.34, sp * 0.36));
    for (const k of s.order) {
      const n = f.N[k],
        a = P.get(k) as { x: number; y: number };
      for (const [ch, sd] of [
        [n.l, -1],
        [n.r, 1],
      ] as const) {
        if (ch !== null) continue;
        const x = a.x + sd * Math.min(r * 0.95, sp * 0.5),
          y = a.y + r + q + 7;
        g.strokeStyle = C.line;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(a.x + sd * Math.min(r * 0.5, sp * 0.3), a.y + r * 0.9);
        g.lineTo(x, y - q);
        g.stroke();
        g.fillStyle = C.blk;
        g.fillRect(x - q, y - q, 2 * q, 2 * q);
        g.strokeStyle = C.blkLine;
        g.strokeRect(x - q, y - q, 2 * q, 2 * q);
      }
    }
  }
  /* ノード */
  const ring = (x: number, y: number, rad: number, col: string, w: number, dash?: number[]) => {
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.setLineDash(dash ?? []);
    g.strokeStyle = col;
    g.lineWidth = w;
    g.stroke();
    g.setLineDash([]);
  };
  for (const k of s.order) {
    const n = f.N[k],
      a = P.get(k) as { x: number; y: number },
      got = f.got.includes(k),
      kin = fam(k);
    if (got) {
      g.beginPath();
      g.arc(a.x, a.y, r + 5, 0, Math.PI * 2);
      g.fillStyle = C.done;
      g.fill();
    }
    g.beginPath();
    g.arc(a.x, a.y, r, 0, Math.PI * 2);
    g.fillStyle = n.c === 1 ? C.red : n.c === 0 ? C.blk : C.node;
    g.fill();
    if (n.c !== 1) {
      g.strokeStyle = n.c === 0 ? C.blkLine : C.line;
      g.lineWidth = 1.2;
      g.stroke();
    }
    const w = o.mini ? 2.2 : 3;
    /* 見つけたノードは緑だけにする */
    if (f.cmp.includes(k) && !got) ring(a.x, a.y, r + w + 0.5, C.cmp, w);
    if (f.mov.includes(k)) ring(a.x, a.y, r + w + 0.5, C.mov, w);
    if (f.bad.includes(k)) ring(a.x, a.y, r + w + 0.5, C.bad, w * 0.85, [4, 3]);
    if (kin) ring(a.x, a.y, r + 7, kin === 'self' ? C.accent : C.ink, 2);
    if (size) text(g, String(k), a.x, a.y + 0.5, n.c === 1 ? C.onRed : n.c === 0 ? C.onBlk : C.ink, size);
    /* AVL木は左右の高さの差を添える */
    if (!o.mini && n.c === 2 && t.def.kind === 'avl' && n.i && size)
      text(g, n.i > 0 ? `+${n.i}` : `−${-n.i}`, a.x + r + 3, a.y - r + 2, C.ink2, 13, 600, 'left');
    if (!o.mini) hits.push({ x: a.x, y: a.y, r, k });
  }
  if (!o.mini && f.root !== null && size) {
    const a = P.get(f.root) as { x: number; y: number };
    text(g, '根', a.x, a.y - r - 15, C.ink2, 13, 700);
  }
  /* ラベル: 入れるキーは塗り、探しているキーは枠線だけに「?」 */
  if (f.cur && !o.mini) {
    const cur = f.cur,
      at = cur.at !== null ? P.get(cur.at) : undefined,
      label = String(cur.k),
      fs = tight ? 13.5 : 15;
    g.font = `700 ${fs}px ${C.sans}`;
    const bw = Math.max(28, g.measureText(label).width + 12),
      bh = tight ? 19 : 24,
      mark = cur.q ? 16 : 0,
      /* ノードの右上に置く。右端からはみ出すときは左上 */
      right = at ? at.x + r + 4 : Z.x + Z.w / 2 - (bw + mark) / 2,
      tx = at && right + bw + mark > Z.x + Z.w + 12 ? at.x - r - 4 - bw - mark : right,
      ty = at ? at.y - (tight ? bh + 3 : r + bh - 4) : Z.y - bh - 8,
      Q = tw.move(c.pos, 'q', tx, ty);
    if (cur.q) {
      g.fillStyle = C.screen;
      g.strokeStyle = C.cmp;
      g.lineWidth = 2;
      g.fillRect(Q.x, Q.y, bw, bh);
      g.strokeRect(Q.x, Q.y, bw, bh);
      text(g, label, Q.x + bw / 2, Q.y + bh / 2 + 0.5, C.ink, fs);
      text(g, '?', Q.x + bw + mark / 2 + 1, Q.y + bh / 2 + 0.5, C.cmp, fs + 2);
    } else {
      g.fillStyle = C.mov;
      g.fillRect(Q.x, Q.y, bw, bh);
      text(g, label, Q.x + bw / 2, Q.y + bh / 2 + 0.5, C.onMov, fs);
    }
  }
}

/* ---------- 全体 ---------- */
/** 右上の待機中のキー。x0 から右端までに入る数だけ並べ、後のキーほど薄くする */
function drawWaiting(g: CanvasRenderingContext2D, t: Trace, f: Frame, x0: number, x1: number): void {
  if (f.s !== 0) return;
  const rest = t.keys.slice(f.next + (f.cur && !f.cur.q ? 1 : 0));
  if (!rest.length) return;
  const y = 21;
  g.font = `500 13px ${C.sans}`;
  const lw = g.measureText('待機中 99').width + 10,
    m = Math.max(0, Math.min(rest.length, Math.floor((x1 - x0 - lw) / 31)));
  let x = x1;
  for (let i = m - 1; i >= 0; i--) {
    x -= 31;
    g.globalAlpha = Math.max(0.28, 1 - i * 0.09);
    g.strokeStyle = C.wait;
    g.lineWidth = 1.2;
    g.beginPath();
    g.roundRect(x + 1, y - 11, 28, 22, 4);
    g.stroke();
    text(g, String(rest[i]), x + 15, y + 0.5, i ? C.ink2 : C.ink, 13, i ? 500 : 700);
    g.globalAlpha = 1;
  }
  text(g, `待機中 ${rest.length}`, x - (m ? 6 : 0), y + 0.5, C.ink2, 13, 500, 'right');
}
/** 空の木: 根が入る所の丸と、再生の前の案内 */
function drawEmpty(g: CanvasRenderingContext2D, W: number, n: number, start: boolean): void {
  g.setLineDash([4, 4]);
  g.strokeStyle = C.wait;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(W / 2, TOP, 17, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  text(g, '根', W / 2, TOP + 0.5, C.ink2, 13, 700);
  if (start)
    text(g, `再生すると、${n} 個のキーを順に追加します。`, W / 2, TOP + 48, C.ink2, narrowOf(W) ? 13 : 14, 500);
}
function drawOne(g: CanvasRenderingContext2D, c: Cell, f: Frame, W: number, H: number, o: DrawOpt): void {
  const nar = narrowOf(W),
    pad = nar ? 10 : 16,
    s = shapeOf(f);
  if (o.say) text(g, o.say, 14, 22, C.ink, nar ? 16 : 18, 700, 'left');
  drawWaiting(g, c.trace, f, nar ? W - 110 : 300, W - 14);
  if (!s.n) drawEmpty(g, W, c.trace.keys.length, o.start);
  drawTree(
    g,
    c,
    f,
    { x: pad, y: TOP, w: W - pad * 2, h: H - TOP - BOTTOM },
    { mini: false, hover: o.hover, nil: o.nil },
  );
  if (s.n) {
    const bh = c.trace.def.fam ? `　黒の高さ ${s.bh}` : '';
    text(g, `高さ ${s.h}${bh}`, 14, H - 16, C.ink2, 13, 600, 'left');
  }
}
/** 比較のパネルを 1 つ描く */
function drawCell(c: Cell, o: DrawOpt): void {
  const cv = c.cv;
  if (!cv) return;
  const W = (cv.parentElement as HTMLElement).clientWidth || 300,
    g = tw.fit(cv, W, CMP_H),
    f = o.frameOf(c);
  if (!g) return;
  if (f.say) text(g, f.say, 10, 14, C.ink2, 12.5, 700, 'left');
  drawTree(g, c, f, { x: 8, y: 40, w: W - 16, h: CMP_H - 40 - 30 }, { mini: true, hover: null, nil: false });
  const s = shapeOf(f);
  if (s.n) text(g, `高さ ${s.h}`, 10, CMP_H - 12, C.ink2, 12.5, 600, 'left');
  tw.sweep(c.pos);
}
/** 図を描く。ノードがまだ動いている間は true を返す */
export function drawFig(cv: HTMLCanvasElement, cells: Cell[], o: DrawOpt): boolean {
  tw.begin({ now: o.now, rate: o.rate, snap: o.snap });
  hits = [];
  if (o.cmp) {
    for (const c of cells) drawCell(c, o);
    return tw.moving;
  }
  const c = cells[0],
    W = (cv.parentElement as HTMLElement).clientWidth || 700,
    H = oneHeight(W),
    g = tw.fit(cv, W, H);
  if (g) drawOne(g, c, o.frameOf(c), W, H, o);
  tw.sweep(c.pos);
  return tw.moving;
}
