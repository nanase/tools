/** キャンバスに描く部品: 画像・差・動きベクトル・コマごとのデータ量・クリックしたブロックの中身 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { comma } from '@lib/num/format';
import { cssVars } from '@lib/ui/theme';
import { type Coded, diffRgba, INTRA, MB, MB_BITS, type Pic, SKIP, toRgba } from './codec';
import { COLS, H, W } from './scenes';

type G = CanvasRenderingContext2D;
/** 選んだブロックと、その参照元の線の色。映像の上に描くので、配色で変えない */
export const PICKED = '#ff7a2e';
const SOURCE = '#5fd0ea';
/** 差を強めて表示する倍率と、動きベクトルを伸ばす倍率（画面の凡例にも書いてある） */
const DIFF_GAIN = 3,
  MV_GAIN = 4;

/** 表示の大きさに合わせた文脈。消してから返す */
export function open(cv: HTMLCanvasElement, w: number, h: number): G {
  const g = fitContext(cv, w, h, pixelRatio(2)) as G;
  g.clearRect(0, 0, w, h);
  return g;
}
export function sheet(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}
function fill(c: HTMLCanvasElement, fn: (d: Uint8ClampedArray) => void): void {
  const g = c.getContext('2d') as G,
    d = g.createImageData(W, H);
  fn(d.data);
  g.putImageData(d, 0, 0);
}
export const putPic = (c: HTMLCanvasElement, p: Pic): void => fill(c, (d) => toRgba(p, d));
export const putDiff = (c: HTMLCanvasElement, a: Pic, b: Pic): void => fill(c, (d) => diffRgba(a, b, DIFF_GAIN, d));

interface Txt {
  size?: number;
  align?: CanvasTextAlign;
  mono?: boolean;
  bold?: boolean;
}
function text(g: G, s: string, x: number, y: number, col: string, o: Txt = {}): void {
  g.font = `${o.bold ? 700 : 500} ${o.size ?? 13}px ${cssVars()(o.mono ? '--mono' : '--sans')}`;
  g.textAlign = o.align ?? 'left';
  g.fillStyle = col;
  g.fillText(s, x, y);
}
/** edge は縁取りの色。空なら縁取らない */
function arrow(g: G, x0: number, y0: number, x1: number, y1: number, col: string, head: number, edge = ''): void {
  const a = Math.atan2(y1 - y0, x1 - x0),
    corner = (k: number): void => g.lineTo(x1 - Math.cos(a + k) * head, y1 - Math.sin(a + k) * head);
  for (const [c, w] of [[edge, 4.5] as const, [col, 2.5] as const]) {
    if (!c) continue;
    g.strokeStyle = g.fillStyle = c;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1 - Math.cos(a) * head * 0.6, y1 - Math.sin(a) * head * 0.6);
    g.stroke();
    g.beginPath();
    g.moveTo(x1, y1);
    corner(-0.45);
    corner(0.45);
    g.closePath();
    g.fill();
    if (c === edge) g.stroke();
  }
}

/* ---------- 動きベクトル ---------- */
/** これより平らなブロック（明るさの標準偏差）と、周りからこれより外れたベクトル（画素）は描かない。どちらも動きを表さない */
const FLAT = 4,
  STRAY = 3;
