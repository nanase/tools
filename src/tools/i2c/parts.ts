/**
 * 部品の絵（canvas）: 基板の上の小さな部品・スイッチ・ビットの升。通信の中身には触れない。
 * 部品の色はテーマで変えない。輪郭線を引かず、面ごとに明るさを変えて塗る。tone は、機器の状態に合わせて色を沈める関数
 */
import { mix } from '@lib/gfx/color';

export type G = CanvasRenderingContext2D;
export type Pt = readonly [number, number];

/** 暗い部品の上の色（ダークのテーマの色と同じ） */
export const ON = {
  ch1: '#f2c230',
  ch2: '#52c4dd',
  m: '#ff9a52',
  s: '#5fd08a',
  m2: '#b48cf0',
  warn: '#ff6f8c',
  ink: '#eef1ee',
} as const;

/** 線の色。High で明るく、Low で暗い */
export const LOW = { sda: '#2a7288', scl: '#786c22' } as const;
export const lit = (v: number, vdd: number, low: string, col: string): string =>
  mix(low, col, Math.max(0, Math.min(1, v / vdd)));
/** はんだの付いた穴と端子 */
export const PAD = '#c9ced2';
/** IC の面と、中のスイッチの金属。しくみの図（SVG）も同じ色で描く */
export const CHIP = {
  top: '#434a50',
  front: '#15181a',
  well: '#101315',
  lip: '#2a2f34',
  pin: '#dfe4e7',
  /** 抵抗の両端の金属の側面と、抵抗の上の面 */
  edge: '#8b949a',
  resistor: '#30363b',
} as const;
/** 基板の上の電源とグランドの線。SDA・SCL より目立たない、くすんだ色 */
export const POWER = { vdd: '#b4666c', gnd: '#717c83' } as const;
export const METAL = { lever: '#d8dde0', gnd: '#b4bcc2' } as const;

export function poly(g: G, ps: readonly Pt[], fill: string | CanvasGradient): void {
  g.beginPath();
  ps.forEach((p, i) => {
    if (i) g.lineTo(p[0], p[1]);
    else g.moveTo(p[0], p[1]);
  });
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}
/** 1 本の線 */
export function seg(
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: string | CanvasGradient,
  w: number,
): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}
export function disc(g: G, x: number, y: number, r: number, fill: string, ry = r): void {
  g.beginPath();
  g.ellipse(x, y, r, ry, 0, 0, 2 * Math.PI);
  g.fillStyle = fill;
  g.fill();
}
export function round(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[],
  fill: string | CanvasGradient,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}
/** 幅 room に入らなければ横に縮めて書く（左端 x・上下の中央 y） */
export function fitText(g: G, t: string, x: number, y: number, room: number): void {
  const w = g.measureText(t).width;
  g.save();
  g.translate(x, y);
  if (w > room) g.scale(room / w, 1);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(t, 0, 0);
  g.restore();
}

export interface SwitchLook {
  /** 閉じて線を下げている経路の色 */
  on: string;
  /** レバーの金属 */
  lever: string;
  /** グランドの端子の金属 */
  gnd: string;
  /** 部品の色を、機器の状態に合わせて沈める */
  tone: (c: string) => string;
  /** 線の太さ */
  w: number;
  /** グランドの記号の幅の倍率 */
  gw?: number;
}
/**
 * オープンドレインのスイッチ。(x, y) が軸、上へ up だけ線の側の端子が伸び、長さ len のレバーが下のグランドの端子に着く。
 * open は開き（0 で閉じている）。グランドの端子は、回路図のグランドの記号と同じ 3 段の金属
 */
