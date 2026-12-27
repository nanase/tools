/**
 * しくみの 7 つの図（208 × 126）。16 × 16 画素のりんごを、どの工程でも実際に計算して見せる。
 * 止まっているときは完成した図で、クリックすると最初から順に進んで繰り返す（lib/ui/how-anim.ts）。
 * 文言は steps.ts で同じ順。図の中の文字は体言止めで句点を付けない
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { type Img, methodOf, mkImg, type Px, resample } from './resample';
import { type Col, paint } from './samples/paint';
import { css, mixRgb, type Rgb, rgbOf } from './tint';

type G = CanvasRenderingContext2D;
/** テーマの色（prepare で読む）。a は出力、b は元の画素、k は重み */
const C = { a: '', b: '', k: '', o: '', ink: '', grid: '' };
const W = 208,
  H = 126,
  N = 16,
  TAU = Math.PI * 2;
const stepOf = (k: number, n: number): number => Math.min(n - 1, Math.floor(k * n));
const ease = (t: number): number => t * t * (3 - 2 * t);

/** 赤い実・軸・葉。左上から光を当てる */
const apple = (x: number, y: number): Col => {
  const u = (x - 8) / 6.3,
    v = (y - 9.3) / 5.9,
    r = Math.hypot((Math.abs(u) - 0.3) / 0.74, v * (1.02 + 0.1 * v)),
    lx = (x - 11.2) * 0.8 + (y - 2.6) * 0.6,
    ly = -(x - 11.2) * 0.6 + (y - 2.6) * 0.8;
  if ((lx / 2.7) ** 2 + (ly / 1.35) ** 2 < 1) return ly < 0 ? [0.55, 0.82, 0.3] : [0.24, 0.58, 0.24];
  if (Math.abs(x - 8.2 - (5 - y) * 0.18) < 0.62 && y > 1.4 && y < 5.6) return [0.36, 0.22, 0.12];
  if (r < 1 && !(Math.abs(u) < 0.22 && v < -0.8)) {
    const l = Math.max(0, -u * 0.45 - v * 0.5 + Math.sqrt(Math.max(0, 1 - u * u * 0.8 - v * v * 0.8)) * 0.62);
    if (Math.hypot(u + 0.44, v + 0.42) < 0.17) return [1, 0.88, 0.82];
    return [0.34 + 0.62 * l, 0.04 + 0.26 * l * l, 0.07 + 0.18 * l * l];
  }
  return y > 14.4 ? [0.56, 0.62, 0.68] : [0.86, 0.9, 0.92];
};

function label(c: G, s: string, x: number, y: number, col: string, al: CanvasTextAlign = 'left'): void {
  c.font = '500 14px "Fira Mono",ui-monospace,Consolas,monospace';
  c.textAlign = al;
  c.fillStyle = col;
  c.fillText(s, x, y);
  c.textAlign = 'left';
}
function canvasOf(d: Px, w: number, h: number): HTMLCanvasElement {
  const k = document.createElement('canvas');
  k.width = w;
  k.height = h;
  (k.getContext('2d') as G).putImageData(new ImageData(d, w, h), 0, 0);
  return k;
}
/** 紙のように少し浮かせて置く */
function put(c: G, k: CanvasImageSource, x: number, y: number, w: number, h: number): void {
  c.save();
  c.shadowColor = 'rgba(0,0,0,.45)';
  c.shadowBlur = 5;
  c.shadowOffsetY = 2;
  c.fillStyle = '#888';
  c.fillRect(x, y, w, h);
  c.restore();
  c.imageSmoothingEnabled = false;
  c.drawImage(k, x, y, w, h);
}
function dot(c: G, x: number, y: number, r: number, col: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = col;
  c.fill();
  c.lineWidth = 1.6;
  c.strokeStyle = '#fff';
  c.stroke();
}

