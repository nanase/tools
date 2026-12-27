/**
 * 港の岸の風景: 今の潮位を、岸壁の目盛りと船の高さで見せる小さな絵。
 * 縦は潮位のグラフと同じ [cm] で、誇張しない。横も同じ縮尺で、幅が狭いときは岸の写る範囲が狭くなる
 */
import { COL, surface, txt } from './fig';
import { fbm } from './globe';

export interface HarborFig {
  /** 潮位 [cm] */
  v: number;
  tag: string;
  /** 太陽の高さ（−1〜1。0 が日の出と日の入り） */
  sun: number;
  /** 波のゆれに使う時刻 [s]。動きを減らす設定では 0 のまま */
  t: number;
}
type G = CanvasRenderingContext2D;
type C3 = readonly [number, number, number];
const mix = (a: C3, b: C3, t: number): C3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const css = (c: C3, a = 1): string => `rgba(${c.map((v) => Math.round(v)).join(',')},${a})`;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const poly = (g: G, p: readonly (readonly [number, number])[], fill: string | CanvasGradient): void => {
  g.fillStyle = fill;
  g.beginPath();
  for (const [x, y] of p) g.lineTo(x, y);
  g.closePath();
  g.fill();
};

/** 岸壁の目盛り（量水標）。Y は潮位 [cm] → 画面の縦 */
function staff(g: G, x: number, Y: (v: number) => number, wd: number): void {
  g.fillStyle = '#e9ebe6';
  g.fillRect(x, Y(70), wd, Y(-40) - Y(70));
  for (let v = -40; v < 70; v += 10) {
    g.fillStyle = '#26313b';
    const on = (((v / 10) % 2) + 2) % 2 === 0;
    if (on) g.fillRect(x, Y(v + 10), wd * 0.38, Y(v) - Y(v + 10));
  }
  /* 0 の高さの赤い線 */
  g.fillStyle = '#c4400c';
  g.fillRect(x, Y(0) - 1, wd, 2);
}
function staffNames(g: G, x: number, Y: (v: number) => number, names: readonly number[]): void {
  for (const v of names)
    txt(g, `${v > 0 ? '+' : ''}${v}`, x, Y(v) + 4, {
      al: 'right',
      col: '#e6e8e4',
      mono: true,
      size: 11,
      halo: 'rgba(6,9,16,.72)',
    });
}
function tag(g: G, f: HarborFig, x: number, y: number): void {
  const col = f.tag === '満潮' ? '#ffb27a' : f.tag === '干潮' ? '#9fd0ff' : '#e6e8e4';
  txt(g, f.tag, x, y, { al: 'right', col, w: 700, size: 14, halo: 'rgba(6,9,16,.72)' });
}

