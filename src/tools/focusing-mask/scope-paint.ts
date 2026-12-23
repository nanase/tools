/** 光の通り道の図の部品: 描く条件、文字と塗り、光束、センサに当たる所、焦点の付近の拡大 */
import { type Beam, type BeamPoly, beam, hitSpan, near, type P2, shared, type Tube, widen } from './light-path';
import type { Mask, Scope } from './mask';

export interface FigIn {
  t: Tube;
  sc: Scope;
  m: Mask;
  beams: readonly Beam[];
  /** 区画ごとの、上の光束に入るか。開口の点 (x, y) ではどちらか */
  tops: readonly boolean[];
  upper(x: number, y: number): boolean;
  /** 焦点からのセンサのずれ（−1〜1、奥が正） */
  z: number;
  /** 図の 1 単位の CSS の px */
  css: number;
  /** ピントで変わらない部分を描く。鍵 key が同じ間は絵を取っておき、貼るだけにする */
  still(id: 'tube' | 'front', key: string, g: G, draw: (g: G) => void): void;
}

const SANS = 'system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
export type G = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;
/** 上の区画を通る光と、下の区画を通る光の色（赤・緑・青） */
export const UPPER = [242, 194, 48] as const,
  LOWER = [82, 196, 221] as const;
export const colorOf = (b: Beam) => (b.top ? UPPER : LOWER).join();

/** 点の列をつなぐ折れ線 */
export function trace(g: G, ps: readonly P2[]): void {
  g.beginPath();
  for (const p of ps) g.lineTo(p[0], p[1]);
}
export function fill(g: G, c: string | CanvasGradient | CanvasPattern, ps: readonly P2[]): void {
  trace(g, ps);
  g.closePath();
  g.fillStyle = c;
  g.fill();
}
export function rect(g: G, c: string | CanvasGradient, x0: number, y0: number, x1: number, y1: number, r = 0): void {
  g.beginPath();
  g.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), r);
  g.fillStyle = c;
  g.fill();
}
/** 縦（上から下）のグラデーション */
export function lin(g: G, x0: number, y0: number, x1: number, y1: number, ...st: [number, string][]): CanvasGradient {
  const q = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of st) q.addColorStop(o, c);
  return q;
}

export function text(g: G, f: FigIn, s: string, x: number, y: number, al: CanvasTextAlign = 'center'): void {
  const fs = Math.max(11, 11 / f.css);
  g.font = `600 ${fs}px ${SANS}`;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(8,9,10,.75)';
  g.lineWidth = fs * 0.28;
  g.strokeText(s, x, y);
  g.fillStyle = '#e6e8e4';
  g.fillText(s, x, y);
}

/** 光束を塗る。集まる所ほど明るくする。センサの先は薄く残す */
export function drawBeams(g: G, f: FigIn): void {
  const { t } = f,
    s = f.z * t.trav;
  g.save();
  g.globalCompositeOperation = 'screen';
  for (const b of f.beams) {
    const c = colorOf(b),
      p: BeamPoly = beam(t, b.y0, b.y1);
    p.legs.forEach((q, i) => {
      fill(g, `rgba(${c},${i ? 0.19 : t.form === 'refr' ? 0.245 : 0.12})`, q);
    });
    /* 最後の区間: 焦点へ向かって明るく */
    const a = near(t, 0, -t.L),
      at = near(t, 0, 0);
    const gr = lin(g, a[0], a[1], at[0], at[1], [0, `rgba(${c},.26)`], [0.7, `rgba(${c},.4)`], [1, `rgba(${c},.65)`]);
    fill(g, gr, p.tail(null, s));
    fill(g, `rgba(${c},.16)`, p.tail(s, Math.min(t.trav * 1.12, s + (t.up ? 22 : 27))));
  }
  g.restore();
}

/**
 * センサに当たる所（線分）。w は線の太さ、min は見えなくならないための長さの下限（光軸に直角な向き、図の座標）。
 * 2 色が同じ所に当たるときは、太さを半分ずつにして並べる
 */
export function hits(g: G, f: FigIn, w: number, tr: (q: number, d: number) => P2, min = 1): void {
  const s = f.z * f.t.trav,
    of = (top: boolean) => f.beams.filter((b) => b.top === top).map((b) => widen(hitSpan(f.t, b, s), min)),
    U = of(true),
    L = of(false),
    draw = (L: readonly P2[], c: readonly number[], w: number, off = 0) => {
      g.strokeStyle = `rgb(${c})`;
      g.lineWidth = w;
      for (const [a, b] of L) {
        const p = tr(a, s),
          q = tr(b, s),
          k = off / Math.hypot(q[0] - p[0], q[1] - p[1]),
          dx = (q[1] - p[1]) * k,
          dy = (p[0] - q[0]) * k;
        g.beginPath();
        g.moveTo(p[0] + dx, p[1] + dy);
        g.lineTo(q[0] + dx, q[1] + dy);
        g.stroke();
      }
    };
  g.lineCap = 'butt';
  draw(U, UPPER, w);
  draw(L, LOWER, w);
  draw(shared(U, L), UPPER, w / 2, -w / 4);
}