export function openDrain(
  g: G,
  x: number,
  y: number,
  up: number,
  len: number,
  open: number,
  on: boolean,
  k: SwitchLook,
): void {
  const a = open * 1.02,
    ex = x + len * Math.sin(a),
    ey = y + len * Math.cos(a),
    c = on ? k.on : k.tone(k.lever),
    m = on ? k.on : k.tone(k.gnd),
    yb = y + len,
    gw = k.gw ?? 1;
  [
    [8, 0],
    [5, 4.5],
    [2.2, 9],
  ].forEach(([r0, d]) => {
    const r = r0 * gw;
    g.fillStyle = m;
    g.fillRect(x - r, yb + d, 2 * r, 3);
    g.fillStyle = on ? 'rgb(255 255 255 / .35)' : k.tone(mix(k.gnd, '#ffffff', 0.5));
    g.fillRect(x - r, yb + d, 2 * r, 1);
  });
  g.lineCap = 'butt';
  seg(g, x, y - up, x, y, c, k.w);
  g.lineCap = 'round';
  if (open > 0) seg(g, x + 3, y + 2, ex + 3, ey + 2, 'rgb(0 0 0 / .45)', k.w * 0.85);
  seg(g, x, y, ex, ey, c, k.w);
  seg(g, x - 0.8, y, ex - 0.8, ey, on ? 'rgb(255 255 255 / .4)' : k.tone(mix(k.lever, '#ffffff', 0.45)), 1.1);
  disc(g, x, y, k.w * 0.85, c);
  disc(g, x, y, k.w * 0.32, '#2a2410');
}

/** ビットの升の中身 */
export interface BitCell {
  /** 出す数字。まだ届いていない升は '' か、自分のアドレスの薄い数字 */
  t: string;
  /** got 届いた・bad 自分のアドレスと違う・own 自分のアドレス（まだ届いていない） */
  k: 'got' | 'bad' | 'own' | '';
}
/** ビットの升の色 */
export interface CellLook {
  edge: string;
  fill?: string;
  ink: string;
  own: string;
  bad: string;
}
/** 8 つのビットの升。幅が狭いときは数字の代わりに、1 を全体の塗り、0 を下だけの塗りで示す */
export function cells(
  g: G,
  x: number,
  y: number,
  cw: number,
  h: number,
  bits: readonly BitCell[],
  c: CellLook,
  font: string,
): void {
  const digits = cw >= 11;
  g.lineWidth = 1;
  bits.forEach((b, i) => {
    const u = x + i * cw,
      bad = b.k === 'bad',
      w = cw - (digits ? 2 : cw < 7 ? 1 : 1.5),
      /* 塗りと縁の間。細い升では詰めて、塗りの幅を残す */
      gap = cw < 7 ? 1 : 1.5;
    if (c.fill) {
      g.fillStyle = c.fill;
      g.fillRect(u, y, w, h);
    }
    g.strokeStyle = bad ? c.bad : c.edge;
    g.strokeRect(u + 0.5, y + 0.5, w - 1, h - 1);
    if (!b.t) return;
    g.fillStyle = bad ? c.bad : b.k === 'got' ? c.ink : c.own;
    if (digits) {
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(b.t, u + w / 2, y + h / 2 + 0.5);
    } else if (b.k !== 'own' && b.t === '1') g.fillRect(u + gap, y + 2.5, w - 2 * gap, h - 5);
    else if (b.k !== 'own') g.fillRect(u + gap, y + h - 6, w - 2 * gap, 3.5);
  });
}

/** IC の中のグランドの線。2 つのスイッチの下をつなぎ、GND の足の側へ抜ける。閉じたスイッチからの経路だけを on の色にする */
export function groundRail(
  g: G,
  /** 2 つのスイッチの位置と、線の高さ */
  xs: readonly [number, number],
  y: number,
  /** GND の足へ抜ける所 */
  out: { x: number; y: number },
  closed: readonly [boolean, boolean],
  metal: string,
  on: string,
): void {
  const draw = (from: number, c: string) => {
    g.beginPath();
    g.moveTo(from, y + 1.5);
    g.lineTo(out.x, y + 1.5);
    g.lineTo(out.x, out.y);
    g.strokeStyle = c;
    g.lineWidth = 3;
    g.stroke();
  };
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  for (const x of xs) draw(x, metal);
  xs.forEach((x, i) => {
    if (closed[i]) draw(x, on);
  });
}

/** 基板を貫く穴。線が基板の裏へ回る所 */
export function via(g: G, x: number, y: number, ring: string, r = 3.8): void {
  disc(g, x, y, r, ring);
  disc(g, x, y, r * 0.42, '#101614');
}

/** 取り付けの穴。中に机の色が見える */
export function hole(g: G, x: number, y: number, under: string, tone: (c: string) => string): void {
  disc(g, x, y, 7.2, tone('#c9b272'), 6.2);
  disc(g, x, y, 5.4, mix(under, '#1a0e04', 0.55), 4.6);
}
/** IC の縁の端子。x が中央 */
export function pad(g: G, x: number, y: number, w: number, h: number, tone: (c: string) => string): void {
  g.fillStyle = tone(CHIP.pin);
  g.fillRect(x - w / 2, y, w, h);
}