/** 岸を横から見た断面。空の明るさは港の時刻に合わせる */
function side(g: G, w: number, h: number, f: HarborFig): void {
  /* 一番高い大潮（約 61 cm）でも船の先が切れず、一番低い干潮（約 −31 cm）でも船外機が底に着かない縮尺 */
  const s = h / 190,
    Y = (v: number): number => h * 0.64 - v * s,
    day = smooth(-0.16, 0.22, f.sun),
    dusk = Math.exp(-((f.sun / 0.16) ** 2)),
    lum = 0.6 + 0.4 * day,
    top = mix(mix([12, 20, 38], [84, 138, 182], day), [70, 74, 118], dusk * 0.5),
    low = mix(mix([30, 44, 66], [170, 200, 210], day), [226, 142, 92], dusk * 0.75),
    c = (v: C3): C3 => mix([v[0] * 0.34, v[1] * 0.38, v[2] * 0.5], v, (lum - 0.42) / 0.58),
    hor = Y(63),
    lv = Y(f.v),
    quay = Math.min(w * 0.3, 210 * s);
  const sky = g.createLinearGradient(0, 0, 0, hor);
  sky.addColorStop(0, css(top));
  sky.addColorStop(1, css(low));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  /* 沖の岬と灯台 */
  const lx = w * (w < 420 ? 0.94 : 0.86);
  poly(
    g,
    Array.from({ length: 25 }, (_, i) => {
      const u = i / 24;
      return [
        w * (0.6 + 0.4 * u),
        hor - Math.sin(Math.min(1, u * 1.25) * 1.57) * (13 + 5 * fbm(u * 7, 3, 2)) * s,
      ] as const;
    }).concat([
      [w, hor + 1],
      [w * 0.6, hor + 1],
    ]),
    css(mix(c([74, 98, 92]), low, 0.3)),
  );
  const ly = hor - 15 * s;
  poly(
    g,
    [
      [lx - 2.79 * s, ly],
      [lx - 1.86 * s, ly - 14.88 * s],
      [lx + 1.86 * s, ly - 14.88 * s],
      [lx + 2.79 * s, ly],
    ],
    css(c([226, 226, 220])),
  );
  g.fillStyle = css(c([176, 62, 44]));
  g.fillRect(lx - 2.232 * s, ly - 17.98 * s, 4.464 * s, 1.24 * s);
  g.fillRect(lx - 1.86 * s, ly - 21.08 * s, 3.72 * s, 0.992 * s);
  g.fillStyle = day < 0.5 ? '#ffe2a0' : css(c([150, 176, 186]));
  g.fillRect(lx - 1.24 * s, ly - 20.09 * s, 2.48 * s, 2.108 * s);
  /* 沖の海（水平線から手前の水面まで） */
  const far = g.createLinearGradient(0, hor, 0, lv);
  far.addColorStop(0, css(mix(c([96, 150, 174]), low, 0.42)));
  far.addColorStop(1, css(mix(c([84, 144, 170]), low, 0.12)));
  g.fillStyle = far;
  g.fillRect(0, hor, w, h - hor);
  /* 水の中: 深いほど暗く、海の底の砂まで見える */
  const wave = (x: number): number => lv + Math.sin(x * 0.045 + f.t * 1.3) * 0.9 + Math.sin(x * 0.11 - f.t * 1.9) * 0.5;
  const surf: [number, number][] = [];
  for (let x = 0; x <= w + 6; x += 6) surf.push([x, wave(x)]);
  const sea = g.createLinearGradient(0, lv, 0, h);
  sea.addColorStop(0, css(c([62, 142, 178])));
  sea.addColorStop(1, css(c([16, 58, 88])));
  poly(g, [...surf, [w, h], [0, h]], sea);
  const bed = (x: number): number =>
    h - (8 + 6 * fbm(x * 0.02, 1, 3) + 16 * Math.max(0, 1 - Math.abs(x - quay) / 90)) * s;
  poly(
    g,
    [...Array.from({ length: Math.ceil(w / 8) + 2 }, (_, i) => [i * 8, bed(i * 8)] as const), [w + 8, h], [0, h]],
    css(mix(c([150, 134, 98]), c([30, 84, 112]), 0.5)),
  );
  const bx = Math.max(quay + 190 * s, w * 0.56),
    by = wave(bx);
  boat(g, bx, by, s, c, Math.sin(f.t * 0.9) * 0.01);
  /* つなぐ綱: 柱から船首へたるませる */
  g.strokeStyle = css(c([206, 190, 150]));
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(quay - 28 * s, Y(82) - 9 * s);
  g.lineTo(quay, Y(82));
  g.quadraticCurveTo((quay + bx - 136 * s) / 2, Math.max(Y(82), by - 38 * s) + 16 * s, bx - 134 * s, by - 38 * s);
  g.stroke();
  wall(g, quay, h, s, Y, lv, c);
  /* 手前の水面の線 */
  g.strokeStyle = css(mix(c([200, 232, 242]), [255, 255, 255], 0.2), 0.9);
  g.lineWidth = 1.5;
  g.beginPath();
  for (const [x, y] of surf) if (x >= quay) g.lineTo(x, y);
  g.stroke();
  staff(g, quay - 15 * s, Y, 13 * s);
  g.fillStyle = css(c([20, 78, 108]), 0.5);
  g.fillRect(quay - 15 * s, lv, 13 * s, Math.max(0, Y(-40) - lv));
  /* 潮位のマーク */
  poly(
    g,
    [
      [quay + 1, lv],
      [quay + 11, lv - 6],
      [quay + 11, lv + 6],
    ],
    COL.hi,
  );
  staffNames(g, quay - 20 * s, Y, [60, 40, 20, 0, -20]);
  tag(g, f, w - 14, h - 12);
}
/** 石を積んだ岸壁。水に浸かる高さは色が濃い */
function wall(g: G, x1: number, h: number, s: number, Y: (v: number) => number, lv: number, c: (v: C3) => C3): void {
  const top = Y(82),
    rowH = 22 * s;
  g.fillStyle = css(c([66, 66, 62]));
  g.fillRect(0, top, x1, h - top);
  for (let j = 0, y = top + 9 * s; y < h; j++, y += rowH)
    for (let k = 0, x = x1 - (j % 2 ? 20 : 38) * s; x > -50 * s; k++, x -= 40 * s) {
      const n = fbm(j * 3.7 + 1, k * 2.9 + 4, 2),
        x0 = Math.max(0, x);
      if (x + 38 * s <= 0) continue;
      g.fillStyle = css(c(mix([112, 110, 102], [146, 143, 132], n)));
      g.fillRect(x0, y + 1, Math.min(x1, x + 38.6 * s) - x0, rowH - 1.4);
    }
  g.fillStyle = css(c([176, 173, 162]));
  g.fillRect(0, top, x1 + 3 * s, 9 * s);
  g.fillStyle = css(c([204, 201, 190]));
  g.fillRect(0, top, x1 + 3 * s, 2.4 * s);
  /* 満ち引きでぬれる高さと、水の中 */
  g.fillStyle = css(c([44, 58, 40]), 0.36);
  g.fillRect(0, Y(48), x1, h - Y(48));
  g.fillStyle = css(c([20, 78, 108]), 0.55);
  g.fillRect(0, lv, x1, h - lv);
  /* 船をつなぐ柱 */
  g.fillStyle = css(c([82, 90, 100]));
  g.beginPath();
  g.roundRect(x1 - 35 * s, top - 15 * s, 13 * s, 16 * s, 2 * s);
  g.roundRect(x1 - 40 * s, top - 19 * s, 23 * s, 7 * s, 2.5 * s);
  g.fill();
}
/** 船外機の付いた小舟（長さ 280 cm）。x は船の中央、y は水面 */
function boat(g: G, x: number, y: number, s: number, c: (v: C3) => C3, tilt: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.scale(s, s);
  /* 船外機 */
  g.fillStyle = css(c([78, 86, 96]));
  g.fillRect(-147, -30, 7, 44);
  /* 水の中の板とプロペラ */
  g.fillRect(-154, 1, 18, 3);
  g.beginPath();
  g.ellipse(-143, 14, 8, 4, 0, 0, 7);
  g.ellipse(-153, 10, 2.4, 7, 0.25, 0, 7);
  g.ellipse(-153, 18, 2.4, 7, -0.25, 0, 7);
  g.fill();
  g.beginPath();
  g.roundRect(-157, -57, 25, 30, 6);
  g.fill();
  g.fillStyle = css(c([178, 66, 46]));
  g.fillRect(-157, -45, 25, 5);
  const hull = new Path2D('M-138 -38C-70 -34 40 -36 142 -56C132 -24 112 4 84 15L-126 15C-134 0 -138 -20 -138 -38Z');
  g.fillStyle = css(c([222, 219, 208]));
  g.fill(hull);
  g.save();
  g.clip(hull);
  g.fillStyle = css(c([150, 58, 44]));
  g.fillRect(-145, 0, 300, 20);
  const sh = g.createLinearGradient(0, -44, 0, 16);
  sh.addColorStop(0, 'rgba(0,0,0,0)');
  sh.addColorStop(1, 'rgba(0,0,0,.36)');
  g.fillStyle = sh;
  g.fillRect(-150, -60, 310, 80);
  g.restore();
  /* 縁の木と、中の腰かけ */
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.strokeStyle = css(c([140, 98, 58]));
  g.stroke(new Path2D('M-138 -38C-70 -34 40 -36 142 -56'));
  g.restore();
}

/** 港の岸の風景を描く。隠れていれば何もしない */
export function drawHarbor(c: HTMLCanvasElement, f: HarborFig): void {
  const s = surface(c);
  if (!s) return;
  const { g, w, h } = s;
  g.save();
  g.beginPath();
  g.roundRect(0, 0, w, h, 4);
  g.clip();
  side(g, w, h, f);
  g.restore();
}