function figs(): HowFig[] {
  let img: Img | undefined;
  const src = (): Img => (img ??= paint(N, N, apple, 6)),
    at = (i: number, j: number): Rgb => {
      const d = src().d,
        p = (j * N + i) * 4;
      return [d[p], d[p + 1], d[p + 2]];
    },
    col = (k: keyof typeof C): Rgb => rgbOf(C[k]),
    whole = (s: number, id: string): HTMLCanvasElement => {
      const n = Math.round(N * s);
      return canvasOf(resample(src(), s, methodOf(id), { x: 0, y: 0, w: n, h: n }), n, n);
    };
  const memo = new Map<string, HTMLCanvasElement>(),
    keep = (k: string, f: () => HTMLCanvasElement): HTMLCanvasElement => {
      let v = memo.get(k);
      if (!v) {
        v = f();
        memo.set(k, v);
      }
      return v;
    };

  /* 1 左が元の画素、右が出力。同じ大きさの中で格子の細かさが変わる */
  const K = [0.5, 0.75, 1, 1.5];
  const grid: HowFig = {
    dur: 2.8,
    draw(c, t) {
      const k = K[stepOf(t, K.length)],
        n = N * k,
        q = 90,
        x1 = W - q - 3;
      put(
        c,
        keep('src', () => whole(1, 'nearest')),
        3,
        4,
        q,
        q,
      );
      put(
        c,
        keep(`g${k}`, () => whole(k, 'catrom')),
        x1,
        4,
        q,
        q,
      );
      c.strokeStyle = css(col('a'), 0.5);
      c.lineWidth = 0.6;
      c.beginPath();
      for (let i = 0; i <= n; i++) {
        c.moveTo(x1 + (i * q) / n, 4);
        c.lineTo(x1 + (i * q) / n, 4 + q);
        c.moveTo(x1, 4 + (i * q) / n);
        c.lineTo(x1 + q, 4 + (i * q) / n);
      }
      c.stroke();
      c.fillStyle = C.ink;
      c.beginPath();
      c.moveTo(W / 2 - 5, 43);
      c.lineTo(W / 2 + 5, 49);
      c.lineTo(W / 2 - 5, 55);
      c.fill();
      label(c, `${N} 画素`, 3 + q / 2, H - 10, C.b, 'center');
      label(c, `${k === 0.75 ? '3/4' : k === 0.5 ? '1/2' : k} 倍`, x1 + q / 2, H - 10, C.a, 'center');
    },
  };

  /* 2 りんごの縁を拡大し、使う画素だけを元の色で見せる */
  const PICK = [
    [1, '最近傍 1 個'],
    [2, 'バイリニア 4 個'],
    [4, 'キュービック 16 個'],
  ] as const;
  const pick: HowFig = {
    dur: 2.7,
    draw(c, t) {
      const [size, name] = PICK[stepOf(t, PICK.length)],
        u = 20.5,
        n = 10,
        m = 5,
        ox = (W - u * n) / 2,
        px = 4.35,
        py = 1.75,
        i0 = Math.ceil(px - size / 2),
        j0 = Math.ceil(py - size / 2);
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          c.fillStyle = css(at(i + 5, j + 1));
          c.fillRect(ox + i * u, 1 + j * u, u + 0.5, u + 0.5);
        }
      /* 使わない画素を暗く沈める */
      c.fillStyle = 'rgba(10,14,18,.45)';
      c.beginPath();
      c.rect(ox, 1, u * n, u * m);
      c.rect(ox + i0 * u, 1 + j0 * u, size * u, size * u);
      c.fill('evenodd');
      c.strokeStyle = 'rgba(0,0,0,.28)';
      c.lineWidth = 1;
      c.beginPath();
      for (let i = 1; i < n; i++) {
        c.moveTo(ox + i * u, 1);
        c.lineTo(ox + i * u, 1 + m * u);
      }
      for (let j = 1; j < m; j++) {
        c.moveTo(ox, 1 + j * u);
        c.lineTo(ox + n * u, 1 + j * u);
      }
      c.stroke();
      c.strokeStyle = C.b;
      c.lineWidth = 3;
      c.strokeRect(ox + i0 * u, 1 + j0 * u, size * u, size * u);
      dot(c, ox + (px + 0.5) * u, 1 + (py + 0.5) * u, 5, C.a);
      label(c, name, 4, H - 6, C.ink);
    },
  };

  /* 3 りんごの 1 行の画素の上にカーネルを置く。画素の柱が重み */
  const kernel: HowFig = {
    dur: 2.4,
    draw(c, t) {
      const k = methodOf('catrom').k,
        u = 28,
        y0 = 80,
        ky = 66,
        cx = W / 2 + 10 - u * 0.9 * (1 - ease(t)),
        xy = (x: number): [number, number] => [cx + x * u, y0 - k(x) * ky],
        fill = (sg: number, q: string): void => {
          c.beginPath();
          c.moveTo(cx - 2.2 * u, y0);
          for (let x = -2.2; x <= 2.2; x += 0.04) c.lineTo(cx + x * u, y0 - Math.max(0, sg * k(x)) * sg * ky);
          c.lineTo(cx + 2.2 * u, y0);
          c.fillStyle = q;
          c.fill();
        };
      fill(1, css(col('k'), 0.28));
      fill(-1, css(col('k'), 0.6));
      for (let i = -3; i <= 3; i++) {
        const X = W / 2 + i * u;
        c.fillStyle = css(at(12 + i, 8));
        c.fillRect(X - u / 2 + 0.7, y0 + 7, u - 1.4, 19);
      }
      c.strokeStyle = C.grid;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, y0 + 0.5);
      c.lineTo(W, y0 + 0.5);
      c.stroke();
      c.strokeStyle = C.k;
      c.lineWidth = 2.4;
      c.beginPath();
      for (let x = -2.2; x <= 2.2; x += 0.04) c.lineTo(...xy(x));
      c.stroke();
      for (let i = -3; i <= 3; i++) {
        const X = W / 2 + i * u,
          Y = y0 - k((X - cx) / u) * ky;
        c.strokeStyle = C.b;
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(X, y0);
        c.lineTo(X, Y);
        c.stroke();
        dot(c, X, Y, 4, C.b);
      }
      c.fillStyle = C.a;
      c.beginPath();
      c.moveTo(cx, y0 + 1);
      c.lineTo(cx - 6, y0 + 9);
      c.lineTo(cx + 6, y0 + 9);
      c.fill();
      label(c, '重み', 4, 15, C.k);
      label(c, '出力の画素', 4, H - 4, C.a);
      label(c, '元の画素', W - 4, H - 4, C.b, 'right');
    },
  };

  /* 4 画素の色に重みを掛けて足し、出力の色を作る */
  const LOW: Rgb = [74, 12, 20],
    HIGH: Rgb = [255, 190, 160];
  const sum: HowFig = {
    dur: 3,
    draw(c, t) {
      const vals = [0.9, 0.15, 0.85, 0.1],
        wts = [-0.07, 0.57, 0.57, -0.07],
        n = stepOf(t, 5),
        total = vals.reduce((a, v, i) => a + (n > i ? v * wts[i] : 0), 0),
        y0 = 88,
        h = 56;
      for (let i = 0; i < 4; i++) {
        const x = 5 + i * 32,
          on = n > i,
          q = mixRgb(LOW, HIGH, vals[i]);
        c.save();
        c.shadowColor = 'rgba(0,0,0,.45)';
        c.shadowBlur = 4;
        c.shadowOffsetY = 2;
        c.fillStyle = css(q);
        c.fillRect(x, 4, 27, 27);
        c.restore();
        if (on) {
          c.strokeStyle = wts[i] < 0 ? C.k : C.b;
          c.lineWidth = 2.4;
          c.strokeRect(x - 1, 3, 29, 29);
        }
        const v = (on ? vals[i] * wts[i] : vals[i]) * h;
        c.fillStyle = on ? (wts[i] < 0 ? C.k : C.b) : C.grid;
        c.fillRect(x + 2, v < 0 ? y0 : y0 - v, 23, Math.max(1.5, Math.abs(v)));
      }
      c.strokeStyle = C.grid;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, y0 + 0.5);
      c.lineTo(134, y0 + 0.5);
      c.stroke();
      c.fillStyle = C.ink;
      c.beginPath();
      c.moveTo(136, 45);
      c.lineTo(145, 51);
      c.lineTo(136, 57);
      c.fill();
      c.save();
      c.shadowColor = 'rgba(0,0,0,.5)';
      c.shadowBlur = 6;
      c.shadowOffsetY = 2;
      c.fillStyle = css(mixRgb(LOW, HIGH, Math.max(0, total)));
      c.fillRect(160, 4, 27, 27);
      c.restore();
      c.strokeStyle = C.a;
      c.lineWidth = 2.4;
      c.strokeRect(159, 3, 29, 29);
      /* 足した結果もバーの高さで見せる */
      c.fillStyle = C.a;
      c.fillRect(162, y0 - Math.max(0, total) * h, 23, Math.max(1.5, total * h));
      c.strokeStyle = C.grid;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(150, y0 + 0.5);
      c.lineTo(197, y0 + 0.5);
      c.stroke();
      label(c, n ? '値 × 重み' : '値', 6, H - 7, C.ink);
      label(c, total.toFixed(2), 173.5, H - 7, C.a, 'center');
    },
  };

  /* 5 横に 2 倍してから縦に 2 倍する。途中の横長の絵も実際の計算 */
  const twice = (hor: boolean, d: Px, w: number, h: number): Px => {
    const k = methodOf('catrom').k,
      W2 = hor ? w * 2 : w,
      H2 = hor ? h : h * 2,
      o: Px = new Uint8ClampedArray(W2 * H2 * 4);
    for (let y = 0; y < H2; y++)
      for (let x = 0; x < W2; x++) {
        const p = ((hor ? x : y) + 0.5) / 2 - 0.5,
          i0 = Math.floor(p) - 1,
          lim = (hor ? w : h) - 1;
        for (let ch = 0; ch < 4; ch++) {
          let v = 0;
          for (let i = i0; i < i0 + 4; i++) {
            const q = Math.min(lim, Math.max(0, i));
            v += k(i - p) * d[((hor ? y : q) * w + (hor ? q : x)) * 4 + ch];
          }
          o[(y * W2 + x) * 4 + ch] = v;
        }
      }
    return o;
  };
  const pass: HowFig = {
    dur: 3.3,
    draw(c, t) {
      const mid = keep('mid', () => canvasOf(twice(true, src().d, N, N), N * 2, N)),
        end = keep('end', () => canvasOf(twice(false, twice(true, src().d, N, N), N * 2, N), N * 2, N * 2)),
        a = Math.min(1, t * 2),
        b = Math.max(0, t * 2 - 1),
        s = 42,
        q = 84,
        x1 = W - q - 4;
      put(
        c,
        keep('src', () => whole(1, 'nearest')),
        10,
        6,
        s,
        s,
      );
      const rows = Math.max(1, Math.round(a * N)),
        hh = (rows * s) / N;
      c.fillStyle = css(col('grid'), 0.5);
      c.fillRect(10, 62, q, s);
      c.fillRect(x1, 20, q, q);
      c.imageSmoothingEnabled = false;
      c.drawImage(mid, 0, 0, N * 2, rows, 10, 62, q, hh);
      if (b === 0) {
        c.strokeStyle = C.b;
        c.lineWidth = 2;
        c.strokeRect(9, 62 + hh - s / N - 1, q + 2, s / N + 2);
      } else {
        const cols = Math.max(1, Math.round(b * N * 2)),
          ww = (cols * q) / (N * 2);
        c.drawImage(end, 0, 0, cols, N * 2, x1, 20, ww, q);
        if (b < 1) {
          c.strokeStyle = C.a;
          c.lineWidth = 2;
          c.strokeRect(x1 + ww - q / N / 2 - 1, 19, q / N / 2 + 2, q + 2);
        }
      }
      const tri = (x: number, y: number, r: number, f: string): void => {
        c.save();
        c.translate(x, y);
        c.rotate(r);
        c.fillStyle = f;
        c.beginPath();
        c.moveTo(5, 0);
        c.lineTo(-4, 6);
        c.lineTo(-4, -6);
        c.fill();
        c.restore();
      };
      tri(68, 42, Math.PI / 2, C.b);
      tri(107, 83, 0, C.a);
      label(c, '横に 2 倍', 10, H - 5, C.b);
      label(c, '縦に 2 倍', x1 + q / 2, H - 5, C.a, 'center');
    },
  };

  /* 6 細かい縞の絵を間引く。オンは平らな灰色、オフは元にない太い縞になる */
  const alias: HowFig = {
    dur: 3.2,
    draw(c, t) {
      const x0 = 44,
        gw = W - x0 - 4,
        n = 28,
        st = gw / n,
        per = st * 0.915,
        f = (x: number): number => 0.5 + 0.45 * Math.cos((TAU * x) / per),
        g = (v: number): string => css([v * 255, v * 252, v * 244]),
        rows = [
          { y: 46, on: true, name: 'オン', k: t * 2 },
          { y: 88, on: false, name: 'オフ', k: t * 2 - 1 },
        ];
      for (let x = 0; x < gw; x += 0.5) {
        c.fillStyle = g(f(x));
        c.fillRect(x0 + x, 4, 0.55, 32);
      }
      label(c, '元', 4, 25, C.b);
      for (const r of rows) {
        const m = r.k < 0 ? 0 : Math.round(Math.min(1, r.k) * n);
        c.fillStyle = css(col('grid'), 0.5);
        c.fillRect(x0, r.y, gw, 32);
        for (let i = 0; i < m; i++) {
          let v = f((i + 0.5) * st);
          if (r.on) {
            v = 0;
            for (let q = 0; q < 8; q++) v += f((i - 0.5 + (q + 0.5) / 4) * st) / 8;
          }
          c.fillStyle = g(v);
          c.fillRect(x0 + i * st, r.y, st + 0.4, 32);
        }
        if (m && m < n) {
          c.strokeStyle = C.a;
          c.lineWidth = 2;
          c.strokeRect(x0 + (m - 1) * st - 1, r.y - 1, st + 2, 34);
        }
        label(c, r.name, 4, r.y + 21, C.a);
      }
    },
  };

  /* 7 同じりんごを手法ごとに 3 倍にする。モアレだけは細かい輪の縮小 */
  const S7 = 47;
  let TILES: { label: string; k: HTMLCanvasElement }[] = [];
  const flaws: HowFig = {
    dur: 3.2,
    draw(c, t) {
      if (!TILES.length) {
        const cut = (i: Img, s: number, id: string): HTMLCanvasElement => {
          const o = Math.round((i.w * s - S7) / 2);
          return canvasOf(resample(i, s, methodOf(id), { x: o, y: o, w: S7, h: S7 }), S7, S7);
        };
        const rings = mkImg(
          200,
          200,
          paint(200, 200, (x, y) => {
            const v = 0.5 + 0.47 * Math.cos(((x - 54) ** 2 + (y - 54) ** 2) * 0.0065);
            return [v, v * 0.98, v * 0.94];
          }).d,
        );
        TILES = [
          { label: 'ジャギー', k: cut(src(), 3, 'nearest') },
          { label: 'ぼけ', k: cut(src(), 3, 'bspline') },
          { label: 'リンギング', k: cut(src(), 3, 'lanczos3') },
          { label: 'モアレ', k: cut(rings, 0.25, 'nearest') },
        ];
      }
      const on = stepOf(t, TILES.length + 1),
        gap = 5,
        ox = (W - (S7 * 4 + gap * 3)) / 2;
      c.font = '500 14px "Fira Mono",ui-monospace,Consolas,monospace';
      TILES.forEach((f, i) => {
        const x = ox + i * (S7 + gap),
          nw = c.measureText(f.label).width,
          nx = Math.min(W - 2 - nw / 2, Math.max(2 + nw / 2, x + S7 / 2));
        put(c, f.k, x, 14, S7, S7);
        if (i === on) {
          c.strokeStyle = C.o;
          c.lineWidth = 2.4;
          c.strokeRect(x - 1.5, 12.5, S7 + 3, S7 + 3);
        }
        label(c, f.label, nx, 14 + S7 + (i % 2 ? 42 : 21), i === on ? C.o : C.ink, 'center');
      });
    },
  };
  return [grid, pick, kernel, sum, pass, alias, flaws];
}

/** しくみの図を動かす */
export function mountMech(host: HTMLElement): void {
  mountHowAnim(host, figs(), {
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
