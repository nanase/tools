/**
 * 指板の図: 真上から見た、濃い木の指板・金属のフレット・真珠貝のポジションマーク。
 * 動かない部分（ヘッド・指板・フレット・番号）は大きさか配色が変わったときだけ別の canvas に描き、
 * 弦・止める所・押さえる指・弾いた所の輪を毎コマ重ねる。素材の色は配色によらない
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { mulberry32 } from '@lib/num/rng';
import { TAU } from './filters';
import type { Snap } from './proc';
import type { Flash, FretGeom } from './view';

type G = CanvasRenderingContext2D;
/** 弦の太さ [px]（1 弦から）。4〜6 弦は巻弦 */
const THICK = [1.5, 1.8, 2.3, 3, 3.7, 4.5],
  WOUND = 3;
/** 振動と弾いた点の色と縁・押さえる指。木の上でも金属の上でも見える色 */
const VIB = '#ffcf4a',
  VIB_EDGE = '#3a1f0c',
  FINGER = '#e2571a';
const SANS = 'system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif',
  MONO = '"Fira Mono",ui-monospace,Consolas,monospace';
/** 指板の縁と外側の弦の間 */
const PAD = 11;

function text(g: G, s: string, x: number, y: number, col: string, font: string, al: CanvasTextAlign = 'center'): void {
  g.font = font;
  g.fillStyle = col;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.fillText(s, x, y);
}
const grad = (g: G, y0: number, y1: number, l: readonly (readonly [number, string])[]): CanvasGradient => {
  const q = g.createLinearGradient(0, y0, 0, y1);
  for (const [t, c] of l) q.addColorStop(t, c);
  return q;
};
const rr = (g: G, x: number, y: number, w: number, h: number, r: number): void => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};
const midOf = (F: FretGeom, n: number) => (F.fx(n - 1) + F.fx(n)) / 2;
/** ポジションマークの半径。狭い画面ではフレットの間に収める */
const dotR = (F: FretGeom, n: number, r: number) => Math.min(r, (F.fx(n) - F.fx(n - 1)) * 0.3);
/** フレットの太さの倍率（狭い画面では細くする） */
const fretK = (F: FretGeom) => Math.min(1, (F.fx(15) - F.fx(14)) / 18);

/** 木目: 横に走る細い線 */
function grain(g: G, x0: number, x1: number, y0: number, y1: number, n: number, dark: string, light: string): void {
  const rnd = mulberry32(11);
  g.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    const x = x0 + rnd() * (x1 - x0) - 60,
      y = y0 + rnd() * (y1 - y0),
      l = 60 + 220 * rnd();
    g.strokeStyle = rnd() < 0.72 ? dark : light;
    g.globalAlpha = 0.12 + 0.3 * rnd();
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + l / 2, y + 4 * (rnd() - 0.5), x + l, y + 2 * (rnd() - 0.5));
    g.stroke();
  }
  g.globalAlpha = 1;
}
/** ポジションマークの位置 */
const DOTS: readonly (readonly [number, number])[] = [3, 5, 7, 9, 12, 12, 15].map(
  (n, i) => [n, n === 12 ? (i === 4 ? -0.2 : 0.2) : 0] as const,
);

