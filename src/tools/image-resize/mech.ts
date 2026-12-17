/**
 * しくみの枠の 7 つの図（172 × 104）。止まっているときは完成した絵で、図を押すと初めから順に進んでくり返す（lib/ui/how-anim.ts）。
 * 文言は steps.ts で同じ順。図の中の文字は体言止めで句点を付けない
 */

import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { type Img, methodOf, mkImg, type Px, resample } from './resample';

type G = CanvasRenderingContext2D;
const W = 172,
  H = 104;
/** テーマの色（prepare で読む）。a は出力、b は元の画素、k は重み */
const C = { a: '', b: '', k: '', o: '', ink: '', grid: '' };

const PAT = [
  0.15, 0.3, 0.75, 0.9, 0.2, 0.5, 0.95, 0.65, 0.35, 0.8, 0.45, 0.1, 0.6, 0.25, 0.7, 0.4, 0.85, 0.55, 0.05, 0.3,
];
const gr = (v: number): string => {
  const n = Math.round(v * 255);
  return `rgb(${n},${n},${n})`;
};
function label(c: G, s: string, x: number, y: number, col: string, al: CanvasTextAlign = 'left'): void {
  c.font = '500 12px "Fira Mono",ui-monospace,Consolas,monospace';
  c.textAlign = al;
  c.fillStyle = col;
  c.fillText(s, x, y);
  c.textAlign = 'left';
}
/** k（0〜1）を n 段に分けた何段目か。最後の段は k = 1 を含む */
const stepOf = (k: number, n: number): number => Math.min(n - 1, Math.floor(k * n));

/* 1 出力の格子: 倍率を 1/2 から 1.5 まで上げ、出力の格子が粗いから細かいへ変わる */
const GRID_K = [0.5, 0.75, 1, 1.5];
const grid: HowFig = {
  dur: 2.8,
  draw(c, t) {
    const u = 20,
      ox = (W - u * 7) / 2,
      oy = 2;
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 7; i++) {
        c.fillStyle = gr(PAT[(i * 3 + j * 7) % PAT.length]);
        c.fillRect(ox + i * u, oy + j * u, u, u);
      }
    const k = GRID_K[stepOf(t, GRID_K.length)],
      /* 倍率が大きいほど出力の格子は細かい */
      w = u / k;
    c.strokeStyle = C.a;
    c.lineWidth = 1;
    c.beginPath();
    for (let x = ox; x <= ox + u * 7 + 0.5; x += w) {
      c.moveTo(Math.round(x) + 0.5, oy);
      c.lineTo(Math.round(x) + 0.5, oy + u * 4);
    }
    for (let y = oy; y <= oy + u * 4 + 0.5; y += w) {
      c.moveTo(ox, Math.round(y) + 0.5);
      c.lineTo(ox + u * 7, Math.round(y) + 0.5);
    }
    c.stroke();
    label(c, `${k === 0.75 ? '3/4' : k === 0.5 ? '1/2' : k} 倍`, 4, H - 7, C.a);
  },
};

/* 2 近くの画素: 出力の画素の中心（点）は動かさず、使う元の画素を 1 個・4 個・16 個と増やす */
const PICK = [
  [1, '最近傍 1 個'],
  [2, 'バイリニア 4 個'],
  [4, 'キュービック 16 個'],
] as const;
const pick: HowFig = {
  dur: 2.7,
  draw(c, t) {
    const u = 17,
      n = 8,
      m = 5,
      ox = (W - u * n) / 2,
      oy = 2,
      [size, name] = PICK[stepOf(t, PICK.length)],
      px = 3.1 + 1.2 * Math.sin(2.3 * 0.9),
      py = 2.05 + 0.8 * Math.cos(2.3 * 1.1),
      /* 出力の画素の中心に近い size × size 個 */
      i0 = Math.ceil(px - size / 2),
      j0 = Math.ceil(py - size / 2);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const on = i >= i0 && i < i0 + size && j >= j0 && j < j0 + size;
        c.fillStyle = on ? C.b : gr(PAT[(i * 5 + j * 3) % PAT.length] * 0.5 + 0.15);
        c.fillRect(ox + i * u + 0.5, oy + j * u + 0.5, u - 1, u - 1);
      }
    c.fillStyle = C.a;
    c.beginPath();
    c.arc(ox + (px + 0.5) * u, oy + (py + 0.5) * u, 4, 0, 6.283);
    c.fill();
    label(c, name, 4, H - 5, C.ink);
  },
};

