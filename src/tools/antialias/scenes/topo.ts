/**
 * 場面「登山地図」。木の机に広げた登山用の地形図を、斜め上から見下ろす。
 * 机の面の座標（1 単位はおよそ 1 mm）に絵を 1 回だけ描き、点ごとに視線と机の面の交わる所を引く。
 * 机の上の物は面から浮かない平たい物（定規・コンパス・鉛筆）だけにし、回しても傾きが狂わないようにする
 */

import { type RGB, type Scene, SH, SW } from '../methods';
import {
  bakeLayer,
  bakeTex,
  clamp01,
  type Layer,
  mix,
  noise,
  noiseLerp,
  type Painter,
  rng,
  sstep,
  TAU,
  type Tex,
} from './bake';

interface MapSt {
  /** 回る角 [rad] */
  a: number;
  /** 拡大の倍率 */
  z: number;
  /** a の余弦と正弦（点ごとに計算し直さない） */
  c: number;
  s: number;
}
type Pt = readonly [number, number];

export function topo(): Scene<MapSt> {
  /* 視線: 机を見下ろす角 60°、焦点距離 330（景色の画素）。画面の中央は机の (0, CY) */
  const PHI = (60 * Math.PI) / 180,
    F = 330,
    CY = 7,
    SP = Math.sin(PHI),
    CP = Math.cos(PHI),
    /** 目から机の (0, 0) までの距離 */
    D = 288;
  /* 画面の点を机の点 (mx, my) へ。1 画素に何度も呼ぶので、配列を作らずに外の変数へ書く */
  let mx = 0,
    my = 0,
    lx = Number.NaN,
    ly = 0,
    ls: MapSt | null = null;
  const toDesk = (sx: number, sy: number, st: MapSt): void => {
    /* 番号のすぐ後に同じ点の色を聞かれるので、同じ点なら計算し直さない */
    if (sx === lx && sy === ly && st === ls) return;
    lx = sx;
    ly = sy;
    ls = st;
    const x = (sx - 160) / F,
      y = (sy - 90) / F,
      d = D / st.z,
      t = d * (SP / (SP + y * CP)),
      X = t * x,
      /* 奥を負にする */
      Y = d * CP - t * (CP - y * SP);
    mx = X * st.c + Y * st.s;
    my = CY - X * st.s + Y * st.c;
  };
  const toScreen = (x: number, y: number, st: MapSt): [number, number] => {
    const X = x * st.c - (y - CY) * st.s,
      Y = x * st.s + (y - CY) * st.c,
      d = D / st.z,
      /* 机の点を目の座標へ: 奥行きと縦 */
      zc = d - Y * CP,
      yc = Y * SP;
    return [160 + (F * X) / zc, 90 + (F * yc) / zc];
  };

  /* ---------- 地形 ---------- */
  /** 高さ（0〜1.2）。峰・尾根・谷をなだらかな山の足し合わせで作る */
  const PEAKS: readonly [number, number, number, number, number, number][] = [
    /* x, y, 高さ, 幅 x, 幅 y, 向き */
    [-38, -34, 1.02, 26, 40, 0.5],
    [-8, -58, 0.74, 34, 22, 0.2],
    [-84, -58, 0.62, 30, 30, 0],
    [54, -50, 0.86, 24, 34, -0.6],
    [96, -22, 0.55, 30, 26, 0.4],
    [-104, 6, 0.36, 26, 40, 0.3],
    [16, -12, 0.3, 30, 18, 0.6],
    [104, 58, 0.3, 34, 24, 0.2],
  ];
  const N0 = noise();
  const height = (x: number, y: number): number => {
    let h = 0.04 + 0.05 * sstep(70, -20, y);
    for (const [px, py, a, wx, wy, r] of PEAKS) {
      const c = Math.cos(r),
        s = Math.sin(r),
        u = ((x - px) * c + (y - py) * s) / wx,
        v = (-(x - px) * s + (y - py) * c) / wy;
      h += a * Math.exp(-((u * u + v * v) ** 0.82));
    }
    const n = noiseLerp(N0, x * 0.42 + 90, y * 0.42 + 40) - 0.47;
    return h * (1 + 0.7 * n) + 0.05 * n;
  };
  /** 山頂。目安の位置から高い方へ登って決める（マークと登山道をここに合わせる） */
  const climb = (x: number, y: number): Pt => {
    for (let k = 0; k < 200; k++) {
      let bx = x,
        by = y;
      for (const [i, j] of [
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
      ])
        if (height(x + i, y + j) > height(bx, by)) {
          bx = x + i;
          by = y + j;
        }
      if (bx === x && by === y) break;
      x = bx;
      y = by;
    }
    return [x, y];
  };
  const TOPS = [climb(-30, -40), climb(54, -50), climb(-84, -58)];
  /** 川: 谷をぬって湖へ入り、右下へ流れ出る */
  const RIVER: readonly Pt[] = [
    [12, -40],
    [15, -28],
    [8, -16],
    [14, -4],
    [6, 8],
    [-4, 18],
    [-2, 30],
  ];
  const OUT: readonly Pt[] = [
    [18, 46],
    [36, 52],
    [52, 50],
    [70, 60],
    [92, 78],
    [120, 84],
    [150, 100],
  ];

  const PW = 292,
    PH = 194,
    /** 折り目（縦 5 本・横 1 本） */
    FX = [-97.3, -48.7, 0, 48.7, 97.3],
    FY = [0];
  const I = {
    WOOD: 1,
    PAPER: 2,
    CONTOUR: 3,
    INDEX: 4,
    WATER: 5,
    RIVER: 6,
    ROAD: 7,
    ROADC: 8,
    RAIL: 9,
    TRAIL: 10,
    TEXT: 11,
    HALO: 12,
    GRID: 13,
    MARK: 14,
    STEEL: 20,
    TICK: 21,
    BRASS: 22,
    DIAL: 23,
    NEEDLE: 24,
    NEEDLE2: 25,
    PENCIL: 26,
    TIP: 30,
    FRAME: 31,
  };

  /** なめらかな曲線の道筋 */
  const curve = (q: readonly Pt[]): Path2D => {
    const p = new Path2D();
    p.moveTo(...(q[0] as [number, number]));
    for (let i = 1; i < q.length - 1; i++)
      p.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2);
    p.lineTo(...(q[q.length - 1] as [number, number]));
    return p;
  };
  /** 等高線: 1 単位ごとの格子で高さの線をたどる */
  const contour = (lv: number, hs: Float32Array, nx: number, ny: number, x0: number, y0: number): Path2D => {
    const p = new Path2D();
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = hs[j * nx + i] - lv,
          b = hs[j * nx + i + 1] - lv,
          c = hs[(j + 1) * nx + i + 1] - lv,
          d = hs[(j + 1) * nx + i] - lv,
          e: Pt[] = [];
        if (a < 0 !== b < 0) e.push([i + a / (a - b), j]);
        if (b < 0 !== c < 0) e.push([i + 1, j + b / (b - c)]);
        if (d < 0 !== c < 0) e.push([i + d / (d - c), j + 1]);
        if (a < 0 !== d < 0) e.push([i, j + a / (a - d)]);
        for (let k = 0; k + 1 < e.length; k += 2) {
          p.moveTo(x0 + e[k][0], y0 + e[k][1]);
          p.lineTo(x0 + e[k + 1][0], y0 + e[k + 1][1]);
        }
      }
    return p;
  };

  function draw(p: Painter): void {
    const L = -PW / 2,
      T = -PH / 2,
      M = 8;
    const rect = (x: number, y: number, w: number, h: number): Pt[] => [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    /* ---------- 紙と地形の塗り ---------- */
    p.part(I.PAPER, rect(L, T, PW, PH), '#efe6d0');
    const nx = PW - 2 * M + 1,
      ny = PH - 2 * M + 1,
      hs = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) hs[j * nx + i] = height(L + M + i, T + M + j);
    {
      const cv = document.createElement('canvas');
      cv.width = nx;
      cv.height = ny;
      const c = cv.getContext('2d') as CanvasRenderingContext2D,
        im = c.createImageData(nx, ny);
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const h = hs[j * nx + i],
            /* 左上からの光で山ひだに陰を付ける */
            gx = hs[j * nx + Math.min(nx - 1, i + 1)] - hs[j * nx + Math.max(0, i - 1)],
            gy = hs[Math.min(ny - 1, j + 1) * nx + i] - hs[Math.max(0, j - 1) * nx + i],
            s = clamp01(0.62 + (gx + gy) * 5.4);
          const base: RGB =
              h < 0.3
                ? mix([0.79, 0.86, 0.66], [0.72, 0.81, 0.58], h / 0.3)
                : h < 0.7
                  ? mix([0.72, 0.81, 0.58], [0.89, 0.83, 0.63], (h - 0.3) / 0.4)
                  : mix([0.89, 0.83, 0.63], [0.95, 0.91, 0.84], clamp01((h - 0.7) / 0.35)),
            k = mix([0.62, 0.62, 0.72], [1.03, 1.02, 0.98], s),
            o = (j * nx + i) * 4;
          for (let q = 0; q < 3; q++) im.data[o + q] = base[q] * k[q] * 255;
          im.data[o + 3] = 255;
        }
      c.putImageData(im, 0, 0);
      p.tint(null, (q) => {
        q.imageSmoothingEnabled = true;
        q.drawImage(cv, L + M, T + M, nx - 1, ny - 1);
      });
    }
    const inner = p.poly(rect(L + M, T + M, PW - 2 * M, PH - 2 * M));
    /* 印刷する線は図の中だけに描く。番号の側もそろえて切り抜く */
    const inside = (f: () => void) => {
      p.clip(inner);
      f();
      p.unclip();
    };
    inside(() => {
      for (let k = 1; k < 34; k++) {
        const path = contour(k * 0.04, hs, nx, ny, L + M, T + M);
        if (k % 5) p.line(I.CONTOUR, 0.32, path, '#a9763f');
        else p.line(I.INDEX, 0.62, path, '#8a5526');
      }
      /* 1 km ごとの方眼 */
      for (let x = -120; x <= 120; x += 40)
        p.line(
          I.GRID,
          0.24,
          [
            [x, T + M],
            [x, -T - M],
          ],
          '#6d86a8',
        );
      for (let y = -80; y <= 80; y += 40)
        p.line(
          I.GRID,
          0.24,
          [
            [L + M, y],
            [-L - M, y],
          ],
          '#6d86a8',
        );
      /* 川と湖 */
      const r1 = curve(RIVER),
        r2 = curve(OUT);
      p.line(I.RIVER, 1.7, r1, '#4b8dc0', [], 'round');
      p.line(I.RIVER, 3, r2, '#4b8dc0', [], 'round');
      p.line(
        I.RIVER,
        1.1,
        curve([
          [-62, 10],
          [-44, 14],
          [-30, 24],
          [-16, 30],
        ]),
        '#4b8dc0',
      );
      const lake = new Path2D();
      lake.moveTo(-16, 28);
      lake.bezierCurveTo(-10, 22, 2, 24, 10, 30);
      lake.bezierCurveTo(20, 34, 26, 42, 20, 48);
      lake.bezierCurveTo(12, 54, 2, 48, -6, 46);
      lake.bezierCurveTo(-18, 44, -24, 36, -16, 28);
      p.part(I.WATER, lake, p.lin(-18, 24, 20, 52, [0, '#8fc3e0'], [1, '#68a8d2']));
      p.line(I.RIVER, 0.6, lake, '#3f7fb2');
      /* 鉄道と車道 */
      const rail = curve([
        [-150, 66],
        [-100, 60],
        [-50, 66],
        [0, 72],
        [50, 70],
        [100, 38],
        [150, 22],
      ]);
      const road = curve([
        [-150, 44],
        [-112, 42],
        [-80, 34],
        [-50, 44],
        [-20, 58],
        [20, 60],
        [48, 40],
        [72, 30],
        [90, 8],
        [120, -4],
        [150, -6],
      ]);
      const lane = curve([
        [-20, 58],
        [-30, 74],
        [-26, 100],
      ]);
      for (const q of [road, lane]) p.line(I.ROADC, 2.7, q, '#8d5b32');
      for (const q of [road, lane]) p.line(I.ROAD, 1.9, q, '#f6c558');
      p.line(I.RAIL, 1.5, rail, '#33343a');
      p.line(I.ROAD + 30, 0.85, rail, '#faf6ea', [4, 4], 'round');
      /* 登山道（赤い破線） */
      for (const q of [
        [[-50, 44], [-54, 24], [-46, 6], [-52, -12], [-40, -26], TOPS[0]],
        [TOPS[0], [-4, -56], [14, -52], [34, -44], TOPS[1]],
        [TOPS[1], [50, -28], [58, -10], [52, 10], [60, 34]],
        [
          [-46, 6],
          [-28, 2],
          [-14, 12],
          [-13, 25.6],
        ],
      ] as Pt[][])
        p.line(I.TRAIL, 0.85, curve(q), '#cf3a2c', [2.4, 1.3], 'round');
      /* 集落の家 */
      const rnd = rng(5);
      for (const [cx, cy, n, s] of [
        [-62, 54, 9, 13],
        [34, 61, 7, 11],
        [101, 15, 7, 11],
        [-112, 50, 6, 9],
      ])
        for (let i = 0; i < n; i++) {
          const x = cx + (rnd() - 0.5) * 2 * s,
            y = cy + (rnd() - 0.5) * s;
          p.part(I.MARK, rect(x, y, 2.4 + rnd() * 1.6, 1.8 + rnd() * 0.8), '#6d5a52');
        }
    });
    /* 図の枠線 */
    for (const [o, w] of [
      [0, 0.7],
      [-2, 0.3],
    ])
      for (const q of [
        [
          [L + M + o, T + M + o],
          [-L - M - o, T + M + o],
        ],
        [
          [-L - M - o, T + M + o],
          [-L - M - o, -T - M - o],
        ],
        [
          [-L - M - o, -T - M - o],
          [L + M + o, -T - M - o],
        ],
        [
          [L + M + o, -T - M - o],
          [L + M + o, T + M + o],
        ],
      ] as Pt[][])
        p.line(I.FRAME, w, q, '#3a3a40');

    /* ---------- マークと文字 ---------- */
    const peak = (x: number, y: number) =>
      p.part(
        I.MARK,
        [
          [x, y - 2.6],
          [x + 2.4, y + 1.6],
          [x - 2.4, y + 1.6],
        ],
        '#33302f',
      );
    const txt = (s: string, x: number, y: number, size: number, c: string, ang = 0, bold = true) => {
      const set = (q: CanvasRenderingContext2D) => {
        q.translate(x, y);
        q.rotate(ang);
        q.font = `${bold ? 700 : 500} ${size}px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",Meiryo,sans-serif`;
        q.textBaseline = 'middle';
        q.textAlign = 'center';
        q.lineJoin = 'round';
      };
      p.both(I.HALO, '#fbf6e6', (q) => {
        set(q);
        q.lineWidth = size * 0.26;
        q.strokeText(s, 0, 0);
      });
      p.both(I.TEXT, c, (q) => {
        set(q);
        q.fillText(s, 0, 0);
      });
    };
    for (const q of TOPS) peak(...q);
    txt('白根岳', TOPS[0][0] - 12, TOPS[0][1] - 13, 12.5, '#2b2624');
    txt('2,684', TOPS[0][0] + 15, TOPS[0][1] + 6, 8, '#2b2624');
    txt('烏帽子岳', TOPS[1][0] + 2, TOPS[1][1] - 10, 12, '#2b2624');
    txt('2,310', TOPS[1][0] + 15, TOPS[1][1] + 5, 8, '#2b2624');
    txt('朝日岳', TOPS[2][0] - 6, TOPS[2][1] + 10, 10.5, '#2b2624');
    txt('月見湖', 3, 38, 10, '#1c4f82');
    txt('清流川', 62, 47, 9.5, '#1c4f82', 0.28);
    txt('山小屋', -66, 1, 10, '#a02a20');
    txt('展望台', 35, 5, 10, '#a02a20');
    txt('登山口', -34, 37.5, 9.5, '#a02a20');
    txt('岩村', 100, 27, 11, '#2b2624');
    for (const [x, y] of [
      [-47, 4],
      [54, 0],
      [-51, 43],
    ]) {
      p.both(I.MARK, '#cf3a2c', (q) => {
        q.beginPath();
        q.arc(x, y, 1.9, 0, TAU);
        q.fill();
      });
      p.both(I.HALO, '#fff', (q) => {
        q.beginPath();
        q.arc(x, y, 0.8, 0, TAU);
        q.fill();
      });
    }
    /* 紙の縁の目盛りと題 */
    for (let x = -136; x < 136; x += 8) p.part(I.FRAME, rect(x, T + M - 2, 4, 2), '#3a3a40');
    for (let x = -136; x < 136; x += 8) p.part(I.FRAME, rect(x, -T - M, 4, 2), '#3a3a40');
    for (let y = -88; y < 86; y += 8) for (const x of [L + M - 2, -L - M]) p.part(I.FRAME, rect(x, y, 2, 4), '#3a3a40');

    /* ---------- 折り目と机の灯り ---------- */
    p.tint(null, (q) => {
      FX.forEach((x, i) => {
        const v = i % 2 ? 1 : -1;
        q.fillStyle = p.lin(
          x - 15,
          0,
          x + 15,
          0,
          [0, 'rgb(70 50 40 / 0)'],
          [0.49, v > 0 ? 'rgb(70 46 50 / .2)' : 'rgb(255 250 230 / .22)'],
          [0.51, v > 0 ? 'rgb(255 250 230 / .26)' : 'rgb(70 46 50 / .22)'],
          [1, 'rgb(70 50 40 / 0)'],
        );
        q.fillRect(x - 15, T, 30, PH);
        q.fillStyle = 'rgb(255 252 240 / .4)';
        q.fillRect(x - 0.18, T, 0.36, PH);
      });
      for (const y of FY) {
        q.fillStyle = p.lin(
          0,
          y - 14,
          0,
          y + 14,
          [0, 'rgb(70 50 40 / 0)'],
          [0.49, 'rgb(70 46 50 / .17)'],
          [0.51, 'rgb(255 250 230 / .24)'],
          [1, 'rgb(70 50 40 / 0)'],
        );
        q.fillRect(L, y - 14, PW, 28);
      }
    });

    /* ---------- 平たい物 ---------- */
    /** 落ちる影を、少しずつ広げた薄い形を重ねてぼかす */
    const soft = (path: Path2D, dx: number, dy: number, blur: number) =>
      p.tint(null, (q) => {
        q.translate(dx, dy);
        q.lineJoin = 'round';
        q.fillStyle = q.strokeStyle = 'rgb(38 20 24 / .11)';
        for (let i = 0; i < 5; i++) {
          q.lineWidth = blur * 0.4 * i;
          q.fill(path);
          if (i) q.stroke(path);
        }
      });
    /** 向き a・中心 (x, y) に置いた長方形の頂点 */
    const bar = (x: number, y: number, a: number, u0: number, v0: number, u1: number, v1: number): Pt[] => {
      const c = Math.cos(a),
        s = Math.sin(a);
      return [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ].map(([u, v]): Pt => [x + u * c - v * s, y + u * s + v * c]);
    };
    /* 鋼の定規: 1 mm ごとの目盛り */
    {
      const [x, y, a] = [96, 62, -0.32],
        S = p.poly(bar(x, y, a, -62, -8.5, 74, 8.5));
      soft(S, 1.6, 1.8, 3);
      const e0 = bar(x, y, a, -62, 0, 74, 0);
      p.part(
        I.STEEL,
        S,
        p.lin(
          e0[0][0],
          e0[0][1],
          e0[1][0],
          e0[1][1],
          [0, '#aeb4ba'],
          [0.2, '#d8dcde'],
          [0.34, '#f4f3ee'],
          [0.5, '#c2c7cc'],
          [0.75, '#989fa7'],
          [1, '#b8bdc2'],
        ),
      );
      p.tint(S, (q) => {
        const r = rng(9);
        for (let i = 0; i < 190; i++) {
          q.strokeStyle = r() < 0.5 ? 'rgb(255 255 255 / .22)' : 'rgb(50 60 74 / .14)';
          q.lineWidth = 0.14;
          const v = -8.4 + 16.8 * r(),
            u = -62 + 130 * r(),
            [m, n] = bar(x, y, a, u, v, u + 30 + 40 * r(), v);
          q.beginPath();
          q.moveTo(...(m as [number, number]));
          q.lineTo(...(n as [number, number]));
          q.stroke();
        }
      });
      for (let i = 0; i <= 130; i++) {
        const l = i % 10 === 0 ? 5.4 : i % 5 === 0 ? 4 : 2.7;
        p.part(I.TICK, bar(x, y, a, -59 + i - 0.17, -8.5, -59 + i + 0.17, -8.5 + l), '#22262c');
        if (i % 10 === 0 && i > 0) {
          const [q] = bar(x, y, a, -59 + i, -0.4, 0, 0);
          p.both(I.TICK, '#22262c', (c) => {
            c.translate(...(q as [number, number]));
            c.rotate(a);
            c.font = '700 4.2px ui-sans-serif,"Helvetica Neue",Arial,sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(String(i / 10), 0, 0);
          });
        }
      }
      p.both(I.STEEL + 20, '#8a5f3a', (q) => {
        const [m] = bar(x, y, a, 70, 0, 0, 0);
        q.beginPath();
        q.arc(m[0], m[1], 2.2, 0, TAU);
        q.fill();
      });
    }
    /* 真ちゅうのコンパス。針は地図の上（北）を指す */
    {
      const x = -108,
        y = 26,
        R = 27;
      const disc = (r: number) => {
        const q = new Path2D();
        q.arc(x, y, r, 0, TAU);
        return q;
      };
      soft(disc(R), 2.6, 3, 4.5);
      p.part(
        I.BRASS,
        disc(R),
        p.lin(
          x - R,
          y - R,
          x + R,
          y + R,
          [0, '#f6e0a0'],
          [0.3, '#c99a45'],
          [0.55, '#8a5f22'],
          [0.8, '#cfa150'],
          [1, '#6f4a1a'],
        ),
      );
      p.part(
        I.BRASS + 20,
        disc(R * 0.9),
        p.lin(x - R, y - R, x + R, y + R, [0, '#7d551f'], [0.5, '#c79a48'], [1, '#f3dc9c']),
      );
      p.part(I.DIAL, disc(R * 0.83), p.rad(x - 6, y - 7, R * 1.3, [0, '#fbf7ea'], [1, '#d9cfb6']));
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU,
          l = i % 2 ? 1.3 : 2.2,
          r1 = R * 0.8;
        p.part(I.TICK, bar(x, y, a, r1 - l, -0.17, r1, 0.17), i === 54 ? '#c02e22' : '#2a2724');
      }
      for (const [s, dx, dy] of [
        ['北', 0, -16],
        ['南', 0, 16],
        ['東', 16, 0],
        ['西', -16, 0],
      ] as const)
        p.both(I.TEXT, s === '北' ? '#c02e22' : '#2a2724', (c) => {
          c.font = '700 5.4px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",Meiryo,sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(s, x + dx, y + dy);
        });
      const ND = 0.11;
      const nd = (r: number, w: number, k: number): Pt[] => {
        const c = Math.cos(ND - Math.PI / 2),
          s = Math.sin(ND - Math.PI / 2);
        return [
          [x + c * r * k, y + s * r * k],
          [x - s * w, y + c * w],
          [x + s * w, y - c * w],
        ];
      };
      p.tint(null, (q) => {
        q.fillStyle = 'rgb(40 24 24 / .3)';
        q.translate(0.9, 1);
        q.fill(p.poly(nd(12.4, 1.8, 1)));
        q.fill(p.poly(nd(12.4, 1.8, -1)));
      });
      p.part(I.NEEDLE, nd(12.4, 1.8, 1), '#cf3527');
      p.part(I.NEEDLE2, nd(12.4, 1.8, -1), '#40536b');
      p.part(I.BRASS, disc(1.8), p.rad(x - 0.6, y - 0.7, 2.4, [0, '#fff2c4'], [1, '#9a6f2c']));
      /* ガラスの映り込み */
      p.tint(disc(R * 0.83), (q) => {
        q.fillStyle = p.lin(
          x - 18,
          y - 18,
          x + 6,
          y + 6,
          [0, 'rgb(255 255 255 / .5)'],
          [0.5, 'rgb(255 255 255 / .16)'],
          [0.52, 'rgb(255 255 255 / 0)'],
        );
        q.fillRect(x - R, y - R, R * 2, R * 2);
      });
      /* 下げひもの輪 */
      const ring = new Path2D();
      ring.arc(x, y - R - 5, 5.4, 0, TAU);
      soft(ring, 0, 0, 0);
      p.line(
        I.BRASS,
        1.9,
        ring,
        p.lin(x - 5, y - R - 10, x + 5, y - R, [0, '#f3dc9c'], [0.5, '#a87a34'], [1, '#e2bf74']),
      );
      p.part(I.BRASS + 20, rect(x - 3, y - R - 2.2, 6, 3), '#b98a3e');
    }
    /* 鉛筆: 六角の 3 面・削った木・芯 */
    {
      const [x, y, a] = [104, -58, 1.02],
        U0 = -26,
        U1 = 66,
        w = 3.7;
      const body = p.poly([...bar(x, y, a, U0, -w, U1, w)]);
      const tip = p.poly([
        bar(x, y, a, U0, -w, 0, 0)[0],
        bar(x, y, a, U0 - 15, 0, 0, 0)[0],
        bar(x, y, a, U0, w, 0, 0)[0],
      ]);
      soft(body, 2.6, 2.6, 3.4);
      soft(tip, 2.2, 2.2, 2.6);
      const faces: [number, number, string][] = [
        [-w, -w * 0.42, '#1f6d57'],
        [-w * 0.42, w * 0.42, '#3a9a7c'],
        [w * 0.42, w, '#144a3c'],
      ];
      faces.forEach(([v0, v1, c], i) => {
        p.part(I.PENCIL + i, bar(x, y, a, U0, v0, U1, v1), c);
      });
      p.part(
        I.PENCIL + 3,
        tip,
        p.lin(
          ...(bar(x, y, a, U0, -w, 0, 0)[0] as [number, number]),
          ...(bar(x, y, a, U0, w, 0, 0)[0] as [number, number]),
          [0, '#e8c493'],
          [0.4, '#f3d8ac'],
          [1, '#a97c4c'],
        ),
      );
      p.part(
        I.TIP,
        [
          bar(x, y, a, U0 - 10.4, -1.15, 0, 0)[0],
          bar(x, y, a, U0 - 15, 0, 0, 0)[0],
          bar(x, y, a, U0 - 10.4, 1.15, 0, 0)[0],
        ],
        '#2d2c33',
      );
      p.tint(body, (q) => {
        q.fillStyle = '#e4c15c';
        q.fill(p.poly(bar(x, y, a, U1 - 9, -w, U1 - 6.5, w)));
        q.fillStyle = 'rgb(255 255 255 / .3)';
        q.fill(p.poly(bar(x, y, a, U0, -w * 0.3, U1, -w * 0.12)));
      });
    }
  }

  /* ---------- 机 ---------- */
  function wood(): Tex {
    const N = noise();
    return bakeTex(
      -250,
      -210,
      500,
      400,
      2,
      (g) => {
        g.fillStyle = '#000';
        g.fillRect(-250, -210, 500, 400);
      },
      (x, y, c) => {
        /* 紙の下に隠れる所は計算しない */
        if (Math.abs(x) < PW / 2 - 5 && Math.abs(y) < PH / 2 - 5) return;
        const q = (y + 210) / 46,
          i = Math.floor(q),
          f = q - i,
          tone = 0.86 + 0.24 * noiseLerp(N, i * 37.3, 9),
          /* 木目: 板の長い向きにのびるむらと、年輪の筋 */
          w = noiseLerp(N, x * 0.09 + i * 51, y * 0.55),
          fine = noiseLerp(N, x * 0.3 + i * 23, y * 6),
          line = 0.5 + 0.5 * Math.sin((y * 0.5 + w * 26) * 1.7),
          k = tone * (0.72 + 0.2 * line * line + 0.3 * (fine - 0.47) + 0.3 * (w - 0.47)),
          gap = 1 - 0.62 * Math.exp(-(((f < 0.5 ? f : 1 - f) * 46) ** 2) * 1.4);
        c[0] = 0.62 * k * gap;
        c[1] = 0.385 * k * gap;
        c[2] = 0.225 * k * gap;
        /* 紙の影 */
        const ex = Math.max(Math.abs(x - 2.4) - PW / 2, Math.abs(y - 3) - PH / 2);
        const s = 1 - 0.55 * sstep(7, -1, ex);
        c[0] *= s;
        c[1] *= s;
        c[2] *= s;
      },
    );
  }
  let layer: Layer | null = null,
    desk: Tex;
  /* 左上の机の灯りが丸く照らす明るさ。景色の 1 画素ごとの表 */
  const lamp = new Float32Array((SW + 1) * (SH + 1));
  return {
    key: 'topo',
    init() {
      if (layer) return;
      layer = bakeLayer(-150, -124, 330, 252, 5.5, draw);
      desk = wood();
      for (let y = 0, i = 0; y <= SH; y++)
        for (let x = 0; x <= SW; x++)
          lamp[i++] = 0.4 + 0.66 * Math.exp(-1.15 * (((x - 117.5) / 235) ** 2 + ((y - 61.5) / 150) ** 2));
    },
    state(t, mv) {
      const a = mv ? 0.24 * Math.sin(t * 0.25) : 0.08;
      return { a, z: mv ? 1 + 0.12 * Math.sin(t * 0.17) : 1.05, c: Math.cos(a), s: Math.sin(a) };
    },
    top(sx, sy, st) {
      toDesk(sx, sy, st);
      return (layer as Layer).id(mx, my) || I.WOOD;
    },
    shade(id, sx, sy, st) {
      toDesk(sx, sy, st);
      const c = id === I.WOOD ? desk.at(mx, my) : (layer as Layer).color(id, mx, my);
      const l = lamp[Math.min(SH, Math.max(0, sy | 0)) * (SW + 1) + Math.min(SW, Math.max(0, sx | 0))];
      c[0] *= l * 1.03;
      c[1] *= l * 0.97;
      c[2] *= l * 0.82 + 0.05;
      return c;
    },
    prev(_id, sx, sy, st, ps) {
      toDesk(sx, sy, st);
      return toScreen(mx, my, ps);
    },
  };
}
