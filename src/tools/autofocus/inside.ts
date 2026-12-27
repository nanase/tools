/**
 * 斜めから見たカメラの中の図。合わせる場所から出た光が、レンズの左右を通って撮像素子に届くまでを描く。
 * 床と板とカメラ（art）、足し込んだ光（light）、文字とレンズの縁（top）の 3 枚を重ねる
 */
import { pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { LightBuffer } from '@lib/optics/light-buffer';
import { TINT } from './blur';
import { arrow, COL, dot, MONO, type P2, SANS, shape, sized, stroke, text } from './draw';
import { imageAt, pupil, S_MAX, S_MIN, shiftOf } from './optic';

type C = CanvasRenderingContext2D;
type Rect = readonly [x: number, y: number, w: number, h: number];
export interface View {
  /** 合わせる物の距離 [m] と、写真の中の位置 [mm]（右・上が正） */
  u: number;
  x: number;
  y: number;
  /** 板に添える名前と距離 */
  name: string;
  s: number;
  N: number;
  /** レンズの行き先 */
  to: number;
  /** 合わせる場所のまわりの、ピントの合った切り抜き。at は写真の中の範囲 [中心 x, 中心 y, 幅, 高さ] */
  piece: HTMLCanvasElement;
  at: Rect;
  /** 写真の更新番号。写真か昼夜が替わると変わる */
  photo: string;
  /** 撮像素子に写る像（写真の向き） */
  face: HTMLCanvasElement;
}

/* 見る向き。撮像素子から右が x、上が y、手前（撮影者の左）が z */
const CY = Math.cos(0.74),
  SY = Math.sin(0.74),
  CP = Math.cos(0.46),
  SP = Math.sin(0.46);
/** 拡大図の倍率 */
const ZOOM = 5.4;
/** 床の高さ */
const FLOOR = -44;
/** 切り抜いた板を広げる倍率。何の写真か見分けられるように、合わせる場所を中心に広げる */
const BIG = 1.6;
/** 物の距離 [m] を、床の上の撮像素子からの位置にする。20 m より遠い物は 20 m の所に置く */
const NEAR = 0.9,
  FAR = 20,
  place = (u: number): number => 165 + (105 * Math.log(Math.min(FAR, u) / NEAR)) / Math.log(FAR / NEAR);
/** 足し込む光の本数と、1 回に足す本数 */
const RAYS = 24000,
  STEP = 1100;
/** 左半分と右半分。角の始まりと色 */
const HALVES = [
  [-Math.PI / 2, COL.L],
  [Math.PI / 2, COL.R],
] as const;

export class Inside {
  private k = 2;
  private ox = 0;
  private oy = 0;
  private W = 0;
  private H = 0;
  /** 拡大図の場所 */
  private lens: Rect = [0, 0, 1, 1];
  private s = S_MIN;
  private readonly lb = new LightBuffer();
  private rays = 0;
  private lightKey = '';
  private artKey = '';
  private readonly upside = document.createElement('canvas');
  constructor(
    private readonly art: HTMLCanvasElement,
    private readonly light: HTMLCanvasElement,
    readonly top: HTMLCanvasElement,
  ) {}
  /** 光の足し込みが済んだか */
  get settled(): boolean {
    return this.rays >= RAYS;
  }

  private P(x: number, y: number, z: number): P2 {
    return [this.ox + this.k * (x * CY - z * SY), this.oy - this.k * (y * CP - (x * SY + z * CY) * SP)];
  }
  /** 撮像素子の点 (y, z) を中央に置いた拡大図の座標で描く */
  private zoomed(y: number, z: number, draw: () => void): void {
    const { k, ox, oy, lens } = this;
    this.k = k * ZOOM;
    this.ox = 0;
    this.oy = 0;
    const [px, py] = this.P(0, y, z);
    this.ox = lens[0] + lens[2] * 0.56 - px;
    this.oy = lens[1] + lens[3] * 0.54 - py;
    draw();
    this.k = k;
    this.ox = ox;
    this.oy = oy;
  }
  /** 光軸に垂直な円か、その一部 */
  private ring(x: number, r: number, from = 0, sweep = 2 * Math.PI, y = 0, z = 0): P2[] {
    const n = 60;
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = from + (sweep * i) / n;
      return this.P(x, y + r * Math.sin(a), z + r * Math.cos(a));
    });
  }
  /** 光軸に垂直な長方形。中心 (y, z)・幅 w・高さ h */
  private card(x: number, y: number, z: number, w: number, h: number): P2[] {
    return [
      this.P(x, y + h / 2, z + w / 2),
      this.P(x, y + h / 2, z - w / 2),
      this.P(x, y - h / 2, z - w / 2),
      this.P(x, y - h / 2, z + w / 2),
    ];
  }
  /** 長方形に絵を貼る */
  private paste(c: C, cv: HTMLCanvasElement, [a, b, , d]: readonly P2[]): void {
    c.save();
    c.transform(
      (b[0] - a[0]) / cv.width,
      (b[1] - a[1]) / cv.width,
      (d[0] - a[0]) / cv.height,
      (d[1] - a[1]) / cv.height,
      a[0],
      a[1],
    );
    c.drawImage(cv, 0, 0);
    c.restore();
  }
  /** 写真の中の位置を板の場所にする。物はレンズの中心を通る直線の上に置く。m は撮像素子の 1 mm が板の何 mm か */
  private board({ u, s, x, y, at }: View): { X: number; m: number; y: number; z: number; w: number; h: number } {
    const X = place(u),
      m = (X - s) / s;
    return {
      X,
      m,
      y: (y + (at[1] - y) * BIG) * m,
      z: -(x + (at[0] - x) * BIG) * m,
      w: at[2] * m * BIG,
      h: at[3] * m * BIG,
    };
  }

  draw(v: View): void {
    const box = this.art.getBoundingClientRect(),
      key = [
        v.photo,
        v.u,
        v.x,
        v.y,
        v.name,
        v.s.toFixed(4),
        v.N,
        v.to.toFixed(3),
        ...v.at,
        box.width,
        box.height,
      ].join();
    if (key !== this.artKey) {
      if (!this.back(v)) return;
      this.artKey = key;
      this.front(v);
    }
    this.shine(v);
  }

  private back(v: View): boolean {
    const g = sized(this.art, 1.75);
    if (!g) return false;
    const { c, w, h } = g;
    this.W = w;
    this.H = h;
    this.s = v.s;
    this.k = (w - 16) / (276 * CY + 62 * SY);
    this.ox = w - 8 - this.k * 40 * SY;
    this.oy = this.k * 118;
    const ly = this.oy + this.k * 42;
    this.lens = [8, ly, w - 16, h - ly - 8];
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0d1216');
    sky.addColorStop(1, '#07090b');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    this.floor(c, w < 480);
    this.photo(c, v);
    this.body(c);

    /* 撮像素子の像は上下左右が逆になる */
    const { upside } = this,
      f = v.face;
    if (upside.width !== f.width || upside.height !== f.height) {
      upside.width = f.width;
      upside.height = f.height;
    }
    const q = upside.getContext('2d');
    q?.setTransform(-1, 0, 0, -1, upside.width, upside.height);
    q?.drawImage(f, 0, 0);
    this.sensor(c);
    c.save();
    c.beginPath();
    c.rect(...this.lens);
    c.clip();
    c.fillStyle = '#0a0f12';
    c.fillRect(...this.lens);
    this.zoomed(-v.y, v.x, () => this.sensor(c, 0.28));
    c.restore();
    return true;
  }
  private floor(c: C, small: boolean): void {
    const col = 'rgba(120,150,165,.13)';
    for (let x = -280; x <= 20; x += 20) stroke(c, [this.P(x, FLOOR, 70), this.P(x, FLOOR, -70)], col);
    for (let z = -70; z <= 70; z += 20) stroke(c, [this.P(-280, FLOOR, z), this.P(20, FLOOR, z)], col);
    const mark = 'rgba(200,215,220,.35)';
    stroke(c, [this.P(-place(NEAR), FLOOR, 0), this.P(-place(FAR), FLOOR, 0)], mark, 2);
    for (const u of [1, 2, 5, 10, 20]) {
      const x = -place(u),
        [tx, ty] = this.P(x, FLOOR, 15);
      stroke(c, [this.P(x, FLOOR, 6), this.P(x, FLOOR, -6)], mark, 2);
      text(c, `${u}${small ? '' : ' m'}`, tx, ty + 5, { col: COL.ink2, align: 'center', font: MONO, halo: true });
    }
  }
  /** 合わせる物。写真から切り抜いた板を床に立てる */
  private photo(c: C, v: View): void {
    const b = this.board(v),
      card = this.card(-b.X, b.y, b.z, b.w, b.h);
    stroke(c, [this.P(-b.X, FLOOR, b.z), this.P(-b.X, b.y - b.h / 2, b.z)], 'rgba(190,205,210,.5)', 3);
    c.fillStyle = 'rgba(150,170,180,.35)';
    shape(
      c,
      [
        [-6, 8],
        [6, 8],
        [6, -8],
        [-6, -8],
      ].map(([x, z]) => this.P(-b.X + x, FLOOR, b.z + z)),
    );
    c.fill();
    this.paste(c, v.piece, card);
    c.strokeStyle = 'rgba(230,235,238,.7)';
    c.lineWidth = 1.2;
    shape(c, card);
    c.stroke();
  }
  /** カメラの胴の輪郭 */
  private body(c: C): void {
    const col = 'rgba(170,190,200,.24)',
      [a, b] = [-26, 9].map((x) => this.card(x, 0, 0, 96, 60));
    for (const q of [a, b]) stroke(c, [...q, q[0]], col);
    a.forEach((p, i) => {
      stroke(c, [p, b[i]], col);
    });
  }
  private sensor(c: C, alpha = 1): void {
    shape(c, this.card(0, 0, 0, 38, 26));
    c.fillStyle = '#10161a';
    c.fill();
    c.strokeStyle = '#8fa1ab';
    c.lineWidth = 1.5;
    c.stroke();
    c.globalAlpha = alpha;
    this.paste(c, this.upside, this.card(0, 0, 0, 36, 24));
    c.globalAlpha = 1;
  }

  /** 光線を少しずつ足し込む */
  private shine(v: View): void {
    const k = pixelRatio(1.5),
      w = Math.round(this.W * k),
      h = Math.round(this.H * k),
      cv = this.light,
      c = cv.getContext('2d'),
      { lb } = this;
    if (!c || !w || !h) return;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
      lb.resize(c, w, h);
      this.lightKey = '';
    }
    const key = [v.s.toFixed(3), v.u, v.x, v.y, v.N].join();
    if (key !== this.lightKey) {
      this.lightKey = key;
      lb.clear();
      this.rays = 0;
    }
    if (this.settled) return;
    const r = pupil(v.N) / 2,
      { X, m } = this.board(v),
      I = 0.55 * (r / 21) ** 0.4,
      [lx, ly, lw, lh] = this.lens,
      clip = [Math.ceil(lx * k), Math.ceil(ly * k), Math.floor((lx + lw) * k), Math.floor((ly + lh) * k)] as const,
      line = (a: P2, b: P2, col: readonly number[], i: number, hw: number, at?: typeof clip): void =>
        lb.line(a[0] * k, a[1] * k, b[0] * k, b[1] * k, col, i, hw * k, at),
      /* レンズの円の点を通った光が、撮像素子に当たる所。ピントが合うと、どの点からも同じ所に集まる */
      t = 1 - v.s / imageAt(v.u),
      from = this.P(-X, v.y * m, -v.x * m);
    for (let i = this.rays; i < this.rays + STEP; i++) {
      const q = Math.sqrt((i * 0.754877666 + 0.5) % 1) * r,
        a = ((i * 0.569840291 + 0.5) % 1) * 2 * Math.PI,
        y = q * Math.sin(a),
        z = q * Math.cos(a),
        col = z > 0 ? TINT.L : TINT.R,
        pair = (): [P2, P2] => [this.P(-v.s, y, z), this.P(0, y * t - v.y, z * t + v.x)],
        [b, d] = pair();
      line(from, b, col, I * 0.5, 0.6);
      line(b, d, col, I, 0.6);
      this.zoomed(-v.y, v.x, () => line(...pair(), col, I * 1.1, 0.8, clip));
    }
    this.rays += STEP;
    lb.present(c, (22 * k * Math.min(1, this.W / 700)) / this.rays);
  }

  private front(v: View): void {
    const g = sized(this.top);
    if (!g) return;
    const { c, w } = g,
      x = -v.s,
      R = pupil(1.4) / 2,
      r = pupil(v.N) / 2;
    /* レンズの縁と、光の通る円の左右 */
    stroke(c, this.ring(x - 9, R + 5), 'rgba(175,190,198,.35)', 2);
    stroke(c, this.ring(x + 9, R + 5), 'rgba(175,190,198,.6)', 2);
    for (const [from, col] of HALVES) {
      shape(c, this.ring(x, r, from, Math.PI));
      c.fillStyle = `${col}2e`;
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 1.6;
      c.stroke();
    }
    /* 絞りの羽根がふさぐ所 */
    if (r < R - 0.5) {
      const outer = new Path2D();
      for (const q of [this.ring(x, R), this.ring(x, r).reverse()]) {
        q.forEach((p, i) => {
          if (i) outer.lineTo(...p);
          else outer.moveTo(...p);
        });
        outer.closePath();
      }
      c.fillStyle = 'rgba(8,10,12,.62)';
      c.fill(outer, 'evenodd');
    }
    this.names(c, w, v, R);
    this.closeup(c, v, r);
    this.travel(c, v, R);
  }
  private names(c: C, w: number, v: View, R: number): void {
    const x = -v.s,
      tag = (t: string, [px, py]: P2, dx: number, dy: number, col: string = COL.ink): void =>
        text(c, t, px + dx, py + dy, { col, align: 'center', halo: true });
    tag('レンズ', this.P(x, R + 5, 0), 0, -13);
    tag('左側', this.P(x, 0, R + 6), -6, 18, COL.L);
    tag('右側', this.P(x, 0, -R - 6), 8, -16, COL.R);
    const [sx, sy] = this.P(0, -14, -20);
    text(c, '撮像素子', Math.min(w - 8, sx + 8), sy + 26, { align: 'right', halo: true });
    const b = this.board(v),
      [bx, by] = this.P(-b.X, b.y + b.h / 2, b.z);
    c.font = SANS;
    const half = c.measureText(v.name).width / 2 + 8;
    text(c, v.name, Math.max(half, bx), Math.max(10, by - 14), { align: 'center', halo: true });
  }
  /** 拡大図。左右の光が撮像素子に当たる所と、その間隔 */
  private closeup(c: C, v: View, r: number): void {
    const [lx, ly, lw, lh] = this.lens,
      guide = 'rgba(230,232,228,.4)';
    c.setLineDash([3, 4]);
    stroke(c, [[lx, ly], this.P(0, -13, 19)], guide);
    stroke(c, [[lx + lw, ly], this.P(0, -13, -19)], guide);
    c.setLineDash([]);
    c.strokeStyle = COL.line2;
    c.strokeRect(...this.lens);
    const spot = r * (1 - v.s / imageAt(v.u)),
      d = shiftOf(v.u, v.s, v.N);
    c.save();
    c.beginPath();
    c.rect(...this.lens);
    c.clip();
    this.zoomed(-v.y, v.x, () => {
      for (const [from, col] of HALVES) {
        shape(c, this.ring(0, spot, from, Math.PI, -v.y, v.x));
        c.fillStyle = `${col}d8`;
        c.fill();
      }
      if (Math.abs(d) > 0.1) {
        const y = -Math.abs(spot) - 1.2 - v.y,
          a = this.P(0, y, d / 2 + v.x),
          b = this.P(0, y, -d / 2 + v.x);
        stroke(c, [[a[0], a[1] - 5], a, b, [b[0], b[1] - 5]], '#fff', 2);
        text(
          c,
          `実際のずれ ${Math.abs(d).toFixed(2)} mm`,
          (a[0] + b[0]) / 2,
          Math.min(ly + lh - 10, Math.max(a[1], b[1]) + 15),
          { col: '#fff', align: 'center', halo: true },
        );
      } else {
        const [x, y] = this.P(0, -1.6 - v.y, v.x);
        text(c, '1 点に集まる', x, y + 14, { col: COL.ok, align: 'center', halo: true });
      }
    });
    c.restore();
    text(c, '1 点から出た光が届く範囲（拡大・像は上下左右が逆）', lx + 8, ly + 14, { halo: true });
  }
  /** 床の上の、レンズの動く範囲と行き先 */
  private travel(c: C, v: View, R: number): void {
    const at = this.P(-v.s, FLOOR, 0);
    stroke(c, [this.P(-S_MIN, FLOOR, 0), this.P(-S_MAX, FLOOR, 0)], 'rgba(200,215,220,.45)', 2);
    stroke(c, [at, this.P(-v.s, -R - 5, 0)], 'rgba(230,232,228,.5)');
    dot(c, ...at, 4.5, COL.ink);
    if (Math.abs(v.to - v.s) > 0.1) arrow(c, at, this.P(-clamp(v.to, S_MIN, S_MAX), FLOOR, 0), COL.ink, 3);
  }

  /** レンズの上か */
  hit(x: number, y: number): boolean {
    const [cx, cy] = this.P(-this.s, 0, 0);
    return y < this.lens[1] && Math.hypot(x - cx, (y - cy) * 0.7) < 34 * this.k;
  }
  /** 横へ引いた量 [px] を、レンズの移動量 [mm] にする */
  pull(dx: number): number {
    return -dx / (this.k * CY);
  }
}