/* ---------- 動かない部分 ---------- */
function board(g: G, w: number, h: number, F: FretGeom, ink: string): void {
  const t = F.y0 - PAD,
    b = F.y1 + PAD,
    x0 = F.x0;
  /* ヘッド: ナットの左に明るい木。先は図の外 */
  g.fillStyle = grad(g, t, b, [
    [0, '#c99a5c'],
    [0.5, '#d6a96a'],
    [1, '#a5763e'],
  ]);
  g.fillRect(0, t - 2, x0, b - t + 4);
  g.save();
  g.beginPath();
  g.rect(0, t - 2, x0, b - t + 4);
  g.clip();
  grain(g, 0, x0, t, b, 16, '#7a4f22', '#efcb92');
  g.restore();
  /* 指板 */
  g.fillStyle = grad(g, t, b, [
    [0, '#6b4634'],
    [0.12, '#5d3c2c'],
    [0.85, '#50321f'],
    [1, '#33200f'],
  ]);
  g.fillRect(x0, t, w - x0, b - t);
  g.save();
  g.beginPath();
  g.rect(x0, t, w - x0, b - t);
  g.clip();
  grain(g, x0, w, t, b, 150, '#25150c', '#94694c');
  g.restore();
  /* 真珠貝の丸印 */
  for (const [n, dy] of DOTS) {
    const x = midOf(F, n),
      y = (F.y0 + F.y1) / 2 + dy * (F.y1 - F.y0),
      q = g.createLinearGradient(x - 6, y - 6, x + 6, y + 6);
    q.addColorStop(0, '#f3efe2');
    q.addColorStop(0.5, '#c9d2cc');
    q.addColorStop(1, '#e6dccb');
    g.fillStyle = q;
    g.beginPath();
    g.arc(x, y, dotR(F, n, 5.6), 0, TAU);
    g.fill();
  }
  /* フレット: 丸い山の金属の棒と、右に落ちる影 */
  for (let n = 1; n <= 15; n++) {
    const x = F.fx(n),
      k = fretK(F),
      q = g.createLinearGradient(x - 2 * k, 0, x + 2 * k, 0);
    q.addColorStop(0, '#74797c');
    q.addColorStop(0.4, '#d9dcdc');
    q.addColorStop(1, '#7f8487');
    g.fillStyle = 'rgb(0 0 0 / .4)';
    g.fillRect(x + 1.5 * k, t, 2.6 * k, b - t);
    g.fillStyle = q;
    g.fillRect(x - 1.8 * k, t + 0.5, 3.6 * k, b - t - 1);
  }
  /* ナット: 牛骨 */
  g.fillStyle = 'rgb(0 0 0 / .4)';
  g.fillRect(x0 + 2, t, 3.5, b - t);
  g.fillStyle = grad(g, t, b, [
    [0, '#f6eed8'],
    [1, '#cdc0a0'],
  ]);
  rr(g, x0 - 5, t - 1, 8, b - t + 2, 2);
  g.fill();
  for (const n of [3, 5, 7, 9, 12, 15]) text(g, String(n), midOf(F, n), h - 7, ink, `500 12px ${MONO}`);
}
/** 動かない部分を描いた canvas（大きさ・画素比・配色が同じ間は使い回す） */
let still: { key: string; cv: HTMLCanvasElement } | null = null;
function stillOf(w: number, h: number, F: FretGeom, ink: string): HTMLCanvasElement {
  const pr = pixelRatio(3),
    key = `${w}:${h}:${pr}:${ink}`;
  if (still?.key === key) return still.cv;
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * pr);
  cv.height = Math.round(h * pr);
  const g = cv.getContext('2d') as G;
  g.scale(pr, pr);
  board(g, w, h, F, ink);
  still = { key, cv };
  return cv;
}

