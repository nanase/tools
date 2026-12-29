/**
 * 「しくみ」の 7 つの図（172 × 104）。文は steps.ts にある。
 * 止まっているときは完成した絵で、図を押すと初めから順に進む。1・2・4・6 の道は kepler.ts の計算で、ほかの形は図のために決めた値
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { kepler } from './kepler';
import { smooth, type V } from './vec';

type G = CanvasRenderingContext2D;
type Point = readonly [number, number];
const W = 172,
  H = 104,
  TAU = 2 * Math.PI;
/** テーマの色（prepare で読む） */
const C = { a: '', b: '', ink: '', dim: '', bg: '', sans: '' };
const BAD = '#f0785a';

/** 1 回の動きのうち、a から b までの間の進み */
const part = (k: number, a: number, b: number): number => smooth(k, a, b);

function text(c: G, s: string, x: number, y: number, col = C.ink, align: CanvasTextAlign = 'left', size = 11): void {
  c.font = `500 ${size}px ${C.sans}`;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.lineWidth = 3.5;
  c.strokeStyle = C.bg;
  c.strokeText(s, x, y);
  c.fillStyle = col;
  c.fillText(s, x, y);
}
function dot(c: G, x: number, y: number, r: number, col: string): void {
  c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function line(c: G, ps: readonly Point[], col: string, w = 1.6, dash: number[] = []): void {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.setLineDash(dash);
  c.beginPath();
  for (const [x, y] of ps) c.lineTo(x, y);
  c.stroke();
  c.setLineDash([]);
}
function arrow(c: G, x0: number, y0: number, x1: number, y1: number, col: string, w = 2): void {
  const d = Math.atan2(y1 - y0, x1 - x0),
    n = Math.hypot(x1 - x0, y1 - y0);
  if (n < 3) return;
  line(
    c,
    [
      [x0, y0],
      [x1 - 4 * Math.cos(d), y1 - 4 * Math.sin(d)],
    ],
    col,
    w,
  );
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(x1, y1);
  for (const s of [0.5, -0.5]) c.lineTo(x1 - 8 * Math.cos(d + s), y1 - 8 * Math.sin(d + s));
  c.fill();
}
function faint(c: G, alpha: number, draw: () => void): void {
  c.save();
  c.globalAlpha *= alpha;
  draw();
  c.restore();
}

/** 半径 r px の地球。重力の強さを決め、表面の円軌道の速さを 1 とする */
function shot(cx: number, cy: number, r: number, from: V, v: V, out: number): { p: Point[]; t: number[] } {
  const o = kepler(1, from, v, { out, hit: 0.999, n: 120 });
  return { p: o.p.map(([x, y]): Point => [cx + x * r, cy - y * r]), t: o.t };
}
/** 道の、時刻の割合 k までの部分 */
function until(o: { p: Point[]; t: number[] }, k: number): Point[] {
  const end = o.t[o.t.length - 1] * k;
  return o.p.filter((_, i) => o.t[i] <= end);
}
function earth(c: G, x: number, y: number, r: number): void {
  faint(c, 0.35, () => dot(c, x, y, r, C.b));
  c.strokeStyle = C.b;
  c.lineWidth = 1.4;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.stroke();
}
/** 太陽 */
function sun(c: G, x: number, y: number, r: number): void {
  faint(c, 0.25, () => dot(c, x, y, r * 1.7, C.a));
  dot(c, x, y, r, C.a);
}

/* 1 高い所から水平に打つ速さを、順に上げる */
const F1: HowFig = {
  dur: 4,
  draw(c, k) {
    const x = 58,
      y = 58,
      r = 30,
      top = 1.18;
    earth(c, x, y, r);
    line(
      c,
      [
        [x, y - r],
        [x, y - r * top],
      ],
      C.ink,
      2,
    );
    [0.55, 0.74, 0.8, 1 / Math.sqrt(top)].forEach((v, i) => {
      const q = part(k, i * 0.2, i * 0.2 + (i === 3 ? 0.4 : 0.22));
      if (!q) return;
      const o = until(shot(x, y, r, [0, top, 0], [v, 0, 0], 9), q),
        last = o[o.length - 1],
        round = i === 3;
      line(c, o, round ? C.a : C.dim, round ? 2 : 1.3);
      if (q < 1 || round) dot(c, last[0], last[1], 3, round ? C.a : C.ink);
    });
    text(c, '第一宇宙速度', 98, 30, C.a);
  },
};

/* 2 離れるほど短くなる重力の矢印と、戻らない弾 */
const F2: HowFig = {
  dur: 3.6,
  draw(c, k) {
    const x = 20,
      y = 66,
      r = 15;
    earth(c, x, y, r);
    for (let i = 0; i < 4; i++) {
      const d = 32 + i * 27;
      arrow(c, x + d, y + 22, x + d - 24 / (1 + i * 0.75), y + 22, C.dim, 1.5);
    }
    text(c, '重力', 140, y + 26, C.dim);
    const up = part(k, 0, 0.45),
      back = part(k, 0.45, 0.8),
      reach = 62;
    /* 遅い弾は途中で戻る */
    line(
      c,
      [
        [x + r, y - 6],
        [x + r + reach, y - 6],
      ],
      C.dim,
      1.2,
      [2, 4],
    );
    dot(c, x + r + reach * Math.max(0, 1 - (1 - up) ** 2 - back ** 2), y - 6, 3, C.ink);
    const go = part(k, 0.1, 1) * 128;
    line(
      c,
      [
        [x + r, y - 24],
        [x + r + go, y - 24],
      ],
      C.a,
      2,
    );
    dot(c, x + r + go, y - 24, 3.2, C.a);
    text(c, '第二宇宙速度', 60, 28, C.a);
  },
};

/** 太陽・地球の軌道と、地球を出た弾。足し合わせる速さの矢印を添える */
function orbit(c: G, k: number, against: boolean): void {
  const x = 46,
    y = 54,
    r = 36,
    ex = x + r;
  c.strokeStyle = C.dim;
  c.lineWidth = 1.2;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.stroke();
  sun(c, x, y, 5);
  /* 右の欄に、速さの足し算を並べる */
  const px = 116,
    base = 94,
    v = part(k, 0, 0.25) * 30,
    w = part(k, 0.25, 0.5) * (against ? 30 : 12.4);
  arrow(c, px, base, px, base - v * 1.35, C.b, 2.4);
  text(c, '公転', px - 6, base - 14, C.b, 'right');
  if (w > 2) {
    const from = base - v * 1.35;
    if (against) arrow(c, px + 12, from, px + 12, from + w * 1.35, C.a, 2.4);
    else arrow(c, px, from, px, from - w * 1.35, C.a, 2.4);
    text(c, '弾', px + (against ? 20 : 9), against ? base - 18 : from - 4, C.a);
  }
  const go = part(k, 0.5, 1),
    o = kepler(1, [1, 0, 0], [0, against ? 0.07 : 1.43, 0], { out: 2.2, hit: against ? 0.12 : 0, n: 100 }),
    ps = until({ p: o.p.map(([a, b]): Point => [x + a * r, y - b * r]), t: o.t }, go);
  c.save();
  c.beginPath();
  c.rect(0, 0, 104, H);
  c.clip();
  if (go > 0) {
    line(c, ps, against ? BAD : C.a, 2);
    const [bx, by] = ps[ps.length - 1];
    dot(c, bx, by, 3, against ? BAD : C.a);
  }
  c.restore();
  dot(c, ex, y, 4.5, C.b);
}
const F3: HowFig = {
  dur: 3.6,
  draw(c, k) {
    orbit(c, k, false);
    text(c, '太陽から見て', 166, 14, C.dim, 'right');
    text(c, '約 42 km/s', 166, 29, C.ink, 'right');
  },
};
const F4: HowFig = {
  dur: 3.6,
  draw(c, k) {
    orbit(c, k, true);
    text(c, '太陽から見て', 166, 14, C.dim, 'right');
    text(c, 'ほぼ 0', 166, 29, C.ink, 'right');
  },
};

/* 5 銀河系を上から見て、太陽系の動く向きに打つ */
const F5: HowFig = {
  dur: 3.6,
  draw(c, k) {
    const x = 62,
      y = 60,
      R = 26;
    faint(c, 0.16, () => dot(c, x, y, 44, C.b));
    for (const s of [0, Math.PI]) {
      const arm: Point[] = [];
      for (let i = 0; i <= 50; i++) {
        const r = 9 + (33 * i) / 50,
          a = s + Math.log(r / 9) * 2.4;
        arm.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
      }
      faint(c, 0.4, () => line(c, arm, C.b, 6));
    }
    faint(c, 0.7, () => dot(c, x, y, 7, C.b));
    c.strokeStyle = C.dim;
    c.lineWidth = 1.2;
    c.setLineDash([2, 4]);
    c.beginPath();
    c.arc(x, y, R, 0, TAU);
    c.stroke();
    c.setLineDash([]);
    const a = -Math.PI / 2 + 0.7 * (part(k, 0, 0.4) - 1),
      sx = x + R * Math.cos(a),
      sy = y + R * Math.sin(a),
      go = part(k, 0.4, 1) * 92;
    if (go) {
      line(
        c,
        [
          [sx, sy],
          [sx + go, sy - go * 0.06],
        ],
        C.a,
        2,
      );
      dot(c, sx + go, sy - go * 0.06, 3.2, C.a);
    }
    dot(c, sx, sy, 3.6, C.ink);
    text(c, '太陽系', sx - 6, sy - 7, C.ink, 'right');
    text(c, '第四宇宙速度', 94, 22, C.a);
  },
};

/* 6 同じ速さで、地上からは落ち、塔の上からは回る */
const F6: HowFig = {
  dur: 3.6,
  draw(c, k) {
    const x = 86,
      y = 62,
      r = 22,
      v = 0.84,
      top = 1 / (v * v);
    earth(c, x, y, r);
    line(
      c,
      [
        [x, y - r],
        [x, y - r * top],
      ],
      C.ink,
      2,
    );
    const low = until(shot(x, y, r, [0, 1.02, 0], [v, 0, 0], 9), part(k, 0, 0.3)),
      high = until(shot(x, y, r, [0, top, 0], [v, 0, 0], 9), part(k, 0.3, 1));
    line(c, low, BAD, 1.8);
    line(c, high, C.a, 2);
    if (k > 0.3) {
      const q = high[high.length - 1];
      dot(c, q[0], q[1], 3, C.a);
    }
    text(c, '高い塔', x - 38, y - r * top - 2, C.a, 'right');
    text(c, '地上', x + 38, y - 16, BAD);
  },
};

/* 7 北極の上から見た地球。東へ打つ弾には、地面の速さが加わる */
const F7: HowFig = {
  dur: 3,
  draw(c, k) {
    const x = 52,
      y = 56,
      r = 32,
      turn = k * 0.9;
    earth(c, x, y, r);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - turn;
      faint(c, 0.5, () =>
        line(
          c,
          [
            [x, y],
            [x + r * Math.cos(a), y + r * Math.sin(a)],
          ],
          C.b,
          1,
        ),
      );
    }
    dot(c, x, y, 2.4, C.b);
    text(c, '北極', x + 5, y + 14, C.ink);
    c.strokeStyle = C.ink;
    c.lineWidth = 1.6;
    const ring: Point[] = [];
    for (let i = 0; i <= 20; i++) {
      const a = 0.9 - (1.5 * i) / 20;
      ring.push([x + (r + 8) * Math.cos(a), y + (r + 8) * Math.sin(a)]);
    }
    line(c, ring.slice(0, -1), C.ink, 1.6);
    const [ax, ay] = ring[ring.length - 1],
      [bx, by] = ring[ring.length - 3];
    arrow(c, bx, by, ax, ay, C.ink, 1.6);
    text(c, '自転', x + r + 14, y - 4, C.ink);
    text(c, '赤道で', 108, 74, C.ink);
    text(c, '約 0.5 km/s', 108, 90, C.ink);
  },
};

export const HOW: readonly HowFig[] = [F1, F2, F3, F4, F5, F6, F7];

/** しくみの図を動かす */
export function mountHow(host: HTMLElement): void {
  mountHowAnim(host, HOW, {
    w: W,
    h: H,
    prepare() {
      const v = cssVars();
      Object.assign(C, {
        a: v('--ch1'),
        b: v('--ch2'),
        ink: v('--screen-ink'),
        dim: v('--ink-3'),
        bg: v('--screen'),
        sans: v('--sans'),
      });
    },
  });
}
