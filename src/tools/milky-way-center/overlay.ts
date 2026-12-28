/** 映像に重ねる図と文字。軌道・ブラックホールの画像・見かけの大きさ・天体の名前 */
import { fitContext } from '@lib/gfx/canvas';
import { angleRange } from './format';
import type { Band } from './layers';
import { NAMES } from './names';
import { STARS, type Star, starOf } from './orbit';
import { type Body, pickBody } from './sizes';
import { DEG, SEC, smooth, V_IR, V_LIVE, type View } from './view';

const TAU = 2 * Math.PI;
const FONT = 'system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
const SHADE = 'rgb(12 16 22/.72)',
  EDGE = 'rgb(5 8 12/.88)';
/** ring.webp の一辺と、明るい輪の直径 [″] */
const RING_SIDE = 140e-6;
export const RING_WIDTH = 51.8e-6;
/** 画像の中の名前。指す点と文字の位置は、いて座A*からの向き [マイクロ秒角]。上と右が正 */
type Part = readonly [name: string, ax: number, ay: number, bx: number, by: number];
const PARTS: readonly Part[] = [
  ['高温のガス', -10, 20, -44, 50],
  ['ブラックホールの影', 2, -4, 52, -50],
];
const PARTS_NARROW: readonly Part[] = [
  ['高温のガス', -10, 20, -36, 58],
  ['ブラックホールの影', 2, -4, -26, -68],
];
const NAME_SIZE = 13;

/** 名前を先に置く恒星。ほかは明るい順 */
const FIRST: Readonly<Record<string, number>> = { S2: 1, S1: 3, S4: 3, S14: 3, S55: 4, S38: 4 };

/** 想像図の深さがここまで進むと、下の映像が黒で隠れる。想像図はここから下に描く */
export const COVERED = 0.05;
/** 想像図へ移る間の、撮影された画像の濃さ */
export const photoShare = (depth: number): number =>
  depth < COVERED ? depth / COVERED : 1 - smooth(0.08, 0.36, depth);

export interface Shown {
  /** 見かけの大きさ・天体の名前・中心のマーク・軌道 */
  size: boolean;
  name: boolean;
  mark: boolean;
  orbit: boolean;
}
export interface Scene extends View {
  dpr: number;
  /** 映している光。比較では境目の位置（画面の幅に対する割合）も渡す */
  band: Band | 'both';
  split: number;
  /** 時刻 [年] */
  t: number;
  /** 名前の濃さ。動かしている間は 0 */
  names: number;
  /** 選んだ恒星 */
  pick: string;
  playing: boolean;
  shown: Shown;
  /** 想像図の深さ。0 は撮影された画像 */
  depth: number;
  /** 操作のある場所。名前を置かない [左, 上, 右, 下] */
  keep: readonly Box[];
}
export type Box = readonly [x0: number, y0: number, x1: number, y1: number];
type Side = 'left' | 'right' | 'center';

export class Overlay {
  private g!: CanvasRenderingContext2D;
  private s!: Scene;
  private boxes: Box[] = [];
  /** 前に置いた側。時間を進めている間は同じ側を先に試して、名前が左右に跳ねるのを防ぐ */
  private readonly sides = new Map<string, number>();
  private readonly ring = new Image();
  private readonly discs = new Image();

  constructor(
    private readonly cv: HTMLCanvasElement,
    base: string,
    wake: () => void,
  ) {
    for (const [im, name] of [
      [this.ring, 'ring'],
      [this.discs, 'discs'],
    ] as const) {
      im.onload = wake;
      im.src = `${base}${name}.webp`;
    }
  }