/* ---------- 弦 ---------- */
/** 弾いた所の輪の時間 [ms] */
const RIP_MS = 350;
export function paintFret(
  cv: HTMLCanvasElement,
  F: FretGeom,
  sn: Snap | null,
  glow: Float64Array,
  flash: Flash[],
  now: number,
  label: { s: string; short: string; ink: string; key: string },
  frets: number,
): void {
  const w = cv.clientWidth,
    h = cv.clientHeight;
  /* 消えた輪は、図を閉じている間も除く */
  for (let i = flash.length - 1; i >= 0; i--) if (now - flash[i].at > RIP_MS) flash.splice(i, 1);
  /* 閉じている間は大きさがない */
  if (w < 120 || h < 80) return;
  const g = fitContext(cv, w, h, pixelRatio(3)) as G,
    /* 弦の浮き: 影を落とす距離 */
    lift = 3.4;
  g.clearRect(0, 0, w, h);
  g.drawImage(stillOf(w, h, F, label.ink), 0, 0, w, h);
  /* 1: すべての影 → 2: 弦 → 3: 指 の順に重ねる */
  const S = Array.from({ length: 6 }, (_, si) => {
    const v = sn?.str[si] ?? null,
      fr = v ? Math.min(frets, v.fret) : 0,
      /* 図の右の端より先のフレット（移調 +9 で 24 まで）は、指も弦の揺れも見えないので番号のランプだけにする */
      seen = !v || v.fret <= frets,
      amp = seen ? glow[si] : 0,
      on = !!v && glow[si] > 0.02,
      y = F.sy(si),
      /* チョーキング: 1〜3 弦は太い弦の側へ、4〜6 弦は細い弦の側へ押す */
      push = on && v && fr && seen ? Math.max(-7, Math.min(7, v.bend * 3.5)) * (si < 3 ? 1 : -1) : 0,
      xs = fr ? F.fx(fr) : F.x0,
      xp = fr ? midOf(F, fr) + 2 : F.x0;
    return { v, amp, fr, seen, on, y, push, xs, xp, xe: F.mute - 1 };
  });
  const run = (q: (typeof S)[number], si: number, k: number): void => {
    /* k: 0 は止まった形、1 は今の振れ */
    g.beginPath();
    g.moveTo(0, q.y);
    g.lineTo(F.x0, q.y);
    if (q.fr) g.lineTo(q.xp, q.y + q.push);
    for (let x = q.xs; x <= q.xe; x += 4) {
      const u = (x - q.xs) / (q.xe - q.xs);
      g.lineTo(x, q.y + q.push * (1 - u) + k * q.amp * 5 * Math.sin(Math.PI * u) * Math.sin(now / 9 + si));
    }
    /* 止める所の先は、駒まで続く動かない弦 */
    g.lineTo(q.xe, q.y);
    g.lineTo(w, q.y);
  };
  g.lineJoin = 'round';
  S.forEach((q, si) => {
    g.save();
    g.translate(1, lift);
    run(q, si, 1);
    g.strokeStyle = 'rgb(0 0 0 / .45)';
    g.lineWidth = THICK[si];
    g.stroke();
    g.restore();
  });
  S.forEach((q, si) => {
    const t = THICK[si];
    run(q, si, 1);
    g.strokeStyle = '#4b5155';
    g.lineWidth = t + 0.8;
    g.stroke();
    g.strokeStyle = si < WOUND ? '#c6cbcd' : '#a9a294';
    g.lineWidth = t;
    g.stroke();
    if (si >= WOUND) {
      g.setLineDash([1.1, 1.1]);
      g.strokeStyle = '#6a6459';
      g.stroke();
      g.setLineDash([]);
    }
    g.save();
    g.translate(0, -t * 0.22);
    g.strokeStyle = 'rgb(255 255 255 / .7)';
    g.lineWidth = Math.max(0.6, t * 0.26);
    g.stroke();
    g.restore();
    const a = Math.min(1, q.amp * 6);
    if (a < 0.02) return;
    /* 振れの幅を薄く塗り、今の形を黄色で重ねる */
    g.globalAlpha = 0.3 * a;
    g.fillStyle = VIB;
    g.beginPath();
    for (const s of [1, -1])
      for (let i = 0; i <= 40; i++) {
        const u = s > 0 ? i / 40 : 1 - i / 40;
        g.lineTo(q.xs + u * (q.xe - q.xs), q.y + q.push * (1 - u) + s * (q.amp * 5 * Math.sin(Math.PI * u) + t / 2));
      }
    g.fill();
    g.save();
    g.beginPath();
    g.rect(q.xs, 0, q.xe - q.xs, h);
    g.clip();
    g.globalAlpha = a;
    run(q, si, 1);
    g.strokeStyle = VIB_EDGE;
    g.lineWidth = t + 2;
    g.stroke();
    g.strokeStyle = VIB;
    g.lineWidth = t;
    g.stroke();
    g.restore();
    g.globalAlpha = 1;
  });
  /* 弦を止める所: 中が空の四角（押すと弦を止める） */
  for (const q of S) {
    rr(g, F.mute, q.y - 7.5, 15, 15, 3);
    g.fillStyle = '#2a1b13';
    g.fill();
    g.strokeStyle = '#e6d6b4';
    g.lineWidth = 1.5;
    g.stroke();
  }
  /* 弦の番号のランプ: 鳴っている間だけ点く */
  S.forEach((q, si) => {
    const r = 8.5;
    g.fillStyle = q.on ? FINGER : '#4a3426';
    g.beginPath();
    g.arc(18, q.y, r, 0, TAU);
    g.fill();
    text(g, String(si + 1), 18, q.y + 0.5, '#fff6e2', `700 12px ${MONO}`);
  });
  S.forEach((q) => {
    if (!q.on || !q.v) return;
    if (q.fr && q.seen) {
      const x = midOf(F, q.fr),
        y = q.y + q.push;
      g.fillStyle = FINGER;
      g.beginPath();
      g.arc(x, y, 8, 0, TAU);
      g.fill();
      g.strokeStyle = '#fff3da';
      g.lineWidth = 1.5;
      g.stroke();
    }
    if (Math.abs(q.v.bend) > 0.05) {
      const s = `+${q.v.bend.toFixed(1)}`,
        x = midOf(F, Math.max(1, q.fr)),
        /* 隣の弦とのすき間に置く。1 弦は下へ */
        y = q.y + q.push + (S.indexOf(q) ? -1 : 1) * 18;
      g.fillStyle = 'rgb(20 12 6 / .8)';
      rr(g, x - 15, y - 7, 30, 14, 4);
      g.fill();
      text(g, s, x, y + 0.5, VIB, `700 12px ${MONO}`);
    }
  });
  for (const f of flash) {
    const a = (now - f.at) / RIP_MS;
    /* 弾いた所: 隣の弦の振動に重ならない小さな輪（ギターのページと同じ） */
    const x = f.fr ? midOf(F, Math.min(frets, f.fr)) : F.x0 + 14;
    g.globalAlpha = 1 - a;
    g.beginPath();
    g.arc(x, F.sy(f.si) + S[f.si].push, 9 + 3 * Math.sqrt(a), 0, TAU);
    g.strokeStyle = VIB_EDGE;
    g.lineWidth = 4;
    g.stroke();
    g.strokeStyle = VIB;
    g.lineWidth = 2;
    g.stroke();
    g.globalAlpha = 1;
  }
  /* 移調: 左下。狭いときは短くする */
  if (label.s) {
    const font = `700 13px ${SANS}`,
      y = h - 7;
    g.font = font;
    const fit = 8 + g.measureText(label.s).width < midOf(F, 3) - 12;
    text(g, fit ? label.s : label.short, 8, y, label.key, font, 'left');
  }
}
