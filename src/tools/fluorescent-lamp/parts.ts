/** 点灯管の外側と、点灯管・安定器の中の図。長さは mm */
import { disc, type G, glow, mix, rgba, unit } from './pen';

export interface StarterState {
  /** バイメタルの熱さ。1 で接点が閉じる */
  bend: number;
  closed: boolean;
  glowing: boolean;
  /** 接点の火花 0〜1 */
  spark: number;
}
/** 点灯管の外側。口金を上、ガラスを下にして mm で描く。y = 0 が口金とガラスの境目 */
export function starterCap(g: G): void {
  const q = g.createLinearGradient(-8.5, 0, 8.5, 0);
  for (const [o, c] of [
    [0, '#5d666c'],
    [0.22, '#e6eaec'],
    [0.42, '#a5aeb4'],
    [0.7, '#c9d0d4'],
    [1, '#565f65'],
  ] as const)
    q.addColorStop(o, c);
  /* 黒い絶縁物と先の接点 */
  g.fillStyle = '#23282c';
  g.beginPath();
  g.moveTo(-6.4, -17);
  g.lineTo(-3, -19.4);
  g.lineTo(3, -19.4);
  g.lineTo(6.4, -17);
  g.fill();
  g.fillStyle = '#c4ccd1';
  g.beginPath();
  g.roundRect(-2.6, -20.8, 5.2, 1.7, 0.8);
  g.fill();
  /* ねじ（E17） */
  g.fillStyle = q;
  g.beginPath();
  g.moveTo(-8, 0);
  g.lineTo(-8, -5);
  const n = 4,
    p = 2.9;
  for (let i = 0; i < n; i++) {
    const y = -5 - i * p;
    g.quadraticCurveTo(-9.1, y - p * 0.5, -7.5, y - p);
  }
  g.lineTo(-6.2, -17.2);
  g.lineTo(6.2, -17.2);
  g.lineTo(7.5, -5 - n * p);
  for (let i = n - 1; i >= 0; i--) {
    const y = -5 - i * p;
    g.quadraticCurveTo(9.1, y - p * 0.5, i ? 7.5 : 8, y);
  }
  g.lineTo(8, 0);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgb(20 26 32/.42)';
  g.lineWidth = 0.55;
  for (let i = 0; i <= n; i++) {
    g.beginPath();
    g.moveTo(-7.5, -5 - i * p + 0.5);
    g.quadraticCurveTo(0, -5 - i * p + 1.5, 7.5, -5 - i * p - 0.3);
    g.stroke();
  }
  g.fillStyle = q;
  g.beginPath();
  g.roundRect(-8.4, -1.2, 16.8, 1.6, 0.6);
  g.fill();
}
export function starterBulb(g: G): void {
  g.beginPath();
  g.moveTo(-7.8, 0);
  g.lineTo(-7.8, 15.4);
  g.bezierCurveTo(-7.8, 19.2, -5, 19.8, 0, 19.8);
  g.bezierCurveTo(5, 19.8, 7.8, 19.2, 7.8, 15.4);
  g.lineTo(7.8, 0);
  g.closePath();
}
/** 点灯管の中の図。(x, y) がガラスの部分のほぼ中央、u で 13 mm */
export function starterInside(g: G, x: number, y: number, u: number, s: StarterState): void {
  const m = u / 13;
  g.save();
  g.translate(x, y - 7 * m);
  g.scale(m, m);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  starterBulb(g);
  g.fillStyle = 'rgb(150 190 205/.13)';
  g.fill();
  /* 放電: 電極のまわりが橙に光る */
  if (s.glowing) {
    g.save();
    starterBulb(g);
    g.clip();
    glow(g, 1.4, 9.4, 11, [255, 122, 60], 0.62);
    glow(g, 2, 9.4, 5.4, [255, 190, 130], 0.75);
    g.restore();
  }
  /* ガラスの支え（ステム） */
  g.fillStyle = 'rgb(176 210 222/.3)';
  g.strokeStyle = 'rgb(200 226 236/.55)';
  g.lineWidth = 0.25;
  g.beginPath();
  g.moveTo(-7, 0);
  g.quadraticCurveTo(-4.8, 0.8, -4.7, 2.4);
  g.lineTo(-4.7, 3.6);
  g.quadraticCurveTo(-4.6, 4.9, -3.2, 4.9);
  g.lineTo(3.9, 4.9);
  g.quadraticCurveTo(5.3, 4.9, 5.4, 3.6);
  g.lineTo(5.4, 2.4);
  g.quadraticCurveTo(5.5, 0.8, 7, 0);
  g.closePath();
  g.fill();
  g.stroke();
  /* 導線と動かない電極 */
  const XF = 4.2,
    hot = unit(s.bend),
    gap = s.closed ? 0 : 1.75 * (1 - 0.88 * hot) + 0.14;
  g.strokeStyle = '#a3633a';
  g.lineWidth = 0.42;
  for (const [a, b] of [
    [-3.2, -3.2],
    [4.2, XF],
  ]) {
    g.beginPath();
    g.moveTo(a, 0.2);
    g.lineTo(b, 5);
    g.stroke();
  }
  g.strokeStyle = '#b4bec5';
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(XF, 4.4);
  g.lineTo(XF, 13);
  g.stroke();
  /* バイメタル: U 字に曲げた板。温まると開いて、先が右の電極に触れる */
  const tip = XF - 0.72 - gap,
    ty = 7.4,
    strip = (d: number, c: string, w: number) => {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(-3.2 + d, 4.4);
      g.lineTo(-3.2 + d, 11);
      g.bezierCurveTo(-3.2 + d, 15.4 - d, tip - 0.5 - d, 15.6 - d, tip - d * 0.9 - 0.05, 11.2);
      g.lineTo(tip - d * 0.9, ty + 0.9);
      g.stroke();
    };
  strip(0.24, rgba([mix(178, 236, hot), mix(156, 116, hot), mix(104, 48, hot)]), 0.62);
  strip(-0.2, rgba([mix(168, 206, hot), mix(178, 158, hot), mix(186, 136, hot)]), 0.5);
  g.strokeStyle = rgba([mix(168, 206, hot), mix(178, 158, hot), mix(186, 136, hot)]);
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(tip, ty + 1.2);
  g.quadraticCurveTo(tip, ty - 0.1, tip - 1.4, ty - 0.7);
  g.stroke();
  const cx = XF - 0.5 - gap / 2;
  if (s.spark > 0.01) {
    glow(g, cx, 9.4, 7.5, [150, 190, 255], s.spark);
    glow(g, cx, 9.4, 2.4, [255, 255, 255], s.spark);
  }
  starterBulb(g);
  g.strokeStyle = '#c8dbe4';
  g.lineWidth = 0.4;
  g.stroke();
  g.strokeStyle = 'rgb(255 255 255/.16)';
  g.lineWidth = 0.4;
  g.beginPath();
  g.moveTo(-6.9, 5);
  g.lineTo(-6.9, 14);
  g.stroke();
  starterCap(g);
  g.restore();
}
/** 安定器を鉄心の面で切った図。横幅は約 1.72u。i は電流の強さ −1〜1、flash は高い電圧の光、turn は磁束の点線の進み */
export function ballastInside(g: G, x: number, y: number, u: number, i: number, flash: number, turn: number): void {
  const m = (1.72 * u) / 64;
  g.save();
  g.translate(x, y);
  g.scale(m, m);
  /* 鉄心: 外の脚 7、中央の脚 11、窓 46 × 8.5 */
  const HW = 32,
    HH = 21,
    w = 22.5,
    c = 5.5,
    o = 14,
    q = g.createLinearGradient(0, -HH, 0, HH);
  q.addColorStop(0, '#8f9aa2');
  q.addColorStop(1, '#5f6a72');
  g.fillStyle = q;
  g.beginPath();
  g.roundRect(-HW, -HH, 2 * HW, 2 * HH, 1);
  g.rect(-w, -o, 2 * w, o - c);
  g.rect(-w, c, 2 * w, o - c);
  /* 中央の脚の先のすき間 */
  g.rect(w - 1.4, -c, 1.4, 2 * c);
  g.fill('evenodd');
  /* 積んだ鉄板を留めるリベット */
  g.fillStyle = '#49535a';
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      disc(g, a * (HW - 4.6), b * (HH - 3.6), 1.3);
      g.fill();
    }
  /* 巻き枠と、切った電線 */
  for (const s of [-1, 1]) {
    g.fillStyle = '#e9e6da';
    g.fillRect(-w + 0.5, s < 0 ? -c - 1.1 : c, 2 * w - 1, 1.1);
    for (const a of [-1, 1]) g.fillRect(a < 0 ? -w + 0.5 : w - 1.7, s < 0 ? -o + 0.5 : c, 1.2, o - c - 0.5);
    const d = 1.72,
      n = Math.floor((2 * w - 4) / d),
      x0 = -(n * d) / 2 + d / 2;
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < n - (r % 2); k++) {
        const px = x0 + k * d + (r % 2 ? d / 2 : 0),
          py = s * (c + 2 + r * 1.55);
        g.fillStyle = '#8a4620';
        disc(g, px, py, 0.82);
        g.fill();
        g.fillStyle = '#df8f57';
        disc(g, px, py, 0.58);
        g.fill();
      }
  }
  /* 磁束: 中央の脚から外の脚を回る */
  const a = unit(Math.abs(i));
  if (a > 0.02) {
    g.lineCap = 'round';
    for (const [d, k] of [
      [0.28, 1],
      [0.72, 0.75],
    ] as const)
      for (const s of [-1, 1]) {
        const yi = s * mix(c - 0.6, 0.9, d),
          yo = s * mix(o + 1.2, HH - 1.2, d),
          xe = mix(w + 1.6, HW - 1.6, d);
        g.strokeStyle = `rgb(120 214 255/${(a * k).toFixed(3)})`;
        g.lineWidth = 0.9 + 0.7 * a;
        g.setLineDash([3.6, 3]);
        g.lineDashOffset = -turn * 26;
        g.beginPath();
        g.moveTo(-xe, yi);
        g.lineTo(xe, yi);
        g.lineTo(xe, yo);
        g.lineTo(-xe, yo);
        g.closePath();
        g.stroke();
      }
    g.setLineDash([]);
  }
  if (flash > 0.01) {
    g.globalCompositeOperation = 'lighter';
    glow(g, 0, 0, 44, [110, 190, 255], 0.75 * flash);
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
}