  draw(s: Scene): void {
    const g = fitContext(this.cv, s.w, s.h, s.dpr);
    if (!g) return;
    this.g = g;
    this.s = s;
    this.boxes = [...s.keep];
    g.clearRect(0, 0, s.w, s.h);
    const k = (s.w * SEC) / s.v,
      x0 = s.w / 2 - (s.cx * s.w) / s.v,
      y0 = s.h / 2 + (s.cy * s.w) / s.v,
      cut = s.band === 'both' ? s.split * s.w : 0,
      infrared = s.band !== 'v',
      live = infrared ? smooth(V_LIVE * 0.8, V_LIVE * 0.4, s.v) : 0;
    if (cut) {
      g.fillStyle = '#fff';
      g.fillRect(cut - 1, 0, 2, s.h);
    }
    if (live > 0 && s.v > 0.003 * SEC && s.shown.orbit) this.orbits(x0, y0, k, cut, live);
    const inRing = infrared && this.light(x0, y0, k);
    if (s.depth > 0) return;
    const body = s.shown.size ? pickBody(Math.min(s.w, s.h), k) : null;
    const mark = s.shown.mark && !inRing && x0 > -20 && x0 < s.w + 20;
    if (mark) this.cross(x0, y0);
    /* 選んだ恒星の名前を先に置き、いて座A*の名前は空いた側へ回す */
    if (live > 0.4) this.picked(x0, y0, k, cut);
    if (mark) {
      const r = body && body.max * k < Math.min(s.w, s.h) * 0.48 ? (body.max * k) / 2 : 0;
      this.label(s.v > 60 && s.w > 600 ? 'いて座A*（ブラックホール）' : 'いて座A*', x0, y0, 14 + r);
    }
    if (body) this.body(body, x0, y0, k);
    if (s.shown.name && s.names > 0) this.names(x0, y0, k, cut, live);
  }

  /* ---------- 文字と名前の置き場所 ---------- */
  private font(size: number, weight = 600): void {
    this.g.font = `${weight} ${size}px ${FONT}`;
  }
  private text(t: string, x: number, y: number, col = '#fff', al: Side = 'left', size = NAME_SIZE, weight = 600): void {
    const { g } = this;
    this.font(size, weight);
    g.textAlign = al;
    g.lineWidth = 4.5;
    g.lineJoin = 'round';
    g.strokeStyle = EDGE;
    g.strokeText(t, x, y);
    g.fillStyle = col;
    g.fillText(t, x, y);
  }
  private hit(b: Box): boolean {
    return this.boxes.some((a) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);
  }
  /** 点のまわりの右・左・上・下のうち、ほかの名前と操作に重ならない場所。r は点からの間隔 */
  private place(t: string, x: number, y: number, r: number): [x: number, y: number, al: Side, w: number] | null {
    this.font(NAME_SIZE);
    const w = this.g.measureText(t).width,
      f = NAME_SIZE;
    const ways: readonly [number, number, Side][] = [
      [r + 7, f * 0.36, 'left'],
      [-r - 7, f * 0.36, 'right'],
      [0, -r - 8, 'center'],
      [0, r + f + 5, 'center'],
    ];
    const last = this.sides.get(t);
    for (const i of this.s.playing && last !== undefined ? [last, 0, 1, 2, 3] : [0, 1, 2, 3]) {
      const [dx, dy, al] = ways[i],
        px = x + dx,
        py = y + dy,
        l = al === 'left' ? px : al === 'right' ? px - w : px - w / 2;
      const b: Box = [l - 4, py - f - 2, l + w + 4, py + 6];
      if (b[0] < 4 || b[2] > this.s.w - 4 || b[1] < 4 || b[3] > this.s.h - 4 || this.hit(b)) continue;
      this.boxes.push(b);
      this.sides.set(t, i);
      return [px, py, al, w];
    }
    return null;
  }
  private circle(x: number, y: number, r: number): void {
    this.g.beginPath();
    this.g.arc(x, y, r, 0, TAU);
    this.g.stroke();
  }
  /** 暗いふちを付けた白い円 */
  private edged(x: number, y: number, r: number, wide: number, thin: number): void {
    for (const [w, c] of [
      [wide, 'rgb(5 8 12/.5)'],
      [thin, '#fff'],
    ] as const) {
      this.g.lineWidth = w;
      this.g.strokeStyle = c;
      this.circle(x, y, r);
    }
  }
  private inside(x: number, y: number, pad = 8): boolean {
    return x > pad && x < this.s.w - pad && y > pad && y < this.s.h - pad;
  }