/** ブロックの明るさの標準偏差 */
function texture(p: Pic, i: number): number {
  const x0 = (i % COLS) * MB,
    y0 = Math.floor(i / COLS) * MB;
  let a = 0,
    b = 0;
  for (let y = 0; y < MB; y += 2)
    for (let x = 0; x < MB; x += 2) {
      const v = p.y[(y0 + y) * W + x0 + x];
      a += v;
      b += v * v;
    }
  return Math.sqrt(Math.max(0, b / 64 - (a / 64) ** 2));
}
/** 周りのブロックの動きベクトルの中央値からのずれ（画素） */
function stray(c: Coded, i: number): number {
  const xs: number[] = [],
    ys: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const q = (i % COLS) + dx,
        j = i + dy * COLS + dx;
      if ((!dx && !dy) || q < 0 || q >= COLS || j < 0 || j >= c.mode.length || c.mode[j] === INTRA) continue;
      xs.push(c.mv[j * 2]);
      ys.push(c.mv[j * 2 + 1]);
    }
  if (xs.length < 3) return Number.POSITIVE_INFINITY;
  const mid = (a: number[]): number => a.sort((p, q) => p - q)[a.length >> 1];
  return Math.hypot(c.mv[i * 2] - mid(xs), c.mv[i * 2 + 1] - mid(ys)) / 4;
}
/** 動いたブロックを、今の位置の丸と、参照元へ薄くなる線で描く。s は表示の倍率で、room [px] 四方に 1 つだけ描く */
export function vectors(g: G, c: Coded, rec: Pic, s: number, room: number): void {
  const k = Math.max(1, Math.ceil(room / (MB * s))),
    best = new Map<number, readonly [i: number, t: number]>();
  for (let i = 0; i < c.mode.length; i++) {
    if (c.mode[i] === INTRA || Math.abs(c.mv[i * 2]) + Math.abs(c.mv[i * 2 + 1]) < 4) continue;
    const t = texture(rec, i),
      cell = Math.floor(Math.floor(i / COLS) / k) * COLS + Math.floor((i % COLS) / k);
    if (t >= FLAT && t > (best.get(cell)?.[1] ?? 0) && stray(c, i) < STRAY) best.set(cell, [i, t]);
  }
  g.lineCap = 'round';
  for (const [rgb, near, far, w] of [
    ['0,0,0', 0.6, 0.05, 3.4],
    ['255,255,255', 1, 0.12, 1.5],
  ] as const)
    for (const [i] of best.values()) {
      const x = ((i % COLS) + 0.5) * MB * s,
        y = (Math.floor(i / COLS) + 0.5) * MB * s,
        ex = x + (c.mv[i * 2] / 4) * s * MV_GAIN,
        ey = y + (c.mv[i * 2 + 1] / 4) * s * MV_GAIN,
        q = g.createLinearGradient(x, y, ex, ey);
      q.addColorStop(0, `rgba(${rgb},${near})`);
      q.addColorStop(1, `rgba(${rgb},${far})`);
      g.strokeStyle = q;
      g.lineWidth = w + 0.6;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(ex, ey);
      g.stroke();
      g.fillStyle = `rgba(${rgb},${near})`;
      g.beginPath();
      g.arc(x, y, 1.6 + w * 0.6, 0, 7);
      g.fill();
    }
}
/** 選んだブロックを囲む */
export function frame(g: G, i: number, s: number): void {
  for (const [col, w] of [
    ['rgba(0,0,0,.75)', 5],
    [PICKED, 2.5],
  ] as const) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.strokeRect((i % COLS) * MB * s - 1, Math.floor(i / COLS) * MB * s - 1, MB * s + 2, MB * s + 2);
  }
}

/* ---------- コマごとのデータ量 ---------- */
export function bars(cv: HTMLCanvasElement, coded: readonly (Coded | undefined)[], at: number): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = open(cv, w, h),
    css = cssVars(),
    bw = w / Math.max(1, coded.length),
    base = h - 16,
    k = (base - 4) / Math.max(1, ...Array.from(coded, (c) => c?.bits ?? 0));
  g.globalAlpha = 0.22;
  g.fillStyle = css('--accent');
  g.fillRect(at * bw, 0, bw, h);
  g.globalAlpha = 1;
  for (const [i, c] of coded.entries()) {
    if (!c) continue;
    const x = i * bw + 1,
      ww = Math.max(1, bw - 2),
      on = i === at,
      /* 細いので、少なくても見える高さにする */
      mv = c.kind === 'I' ? 0 : Math.max(2, c.mvBits * k),
      box = (col: string, y0: number, y1: number): void => {
        g.fillStyle = css(col);
        g.fillRect(x, base - y1, ww, Math.max(0, y1 - y0));
      };
    box(c.kind === 'I' ? '--ink-3' : '--ch1', mv, c.bits * k);
    box('--ch2', 0, mv);
    if (c.kind === 'I')
      text(g, c.kind, x + ww / 2, h - 4, css(on ? '--ink' : '--ink-2'), {
        size: 12,
        align: 'center',
        mono: true,
        bold: on,
      });
  }
  g.fillStyle = css('--line-2');
  g.fillRect(0, base, w, 1);
}

