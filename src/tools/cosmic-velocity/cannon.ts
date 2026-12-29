/** 大砲・塔・煙の絵。長さは絵の目盛りで、砲耳から砲口までが 31 */
type G = CanvasRenderingContext2D;
type Point = [number, number];
const TAU = 2 * Math.PI;

/** 上から下へ色が替わる塗り */
function shade(c: G, y0: number, y1: number, stops: readonly (readonly [number, string])[]): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [at, col] of stops) g.addColorStop(at, col);
  return g;
}

/**
 * 大砲。(x, y) は車輪が乗る所、up は上の向きの傾き [rad]、barrel は砲身の向き（画面の角度）、s は倍率。
 * 砲身が左を向くときは、台ごと左右を反転する
 */
export function drawCannon(c: G, x: number, y: number, up: number, barrel: number, s: number, alpha = 1): void {
  const flip = Math.cos(barrel - up) < -0.02 ? -1 : 1;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.rotate(up);
  c.scale(s * flip, s);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  /* 台 */
  c.fillStyle = shade(c, -12, 0, [
    [0, '#b27a42'],
    [1, '#6d4522'],
  ]);
  c.strokeStyle = '#1a100a';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-23, -1);
  c.lineTo(-4, -13);
  c.lineTo(5, -13);
  c.lineTo(7, -5);
  c.lineTo(-18, 0);
  c.closePath();
  c.fill();
  c.stroke();
  /* 砲身 */
  c.save();
  c.translate(0, -13);
  c.rotate(Math.atan2(Math.sin(barrel - up), Math.cos(barrel - up) * flip));
  c.fillStyle = shade(c, -6, 6, [
    [0, '#8d9aa5'],
    [0.35, '#dfe7ec'],
    [0.6, '#75828d'],
    [1, '#2c343b'],
  ]);
  c.beginPath();
  c.moveTo(-10, -5.6);
  c.quadraticCurveTo(-15, 0, -10, 5.6);
  for (const [px, py] of [
    [27, 3.7],
    [27, 5],
    [31, 5],
    [31, -5],
    [27, -5],
    [27, -3.7],
  ])
    c.lineTo(px, py);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = '#2c343b';
  c.fillRect(-7, -5.4, 2, 10.6);
  c.fillRect(8, -5, 2, 9.8);
  c.beginPath();
  c.arc(-14.5, 0, 2.2, 0, TAU);
  c.fill();
  c.restore();
  /* 車輪 */
  for (const [w, col] of [
    [4.4, '#1a100a'],
    [2.6, '#c98d50'],
  ] as const) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.arc(0, -8, 7.6, 0, TAU);
    c.stroke();
  }
  c.lineWidth = 1.4;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4,
      dx = 7 * Math.cos(a),
      dy = 7 * Math.sin(a);
    c.beginPath();
    c.moveTo(-dx, -8 - dy);
    c.lineTo(dx, -8 + dy);
    c.stroke();
  }
  c.fillStyle = '#3a4249';
  c.beginPath();
  c.arc(0, -8, 2.2, 0, TAU);
  c.fill();
  c.restore();
}

/** 塔。foot は地面、top は大砲の車輪が乗る所。どちらも画面の px */
export function drawTower(c: G, foot: Point, top: Point, s: number, alpha: number): void {
  const dx = top[0] - foot[0],
    dy = top[1] - foot[1],
    h = Math.hypot(dx, dy),
    ux = dx / h,
    uy = dy / h,
    w0 = Math.min(16, 6 + h * 0.1) * s,
    n = Math.max(1, Math.round(h / 16));
  const at = (k: number, side: number): Point => {
    const w = (w0 + (5 * s - w0) * k) * side;
    return [foot[0] + dx * k - uy * w, foot[1] + dy * k + ux * w];
  };
  c.save();
  c.globalAlpha = alpha;
  c.lineCap = 'round';
  for (const [w, col] of [
    [3.6, '#0c1116'],
    [1.6, '#c3ced6'],
  ] as const) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    for (const side of [-1, 1]) {
      c.moveTo(...at(0, side));
      c.lineTo(...at(1, side));
      for (let i = 0; i < n; i++) {
        c.moveTo(...at(i / n, side));
        c.lineTo(...at((i + 1) / n, -side));
      }
    }
    c.moveTo(top[0] + uy * 26 * s, top[1] - ux * 26 * s);
    c.lineTo(top[0] - uy * 16 * s, top[1] + ux * 16 * s);
    c.stroke();
  }
  c.restore();
}

/** 発射の光と煙。k は 0〜1 の進み */
export function drawSmoke(c: G, x: number, y: number, barrel: number, k: number, s: number): void {
  if (k >= 1) return;
  c.save();
  c.translate(x, y);
  c.rotate(barrel);
  c.scale(s, s);
  if (k < 0.16) {
    const g = c.createRadialGradient(6, 0, 0, 6, 0, 22);
    g.addColorStop(0, '#fff6d8');
    g.addColorStop(0.4, 'rgba(255,190,80,.9)');
    g.addColorStop(1, 'rgba(255,120,40,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(6, 0, 22, 0, TAU);
    c.fill();
  }
  for (let i = 0; i < 9; i++) {
    const q = i / 8;
    c.globalAlpha = 0.5 * (1 - k);
    c.fillStyle = i % 2 ? '#e8ecef' : '#b9c2c9';
    c.beginPath();
    c.arc(k * (8 + 34 * q), Math.sin(i * 2.4) * 9 * k, 3 + 9 * k * (1 - 0.4 * q), 0, TAU);
    c.fill();
  }
  c.restore();
}