/** 焦点の位置の点線。明るい鏡筒の上でも見えるよう、暗い線を下に敷く。原点は焦点、光の向きは右 */
export function focusLine(g: G, a: number, b: number): void {
  g.setLineDash([2, 3]);
  for (const [c, w] of [
    ['rgba(12,16,20,.75)', 3],
    ['rgba(236,240,236,.95)', 1.3],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(0, a);
    g.lineTo(0, b);
    g.stroke();
  }
  g.setLineDash([]);
}

/** センサの付近の拡大: 中心 c・半径 r の円。光の向きは図と同じで、光軸に直角な向きだけを大きく伸ばす */
export function loupe(g: G, f: FigIn, c: P2, r: number): void {
  const { t } = f,
    ring = '#aab3b8',
    a = (r * 0.8) / t.trav,
    b = (r * 0.62) / (t.k * t.trav),
    tr = (q: number, d: number): P2 => (t.up ? [c[0] + q * b, c[1] - d * a] : [c[0] + d * a, c[1] + q * b]);
  /* 図の焦点から引き出す線 */
  g.save();
  g.strokeStyle = ring;
  g.lineWidth = 1;
  g.globalAlpha = 0.7;
  const s0 = f.z * t.trav,
    r0 = 9 + Math.abs(s0) / 2,
    F = near(t, 0, s0 / 2),
    dx = c[0] - F[0],
    dy = c[1] - F[1],
    D = Math.hypot(dx, dy),
    tilt = Math.acos((r - r0) / D),
    base = Math.atan2(dy, dx);
  g.beginPath();
  for (const s of [-1, 1]) {
    const w = base + s * tilt + Math.PI;
    /* 2 つの円の外の接線 */
    const ux = -Math.cos(w),
      uy = -Math.sin(w);
    g.moveTo(F[0] + r0 * -ux, F[1] + r0 * -uy);
    g.lineTo(c[0] + r * -ux, c[1] + r * -uy);
  }
  g.stroke();
  g.beginPath();
  g.arc(F[0], F[1], r0, 0, TAU);
  g.stroke();
  g.restore();
  g.save();
  g.beginPath();
  g.arc(c[0], c[1], r, 0, TAU);
  g.fillStyle = '#0b0e11';
  g.fill();
  g.clip();
  const s = f.z * t.trav,
    e = r / a;
  g.globalCompositeOperation = 'lighter';
  for (const m of f.beams) {
    const col = colorOf(m),
      T = (d0: number, d1: number): P2[] => {
        const k = t.k;
        return d0 < 0 && d1 > 0
          ? [
              tr(m.y1 * k * d0, d0),
              tr(0, 0),
              tr(m.y1 * k * d1, d1),
              tr(m.y0 * k * d1, d1),
              tr(0, 0),
              tr(m.y0 * k * d0, d0),
            ]
          : [tr(m.y1 * k * d0, d0), tr(m.y1 * k * d1, d1), tr(m.y0 * k * d1, d1), tr(m.y0 * k * d0, d0)];
      };
    fill(g, `rgba(${col},.42)`, T(-e, s));
    fill(g, `rgba(${col},.13)`, T(s, e));
  }
  g.globalCompositeOperation = 'source-over';
  const seg = (d: number, h: number) => {
    const p = tr(-h / b, d),
      q = tr(h / b, d);
    g.beginPath();
    g.moveTo(p[0], p[1]);
    g.lineTo(q[0], q[1]);
    g.stroke();
  };
  g.strokeStyle = 'rgba(200,208,212,.8)';
  g.setLineDash([2, 3]);
  g.lineWidth = 1;
  seg(0, r);
  g.setLineDash([]);
  g.strokeStyle = '#f0f2ee';
  g.lineWidth = 2;
  seg(s, r * 0.78);
  hits(g, f, 5, tr, 1.2 / b);
  g.restore();
  g.beginPath();
  g.arc(c[0], c[1], r, 0, TAU);
  g.strokeStyle = ring;
  g.lineWidth = 1.6;
  g.stroke();
}