  /* ---------- 中心 ---------- */
  private orbits(x0: number, y0: number, k: number, cut: number, live: number): void {
    const { g, s } = this;
    g.save();
    if (cut) {
      g.beginPath();
      g.rect(cut, 0, s.w, s.h);
      g.clip();
    }
    const reach = Math.hypot(s.w, s.h) * 6;
    for (const o of STARS) {
      if (!o.path.length || o.a * k > reach) continue;
      const me = o.name === s.pick;
      g.beginPath();
      for (const [i, p] of o.path.entries()) {
        if (i) g.lineTo(x0 + p[0] * k, y0 - p[1] * k);
        else g.moveTo(x0 + p[0] * k, y0 - p[1] * k);
      }
      g.strokeStyle = me ? '#ffcf6b' : '#9ecbff';
      g.globalAlpha = live * (me ? 0.8 : o.period < 60 ? 0.3 : 0.11);
      g.lineWidth = me ? 1.6 : 1;
      g.stroke();
      this.tail(o, x0, y0, k, live * (me ? 1 : 0.55), me ? 2.6 : 1.5);
    }
    g.restore();
  }
  /** 通ったばかりの道すじを明るくする */
  private tail(o: Star, x0: number, y0: number, k: number, alpha: number, w: number): void {
    const { g, s } = this,
      n = 26,
      long = Math.min(1.2, o.period / 12);
    g.lineWidth = w;
    let last: [number, number] | null = null;
    for (let i = 0; i <= n; i++) {
      const [x, y] = o.at(s.t - long * (1 - i / n)),
        p: [number, number] = [x0 + x * k, y0 - y * k];
      if (last) {
        g.beginPath();
        g.moveTo(...last);
        g.lineTo(...p);
        g.globalAlpha = (alpha * i) / n;
        g.stroke();
      }
      last = p;
    }
  }
  /** 電波で撮影したブラックホールの画像。輪として見える大きさになったら true */
  private light(x0: number, y0: number, k: number): boolean {
    const { g, s } = this,
      r = (RING_WIDTH / 2) * k,
      a = smooth(3, 14, r);
    if (a > 0 && this.ring.naturalWidth) {
      const q = RING_SIDE * k;
      /* 想像図へ移る間は、まず黒で下の映像を隠し、次に黒と画像をまとめて透かす */
      const fading = s.depth >= COVERED,
        share = photoShare(s.depth),
        cover = (color: string, mode: GlobalCompositeOperation, alpha: number): void => {
          g.globalCompositeOperation = mode;
          g.globalAlpha = alpha;
          g.fillStyle = color;
          g.fillRect(0, 0, s.w, s.h);
          g.globalCompositeOperation = 'source-over';
        };
      if (s.depth > 0) cover('#000', 'source-over', fading ? 1 : share);
      g.globalAlpha = a;
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.ring, x0 - q / 2, y0 - q / 2, q, q);
      if (fading) {
        /* 白い所を先に橙へ寄せる。そのまま透かすと、想像図の赤と混ざって藤色ににじむ */
        cover(`rgb(255 ${Math.round(150 + 105 * share)} ${Math.round(255 * share ** 2)})`, 'multiply', 1);
        cover('#000', 'destination-in', share);
      }
      g.globalAlpha = 1;
    }
    if (r > 40 && s.depth < 0.2 && s.shown.name && s.names > 0) this.parts(x0, y0, k);
    return r > 6;
  }
  /** 画像の明るい所と暗い所の名前。どちらも引き出し線を付けて、画像の外側に置く */
  private parts(x0: number, y0: number, k: number): void {
    const { g, s } = this,
      wide = s.w >= 600;
    g.globalAlpha = s.names;
    for (const [t, ax, ay, bx, by] of wide ? PARTS : PARTS_NARROW) {
      const x = x0 + ax * 1e-6 * k,
        y = y0 - ay * 1e-6 * k;
      this.font(NAME_SIZE);
      const half = g.measureText(t).width / 2,
        cx = Math.min(Math.max(x0 + bx * 1e-6 * k, half + 10), s.w - half - 10),
        up = by > ay;
      /* ほかの表示と重なるときは、画像に近い位置へ寄せる */
      const spot = [1, 0.9, 0.8, 0.7]
        .map((f) => y0 - by * f * 1e-6 * k)
        .map((cy) => ({ cy, b: [cx - half - 4, cy - NAME_SIZE - 2, cx + half + 4, cy + 6] as Box }))
        .find(({ b }) => b[1] >= 4 && b[3] <= s.h - 4 && !this.hit(b));
      if (!spot) continue;
      const { cy, b } = spot;
      this.boxes.push(b);
      this.edged(x, y, 2.5, 4, 1.8);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(cx, up ? cy + 7 : cy - NAME_SIZE - 3);
      g.strokeStyle = '#fff';
      g.lineWidth = 1.2;
      g.stroke();
      this.text(t, cx, cy, '#fff', 'center');
    }
    g.globalAlpha = 1;
  }
  /** いて座A*の位置のマーク */
  private cross(x0: number, y0: number): void {
    const { g } = this;
    g.beginPath();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      g.moveTo(x0 + dx * 7, y0 + dy * 7);
      g.lineTo(x0 + dx * 15, y0 + dy * 15);
    }
    for (const [w, c] of [
      [3.5, 'rgb(5 8 12/.7)'],
      [1.8, '#ff9d5c'],
    ] as const) {
      g.lineWidth = w;
      g.strokeStyle = c;
      g.stroke();
    }
    this.boxes.push([x0 - 17, y0 - 17, x0 + 17, y0 + 17]);
  }
  /** 背景を付けた、いて座A*の名前 */
  private label(t: string, x0: number, y0: number, r: number): void {
    const p = this.place(t, x0, y0, r);
    if (!p) return;
    const { g } = this,
      [x, y, al, w] = p,
      l = al === 'left' ? x : al === 'right' ? x - w : x - w / 2;
    g.fillStyle = SHADE;
    g.beginPath();
    g.roundRect(l - 8, y - 16, w + 16, 23, 11);
    g.fill();
    this.text(t, x, y, '#ffc79a', al);
  }
  private picked(x0: number, y0: number, k: number, cut: number): void {
    const { s, g } = this,
      [x, y] = starOf(s.pick).at(s.t),
      px = x0 + x * k,
      py = y0 - y * k;
    if (!this.inside(px, py) || px < cut) return;
    this.boxes.push([px - 9, py - 9, px + 9, py + 9]);
    if (!s.shown.name || s.names <= 0) return;
    const p = this.place(s.pick, px, py, 10);
    if (!p) return;
    g.globalAlpha = s.names;
    this.text(s.pick, p[0], p[1], '#ffd98a', p[2]);
    g.globalAlpha = 1;
  }

  /* ---------- 見かけの大きさ ---------- */
  private body(b: Body, x0: number, y0: number, k: number): void {
    const { g, s } = this,
      r = (b.max * k) / 2,
      far = (b.min * k) / 2;
    this.edged(x0, y0, r, 4, 1.6);
    if (r - far > 5) {
      g.setLineDash([4, 4]);
      this.edged(x0, y0, far, 3.5, 1.3);
      g.setLineDash([]);
    }
    /* 小さな絵と名前を、円の上の空いた所に置く */
    const t = `地球から見た${b.name}`;
    let sub = angleRange(b.min, b.max);
    this.font(13);
    const w1 = g.measureText(t).width;
    this.font(12, 500);
    let w = 34 + w1 + g.measureText(sub).width;
    /* 狭い画面で入りきらないときは、角度を省く */
    if (w > s.w - 28) {
      sub = '';
      w = 26 + w1;
    }
    for (const way of [-90, 90, -55, -125, 55, 125, -20, 200]) {
      const ax = x0 + r * Math.cos(way * DEG),
        ay = y0 + r * Math.sin(way * DEG),
        x = Math.max(8, Math.min(s.w - w - 8, ax - w / 2)),
        y = ay + (Math.sin(way * DEG) < 0 ? -15 : 15) * (r < 6 ? 1.5 : 1);
      const q: Box = [x - 6, y - 13, x + w + 6, y + 13];
      if (q[1] < 4 || q[3] > s.h - 4 || Math.abs(ax - x - w / 2) > w * 0.6 || this.hit(q)) continue;
      this.boxes.push(q);
      g.fillStyle = SHADE;
      g.beginPath();
      g.roundRect(q[0], q[1], w + 12, 26, 13);
      g.fill();
      this.icon(b.pic, x + 9, y);
      this.text(t, x + 24, y + 4.7);
      this.text(sub, x + 32 + w1, y + 4.5, '#cdd6dd', 'left', 12, 500);
      return;
    }
  }
  private icon(pic: Body['pic'], x: number, y: number): void {
    const { g } = this,
      r = 9;
    if (pic === 'donut') {
      g.lineWidth = r * 0.62;
      g.strokeStyle = '#d99a55';
      this.circle(x, y, r * 0.69);
    } else if (pic === 'car') {
      /* 月面の自動車。車輪 2 つと台、後ろのアンテナ */
      g.strokeStyle = '#dfe6ea';
      g.lineWidth = 1.8;
      this.circle(x - 5, y + 4, 2.6);
      this.circle(x + 5, y + 4, 2.6);
      g.beginPath();
      g.moveTo(x - 8, y);
      g.lineTo(x + 8, y);
      g.moveTo(x + 1, y);
      g.lineTo(x + 1, y - 5);
      g.moveTo(x - 5, y);
      g.lineTo(x - 5, y - 6);
      g.moveTo(x - 8, y - 7);
      g.lineTo(x - 2, y - 7);
      g.stroke();
    } else if (this.discs.naturalWidth) {
      const side = this.discs.naturalHeight;
      g.drawImage(this.discs, pic * side, 0, side, side, x - r, y - r, 2 * r, 2 * r);
    }
  }

  /* ---------- 天体の名前 ---------- */
  private names(x0: number, y0: number, k: number, cut: number, live: number): void {
    const { s, g } = this;
    const list: { rank: number; name: string; x: number; y: number; star: boolean }[] = [];
    for (const n of NAMES) {
      if (s.v > n.from * 1.02 || s.v < n.to) continue;
      const x = x0 + (n.x / SEC) * k,
        y = y0 - (n.y / SEC) * k;
      if (!this.inside(x, y)) continue;
      const band = s.band === 'both' ? (x < cut ? 'v' : 'i') : s.band;
      if (n.band === 'both' || n.band === band) list.push({ rank: n.rank, name: n.name, x, y, star: false });
    }
    if (live > 0.4)
      for (const o of STARS) {
        /* 広く映している間は、S2 のほかの名前を出さない */
        if ((s.v > 5 * SEC && o.name !== 'S2') || o.name === s.pick) continue;
        const [px, py] = o.at(s.t),
          x = x0 + px * k,
          y = y0 - py * k;
        if (this.inside(x, y) && x >= cut)
          list.push({ rank: FIRST[o.name] ?? o.mag - 8, name: o.name, x, y, star: true });
      }
    /* 中心のマークを隠しているときは、星と同じ小さな名前で中心を示す */
    if (!s.shown.mark && x0 >= cut && s.band !== 'v' && s.v < V_IR && (RING_WIDTH / 2) * k < 6 && this.inside(x0, y0))
      list.push({ rank: -100, name: 'いて座A*', x: x0, y: y0, star: false });
    list.sort((a, b) => a.rank - b.rank);
    g.globalAlpha = s.names;
    let left = s.w < 600 ? 7 : 12;
    for (const { name, x, y, star } of list) {
      if (!left) break;
      const spot: Box = [x - 7, y - 7, x + 7, y + 7];
      if (this.hit(spot)) continue;
      const p = this.place(name, x, y, star ? 8 : 7);
      if (!p) continue;
      this.boxes.push(spot);
      left--;
      if (!star) this.edged(x, y, 5, 4, 1.6);
      this.text(name, p[0], p[1], '#fff', p[2]);
    }
    g.globalAlpha = 1;
  }
}
