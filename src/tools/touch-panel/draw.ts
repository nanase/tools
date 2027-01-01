/** 3 つの図に共通の、色・文字・電極・目印の描き方 */
export type G = CanvasRenderingContext2D;
/** 図の色。図は配色の設定に関わらず暗い */
export const C = {
  bg: '#0b1016',
  /** 送信電極・受信電極 */
  tx: '#e0a458',
  rx: '#5cb8e6',
  /** 検出した位置・誤検出 */
  hit: '#ff5f7a',
  ghost: '#ffd24a',
  /** しきい値と断面の位置 */
  key: '#ffe08a',
  ink: '#eef3f6',
  sub: '#aebac3',
  wet: '#c79bff',
  /** 静電容量が増えたマス */
  rise: '#6b4a9c',
  glass: '#05080b',
  rim: '#4a5865',
} as const;
/** 文字や目印のまわりの縁取り */
const EDGE = 'rgb(8 11 15/.85)';

const RAMP = [
  [22, 44, 60],
  [24, 104, 122],
  [44, 168, 150],
  [190, 226, 120],
  [255, 246, 190],
];
/** 減少量の割合 t（0〜1）の色。shade は明るさの倍率 */
export function ramp(t: number, shade = 1): string {
  const u = Math.max(0, Math.min(0.9999, t)) * 4,
    i = Math.floor(u),
    f = u - i;
  return `rgb(${[0, 1, 2].map((c) => Math.round((RAMP[i][c] + (RAMP[i + 1][c] - RAMP[i][c]) * f) * shade)).join(' ')})`;
}
export const font = (px: number, w = 600): string => `${w} ${px}px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
export const mono = (px: number, w = 500): string => `${w} ${px}px "Fira Mono",ui-monospace,monospace`;

export function round(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
export function text(
  g: G,
  s: string,
  x: number,
  y: number,
  f: string,
  c: string = C.ink,
  al: CanvasTextAlign = 'left',
) {
  g.font = f;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.fillStyle = c;
  g.fillText(s, x, y);
}
/** 縁取りつきの文字 */
export function label(
  g: G,
  s: string,
  x: number,
  y: number,
  f: string,
  c: string = C.ink,
  al: CanvasTextAlign = 'center',
) {
  g.font = f;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 3.4;
  g.strokeStyle = EDGE;
  g.strokeText(s, x, y);
  g.fillStyle = c;
  g.fillText(s, x, y);
}
/** 色を付けたマスの中の数字。t は減少量の割合で、明るいマスでは暗い文字にする */
export function digit(g: G, s: string, x: number, y: number, f: string, t: number): void {
  if (t > 0.5) text(g, s, x, y, f, '#10202a', 'center');
  else label(g, s, x, y, f, '#fff');
}
/** 符号つきの整数。減少量 v が正なら − を付ける */
export const signed = (v: number): string => `${v < 0 ? '+' : '−'}${Math.abs(v)}`;
/** 図の中の案内。中央の位置を渡す */
export function hint(g: G, s: string, x: number, y: number, px: number): void {
  const w = s.length * px + 20;
  round(g, x - w / 2, y - 14, w, 28, 8);
  g.fillStyle = 'rgb(9 14 20/.88)';
  g.fill();
  text(g, s, x, y + 0.5, font(px, 700), '#fff', 'center');
}
/** ガラスの縁。m はガラスの外側の幅 */
export function rim(g: G, x: number, y: number, w: number, h: number, m: number, r: number): void {
  round(g, x - m, y - m, w + m * 2, h + m * 2, r);
  g.fillStyle = C.glass;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = C.rim;
  g.stroke();
}

/**
 * ひし形の電極。横につながる送信電極と、縦につながる受信電極。p は 1 間隔の px。
 * row・col は、明るく描く送信電極と受信電極の番号
 */
export function lattice(g: G, x: number, y: number, nx: number, ny: number, p: number, row = -1, col = -1): void {
  const r = p / 2 - Math.max(0.8, p * 0.035);
  const diamond = (cx: number, cy: number): void => {
    g.moveTo(cx - r, cy);
    g.lineTo(cx, cy - r);
    g.lineTo(cx + r, cy);
    g.lineTo(cx, cy + r);
    g.closePath();
  };
  g.save();
  g.beginPath();
  g.rect(x, y, nx * p, ny * p);
  g.clip();
  g.fillStyle = C.rx;
  for (let i = 0; i < nx; i++) {
    const cx = x + (i + 0.5) * p;
    g.beginPath();
    for (let j = 0; j <= ny; j++) diamond(cx, y + j * p);
    g.rect(cx - p * 0.07, y, p * 0.14, ny * p);
    g.globalAlpha = i === col ? 0.8 : 0.3;
    g.fill();
  }
  g.fillStyle = C.tx;
  for (let j = 0; j < ny; j++) {
    const cy = y + (j + 0.5) * p;
    g.beginPath();
    for (let i = 0; i <= nx; i++) diamond(x + i * p, cy);
    g.rect(x, cy - p * 0.05, nx * p, p * 0.14);
    g.globalAlpha = j === row ? 0.8 : 0.26;
    g.fill();
  }
  g.restore();
}

/** 検出した位置の目印。dot は中央に点を描くか */
export function cross(g: G, x: number, y: number, r: number, dot = true): void {
  for (const [w, c] of [
    [4.6, EDGE],
    [2.4, C.hit],
  ] as const) {
    g.beginPath();
    for (const [a, b] of [
      [0.71, 0.71],
      [-0.71, 0.71],
      [0.71, -0.71],
      [-0.71, -0.71],
    ]) {
      g.moveTo(x + a * r * 0.62, y + b * r * 0.62);
      g.lineTo(x + a * r, y + b * r);
    }
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  }
  if (!dot) return;
  g.beginPath();
  g.arc(x, y, 3.6, 0, 7);
  g.fillStyle = C.hit;
  g.fill();
  g.lineWidth = 1.2;
  g.strokeStyle = EDGE;
  g.stroke();
}
/** 誤検出した位置の目印。点線の円で描く */
export function ghost(g: G, x: number, y: number, r: number): void {
  g.setLineDash([5, 4]);
  for (const [w, c] of [
    [4.6, EDGE],
    [2.4, C.ghost],
  ] as const) {
    g.beginPath();
    g.arc(x, y, r * 0.72, 0, 7);
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  }
  g.setLineDash([]);
  g.beginPath();
  g.arc(x, y, 3.2, 0, 7);
  g.fillStyle = C.ghost;
  g.fill();
}