/* 3 距離と重み: カーネルを画素 1 つ分ずらし、元の画素の重み（棒の高さ）が距離で変わる。カーネルの中心の点が出力の画素の中心 */
const kernel: HowFig = {
  dur: 2.4,
  draw(c, t) {
    const k = methodOf('catrom').k,
      y0 = H - 26,
      ky = 58,
      u = 26,
      e = t * t * (3 - 2 * t),
      cx = W / 2 + 12 * Math.sin(2.3 * 0.7) - u * (1 - e);
    c.strokeStyle = C.grid;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, y0 + 0.5);
    c.lineTo(W, y0 + 0.5);
    c.stroke();
    c.strokeStyle = C.k;
    c.lineWidth = 2;
    c.beginPath();
    for (let x = -60; x <= 60; x++) {
      const X = cx + (x / 60) * 2.2 * u,
        Y = y0 - k((x / 60) * 2.2) * ky;
      if (x === -60) c.moveTo(X, Y);
      else c.lineTo(X, Y);
    }
    c.stroke();
    for (let i = -3; i <= 3; i++) {
      const X = W / 2 + i * u,
        Y = y0 - k((X - cx) / u) * ky;
      c.strokeStyle = C.b;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(X, y0);
      c.lineTo(X, Y);
      c.stroke();
      c.fillStyle = C.b;
      c.beginPath();
      c.arc(X, Y, 3, 0, 6.283);
      c.fill();
    }
    c.fillStyle = C.a;
    c.beginPath();
    c.arc(cx, y0, 4, 0, 6.283);
    c.fill();
    label(c, '重み', 4, 13, C.k);
    label(c, '出力の画素', 4, H - 5, C.a);
    label(c, '元の画素', W - 4, H - 5, C.b, 'right');
  },
};

/* 4 重みの合計: 値の棒を左から 1 本ずつ値 × 重みに替え、出力の棒に足していく */
const sum: HowFig = {
  dur: 3,
  draw(c, t) {
    const vals = [0.9, 0.15, 0.85, 0.1],
      wts = [-0.07, 0.57, 0.57, -0.07],
      u = 22,
      y0 = H - 24,
      h = 62,
      n = stepOf(t, 5),
      total = vals.reduce((a, v, i) => a + (n > i ? v * wts[i] : 0), 0);
    for (let i = 0; i < 4; i++) {
      const hh = (n > i ? vals[i] * wts[i] : vals[i]) * h;
      c.fillStyle = n > i ? (wts[i] < 0 ? C.k : C.b) : C.grid;
      c.fillRect(6 + i * (u + 2), hh < 0 ? y0 : y0 - hh, u, Math.max(1, Math.abs(hh)));
    }
    c.strokeStyle = C.grid;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, y0 + 0.5);
    c.lineTo(172, y0 + 0.5);
    c.stroke();
    label(c, n ? '値 × 重み' : '値', 6, H - 5, C.ink);
    c.fillStyle = C.a;
    c.fillRect(118, y0 - total * h, 34, Math.max(1, total * h));
    label(c, total.toFixed(2), 118, H - 5, C.a);
  },
};

/* 5 横と縦の計算: 横の計算で行を上から、縦の計算で列を左から送る。完成した絵は最後の行と最後の列 */
const pass: HowFig = {
  dur: 3.3,
  draw(c, t) {
    const u = 14,
      n = 8,
      m = 5,
      ox = 22,
      oy = (H - u * m) / 2,
      s = stepOf(t, m + n),
      hor = s < m,
      row = hor ? s : m - 1,
      col = hor ? -1 : s - m;
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const v = PAT[(i * 3 + j * 5) % PAT.length] * 0.5 + 0.1;
        c.fillStyle = i === col ? C.a : j === row ? C.b : hor ? gr(v) : gr(v + 0.15);
        c.fillRect(ox + i * u + 0.5, oy + j * u + 0.5, u - 1, u - 1);
      }
    label(c, '横', 4, 15, C.b);
    c.fillStyle = C.b;
    c.fillRect(ox - 8, oy + row * u + 4, 5, u - 8);
    if (hor) return;
    label(c, '縦', ox + n * u + 6, 15, C.a);
    c.fillStyle = C.a;
    c.fillRect(ox + col * u + 4, oy - 8, u - 8, 5);
  },
};