/* ---------- クリックしたブロックの中身 ---------- */
export interface Sheets {
  prev: HTMLCanvasElement;
  pred: HTMLCanvasElement;
  diff: HTMLCanvasElement;
  cur: HTMLCanvasElement;
}
/** ビット数のバーを画像の横に並べる幅 */
const WIDE = 1000;
/** diff は動き補償なしのコマ。ベクトルを書かない */
export function block(cv: HTMLCanvasElement, c: Coded, i: number, im: Sheets, diff: boolean): void {
  const w = cv.clientWidth,
    wide = w > WIDE,
    sep = wide ? 34 : 20,
    T = Math.min(112, (w - 3 * sep - 4) / 4),
    y0 = 24,
    mid = y0 + T / 2,
    h = Math.round(wide ? y0 + T + 6 : y0 + T + 88);
  cv.style.height = `${h}px`;
  const g = open(cv, w, h),
    css = cssVars(),
    ink = css('--ink'),
    intra = c.mode[i] === INTRA,
    mx = c.mv[i * 2] / 4,
    my = c.mv[i * 2 + 1] / 4,
    bx = (i % COLS) * MB,
    by = Math.floor(i / COLS) * MB,
    X = (n: number): number => 2 + n * (T + sep),
    tile = (n: number, from: HTMLCanvasElement, name: string, col: string): void => {
      g.drawImage(from, bx, by, MB, MB, X(n), y0, T, T);
      g.strokeStyle = col;
      g.lineWidth = 2.5;
      g.strokeRect(X(n), y0, T, T);
      text(g, name, X(n) + T / 2, y0 - 8, ink, { align: 'center' });
    };
  g.imageSmoothingEnabled = false;
  /* 参照元の周り。白い点線は今のブロックと同じ場所 */
  if (!intra) {
    const R = Math.max(34, Math.min(120, 18 + 2 * Math.max(Math.abs(mx), Math.abs(my)))),
      k = T / R,
      ox = Math.max(0, Math.min(W - R, bx + 8 + mx / 2 - R / 2)),
      oy = Math.max(0, Math.min(H - R, by + 8 + my / 2 - R / 2)),
      x = X(0) + (bx - ox) * k,
      y = y0 + (by - oy) * k,
      q = MB * k;
    g.save();
    g.beginPath();
    g.rect(X(0), y0, T, T);
    g.clip();
    g.drawImage(im.prev, ox, oy, R, R, X(0), y0, T, T);
    g.setLineDash([4, 3]);
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.strokeRect(x, y, q, q);
    g.setLineDash([]);
    g.strokeStyle = SOURCE;
    g.lineWidth = 3;
    g.strokeRect(x + mx * k, y + my * k, q, q);
    if (Math.hypot(mx, my) * k > 15)
      arrow(g, x + q / 2, y + q / 2, x + q / 2 + mx * k, y + q / 2 + my * k, '#8fe3f5', 9, 'rgba(0,0,0,.65)');
    g.restore();
    g.strokeStyle = css('--line-2');
    g.lineWidth = 1;
    g.strokeRect(X(0), y0, T, T);
    text(g, '前のコマ', X(0) + T / 2, y0 - 8, css('--ink-2'), { align: 'center' });
    arrow(g, X(0) + T + 6, mid, X(1) - 6, mid, css('--ch2'), wide ? 9 : 7);
  }
  tile(1, im.pred, intra ? '周りから予測' : '参照元', css('--ch2'));
  tile(2, im.diff, '残差', css('--ch1'));
  tile(3, im.cur, '今のコマ', PICKED);
  text(g, '＋', X(2) - sep / 2, mid + 7, ink, { size: 18, align: 'center' });
  text(g, '＝', X(3) - sep / 2, mid + 7, ink, { size: 18, align: 'center' });
  /* ビット数 */
  const lx = wide ? X(3) + T + 34 : 2,
    ly = wide ? y0 + 6 : y0 + T + 18,
    lw = 100,
    full = Math.min(300, w - lx - lw - 104);
  for (const [n, name, v, col] of [
    [
      0,
      intra ? '予測の向き' : c.mode[i] === SKIP ? 'スキップ' : diff ? 'ブロックの種類' : '動きベクトル',
      c.bMv[i],
      '--ch2',
    ],
    [1, '残差', c.bRes[i], '--ch1'],
    [2, '圧縮前', MB_BITS, '--ink-3'],
  ] as const) {
    const y = ly + n * (wide ? 36 : 23),
      bw = Math.max(v ? 2 : 0, Math.min(1, v / MB_BITS) * full);
    text(g, name, lx, y + 12, css('--ink-2'));
    if (n === 2) {
      /* 圧縮前は書かないデータなので、輪郭だけにする */
      g.strokeStyle = css(col);
      g.lineWidth = 1.5;
      g.strokeRect(lx + lw + 0.75, y + 0.75, bw - 1.5, 12.5);
    } else {
      g.fillStyle = css(col);
      g.fillRect(lx + lw, y, bw, 14);
    }
    text(g, `${comma(v)} ビット`, lx + lw + bw + 7, y + 12, ink, { mono: true });
  }
}