/** 立てた水晶振動子（足元の中央が x, y） */
export function crystal(g: G, x: number, y: number, tone: (c: string) => string): void {
  round(g, x - 9, y - 5, 26, 13, 6, 'rgb(0 0 0 / .32)');
  round(g, x - 12, y - 15, 24, 20, 6, tone('#929ba1'));
  round(g, x - 12, y - 15, 24, 15, 6, tone('#c4cbd0'));
  round(g, x - 9.5, y - 13, 19, 10, 4.5, tone('#dfe4e7'));
}
/** 金属のふたに空気穴のあるセンサの素子 */
export function lid(g: G, x: number, y: number, tone: (c: string) => string): void {
  round(g, x - 11, y - 9, 29, 26, 2, 'rgb(0 0 0 / .36)');
  round(g, x - 14, y - 12, 28, 25, 2, tone('#8d969c'));
  round(g, x - 14, y - 15, 28, 23, 2, tone('#ccd2d6'));
  round(g, x - 12, y - 13.4, 24, 19.6, 1.5, tone('#dde2e5'));
  disc(g, x - 5, y - 8, 2.4, tone('#22272b'), 2);
}
/** 寝かせたボタン電池（中央が x, y） */
export function coin(g: G, x: number, y: number, r: number, tone: (c: string) => string): void {
  const q = r * 0.84;
  disc(g, x + 4, y + 7, r, 'rgb(0 0 0 / .32)', q);
  disc(g, x, y + 4, r, tone('#7d868c'), q);
  g.fillStyle = tone('#7d868c');
  g.fillRect(x - r, y, 2 * r, 4);
  disc(g, x, y, r, tone('#b9c1c6'), q);
  disc(g, x, y, r - 2.5, tone('#d3d9dc'), q - 2.5);
  g.lineCap = 'butt';
  seg(g, x - r * 0.3, y, x + r * 0.3, y, tone('#6f787e'), 2);
  seg(g, x, y - r * 0.27, x, y + r * 0.27, tone('#6f787e'), 2);
}
/** 面実装の抵抗に刷る値。有効数字 2 桁で表せれば 3 桁（4.7 kΩ なら 472）、表せなければ 4 桁（4.75 kΩ なら 4751） */
export function resistorCode(ohm: number): string {
  const digits = (n: number) => {
    const e = Math.floor(Math.log10(ohm)) - n + 1,
      m = Math.round(ohm / 10 ** e);
    return m === 10 ** n ? { m: m / 10, e: e + 1 } : { m, e };
  };
  const two = digits(2),
    { m, e } = Math.abs((two.m * 10 ** two.e) / ohm - 1) < 0.001 ? two : digits(3);
  return `${m}${e}`;
}
/** 面実装の抵抗。両端が金属で、黒い上面に 3 桁の値 */
export function chipR(g: G, a: number, z: number, y: number, t: string, mono: string): void {
  const l = z - a;
  round(g, a + 2, y - 3, l + 1, 10, 1, 'rgb(0 0 0 / .4)');
  round(g, a, y - 6, l, 11.5, 1, CHIP.edge);
  round(g, a, y - 6, l, 9, 1, CHIP.pin);
  g.fillStyle = '#0c0e10';
  g.fillRect(a + 4, y - 6, l - 8, 11.5);
  g.fillStyle = CHIP.resistor;
  g.fillRect(a + 4, y - 6, l - 8, 9.5);
  if (!t) return;
  g.font = `700 9.5px ${mono}`;
  g.fillStyle = '#eef1ee';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(t, (a + z) / 2, y - 0.8);
}
/** アドレスを決める 3 組のはんだの端子 */
export function jumpers(g: G, x: number, y: number, tone: (c: string) => string): void {
  for (const i of [-1, 0, 1]) {
    round(g, x - 9, y + i * 11 - 4, 8, 8, 1, tone('#d9b866'));
    round(g, x + 1, y + i * 11 - 4, 8, 8, 1, tone('#d9b866'));
    disc(g, x, y + i * 11 - 0.5, 4.6, tone('#d5dadd'), 3.4);
  }
}