/* 6 アンチエイリアス: オン（平均してほぼ平ら）の出力を左から引き、続けてオフ（間引いて折り返す）の出力を引く。完成した絵は両方を並べる */
const alias: HowFig = {
  dur: 3.2,
  draw(c, t) {
    const x0 = 34,
      gw = W - 4 - x0,
      y1 = 18,
      a1 = 12,
      step = 11,
      f = (x: number): number => Math.sin(x * 0.62),
      rows = [
        { y: 50, g: 0.05, name: 'オン', k: t * 2 },
        { y: 80, g: 1, name: 'オフ', k: t * 2 - 1 },
      ];
    c.strokeStyle = C.b;
    c.lineWidth = 1.2;
    c.beginPath();
    for (let x = 0; x <= gw; x++) {
      if (x) c.lineTo(x0 + x, y1 - a1 * f(x));
      else c.moveTo(x0 + x, y1 - a1 * f(x));
    }
    c.stroke();
    label(c, '元', 4, y1 + 4, C.b);
    c.strokeStyle = C.a;
    c.fillStyle = C.a;
    for (const r of rows) {
      if (r.k < 0) continue;
      /* 出力を引き終えた x */
      const lim = gw * Math.min(1, r.k),
        off = r.g === 1;
      c.lineWidth = 2;
      c.beginPath();
      for (let x = 0; x <= lim; x += step) {
        const Y = r.y - a1 * r.g * f(x);
        if (x) c.lineTo(x0 + x, Y);
        else c.moveTo(x0 + x, Y);
      }
      c.stroke();
      for (let x = 0; x <= lim; x += step) {
        c.beginPath();
        c.arc(x0 + x, r.y - a1 * r.g * f(x), 2.2, 0, 6.283);
        c.fill();
        if (off) {
          c.beginPath();
          c.arc(x0 + x, y1 - a1 * f(x), 2, 0, 6.283);
          c.fill();
        }
      }
      label(c, r.name, 4, r.y + 4, C.a);
    }
  },
};

/* 7 手法ごとの弱点: 弱点の絵は実際に計算する。4 つの名前は常に出し、注目の枠を左から右へ送る。完成した絵は枠のない 4 つの並び */
const TILES: { label: string; k: HTMLCanvasElement }[] = [];
function addTile(name: string, img: Img, s: number, id: string, w: number): void {
  /* 出力（img.w × s）の真ん中の w × w を切り出す */
  const o = Math.floor((Math.round(img.w * s) - w) / 2),
    r = resample(img, s, methodOf(id), { x: o, y: o, w, h: w }),
    k = document.createElement('canvas');
  k.width = k.height = w;
  (k.getContext('2d') as G).putImageData(new ImageData(r, w, w), 0, 0);
  TILES.push({ label: name, k });
}
function gray(n: number, f: (x: number, y: number) => number): Img {
  const d: Px = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = f(x, y);
      d.set([v, v, v, 255], (y * n + x) * 4);
    }
  return mkImg(n, n, d);
}
const flaws: HowFig = {
  dur: 3.2,
  draw(c, t) {
    if (!TILES.length) {
      const small = gray(14, (x, y) => (Math.hypot(x - 6.5, y - 6.5) < 4.8 ? 235 : 25));
      addTile('ジャギー', small, 3, 'nearest', 38);
      addTile('ぼけ', small, 3, 'bspline', 38);
      addTile('リンギング', small, 3, 'lanczos3', 38);
      addTile(
        'モアレ',
        gray(168, (x, y) => 128 + 120 * Math.cos(((x - 84) ** 2 + (y - 84) ** 2) * 0.07)),
        0.25,
        'nearest',
        38,
      );
    }
    /* 0〜3 は枠を置く絵、4 は完成した絵（枠なし） */
    const on = stepOf(t, TILES.length + 1),
      sz = 38,
      gap = 4,
      ox = (W - (sz * 4 + gap * 3)) / 2,
      ty = 12;
    c.imageSmoothingEnabled = false;
    c.font = '500 12px "Fira Mono",ui-monospace,Consolas,monospace';
    TILES.forEach((f, i) => {
      const x = ox + i * (sz + gap),
        /* 名前は 12 px の 1 列には収まらないので、上下の 2 段に互い違いに置き、端の名前は図の中へ寄せる */
        nw = c.measureText(f.label).width,
        nx = Math.min(W - 3 - nw / 2, Math.max(3 + nw / 2, x + sz / 2));
      c.drawImage(f.k, x, ty, sz, sz);
      if (i === on) {
        c.strokeStyle = C.o;
        c.lineWidth = 2;
        c.strokeRect(x - 1, ty - 1, sz + 2, sz + 2);
      }
      label(c, f.label, nx, ty + sz + (i % 2 ? 36 : 18), i === on ? C.o : C.ink, 'center');
    });
  },
};

/** しくみの図を動かす */
export function mountMech(host: HTMLElement): void {
  mountHowAnim(host, [grid, pick, kernel, sum, pass, alias, flaws], {
    w: W,
    h: H,
    prepare() {
      const v = cssVars();
      Object.assign(C, {
        a: v('--ch1'),
        b: v('--ch2'),
        k: v('--rz-k'),
        o: v('--accent'),
        ink: v('--screen-ink'),
        grid: v('--grid-2'),
      });
    },
  });
}
