/**
 * 極板のまわりの拡大図。極板の電子の増減は、たまった電荷（電子の数）だけで決める。
 * 電子 j は、電荷が j + 1 個分になると極板に着く。着くまでは導線に 1 つずつ並ぶので、進む速さが電流に比例する
 */
import { electron, type Font, type G, text } from '@lib/circuit/carrier';
import { random } from '@lib/num/rng';

/** 電荷 FULL [C]（10 V・10,000 µF）のときに増える電子の数。見やすさで決めた数で、実際はずっと多い */
export const MOST = 24,
  FULL = 0.1;
/** 電子が着く場所の、1 枚あたりの列と 1 列の数 */
const COLS = 3,
  ROWS = 10,
  /** 導線から極板の中の場所に着くまでの長さ（電子の数） */
  INNER = 3;
const BACK = '#0b1016',
  LEAD = '#39444e';
/** 1 列の中で埋める順。上下にばらける */
const ORDER = Array.from({ length: ROWS }, (_, i) => i).sort((p, q) => ((p * 0.618) % 1) - ((q * 0.618) % 1));

export class Gap {
  /** 電子が着く場所: 極板の内側の面からの長さと、上からの位置 */
  private slots: [number, number][] = [];
  /** 絶縁体の分子。turn はもとの向き、w・p は揺れの速さと位相 */
  private readonly dipoles: { x: number; y: number; turn: number; w: number; p: number }[] = [];
  private time = 0;
  /** 極板の上と下の端、左の極板の左右の端、右の極板の左右の端 */
  private box = { t: 0, b: 0, l0: 0, l1: 0, r0: 0, r1: 0 };
  /** w × h は図の大きさ、r は電子の半径 [px] */
  constructor(
    readonly w: number,
    private readonly h: number,
    private readonly r: number,
  ) {
    /* 間隔がいちばん広いときの範囲に並べておき、絶縁体の中だけを描く */
    const dx = r * 4.6,
      dy = dx * 0.72,
      cols = Math.ceil((w * 0.17) / dx),
      rows = Math.ceil(h / 2 / dy);
    for (let i = -cols; i <= cols; i++)
      for (let j = -rows; j <= rows; j++)
        this.dipoles.push({
          x: w / 2 + i * dx,
          y: h / 2 + j * dy,
          turn: random() * Math.PI * 2,
          w: 0.6 + random() * 1.4,
          p: random() * 7,
        });
  }
  /** 文字の大きさ。広い画面では大きくする */
  private font(wide: number, narrow: number, color: string): Font {
    return { px: this.w > 700 ? wide : narrow, halo: BACK, color };
  }
  /** 極板の面積と間隔（いちばん大きいときが 1）に合わせる。図の長さも同じ比にする */
  shape(area: number, gap: number): void {
    const { w, h, r } = this,
      H = (h - 56) * area,
      g = w * (w > 700 ? 0.15 : 0.17) * gap,
      pw = Math.max(r * 7.6, w * 0.1),
      [t, b] = [(h - H) / 2, (h + H) / 2];
    this.box = { t, b, l0: w / 2 - g - pw, l1: w / 2 - g, r0: w / 2 + g, r1: w / 2 + g + pw };
    /* 内側の列から埋める。面積が変わっても並ぶ順は同じで、間だけが変わる */
    this.slots = Array.from({ length: COLS }, (_, c) =>
      ORDER.map((i): [number, number] => [r * (1.35 + c * 2.2), t + ((i + 0.5 + (c % 2 ? 0.25 : -0.25)) / ROWS) * H]),
    ).flat();
  }
  step(dt: number): void {
    this.time += dt;
  }
  /** 上の端 top から描く。q はたまった電荷（電子の数）、v は電圧（±10 V が ±1）、i は電流 [A] */
  draw(g: G, top: number, q: number, v: number, i: number): void {
    const { w, h, r } = this,
      { t, b, l0, l1, r0, r1 } = this.box,
      m = h / 2,
      lead = r * 2.9;
    g.save();
    g.translate(0, top);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    g.fillStyle = BACK;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#123129';
    g.fillRect(l1, t, r0 - l1, b - t);
    /* 導線と極板 */
    g.fillStyle = LEAD;
    g.fillRect(0, m - lead, l0 + 2, lead * 2);
    g.fillRect(r1 - 2, m - lead, w - r1 + 2, lead * 2);
    const metal = g.createLinearGradient(0, t, 0, b);
    metal.addColorStop(0, '#46525d');
    metal.addColorStop(1, '#333d47');
    g.fillStyle = metal;
    g.beginPath();
    g.roundRect(l0, t, l1 - l0, b - t, [5, 0, 0, 5]);
    g.roundRect(r0, t, r1 - r0, b - t, [0, 5, 5, 0]);
    g.fill();
    this.molecules(g, v);
    this.plate(g, -1, -q);
    this.plate(g, 1, q);
    if (Math.abs(i) > 3e-5) this.arrows(g, Math.sign(i), m, lead);
    const name = (s: string, x: number, color: string): void => text(g, s, x, b + 13, this.font(14, 12.5, color));
    name('極板', (l0 + l1) / 2, '#dfe6ec');
    name('極板', (r0 + r1) / 2, '#dfe6ec');
    name('絶縁体', w / 2, '#a5ecd4');
    text(g, '模式図', 12, 18, { ...this.font(14, 12.5, '#9fb0bd'), align: 'left' });
    g.restore();
  }
  /** 導線の上と下に、電流と電子の向き。dir は電流が右向きなら 1 */
  private arrows(g: G, dir: number, m: number, lead: number): void {
    const { w } = this,
      { l0, r1 } = this.box,
      L = Math.min(34, l0 * 0.4);
    for (const x of [l0 / 2, (w + r1) / 2])
      for (const [y, d, name, color] of [
        [m - lead - 13, dir, '電流', '#ffd84a'],
        [m + lead + 13, -dir, '電子', '#7fd0ee'],
      ] as const) {
        g.strokeStyle = g.fillStyle = color;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x - L * d, y);
        g.lineTo(x + (L - 5) * d, y);
        g.stroke();
        g.beginPath();
        g.moveTo(x + L * d, y);
        g.lineTo(x + (L - 9) * d, y - 5);
        g.lineTo(x + (L - 9) * d, y + 5);
        g.fill();
        text(g, name, x, y + (y < m ? -13 : 14), this.font(13.5, 12.5, color));
      }
  }
  /** 絶縁体の分子。電圧がないときは向きがばらばらで、電圧をかけると負の側が正の極板を向く */
  private molecules(g: G, v: number): void {
    const { r, time } = this,
      { t, b, l1, r0 } = this.box,
      L = r * 1.25,
      /* そろう割合。0.7 乗は、低い電圧でも変化が見えるように決めた */
      k = Math.min(1, Math.abs(v)) ** 0.7,
      to = v >= 0 ? 1 : -1;
    g.save();
    g.beginPath();
    g.rect(l1, t, r0 - l1, b - t);
    g.clip();
    g.lineCap = 'round';
    g.lineWidth = r * 1.15;
    for (const { x, y, turn, w, p } of this.dipoles) {
      const free = turn + Math.sin(time * w + p) * 0.5,
        /* もとの向きと、そろう向きを混ぜる */
        a = Math.atan2(
          (1 - k) * Math.sin(free) + 0.1 * k * Math.sin(time * 2.4 + p),
          (1 - k) * Math.cos(free) + 1.4 * k * to,
        ),
        [c, s] = [Math.cos(a) * L, Math.sin(a) * L];
      for (const [side, color] of [
        [-1, '#3e9bc4'],
        [1, '#d98650'],
      ] as const) {
        g.strokeStyle = color;
        g.beginPath();
        g.moveTo(x + side * c, y + side * s);
        g.lineTo(x, y);
        g.stroke();
      }
    }
    g.restore();
  }
  /** 片側の極板と導線の電子。side は左が −1・右が 1、q は増えた電子の数で、負なら足りない数 */
  private plate(g: G, side: 1 | -1, q: number): void {
    const { r, w, h, slots } = this,
      { l0, l1, r0, r1 } = this.box,
      m = h / 2,
      n = slots.length,
      /* 導線の電子の間隔 */
      gap = r * 1.35,
      [face, mouth, end] = side > 0 ? [r0, r1, w] : [l1, l0, 0],
      slot = (j: number): [number, number] => {
        const [x, y] = slots[j % n];
        return [face + side * x, y];
      },
      /** 場所 j に着く電子の位置。u は着くまでの残り（電子の数）。導線では、row の偶数と奇数で上下 2 列に並ぶ */
      at = (j: number, u: number, row = j): [number, number] => {
        const my = m + (row % 2 ? 1 : -1) * r * 1.35;
        if (u >= INNER) return [mouth + side * (u - INNER) * gap, my];
        const [x, y] = slot(j),
          k = u / INNER,
          e = k * k * (3 - 2 * k);
        return [x + (mouth - x) * e, y + (my - y) * Math.min(1, e * 1.25)];
      },
      far = INNER + (Math.abs(end - mouth) + r * 2) / gap;
    if (q >= 0) {
      const full = Math.floor(q);
      for (let j = 0; j < Math.min(full, n); j++) electron(g, ...slot(j), r);
      for (let j = full; j + 1 - q < far; j++) electron(g, ...at(j, j + 1 - q), r);
    } else {
      for (let j = 0; j < Math.min(-q, n); j++) this.lack(g, ...slot(j));
      /* 場所 j から出る電子。負の j は、電荷が 0 のときに導線にいた電子で、上の分岐の電子 −j − 1 と同じ */
      for (let j = Math.ceil(-q) - 1; -q - j < far; j--) {
        const u = -q - j;
        g.globalAlpha = Math.min(1, u * 5);
        electron(g, ...at(j < 0 ? -j - 1 : j, u, j + 1), r);
      }
      g.globalAlpha = 1;
    }
  }
  /** 電子が不足した部分 */
  private lack(g: G, x: number, y: number): void {
    const s = this.r * 0.98;
    g.fillStyle = '#ffb27d';
    g.beginPath();
    g.roundRect(x - s, y - s, s * 2, s * 2, s * 0.35);
    g.fill();
    g.fillStyle = '#3a1a08';
    g.fillRect(x - s * 0.58, y - s * 0.15, s * 1.16, s * 0.3);
    g.fillRect(x - s * 0.15, y - s * 0.58, s * 0.3, s * 1.16);
  }
}
