/**
 * 場面「朝の花畑」。花畑と水路のそばに、格子の羽を持つれんがの風車が立つ。
 * 目の高さ 1.7 m、焦点距離 200（景色の画素）。平らな地面の行 y の奥行きは z = 340 / (y − 116) m。
 * 日は左手前の高い所にあり、影は右奥へ短く落ちる。カメラは横に ±1.6 m 動き、近い物ほど大きくずれる
 */

import type { RGB, Scene } from '../methods';
import {
  bakeLayer,
  bakeTex,
  clamp01,
  flowers,
  grass,
  type Layer,
  mix,
  noise,
  noiseAt,
  noiseLerp,
  type Painter,
  rng,
  sstep,
  standing,
  TAU,
  type Tex,
} from './bake';

interface HillSt {
  /** 羽の回転 [rad] */
  rot: number;
  /** カメラの横の位置 [m] */
  cx: number;
  /** 羽の向き（cos, sin）。点ごとに計算しないよう、状態ごとに 1 回だけ作る */
  bl?: [number, number];
}

export function tulips(): Scene<HillSt> {
  const HZ = 116,
    F = 200,
    EYE = 1.7,
    KZ = F * EYE;
  const I = {
    SKY: 1,
    FAR: 2,
    FIELD: 3,
    WATER: 4,
    BANK: 5,
    SAIL: 6,
    STOCK: 7,
    CLOTH: 8,
    HUB: 9,
    WOOD: 10,
    DIKE: 11,
    /* 風車の塔の層は 20 から、土手の上の物の層は 40 から、遠くの木と家の層は 60 から */
    M0: 20,
    D0: 40,
    T0: 60,
  };
  const yOf = (z: number) => HZ + KZ / z;
  const shift = (z: number, st: HillSt) => (-F * st.cx) / z;

  /* ---------- 大きな風車 ---------- */
  /* 奥行き 34 m の土手（高さ 1.6 m）の上に立つ。塔の高さ 13.5 m、羽の長さ 9.4 m、張り出しの床は高さ 3.3 m。羽の先は床の手すりの上を通る */
  const MZ = 34,
    MX = 11.4,
    DIKE = 1.6,
    K = F / MZ,
    /** 塔の中心と、高さ h [m]（土手の上から）の行 */
    M0 = 160 + MX * K,
    my = (h: number) => HZ + (EYE - DIKE - h) * K,
    HUB_H = 14.1,
    HUB_Y = my(HUB_H),
    /** 羽の付け根は塔の正面へ張り出し、少し左を向く */
    HUB_X = M0 - 1.5,
    SAIL_L = 9.4 * K;
  /** 塔の半径 [m] */
  const rad = (h: number) => 3.7 - 1.5 * (h / 12.6) + 0.35 * (1 - h / 12.6) ** 3;

  function drawMill(p: Painter): void {
    const rnd = rng(4);
    /** 高さ h の輪の、手前側の道筋（目の高さより上は上へふくらむ） */
    const bow = (h: number, r: number) => ((h + DIKE - EYE) / MZ) * r * K;
    const ringPt = (h: number, r: number, a: number): [number, number] => [
      M0 + r * K * Math.sin(a),
      my(h) - bow(h, r) * Math.cos(a),
    ];
    const band = (h0: number, h1: number, r0: number, r1: number): [number, number][] => {
      const n = 20,
        pts: [number, number][] = [];
      for (let i = 0; i <= n; i++) pts.push(ringPt(h0, r0, (i / n - 0.5) * Math.PI));
      for (let i = n; i >= 0; i--) pts.push(ringPt(h1, r1, (i / n - 0.5) * Math.PI));
      return pts;
    };
    const round = (r: number, dark: string, mid: string, lit: string) =>
      p.lin(M0 - r * K, 0, M0 + r * K, 0, [0, mid], [0.28, lit], [0.62, mid], [1, dark]);
    /* 塔: れんが。段ごとに輪の丸みに沿わせる */
    const n = 24,
      body: [number, number][] = [];
    for (let i = 0; i <= n; i++) body.push(ringPt(0, rad(0), (i / n - 0.5) * Math.PI));
    for (let i = 0; i <= 14; i++) {
      const h = (12.6 * i) / 14;
      body.push([M0 + rad(h) * K, my(h)]);
    }
    for (let i = n; i >= 0; i--) body.push(ringPt(12.6, rad(12.6), (i / n - 0.5) * Math.PI));
    for (let i = 14; i >= 0; i--) {
      const h = (12.6 * i) / 14;
      body.push([M0 - rad(h) * K, my(h)]);
    }
    const tower = p.part(1, body, round(3.9, '#4d2a28', '#99543f', '#c97a58'));
    p.tint(tower, (g) => {
      for (let h = 0, k = 0; h < 12.6; h += 0.26, k++) {
        const r = rad(h);
        for (let a = -Math.PI / 2 + (k % 2) * 0.08; a < Math.PI / 2; a += 0.16) {
          const v = rnd();
          g.fillStyle = v < 0.5 ? `rgb(50 14 20 / ${(0.5 - v) * 0.55})` : `rgb(255 205 165 / ${(v - 0.5) * 0.45})`;
          g.fill(
            p.poly([
              ringPt(h, r, a),
              ringPt(h, r, a + 0.15),
              ringPt(h + 0.23, rad(h + 0.23), a + 0.15),
              ringPt(h + 0.23, rad(h + 0.23), a),
            ]),
          );
        }
      }
    });
    /* 白い帯状の飾りと窓 */
    p.part(2, band(11.9, 12.6, rad(11.9) + 0.06, rad(12.6) + 0.12), round(2.5, '#8c8a90', '#d9d3c6', '#fbf5e6'));
    const windowAt = (h: number, a: number, w: number, hh: number) => {
      const r = rad(h);
      const q = (da: number, dh: number) => ringPt(h + dh, r + 0.02, a + da / r);
      p.part(2, [q(-w - 0.13, -0.12), q(w + 0.13, -0.12), q(w + 0.13, hh + 0.14), q(-w - 0.13, hh + 0.14)], '#ede6d6');
      p.part(3, [q(-w, 0), q(w, 0), q(w, hh), q(-w, hh)], '#34506b');
      p.part(2, [q(-0.05, 0), q(0.05, 0), q(0.05, hh), q(-0.05, hh)], '#ede6d6');
      p.part(2, [q(-w, hh * 0.47), q(w, hh * 0.47), q(w, hh * 0.56), q(-w, hh * 0.56)], '#ede6d6');
    };
    windowAt(8.4, -0.45, 0.42, 1.15);
    windowAt(5.5, 0.35, 0.42, 1.25);
    windowAt(1.5, 0.75, 0.42, 1.2);
    /* 入口 */
    {
      const r = rad(0.8),
        q = (da: number, h: number) => ringPt(h, r + 0.03, -0.5 + da / r);
      p.part(2, [q(-0.75, 0), q(0.75, 0), q(0.75, 2.45), q(0, 2.75), q(-0.75, 2.45)], '#ede6d6');
      p.part(4, [q(-0.6, 0), q(0.6, 0), q(0.6, 2.3), q(0, 2.55), q(-0.6, 2.3)], '#2f6b56');
      p.part(2, [q(-0.03, 0), q(0.03, 0), q(0.03, 2.5), q(-0.03, 2.5)], '#ede6d6');
    }
    /* 張り出しの床: 斜めの支え・床・手すり。床は塔をひと回りする */
    const DH = 3.3,
      DR = 5.3;
    /* 床の下の塔に落ちる陰 */
    p.tint(tower, (g) => {
      g.fillStyle = p.lin(0, my(DH), 0, my(DH - 2.6), [0, 'rgb(26 12 24 / .72)'], [1, 'rgb(26 12 24 / 0)']);
      g.fillRect(M0 - 40, my(DH), 80, 2.6 * K);
    });
    for (const a of [-1.45, -1.25, -0.24, 0.06, 0.38, 0.95, 1.2, 1.45])
      p.line(
        5,
        0.9,
        [ringPt(DH - 1.9, rad(DH - 1.9), a), ringPt(DH - 0.05, DR - 0.35, a)],
        a < 0 ? '#a9835a' : '#6f5138',
      );
    p.part(6, band(DH - 0.28, DH, DR, DR), round(DR, '#5b4431', '#a8845b', '#e0bd8c'));
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18 - 0.5) * Math.PI * 0.995;
      p.line(5, 0.5, [ringPt(DH, DR - 0.08, a), ringPt(DH + 1.05, DR - 0.08, a)], a < 0.2 ? '#f4ead2' : '#b8ac98');
    }
    for (const h of [0.55, 1.05]) {
      const rail: [number, number][] = Array.from({ length: 25 }, (_, i) =>
        ringPt(DH + h, DR - 0.08, (i / 24 - 0.5) * Math.PI),
      );
      p.line(5, 0.55, rail, round(DR, '#a59a88', '#e8dcc4', '#fff8e6'));
    }
    /* 頭: 茅ぶきの丸い屋根。羽の軸の側（左手前）へ少しのびる */
    const cap = new Path2D(),
      cw = 2.75 * K,
      cy = my(12.6);
    cap.moveTo(M0 - cw - 1.5, cy + 0.4);
    cap.bezierCurveTo(M0 - cw - 2.4, cy - 2.3 * K, M0 - 1.1 * K, cy - 3.6 * K, M0 + 0.3 * K, cy - 3.6 * K);
    cap.bezierCurveTo(M0 + 1.9 * K, cy - 3.6 * K, M0 + cw + 0.8, cy - 1.9 * K, M0 + cw + 0.4, cy + 0.4);
    cap.quadraticCurveTo(M0, cy - 1.6, M0 - cw - 1.5, cy + 0.4);
    p.part(7, cap, round(3, '#4a4033', '#8b7a5c', '#c4ae82'));
    p.tint(cap, (g) => {
      for (let i = 0; i < 260; i++) {
        const x = M0 + (rnd() * 2 - 1) * cw,
          y = cy - rnd() * 3.6 * K,
          s = (x - M0) / cw;
        g.strokeStyle = rnd() < 0.5 ? 'rgb(52 38 24 / .35)' : 'rgb(255 236 190 / .3)';
        g.lineWidth = 0.28;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + s * 1.6, y + 3);
        g.stroke();
      }
      g.fillStyle = p.lin(
        0,
        cy - 3.6 * K,
        0,
        cy,
        [0, 'rgb(255 240 200 / .22)'],
        [0.5, 'rgb(0 0 0 / 0)'],
        [1, 'rgb(20 12 8 / .38)'],
      );
      g.fillRect(M0 - 40, cy - 30, 80, 40);
    });
    /* 羽の影が塔に薄く落ちる所と、軸を受ける梁 */
    p.part(
      8,
      [
        [HUB_X - 3.4, HUB_Y - 3.4],
        [HUB_X + 3.4, HUB_Y - 3.4],
        [HUB_X + 3, HUB_Y + 4],
        [HUB_X - 3, HUB_Y + 4],
      ],
      p.lin(HUB_X - 3, 0, HUB_X + 3, 0, [0, '#3f7a64'], [1, '#24493e']),
    );
  }

  /* ---------- 遠くの並木・村・小さな風車 ---------- */
  const TZ = 240;
  function drawVillage(p: Painter): void {
    const rnd = rng(21),
      base = yOf(TZ) + 0.2;
    /* 並木: 朝もやで青みがかる。奥の列から */
    for (const [row, c0, c1, r, n] of [
      [3.4, [0.56, 0.68, 0.72], [0.7, 0.79, 0.76], 2.6, 260],
      [1.7, [0.36, 0.51, 0.47], [0.62, 0.72, 0.5], 2, 420],
    ] as const)
      for (let i = 0; i < n; i++) {
        const x = -40 + 410 * rnd(),
          t = 0.55 + 0.45 * Math.sin(x * 0.16 + row) * Math.sin(x * 0.049 + 1.3 * row),
          u = rnd(),
          y = base - u * (row + 5.2 * t);
        const c = mix(c0 as unknown as RGB, c1 as unknown as RGB, clamp01(u * 0.9 + 0.3 * rnd() - 0.1));
        p.both(1, `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`, (g) => {
          g.beginPath();
          g.arc(x, y, r * (0.5 + 0.5 * rnd()), 0, TAU);
          g.fill();
        });
      }
    p.part(
      1,
      [
        [-40, base - 1.8],
        [370, base - 1.8],
        [370, base + 1.6],
        [-40, base + 1.6],
      ],
      '#64856f',
    );
    /** 切妻の家 */
    const home = (x: number, w: number, h: number, roof: string, wall: string, shade: string) => {
      const y = base + 0.6;
      p.part(
        2,
        [
          [x, y],
          [x + w, y],
          [x + w, y - h],
          [x, y - h],
        ],
        wall,
      );
      p.part(
        3,
        [
          [x + w, y],
          [x + w * 1.5, y],
          [x + w * 1.5, y - h],
          [x + w * 1.25, y - h * 1.8],
          [x + w, y - h],
        ],
        shade,
      );
      p.part(
        4,
        [
          [x - 0.4, y - h],
          [x + w, y - h],
          [x + w * 1.25, y - h * 1.85],
          [x + w * 0.22, y - h * 1.85],
        ],
        roof,
      );
      for (let k = 0; k < 2; k++)
        p.part(
          5,
          [
            [x + w * (0.2 + 0.4 * k), y - h * 0.35],
            [x + w * (0.4 + 0.4 * k), y - h * 0.35],
            [x + w * (0.4 + 0.4 * k), y - h * 0.72],
            [x + w * (0.2 + 0.4 * k), y - h * 0.72],
          ],
          '#4c6278',
        );
    };
    home(92, 8, 4.2, '#b4573f', '#efe3cd', '#a99d95');
    home(107, 6, 3.6, '#7f5a52', '#e4cdb0', '#a08c80');
    home(76, 6.5, 3.8, '#8f4c40', '#e9d9c2', '#a3958c');
    /* 教会の塔 */
    p.part(
      2,
      [
        [122, base + 0.6],
        [125.4, base + 0.6],
        [125.4, base - 12],
        [122, base - 12],
      ],
      '#d9b592',
    );
    p.part(
      3,
      [
        [125.4, base + 0.6],
        [127, base + 0.6],
        [127, base - 12],
        [125.4, base - 12],
      ],
      '#94766a',
    );
    p.part(
      4,
      [
        [121.6, base - 12],
        [127.3, base - 12],
        [124.6, base - 23],
      ],
      '#5d7383',
    );
    home(127, 9, 4.6, '#6d7f8a', '#d9b592', '#94766a');
  }

  /* ---------- 土手の上の物（奥行き 29 m） ---------- */
  const DZ = 29,
    DK = F / DZ,
    /** 土手の上の地面の行 */
    DY = HZ + (EYE - DIKE) * DK;
  function drawDike(p: Painter): void {
    const rnd = rng(8);
    /* 柵: 右へのびる杭と 2 本の横木 */
    for (let x = 262; x < 400; x += 13) {
      p.part(
        1,
        [
          [x - 0.6, DY + 2.2],
          [x + 0.6, DY + 2.2],
          [x + 0.6, DY - 5.6],
          [x - 0.6, DY - 5.6],
        ],
        p.lin(x - 0.6, 0, x + 0.6, 0, [0, '#d8c4a0'], [1, '#6f5a44']),
      );
    }
    for (const h of [1.8, 4.4])
      p.part(
        2,
        [
          [261.4, DY - h],
          [400, DY - h],
          [400, DY - h - 0.75],
          [261.4, DY - h - 0.75],
        ],
        '#b89d78',
      );
    /* 羊: 丸い毛のかたまりに、黒い顔と脚 */
    const sheep = (x: number, y: number, s: number, dir: number) => {
      p.both(5, '#4d7030', (g) => {
        g.beginPath();
        g.ellipse(x + 1.6 * s, y - 0.1 * s, 4.6 * s, 0.9 * s, 0, 0, TAU);
        g.fill();
      });
      for (const dx of [-2.1, -1.2, 1.3, 2.2])
        p.part(
          3,
          [
            [x + dx * s - 0.3 * s, y],
            [x + dx * s + 0.3 * s, y],
            [x + dx * s + 0.3 * s, y - 2.4 * s],
            [x + dx * s - 0.3 * s, y - 2.4 * s],
          ],
          '#3b3434',
        );
      for (let i = 0; i < 34; i++) {
        const a = rnd() * TAU,
          q = Math.sqrt(rnd()),
          dx = Math.cos(a) * q,
          dy = Math.sin(a) * q,
          l = clamp01(0.55 - dy * 0.45 - dx * 0.25);
        p.both(4, `rgb(${168 + 80 * l} ${160 + 82 * l} ${152 + 76 * l})`, (g) => {
          g.beginPath();
          g.arc(x + dx * 2.6 * s, y - 3.4 * s + dy * 1.5 * s, 0.85 * s, 0, TAU);
          g.fill();
        });
      }
      p.both(3, '#453c3b', (g) => {
        g.beginPath();
        g.ellipse(x + dir * 3.7 * s, y - 3.9 * s, 1.15 * s, 0.8 * s, dir * 0.5, 0, TAU);
        g.fill();
      });
    };
    sheep(258, DY + 6.5, 1.05, -1);
    sheep(276, DY + 9.5, 1.2, 1);
    sheep(251, DY + 12, 1.2, 1);
    sheep(306, DY + 7, 1.05, -1);
  }

  /* ---------- 地面 ---------- */
  /* 水路は X = 1.7〜5.1 m をまっすぐ奥へのび、土手がはさむ。左が花畑、右の土手の上に風車 */
  const WX0 = 1.7,
    WX1 = 5.1,
    BANK = 0.9;
  /** 花の列の色（2.4 m ごと）。葉・日の当たる花・陰の花 */
  const ROWS: readonly [RGB, RGB][] = [
    [
      [0.93, 0.25, 0.2],
      [0.6, 0.1, 0.16],
    ],
    [
      [1, 0.8, 0.2],
      [0.78, 0.48, 0.1],
    ],
    [
      [0.97, 0.55, 0.68],
      [0.7, 0.27, 0.44],
    ],
    [
      [0.98, 0.95, 0.88],
      [0.68, 0.66, 0.7],
    ],
    [
      [0.62, 0.32, 0.7],
      [0.36, 0.16, 0.46],
    ],
    [
      [1, 0.56, 0.16],
      [0.76, 0.28, 0.1],
    ],
  ];

  function skyTex(): Tex {
    const N = noise();
    return bakeTex(
      0,
      0,
      320,
      122,
      3,
      (g) => {
        const l = g.createLinearGradient(0, 0, 0, HZ);
        for (const [o, c] of [
          [0, '#3f7fbd'],
          [0.45, '#79aed6'],
          [0.8, '#b9d6e2'],
          [1, '#e6e6d8'],
        ] as const)
          l.addColorStop(o, c);
        g.fillStyle = l;
        g.fillRect(0, 0, 320, 122);
      },
      (x, y, c) => {
        /* 積雲: 底が平らで、左上が日を受ける。3 つの高さに置き、低いほど小さく遠い */
        for (const [base, s, th, ox] of CLOUDS) {
          const h = (base - y) / s;
          if (h < -0.12 || h > 1.6) continue;
          const f = (a: number, b: number) =>
            0.6 * noiseLerp(N, (a / s) * 26 + ox, (b / s) * 30 + ox) +
            0.4 * noiseLerp(N, (a / s) * 74 + ox * 3, (b / s) * 80);
          const w = noiseLerp(N, (x / s) * 11 + ox * 7, ox),
            d = f(x, y) + 0.9 * (w - 0.5) - 0.28 * h - th,
            k = sstep(0, 0.07, d) * sstep(-0.1, 0.05, h);
          if (k <= 0) continue;
          const e = clamp01(
              0.55 + 4.2 * (d - (f(x - 0.09 * s, y - 0.1 * s) + 0.9 * (w - 0.5) - 0.28 * (h + 0.1) - th)) + 0.35 * h,
            ),
            m = mix([0.63, 0.7, 0.8], [0.98, 0.96, 0.91], e),
            a = k * (s > 30 ? 0.96 : 0.8);
          c[0] += (m[0] - c[0]) * a;
          c[1] += (m[1] - c[1]) * a;
          c[2] += (m[2] - c[2]) * a;
        }
      },
    );
  }
  /* 雲 [底の行, 大きさ, 量のしきい値, むらの位置] */
  const CLOUDS: readonly [number, number, number, number][] = [
    [104, 13, 0.36, 90],
    [84, 26, 0.4, 37],
    [54, 46, 0.44, 5],
  ];

  let mill: Layer, far: Layer, dike: Layer, sky: Tex, N: Float32Array, G: Float32Array, FL: Float32Array;
  let ready = false;
  const farY = (x: number) => HZ - 5 - 2.4 * Math.sin(x * 0.021 + 1) - 1.1 * Math.sin(x * 0.062);
  /** 4 枚の羽。縦の骨に渡した細い桟と、風を受ける帆布 */
  const sail = (sx: number, sy: number, st: HillSt): number => {
    const dx = sx - HUB_X - shift(MZ, st),
      dy = sy - HUB_Y,
      r2 = dx * dx + dy * dy;
    if (r2 > SAIL_L * SAIL_L * 1.05) return 0;
    if (r2 < 5) return I.HUB;
    st.bl ??= [Math.cos(st.rot), Math.sin(st.rot)];
    const [c, s] = st.bl;
    let u = dx * c + dy * s,
      v = -dx * s + dy * c;
    /* 4 回まわして同じ形なので、羽 1 枚の座標へ折りたたむ */
    if (Math.abs(v) > Math.abs(u)) {
      const t = u;
      u = v;
      v = -t;
    }
    if (u < 0) {
      u = -u;
      v = -v;
    }
    if (u > SAIL_L) return 0;
    if (Math.abs(v) < 0.95 - (0.45 * u) / SAIL_L) return I.STOCK;
    const u0 = 0.2 * SAIL_L,
      wd = 8.6;
    if (u < u0 || v < -2.3 || v > wd + 0.25) return 0;
    /* 縁の細い骨と桟（0.42 m ごと） */
    if (v > wd - 0.25 || Math.abs(v - wd * 0.5) < 0.22 || v < -1.85) return I.SAIL;
    const q = ((u - u0) / (SAIL_L - u0)) * 18,
      f = q - Math.floor(q);
    if (f < 0.17 || q > 17.8) return I.SAIL;
    /* 帆布は付け根から 6 割まで張る */
    return v > 0.6 && v < wd * 0.94 && q < 11 ? I.CLOTH : 0;
  };
  /** 地面の種類（z と X から）。水路・岸・花畑 */
  const ground = (X: number): number =>
    X > WX0 && X < WX1 ? I.WATER : X > WX0 - BANK && X < WX1 + BANK ? I.BANK : X >= WX1 ? I.DIKE : I.FIELD;
  /** 水路を渡る木の太鼓橋。手前の縁は奥行き 15 m、幅は 1.5 m */
  const BZ = 15,
    BZ2 = 16.5,
    BK = F / BZ,
    BK2 = F / BZ2,
    BX = (WX0 + WX1) / 2,
    /** 橋の長さの半分。両端は岸の草の上に下りる */
    BL = 2.55;
  /** 橋の床の高さ [m]（中心からの横の距離 x） */
  const deckH = (x: number) => 0.62 * (1 - (x / BL) ** 2) + 0.12;
  /** 橋の部分。1 手すり、2 床の縁、3 橋脚、4 床の板、5 向こう側の手すり、0 は橋でない */
  const side = (x: number, h: number): number => {
    if (Math.abs(x) > BL || h < -0.1 || h > 2) return 0;
    const deck = deckH(x);
    if (h > deck - 0.14 && h < deck) return 2;
    if (Math.abs(h - deck - 0.82) < 0.032 || Math.abs(h - deck - 0.45) < 0.022) return 1;
    const q = x / (BL / 4);
    if (Math.abs(q - Math.round(q)) < 0.05 && h > deck && h < deck + 0.88) return 1;
    return Math.abs(Math.abs(x) - 0.85) < 0.06 && h < deck ? 3 : 0;
  };
  const bridge = (sx: number, sy: number, st: HillSt): number => {
    const x = (sx - 160) / BK + st.cx - BX,
      h = EYE - (sy - HZ) / BK,
      n = side(x, h);
    if (n || Math.abs(x) > 5) return n;
    const x2 = (sx - 160) / BK2 + st.cx - BX,
      h2 = EYE - (sy - HZ) / BK2;
    if (Math.abs(x2) < BL && h > deckH(x) && h2 < deckH(x2)) return 4;
    return side(x2, h2) === 1 ? 5 : 0;
  };
  const BRIDGE: readonly RGB[] = [
    [0, 0, 0],
    [0.97, 0.95, 0.88],
    [0.55, 0.4, 0.28],
    [0.33, 0.26, 0.22],
    [0.76, 0.63, 0.47],
    [0.8, 0.79, 0.74],
  ];
  /** 奥にある物（水に映る物）の番号 */
  const back = (sx: number, sy: number, st: HillSt): number => {
    const s = sail(sx, sy, st);
    if (s) return s;
    const mx = sx - shift(MZ, st);
    if (mx > 170 && mx < 290) {
      const m = mill.id(mx, sy);
      if (m) return I.M0 + m;
    }
    const t = sy > HZ - 26 ? far.id(sx - shift(TZ, st), sy) : 0;
    if (t) return I.T0 + t;
    return sy > farY(sx) ? I.FAR : I.SKY;
  };
  const backColor = (id: number, sx: number, sy: number, st: HillSt): RGB => {
    if (id >= I.T0) return far.color(id - I.T0, sx - shift(TZ, st), sy);
    if (id >= I.D0) return dike.color(id - I.D0, sx - shift(DZ, st), sy);
    if (id >= I.M0) return mill.color(id - I.M0, sx - shift(MZ, st), sy);
    switch (id) {
      case I.SKY:
        return sky.at(sx, sy);
      case I.FAR:
        return mix([0.55, 0.69, 0.76], [0.8, 0.85, 0.82], clamp01((sy - farY(sx)) / 6));
      case I.SAIL:
        return [0.97, 0.94, 0.86];
      case I.STOCK:
        return [0.72, 0.24, 0.18];
      case I.CLOTH: {
        const dx = sx - HUB_X - shift(MZ, st),
          dy = sy - HUB_Y,
          u = Math.hypot(dx, dy) / SAIL_L;
        return mix([0.93, 0.85, 0.7], [0.82, 0.71, 0.56], u);
      }
      case I.HUB:
        return [0.95, 0.77, 0.3];
    }
    return [1, 0, 1];
  };
  /** 右の土手の高さ [m]。岸から上がり、風車の足もとで平らになる */
  const dikeY = (sx: number, st: HillSt): number => {
    /* 稜線は奥行き 30 m。左の端は岸へ下りる */
    const X = ((sx - 160) * 30) / F + st.cx,
      h = DIKE * sstep(WX1 + BANK * 0.4, WX1 + BANK + 0.9, X);
    return HZ + ((EYE - h) * F) / 30;
  };
  return {
    key: 'tulips',
    init() {
      if (ready) return;
      ready = true;
      N = noise();
      G = grass();
      FL = flowers();
      dike = bakeLayer(170, HZ - 12, 230, 30, 8, drawDike);
      mill = bakeLayer(M0 - 40, HUB_Y - 24, 80, 124, 8, drawMill);
      far = bakeLayer(-20, HZ - 26, 360, 34, 6, drawVillage);
      sky = skyTex();
    },
    state: (t, mv) => ({ rot: mv ? t * 0.35 + 0.35 : 0.35, cx: mv ? 1.6 * Math.sin(t * 0.33) : 0 }),
    top(sx, sy, st) {
      if (sy > HZ - 2 && bridge(sx, sy, st)) return I.WOOD;
      const d = sx > 150 ? dike.id(sx - shift(DZ, st), sy) : 0;
      if (d) return I.D0 + d;
      const s = sail(sx, sy, st);
      if (s) return s;
      if (sy > HZ - 4 && sx > 150 && sy > dikeY(sx, st) && sy > HZ + 0.6) {
        const z = KZ / (sy - HZ);
        if (sy < yOf(30) || ground(((sx - 160) * z) / F + st.cx) === I.DIKE) return I.DIKE;
      }
      if (sy > yOf(TZ)) {
        const z = KZ / (sy - HZ),
          X = ((sx - 160) * z) / F + st.cx,
          g = ground(X);
        if (z < MZ - 4 || g !== I.DIKE) return g;
        /* 土手の低い所の向こうに見える、奥の草地 */
        const b = back(sx, sy, st);
        return b === I.FAR || b >= I.T0 ? I.DIKE : b;
      }
      return back(sx, sy, st);
    },
    shade(id, sx, sy, st) {
      if (id >= I.M0) return backColor(id, sx, sy, st);
      const z = KZ / Math.max(0.5, sy - HZ),
        X = ((sx - 160) * z) / F + st.cx;
      switch (id) {
        case I.FIELD: {
          const q = X / 1.2,
            i = Math.floor(q),
            f = q - i,
            band = ROWS[(((Math.floor(i / 3) % 6) + 6) % 6) as 0],
            n = standing(FL, sx, sy, HZ, F, EYE, st.cx, 80);
          let c: RGB;
          /* 花の頭: 列の左の肩が明るく、右は陰。すき間と列の右の縁に葉、列のあいだに土 */
          if (f < 0.74 - 0.12 * n && n > 0.2)
            c = mix(band[1], band[0], clamp01((n - 0.3) * 1.9 - 0.5 * sstep(0.35, 0.74, f) + 0.12));
          else if (f < 0.84)
            c = mix(
              [0.13, 0.27, 0.14],
              [0.36, 0.55, 0.25],
              clamp01(standing(G, sx, sy, HZ, F, EYE, st.cx, 70) * 1.3 - f * 0.4),
            );
          else c = mix([0.27, 0.2, 0.17], [0.45, 0.35, 0.27], noiseAt(N, X * 60, sy * 3));
          return mix(c, [0.8, 0.8, 0.72], sstep(30, 220, z) * 0.62);
        }
        case I.WATER: {
          /* 奥の景色を上下逆に映し、さざ波で横と縦にずらす */
          const k = 0.35 + 6 / z,
            wv = noiseLerp(N, X * 5, 700 / z) - 0.47,
            w2 = noiseLerp(N, X * 14 + 50, 2300 / z) - 0.47,
            y = Math.max(0, 2 * HZ - sy + (wv * 9 + w2 * 5) * k),
            x = sx + (wv * 2 + w2 * 3) * k,
            /* 橋より手前の水には、橋が水面で折り返した所に映る */
            b = z < BZ ? side((x - 160) / BK + st.cx - BX, (sy - HZ - (wv * 6 + w2 * 4) * k) / BK - EYE) : 0,
            c = b ? BRIDGE[b] : backColor(back(x, y, st), x, y, st);
          const e = sstep(0, 0.5, Math.min(X - WX0, WX1 - X));
          /* 遠くの水は空の青を映す */
          return mix(
            mix(mix(c, [0.12, 0.27, 0.32], 0.3 + 0.12 * sstep(20, 5, z)), [0.36, 0.56, 0.74], 0.6 * sstep(16, 40, z)),
            [0.1, 0.17, 0.16],
            (1 - e) * 0.7,
          );
        }
        case I.BANK: {
          const n = (standing(G, sx, sy, HZ, F, EYE, st.cx, 60) - 0.5) * sstep(60, 14, z);
          const e = X < WX0 ? (WX0 - X) / BANK : (X - WX1) / BANK;
          const c = mix([0.2, 0.33, 0.16], [0.5, 0.65, 0.28], clamp01(e * 0.9 + 1.3 * n));
          return mix(c, [0.76, 0.8, 0.7], sstep(30, 220, z) * 0.55);
        }
        case I.DIKE: {
          const xs = sx - shift(26, st),
            n =
              0.62 *
                (noiseAt(G, xs * (7 - 5 * clamp01((sy - HZ) / 50)), sy * (7 - 5 * clamp01((sy - HZ) / 50))) - 0.5) +
              0.9 * (noiseAt(N, xs * 0.9, sy * 2.2) - 0.47),
            y0 = dikeY(sx, st),
            t = clamp01((sy - y0) / 7),
            c = mix([0.6, 0.71, 0.32], [0.36, 0.53, 0.23], clamp01(t * 0.8 + 1.1 * n)),
            /* 風車の足もとの陰と、右の手前へのびる影 */
            u = sx - M0 - shift(MZ, st),
            d = 1 - 0.5 * sstep(1.15, 0.7, Math.hypot((u - 12) / 34, (sy - y0) / 4.2));
          /* 土手の向こうの草地は、遠いほどかすむ */
          return mix([c[0] * d, c[1] * d, c[2] * d], [0.76, 0.8, 0.7], sy < y0 ? sstep(20, 220, z) * 0.55 : 0);
        }
        case I.WOOD: {
          const n = bridge(sx, sy, st) || 1,
            c = BRIDGE[n];
          if (n !== 4) return c;
          /* 床の板の継ぎ目 */
          const q = ((sx - 160) / BK + st.cx) / 0.24,
            k = q - Math.floor(q) < 0.18 ? 0.78 : 1;
          return [c[0] * k, c[1] * k, c[2] * k];
        }
      }
      return backColor(id, sx, sy, st);
    },
    prev(id, sx, sy, st, ps) {
      const dz = (z: number): [number, number] => [sx + (F * (st.cx - ps.cx)) / z, sy];
      if (id === I.SKY || id === I.FAR) return [sx, sy];
      if (id >= I.T0) return dz(TZ);
      if (id >= I.D0) return dz(DZ);
      if (id >= I.M0) return dz(MZ);
      if (id === I.WOOD) return dz(BZ);
      if (id === I.DIKE) {
        const z = KZ / Math.max(1, sy - HZ);
        return dz(sy < dikeY(sx, st) ? z : Math.min(30, z));
      }
      if (id === I.FIELD || id === I.BANK || id === I.WATER) return dz(KZ / Math.max(0.5, sy - HZ));
      const da = st.rot - ps.rot,
        c = Math.cos(-da),
        s = Math.sin(-da),
        rx = sx - HUB_X - shift(MZ, st),
        ry = sy - HUB_Y;
      return [HUB_X + shift(MZ, ps) + rx * c - ry * s, HUB_Y + rx * s + ry * c];
    },
  };
}
