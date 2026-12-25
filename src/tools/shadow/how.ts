/**
 * しくみの枠の 9 つの図（172 × 104）。文は steps.ts にある。
 * 影になる範囲は、どの図も断面のシャドウマップ（section.ts）を実際に引いて決める。
 * 黄は光の届く所、青は影、灰は物と案内の線。止まっているときは完成した絵で、図を押すと初めから順に進む
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { type Beam, type Face, Map1, type P2, penumbra } from './section';

type G = CanvasRenderingContext2D;
const W = 172,
  H = 104;
/** テーマの色（prepare で読む） */
const C = { sun: '', dark: '', ink: '', solid: '', bg: '', mark: '' };
const FONT = '500 11px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif';
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 1 周の a から b までの間の進み */
const part = (k: number, a: number, b: number): number => clamp((k - a) / (b - a));

/* ---------- 線と文字 ---------- */
/** 点は左下が原点 */
function line(g: G, ps: readonly P2[], col: string, w = 1.5, dash: readonly number[] = []): void {
  g.beginPath();
  for (const [x, y] of ps) g.lineTo(x, H - y);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.setLineDash([...dash]);
  g.stroke();
  g.setLineDash([]);
}
function area(g: G, ps: readonly P2[], col: string): void {
  g.beginPath();
  for (const [x, y] of ps) g.lineTo(x, H - y);
  g.closePath();
  g.fillStyle = col;
  g.fill();
}
function text(g: G, s: string, x: number, y: number, col = C.ink, al: CanvasTextAlign = 'center'): void {
  g.font = FONT;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.fillStyle = col;
  g.fillText(s, x, H - y);
}
function spot(g: G, [x, y]: P2, col: string, r = 3.4): void {
  g.beginPath();
  g.arc(x, H - y, r, 0, 7);
  g.fillStyle = col;
  g.fill();
  g.strokeStyle = C.bg;
  g.lineWidth = 1.2;
  g.stroke();
}
const lerp = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** 矢印。t は伸びた割合 */
function arrow(g: G, a: P2, b0: P2, col: string, t = 1): void {
  if (t <= 0) return;
  const b = lerp(a, b0, t),
    L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
    d: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
    c: P2 = [b[0] - d[0] * 5, b[1] - d[1] * 5];
  line(g, [a, c], col, 1.6);
  area(g, [b, [c[0] - d[1] * 3, c[1] + d[0] * 3], [c[0] + d[1] * 3, c[1] - d[0] * 3]], col);
}
/** 光源のある向きを示す丸と光芒 */
function sun(g: G, x: number, y: number): void {
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    line(
      g,
      [
        [x + 7.5 * Math.cos(a), y + 7.5 * Math.sin(a)],
        [x + 10.5 * Math.cos(a), y + 10.5 * Math.sin(a)],
      ],
      C.sun,
    );
  }
  g.beginPath();
  g.arc(x, H - y, 5, 0, 7);
  g.fillStyle = C.sun;
  g.fill();
}
/** #rrggbb の 2 色を混ぜる。t = 0 が a */
function mix(a: string, b: string, t: number): string {
  const at = (c: string, i: number): number => Number.parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t)).join(' ')})`;
}
/** 面を細かく分け、光の届く割合 at(x) で塗り分ける。w は厚さ */
function floor(g: G, y: number, x0: number, x1: number, at: (x: number) => number, w = 4): void {
  const d = 0.5;
  for (let x = x0; x < x1; x += d) {
    g.fillStyle = mix(C.dark, C.sun, at(x + d / 2));
    g.fillRect(x, H - y, x1 - x, w);
  }
}

/* ---------- 床に立てた板の断面（1〜3・7） ---------- */
const FY = 22,
  BX = 84,
  BW = 5,
  BH = 46;
const BOARD: readonly Face[] = [
  [
    [-200, FY],
    [400, FY],
  ],
  [
    [BX, FY],
    [BX, FY + BH],
  ],
  [
    [BX, FY + BH],
    [BX + BW, FY + BH],
  ],
  [
    [BX + BW, FY],
    [BX + BW, FY + BH],
  ],
];
const beam = (n: number): Beam => ({ el: 42, at: [86, 34], cover: 70, n, from: 55 });
const FINE = new Map1(beam(400), BOARD),
  ROW = new Map1(beam(13), BOARD);
const board = (g: G): void =>
  area(
    g,
    [
      [BX, FY],
      [BX, FY + BH],
      [BX + BW, FY + BH],
      [BX + BW, FY],
    ],
    C.solid,
  );
const edge = (g: G): void =>
  line(
    g,
    [
      [BX, FY],
      [BX, FY + BH],
      [BX + BW, FY + BH],
    ],
    C.sun,
    2,
  );
/** 深度の色。近いほど明るい（映像の「深度」と同じ 3 色） */
const RAMP = [
  [255, 242, 209],
  [107, 153, 173],
  [18, 33, 61],
];
function tint(z: number): string {
  const k = clamp((z - 26) / 62) * 2,
    i = k < 1 ? 0 : 1;
  return `rgb(${RAMP[i].map((v, j) => Math.round(v + (RAMP[i + 1][j] - v) * (k - i))).join(' ')})`;
}
/** シャドウマップの画素の列。m 個目まで色を付ける */
function cells(g: G, m: Map1, upto: number, only = -1): void {
  const h = m.px / 2;
  m.z.forEach((z, i) => {
    const s = m.mid(i),
      q: P2[] = [m.point(s - h, 0), m.point(s + h, 0), m.point(s + h, -9), m.point(s - h, -9)];
    if (i < upto && (only < 0 || only === i)) area(g, q, tint(z));
    line(g, [...q, q[0]], C.ink, only === i ? 1.8 : 0.9);
  });
}

function seen(g: G, k: number): void {
  const n = 11,
    rays = new Map1({ ...beam(n), cover: 104, from: 78 }, BOARD);
  sun(g, 16, 88);
  rays.z.forEach((z, i) => {
    const t = part(k, 0.04 + i * 0.03, 0.4 + i * 0.03),
      s = rays.mid(i);
    if (t > 0) line(g, [rays.point(s, 2), lerp(rays.point(s, 2), rays.point(s, z), t)], C.sun, 1.2);
  });
  board(g);
  const on = part(k, 0.55, 0.85);
  floor(g, FY, 6, W - 6, (x) => (FINE.lit([x, FY], 0.5) ? 1 : 1 - on));
  edge(g);
  if (on > 0.5) text(g, '影', 118, 9, C.dark);
}
function record(g: G, k: number): void {
  const n = ROW.b.n,
    at = k * (n + 1);
  ROW.z.forEach((z, i) => {
    const t = clamp(at - i),
      s = ROW.mid(i);
    if (t > 0) line(g, [ROW.point(s, 0), lerp(ROW.point(s, 0), ROW.point(s, z), t)], C.sun, 1.2);
  });
  board(g);
  floor(g, FY, 6, W - 6, () => 1);
  edge(g);
  cells(g, ROW, at);
  text(g, 'シャドウマップ', W - 6, 94, C.ink, 'right');
}
/** 比べる点と、その画素に記録した深度 */
const PT: P2 = [118, FY];
function compare(g: G, k: number): void {
  const i = ROW.texel(PT),
    s = ROW.where(PT).s,
    z = ROW.z[i],
    d = ROW.where(PT).d;
  board(g);
  floor(g, FY, 6, W - 6, (x) => (FINE.lit([x, FY], 0.5) ? 1 : 0));
  edge(g);
  cells(g, ROW, ROW.b.n, i);
  arrow(g, ROW.point(s - 3, 0), ROW.point(s - 3, d), C.dark, part(k, 0.4, 0.75));
  arrow(g, ROW.point(s + 2.4, 0), ROW.point(s + 2.4, z), C.mark, part(k, 0.08, 0.35));
  spot(g, PT, C.dark, 4);
  if (k > 0.35) text(g, '記録した深度', W - 6, 82, C.mark, 'right');
  if (k > 0.75) text(g, '点の深度', W - 6, 44, C.dark, 'right');
}

/* ---------- 真上から見た影（4） ---------- */
function jag(g: G, k: number): void {
  const px = 13,
    a = 0.4,
    cos = Math.cos(a),
    sin = Math.sin(a),
    c: P2 = [W / 2, H / 2],
    r = 38,
    N = 5;
  g.fillStyle = C.sun;
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(c[0], c[1]);
  g.rotate(a);
  /* 画素の中央が本当の影の中にあれば、画素の全体が影になる */
  let q = 0;
  for (let y = -N; y <= N; y++)
    for (let x = -N - 3; x <= N + 3; x++) {
      q++;
      if (Math.hypot((x + 0.3) * px, (y + 0.4) * px) >= r || q > k * (2 * N + 1) * (2 * N + 7) * 1.05) continue;
      g.fillStyle = C.dark;
      g.fillRect((x - 0.2) * px, (y - 0.1) * px, px + 0.3, px + 0.3);
    }
  g.restore();
  for (let i = -8; i <= 8; i++) {
    const u = (i - 0.2) * px,
      v = (i - 0.1) * px,
      p = (s: number, t: number): P2 => [c[0] + s * cos - t * sin, H - (c[1] + s * sin + t * cos)];
    g.globalAlpha = 0.35;
    line(g, [p(u, -130), p(u, 130)], C.bg, 0.8);
    line(g, [p(-130, v), p(130, v)], C.bg, 0.8);
    g.globalAlpha = 1;
  }
  g.beginPath();
  g.arc(c[0], c[1], r, 0, 7);
  g.strokeStyle = C.mark;
  g.lineWidth = 1.6;
  g.setLineDash([4, 3]);
  g.stroke();
  g.setLineDash([]);
}

/* ---------- 床の拡大（5・6） ---------- */
const GY = 34;
const ZOOM = new Map1({ el: 50, at: [86, GY], cover: 132, n: 5, from: 60 }, [
  [
    [-400, GY],
    [600, GY],
  ],
]);
/** 画素の境目と、画素ごとに記録した深度の位置 */
function steps(g: G, k = 1): void {
  const { b, px } = ZOOM,
    h = b.cover / 2;
  g.globalAlpha = 0.55;
  for (let i = 0; i <= b.n; i++) line(g, [ZOOM.point(i * px - h, -22), ZOOM.point(i * px - h, 72)], C.ink, 0.8, [3, 3]);
  g.globalAlpha = 1;
  ZOOM.z.forEach((z, i) => {
    if (k * (b.n + 0.5) < i + 0.5) return;
    const s = ZOOM.mid(i);
    line(g, [ZOOM.point(s - px / 2, z), ZOOM.point(s + px / 2, z)], C.mark, 2.4);
  });
}
/** 幅を示す画素 */
const PXI = 4;
function acne(g: G, k: number): void {
  const on = part(k, 0.55, 0.9);
  floor(g, GY, 0, W, (x) => (ZOOM.lit([x, GY]) ? 1 : 1 - on), 9);
  steps(g, part(k, 0, 0.5));
  /* 1 画素の幅を、点線の間に示す */
  const s = ZOOM.mid(PXI),
    h = ZOOM.px / 2,
    a = ZOOM.point(s - h, 46),
    b = ZOOM.point(s + h, 46);
  line(g, [a, b], C.ink, 1.6);
  text(g, '1 画素', Math.max(a[0], b[0]) + 5, Math.max(a[1], b[1]) - 2, C.ink, 'left');
  text(g, '記録した深度', W / 2, 11, C.mark);
}
/** しま模様が消える大きさ */
const ENOUGH = 11.5;
function bias(g: G, k: number): void {
  const b = ENOUGH * part(k, 0.1, 0.8);
  floor(g, GY, 0, W, (x) => (ZOOM.lit([x, GY], b) ? 1 : 0), 9);
  steps(g);
  /* バイアスを引いた深度は、床を光源の側へずらした所になる */
  const at = (x: number): P2 => [x + ZOOM.l[0] * b, GY + ZOOM.l[1] * b];
  line(g, [at(-20), at(W + 20)], C.ink, 1.3, [5, 3]);
  if (b > 7) for (const x of [36, 88, 140]) arrow(g, [x, GY], at(x), C.ink);
  text(g, 'バイアス', W / 2, 11, C.ink);
}

function pan(g: G, k: number): void {
  const b = 34 * part(k, 0.1, 0.8);
  floor(g, FY, 6, W - 6, (x) => (x < BX + BW || FINE.lit([x, FY], b + 0.5) ? 1 : 0));
  board(g);
  edge(g);
  if (b < 9) return;
  /* 点から光源の側へバイアスの長さを取ると、影の始まりではちょうど板に届く */
  const to: P2 = [BX, FY + b * FINE.l[1]],
    from: P2 = [BX - b * FINE.l[0], FY];
  arrow(g, from, to, C.ink);
  if (k > 0.75) text(g, 'バイアス', from[0] - 2, to[1] + 6, C.ink, 'left');
}

/* ---------- 縁をならす（8・9） ---------- */
function pcf(g: G, k: number): void {
  const n = 13,
    px = 12,
    x0 = (W - n * px) / 2,
    y0 = 14,
    h = 22,
    y1 = 66,
    KERN = 5,
    hit = (i: number): number => (i < 6 ? 1 : 0),
    at = x0 + (KERN / 2) * px + part(k, 0.05, 0.85) * (n - KERN) * px;
  for (let i = 0; i < n; i++) {
    g.fillStyle = hit(i) ? C.sun : C.dark;
    g.fillRect(x0 + i * px, y0, px - 1, h);
  }
  /* 範囲の中の画素を、重なった幅の重みで平均する */
  const mean = (x: number): number => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(x - (KERN / 2) * px, x0 + i * px),
        b = Math.min(x + (KERN / 2) * px, x0 + (i + 1) * px);
      if (b > a) s += (b - a) * hit(i);
    }
    return s / (KERN * px);
  };
  const from = x0 + (KERN / 2) * px;
  floor(g, H - y1, from, Math.max(from, at), mean, h);
  g.strokeStyle = C.ink;
  g.lineWidth = 1;
  g.strokeRect(from, y1, (n - KERN) * px, h);
  const a: P2 = [at - (KERN / 2) * px, H - y0 - h - 4],
    b: P2 = [at + (KERN / 2) * px, a[1]];
  line(g, [[a[0], a[1] + 4], a, b, [b[0], b[1] + 4]], C.mark, 1.8);
  arrow(g, [at, a[1]], [at, H - y1 + 1], C.mark);
  text(g, '平均', at - 10, (H - y1 + a[1]) / 2, C.mark, 'right');
}
/** 光源の高さと幅、床の高さ */
const LY = 92,
  LW = 26,
  SY = 17;
function pcss(g: G, k: number): void {
  const one = (x: number, y: number, x0: number, x1: number): void => {
    const t = part(k, 0, 0.5),
      w = penumbra(LW, LY - y, LY - SY),
      e = x + 2;
    /* 遮る物の右端を通る 2 本の光が、半影の両端を決める */
    floor(g, SY, x0, x1, (q) => {
      const u = (q - (e - w / 2)) / w;
      return clamp(t < 1 ? (q > e ? 1 : 0) : u);
    });
    for (const s of [-1, 1]) {
      const L: P2 = [e + (s * LW) / 2, LY],
        F: P2 = [e - (s * w) / 2, SY];
      line(g, [L, lerp(L, F, t)], C.sun, 1.2);
    }
    area(
      g,
      [
        [x0, y - 2],
        [e, y - 2],
        [e, y + 2],
        [x0, y + 2],
      ],
      C.solid,
    );
    line(
      g,
      [
        [e - LW / 2, LY],
        [e + LW / 2, LY],
      ],
      C.sun,
      4,
    );
    if (k > 0.55)
      line(
        g,
        [
          [e - w / 2, SY - 10],
          [e + w / 2, SY - 10],
        ],
        C.mark,
        2,
      );
  };
  one(42, 32, 6, 82);
  one(124, 62, 90, W - 4);
  if (k > 0.55) text(g, 'ぼけ', W - 2, 7, C.mark, 'right');
}

const FIGS: readonly HowFig[] = [
  { draw: seen, dur: 2.6 },
  { draw: record, dur: 3.2 },
  { draw: compare, dur: 3 },
  { draw: jag, dur: 2.4 },
  { draw: acne, dur: 3 },
  { draw: bias, dur: 2.6 },
  { draw: pan, dur: 2.6 },
  { draw: pcf, dur: 3 },
  { draw: pcss, dur: 2.4 },
];
export function mountHow(host: HTMLElement): void {
  mountHowAnim(host, FIGS, {
    w: W,
    h: H,
    zoom: 1.5,
    prepare() {
      const v = cssVars(host);
      Object.assign(C, {
        sun: v('--shd-sun'),
        dark: v('--shd-dark'),
        ink: v('--screen-ink'),
        solid: v('--shd-solid'),
        bg: v('--screen'),
        mark: v('--accent'),
      });
    },
  });
}
