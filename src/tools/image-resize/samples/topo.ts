/** 文字: 湖と山の地形図。陰影・等高線・道・線路の上に、大きさの違う地名と高さの数字を置く */
import { type Img, mkImg } from '../resample';

const GO = 'system-ui,"Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif',
  MIN = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","Noto Serif CJK JP",serif';
type P = readonly (readonly [number, number])[];

export function genTopo(): Img {
  const W = 768,
    H = 512,
    cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  /* 高さ [m]。山の塊にノイズの尾根を足す */
  const h2 = (i: number, j: number): number => {
      let n = (i * 374761393 + j * 668265263 + 5 * 1442695041) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
    },
    vn = (x: number, y: number): number => {
      const i = Math.floor(x),
        j = Math.floor(y),
        s = (t: number): number => t * t * t * (t * (6 * t - 15) + 10),
        u = s(x - i),
        v = s(y - j);
      return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v;
    },
    bump = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): number =>
      Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2),
    elev = (x: number, y: number): number => {
      let r = 0,
        a = 1,
        f = 1 / 120;
      for (let k = 0; k < 5; k++) {
        /* 段ごとに向きを変え、格子の向きが地形に出ないようにする */
        const q = 0.6 + k * 1.13,
          u = x * Math.cos(q) - y * Math.sin(q),
          v = x * Math.sin(q) + y * Math.cos(q);
        r += a * (1 - Math.sqrt((2 * vn(u * f + k * 7.3 + 9, v * f + k * 3.1 + 9) - 1) ** 2 + 0.012));
        a *= 0.43;
        f *= 2.03;
      }
      const m =
        1.06 * bump(x, y, 214, 150, 150, 120) +
        0.72 * bump(x, y, 40, 330, 120, 110) +
        0.62 * bump(x, y, 560, 40, 150, 84) +
        0.3 * bump(x, y, 330, 40, 120, 70);
      return (
        60 +
        1150 * m * (0.42 + 0.36 * r) +
        26 * r -
        150 * bump(x, y, 520, 300, 150, 84) +
        46 * bump(x, y, 640, 440, 170, 60) +
        40 * bump(x, y, 720, 150, 90, 50)
      );
    };
  const N = new Float32Array((W + 2) * (H + 2));
  for (let y = 0; y < H + 2; y++) for (let x = 0; x < W + 2; x++) N[y * (W + 2) + x] = elev(x, y);
  const at = (x: number, y: number): number => N[y * (W + 2) + x],
    SEA = 68;
  /* 高さの色と、左上からの光の陰影、等高線（20 m、100 m ごとに太く） */
  const im = c.createImageData(W, H),
    ST: readonly (readonly [number, number, number, number])[] = [
      [60, 205, 224, 178],
      [200, 226, 232, 186],
      [420, 240, 226, 176],
      [700, 226, 196, 148],
      [1000, 208, 174, 140],
      [1300, 236, 226, 216],
    ];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const e = at(x, y),
        gx = at(x + 1, y) - e,
        gy = at(x, y + 1) - e,
        p = (y * W + x) * 4;
      let col: number[];
      if (e < SEA) {
        const d = Math.min(1, (SEA - e) / 70);
        col = [176 - 50 * d, 214 - 40 * d, 234 - 18 * d];
        const g = Math.hypot(gx, gy) + 1e-6,
          q = Math.abs(((SEA - e) % 15) - 7.5) / g;
        if (q < 0.45) col = col.map((v) => v * 0.9);
      } else {
        let k = 0;
        while (k < ST.length - 2 && e > ST[k + 1][0]) k++;
        const t = Math.min(1, Math.max(0, (e - ST[k][0]) / (ST[k + 1][0] - ST[k][0])));
        col = [1, 2, 3].map((i) => ST[k][i] + (ST[k + 1][i] - ST[k][i]) * t);
        const l = (1 + (gx + gy) * 0.13) / Math.sqrt(1 + (gx * gx + gy * gy) * 0.03);
        col = col.map((v) => v * Math.min(1.12, Math.max(0.68, 0.5 + 0.5 * l)));
      }
      const g = Math.hypot(gx, gy) + 1e-6;
      if (e >= SEA) {
        const d1 = Math.abs(e - Math.round(e / 20) * 20) / g,
          d5 = Math.abs(e - Math.round(e / 100) * 100) / g,
          a = Math.max(0.5 * Math.min(1, Math.max(0, 0.95 - d1)), 0.85 * Math.min(1, Math.max(0, 1.35 - d5)));
        col = [col[0] + (134 - col[0]) * a, col[1] + (82 - col[1]) * a, col[2] + (44 - col[2]) * a];
      }
      const ds = Math.abs(e - SEA) / g;
      if (ds < 1.1) col = [48, 104, 158];
      im.data.set([col[0], col[1], col[2], 255], p);
    }
  c.putImageData(im, 0, 0);

  const path = (p: P): void => {
      /* 点をなめらかにつなぐ */
      c.beginPath();
      c.moveTo(p[0][0], p[0][1]);
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[Math.max(0, i - 1)],
          b = p[i],
          d = p[i + 1],
          e = p[Math.min(p.length - 1, i + 2)];
        c.bezierCurveTo(
          b[0] + (d[0] - a[0]) / 6,
          b[1] + (d[1] - a[1]) / 6,
          d[0] - (e[0] - b[0]) / 6,
          d[1] - (e[1] - b[1]) / 6,
          d[0],
          d[1],
        );
      }
    },
    stroke = (p: P, w: number, s: string, dash: number[] = []): void => {
      c.lineWidth = w;
      c.strokeStyle = s;
      c.setLineDash(dash);
      path(p);
      c.stroke();
      c.setLineDash([]);
    };
  c.lineJoin = 'round';
  /* 川 */
  stroke(
    [
      [176, 214],
      [220, 250],
      [262, 262],
      [306, 290],
      [352, 288],
      [392, 300],
      [408, 304],
    ],
    2.6,
    '#3068a0',
  );
  stroke(
    [
      [176, 214],
      [220, 250],
      [262, 262],
      [306, 290],
      [352, 288],
      [392, 300],
      [408, 304],
    ],
    1.2,
    '#8cc4e6',
  );
  /* 町: 建物の小さな四角を区画に並べる */
  const block = (x: number, y: number, a: number, nx: number, ny: number, seed: number): void => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.strokeStyle = '#8b8378';
    c.lineWidth = 1;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        c.fillStyle = '#f7f0dc';
        c.fillRect(i * 22, j * 17, 20, 15);
        c.strokeRect(i * 22, j * 17, 20, 15);
        c.fillStyle = '#d98a62';
        for (let k = 0; k < 6; k++)
          if (h2(i * 9 + k, j * 5 + seed) > 0.28)
            c.fillRect(i * 22 + 2 + (k % 3) * 6, j * 17 + 2 + Math.floor(k / 3) * 6.5, 3 + 2 * h2(k, i + seed), 4.5);
      }
    c.restore();
  };
  block(272, 397, -0.1, 6, 4, 3);
  block(182, 426, -0.1, 3, 3, 13);
  block(664, 128, 0.12, 4, 3, 8);
  /* 道: 縁取りのある太い道と、細い道 */
  const R1: P = [
      [-10, 470],
      [80, 446],
      [180, 408],
      [300, 380],
      [400, 382],
      [470, 404],
      [560, 440],
      [660, 452],
      [780, 420],
    ],
    R2: P = [
      [300, 380],
      [290, 330],
      [330, 262],
      [400, 214],
      [470, 190],
      [560, 176],
      [640, 190],
      [700, 196],
      [780, 176],
    ],
    R3: P = [
      [180, 408],
      [150, 350],
      [160, 300],
      [130, 252],
      [150, 214],
    ];
  for (const r of [R1, R2]) stroke(r, 6.4, '#8a4a1e');
  for (const r of [R1, R2]) stroke(r, 4.4, '#f8b24a');
  stroke(R3, 3.4, '#5a5248');
  stroke(R3, 2, '#fff');
  stroke(
    [
      [150, 214],
      [170, 190],
      [196, 178],
      [214, 150],
    ],
    1.2,
    '#3a332a',
    [5, 3],
  );
  stroke(
    [
      [330, 262],
      [300, 210],
      [262, 180],
      [214, 150],
    ],
    1.2,
    '#3a332a',
    [5, 3],
  );
  /* 橋: 川を渡る所の両側に短い線を引く */
  c.save();
  c.translate(308, 288);
  c.rotate(-1.02);
  c.strokeStyle = '#1d1a16';
  c.lineWidth = 1.6;
  c.beginPath();
  for (const s of [-1, 1]) {
    c.moveTo(-9, s * 7);
    c.lineTo(-6, s * 5);
    c.lineTo(6, s * 5);
    c.lineTo(9, s * 7);
  }
  c.stroke();
  c.restore();
  /* 線路: 白黒の縞 */
  const RW: P = [
    [-10, 500],
    [120, 484],
    [250, 478],
    [380, 476],
    [480, 470],
    [580, 478],
    [690, 496],
    [780, 500],
  ];
  stroke(RW, 4.6, '#222');
  stroke(RW, 2.6, '#fff', [8, 8]);
  c.fillStyle = '#fff';
  c.strokeStyle = '#222';
  c.lineWidth = 1.5;
  c.fillRect(372, 471, 26, 10);
  c.strokeRect(372, 471, 26, 10);
  /* 経緯線 */
  c.strokeStyle = 'rgba(40,60,90,.45)';
  c.lineWidth = 0.7;
  c.beginPath();
  for (let x = 128; x < W; x += 192) {
    c.moveTo(x + 0.5, 0);
    c.lineTo(x + 0.5, H);
  }
  for (let y = 104; y < H; y += 152) {
    c.moveTo(0, y + 0.5);
    c.lineTo(W, y + 0.5);
  }
  c.stroke();

  /* 文字: 白い縁取りで地の線から浮かせる */
  const T = (
    s: string,
    x: number,
    y: number,
    sz: number,
    col = '#1d1a16',
    font = GO,
    wt = 600,
    o: { a?: number; sp?: number; al?: CanvasTextAlign } = {},
  ): void => {
    c.save();
    c.translate(x, y);
    c.rotate(o.a ?? 0);
    c.font = `${wt} ${sz}px ${font}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(255,253,246,.92)';
    c.lineWidth = Math.max(2.2, sz * 0.16);
    const sp = o.sp ?? 0,
      wd = [...s].reduce((v, ch) => v + c.measureText(ch).width + sp, -sp);
    let X = o.al === 'center' ? -wd / 2 : o.al === 'right' ? -wd : 0;
    if (!sp) {
      c.strokeText(s, X, 0);
      c.fillStyle = col;
      c.fillText(s, X, 0);
    } else
      for (const ch of s) {
        c.strokeText(ch, X, 0);
        c.fillStyle = col;
        c.fillText(ch, X, 0);
        X += c.measureText(ch).width + sp;
      }
    c.restore();
  };
  /** 近くのいちばん高い位置に標高点の記号と高さを置く */
  const peak = (x0: number, y0: number, n: string, sz: number): void => {
    let x = x0,
      y = y0;
    for (let j = Math.max(26, y0 - 34); j <= y0 + 34; j++)
      for (let i = Math.max(8, x0 - 34); i <= x0 + 34; i++) if (at(i, j) > at(x, y)) [x, y] = [i, j];
    const e = Math.round(at(x, y)).toLocaleString('en-US');
    c.beginPath();
    c.moveTo(x, y - 6);
    c.lineTo(x + 5.5, y + 4);
    c.lineTo(x - 5.5, y + 4);
    c.closePath();
    c.fillStyle = '#fff';
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#5a2c12';
    c.stroke();
    T(n, x + 11, y - 5, sz, '#4a2410', MIN, 700);
    T(e, x + 11, y + sz * 0.62 + 1, 12, '#4a2410', GO, 600);
  };
  peak(214, 150, '鬱金岳', 30);
  peak(40, 318, '鷲羽峰', 22);
  peak(556, 42, '麒麟山', 22);
  peak(322, 52, '襲名山', 16);
  T('鏡ヶ池', 540, 304, 40, '#1d5488', MIN, 600, { sp: 12, al: 'center' });
  T('Lake Kagami', 540, 336, 14, '#1d5488', 'Georgia,"Times New Roman",serif', 400, { al: 'center' });
  T(`水深 ${Math.round(SEA - at(560, 284))}`, 566, 266, 10, '#1d5488', GO, 500);
  T('画素町', 338, 426, 30, '#1d1a16', GO, 800, { al: 'center' });
  T('縁取', 216, 449, 16, '#1d1a16', GO, 700, { al: 'center' });
  T('網点台', 706, 162, 22, '#1d1a16', GO, 700, { al: 'center' });
  T('画素町駅', 385, 492, 12, '#1d1a16', GO, 700, { al: 'center' });
  T('議識橋', 330, 304, 12, '#1d1a16', GO, 600);
  T('細線川', 276, 252, 12, '#1d5488', MIN, 600, { a: 0.42, sp: 3 });
  T('県道 28 号', 474, 176, 10, '#6a3510', GO, 600, { a: -0.18 });
  T('国道 7 号', 566, 426, 10, '#6a3510', GO, 600, { a: 0.26 });
  T('登山口', 122, 238, 10, '#1d1a16', GO, 600);
  T('驚の滝', 186, 228, 10, '#1d5488', GO, 600);
  T('小学校', 300, 366, 8, '#1d1a16', GO, 500);
  T('郵便局', 408, 416, 8, '#1d1a16', GO, 500);
  T('展望台', 604, 150, 8, '#1d1a16', GO, 500);
  T('船着場', 342, 344, 8, '#1d1a16', GO, 500);
  T('キャンプ場', 694, 378, 8, '#1d1a16', GO, 500);
  /* 等高線の数字: 近くの 100 m ごとの線の上へ寄せる */
  for (const [x0, y0] of [
    [270, 104],
    [150, 96],
    [128, 176],
    [300, 176],
    [612, 84],
    [476, 84],
    [420, 140],
    [96, 404],
    [250, 330],
    [30, 230],
    [40, 176],
  ] as const) {
    let best = 1e9,
      b = [x0, y0, 0];
    for (let j = -22; j <= 22; j++)
      for (let i = -22; i <= 22; i++) {
        const e = at(x0 + i, y0 + j),
          k = Math.round(e / 100) * 100,
          v = Math.abs(e - k) + Math.hypot(i, j) * 0.12;
        if (k >= 100 && v < best) {
          best = v;
          b = [x0 + i, y0 + j, k];
        }
      }
    if (best < 6) T(b[2].toLocaleString('en-US'), b[0], b[1], 8, '#7a4420', GO, 500, { al: 'center' });
  }

  /* 方位: 同心円と放射の細い線 */
  const X0 = 706,
    Y0 = 62;
  c.fillStyle = 'rgba(255,253,246,.88)';
  c.beginPath();
  c.arc(X0, Y0, 48, 0, 6.283);
  c.fill();
  c.strokeStyle = '#2a2622';
  c.lineWidth = 1;
  for (const r of [48, 44, 34, 24, 14]) {
    c.beginPath();
    c.arc(X0, Y0, r, 0, 6.283);
    c.stroke();
  }
  c.beginPath();
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * 6.28319,
      r = i % 9 ? 41 : 14;
    c.moveTo(X0 + Math.cos(a) * r, Y0 + Math.sin(a) * r);
    c.lineTo(X0 + Math.cos(a) * 44, Y0 + Math.sin(a) * 44);
  }
  c.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 - Math.PI / 2,
      r = i ? 34 : 42;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(X0, Y0);
      c.lineTo(X0 + Math.cos(a + s * 0.785) * 9, Y0 + Math.sin(a + s * 0.785) * 9);
      c.lineTo(X0 + Math.cos(a) * r, Y0 + Math.sin(a) * r);
      c.closePath();
      c.fillStyle = s < 0 ? (i ? '#2a2622' : '#c02a1e') : '#fff';
      c.fill();
      c.stroke();
    }
  }
  /* 凡例: 文字の大きさと縮尺 */
  const LX = 10,
    LY = 10;
  c.fillStyle = 'rgba(0,0,0,.22)';
  c.fillRect(LX + 3, LY + 3, 172, 110);
  c.fillStyle = '#fffdf6';
  c.fillRect(LX, LY, 172, 110);
  c.lineWidth = 1.2;
  c.strokeRect(LX + 0.5, LY + 0.5, 171, 109);
  c.fillStyle = '#1d1a16';
  c.textBaseline = 'middle';
  c.font = `700 12px ${GO}`;
  c.fillText('地名の文字の大きさ', LX + 8, LY + 12);
  (
    [
      [8, 28, 30],
      [98, 24, 22],
      [8, 54, 16],
      [84, 54, 12],
      [8, 72, 10],
      [64, 72, 8],
      [114, 72, 7],
    ] as const
  ).forEach(([x, y, s]) => {
    c.font = `600 ${s}px ${GO}`;
    c.fillText('鬱麟', LX + x, LY + y + 8);
    const w = c.measureText('鬱麟').width;
    c.font = `500 8px ${GO}`;
    c.fillText(`${s} px`, LX + x + w + 2, LY + y + 8);
  });
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i % 2 ? '#fff' : '#1d1a16';
    c.fillRect(LX + 8 + i * 26, LY + 94, 26, 5);
    c.lineWidth = 0.8;
    c.strokeRect(LX + 8 + i * 26, LY + 94, 26, 5);
  }
  c.fillStyle = '#1d1a16';
  c.font = `500 9px ${GO}`;
  c.fillText('1 km', LX + 118, LY + 97);
  return mkImg(W, H, c.getImageData(0, 0, W, H).data);
}
