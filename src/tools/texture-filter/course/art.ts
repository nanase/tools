/** 道ばたの物の絵（128 × 128 画素）。光は左上から当たる */
import { treeLevels } from '../textures';
import type { Levels } from './course';
import { mix, mul, Pix, type RGB } from './paint';

export const PX = 128;
const pix = (seed: number, grain = 8) => new Pix(PX, seed, grain);

/** 前からある 2 種の木を 2 倍の大きさに写す。k は 0 とがった木・1 丸い木、tone は葉の色の寄せ方 */
export function tree(k: 0 | 1, tone?: (c: RGB) => RGB): Levels {
  const src = treeLevels(k)[0],
    p = pix(31 + k, 12);
  return p
    .fill((x, y) => {
      const i = ((y >> 1) * 64 + (x >> 1)) * 4;
      if (!src[i + 3]) return null;
      const c: RGB = [src[i], src[i + 1], src[i + 2]];
      return tone ? tone(c) : c;
    })
    .levels();
}

/** ヤシ。葉は 11 本で、垂れた小葉を付ける */
export function palm(): Levels {
  const p = pix(5, 14),
    cx = 60,
    cy = 34;
  for (let i = 0; i <= 90; i++) {
    const t = i / 90,
      x = 68 - 8 * t - 5 * Math.sin(t * Math.PI),
      w = 3.6 - 1.5 * t;
    p.rect(x - w, 127 - t * 93, w * 2, 1.6, (a) =>
      mul(i % 6 < 1 ? [92, 66, 48] : [156, 118, 84], 1.12 - ((a - x) / w) * 0.24),
    );
  }
  const fronds: [number, number, number][] = [
    [-168, 44, 34],
    [-12, 46, 36],
    [-150, 46, 24],
    [-30, 46, 26],
    [-128, 40, 20],
    [-52, 40, 20],
    [-104, 32, 16],
    [-76, 32, 16],
    [165, 34, 26],
    [15, 36, 26],
    [-90, 28, 6],
  ];
  fronds.forEach(([deg, len, sag], k) => {
    const a = (deg * Math.PI) / 180,
      base: RGB = k % 3 === 0 ? [44, 104, 58] : k % 3 === 1 ? [70, 142, 66] : [98, 168, 74];
    for (let i = 4; i <= 60; i++) {
      const t = i / 60,
        x = cx + Math.cos(a) * len * t,
        y = cy + Math.sin(a) * len * 0.72 * t + sag * t * t,
        L = 15 * Math.sin(Math.min(1, t * 1.15 + 0.1) * Math.PI) ** 0.7 + 1;
      if (i % 2)
        p.line(
          x,
          y,
          x + Math.sign(Math.cos(a) || 1) * L * 0.35,
          y + L,
          1.4,
          mul(base, 0.86 + 0.2 * (i % 4 === 1 ? 1 : 0)),
        );
      p.dot(Math.round(x), Math.round(y), mul(base, 1.35));
      p.dot(Math.round(x), Math.round(y) + 1, mul(base, 1.2));
    }
  });
  p.oval(57, 40, 3, 3.4, [120, 78, 42]).oval(64, 41, 3, 3.4, [98, 64, 38]);
  return p.levels();
}

/** ガードレール（長さ 4 m・高さ 1 m のくり返し）。波形の板と支柱 */
export function guardrail(col: RGB = [226, 229, 230]): Levels {
  const p = pix(7, 6);
  p.rect(58, 44, 12, 84, (x) => mul([150, 156, 160], x < 62 ? 1.1 : 0.8));
  p.rect(0, 30, PX, 44, (_x, y) => {
    const s = [1, 0.96, 0.8, 0.6, 0.72, 0.96, 1.02, 0.9, 0.7, 0.55, 0.5][Math.floor((y - 30) / 4)];
    return mul(col, s);
  });
  p.oval(64, 52, 3, 3, [120, 124, 128]);
  p.rect(0, 30, 2, 44, mul(col, 0.62));
  return p.levels();
}

/** 岩の壁（10 m × 10 m のくり返し） */
export function rock(): Levels {
  const p = pix(17, 18);
  p.fill((x, y) =>
    mul(
      [150, 128, 104],
      0.82 + 0.12 * Math.sin(y * 0.19 + 2 * Math.sin(x * 0.0982)) + 0.06 * Math.sin(x * 0.147 + y * 0.05),
    ),
  );
  for (let i = 0; i < 46; i++) {
    const x = p.rnd(0, 118),
      y = p.rnd(4, 120),
      w = p.rnd(8, 26),
      h = p.rnd(5, 13),
      k = p.rnd(0.86, 1.2);
    p.poly(
      [
        [x, y + h * 0.4],
        [x + w * 0.35, y],
        [x + w, y + h * 0.25],
        [x + w * 0.86, y + h],
        [x + w * 0.2, y + h],
      ],
      mul([158, 136, 110], k),
    );
    p.line(x + w * 0.2, y + h, x + w * 0.86, y + h, 1.6, [92, 74, 62]);
    p.line(x + w * 0.35, y, x + w, y + h * 0.25, 1, mul([190, 166, 134], 1.05));
  }
  return p.levels();
}

/** 家の妻側（三角屋根）。壁・屋根・窓の色を変えて使う。eave は軒の高さの割合 */
export function gable(wall: RGB, roof: RGB, seed: number, eave = 0.6, glass: RGB = [70, 98, 122]): Levels {
  const p = pix(seed, 6),
    y0 = PX * (1 - eave);
  p.poly(
    [
      [8, PX],
      [8, y0],
      [64, 6],
      [120, y0],
      [120, PX],
    ],
    (x) => mul(wall, 1.04 - (x / PX) * 0.14),
  );
  p.line(64, 4, 0, y0 + 6, 7, roof).line(64, 4, 128, y0 + 6, 7, mul(roof, 0.8));
  const win = (x: number, y: number, w: number, h: number) => {
    p.rect(x - 2, y - 2, w + 4, h + 4, mul(wall, 0.7));
    p.rect(x, y, w, h, (_a, b) => mix(mul(glass, 1.4), glass, (b - y) / h));
    p.rect(x + w / 2 - 1, y, 2, h, mul(wall, 0.9)).rect(x, y + h / 2 - 1, w, 2, mul(wall, 0.9));
    p.rect(x - 3, y + h + 2, w + 6, 2, mul(wall, 1.1));
  };
  win(52, y0 - 12, 24, 20);
  win(20, y0 + 26, 26, 24);
  p.rect(74, y0 + 22, 26, PX, mul(roof, 0.55))
    .rect(77, y0 + 25, 20, PX, mul(roof, 0.8))
    .oval(93, y0 + 54, 1.6, 1.6, [230, 210, 150]);
  p.rect(8, 122, 112, 6, mul(wall, 0.62));
  return p.levels();
}
/** 家の横の壁（窓が 3 つ）と、瓦の屋根 */
export function houseSide(wall: RGB, seed: number, glass: RGB = [70, 98, 122]): Levels {
  const p = pix(seed, 6);
  p.fill((_x, y) => mul(wall, 0.9 - 0.08 * (y / PX)));
  for (const x of [14, 54, 94]) {
    p.rect(x - 2, 36, 26, 50, mul(wall, 0.66)).rect(x, 38, 22, 46, (_a, b) =>
      mix(mul(glass, 1.35), glass, (b - 38) / 46),
    );
    p.rect(x + 10, 38, 2, 46, mul(wall, 0.85)).rect(x, 60, 22, 2, mul(wall, 0.85));
  }
  p.rect(0, 118, PX, 10, mul(wall, 0.58)).rect(0, 0, PX, 8, mul(wall, 0.6));
  return p.levels();
}
export function tiles(c: RGB, seed: number): Levels {
  const p = pix(seed, 10);
  p.fill((x, y) => {
    const row = Math.floor(y / 8),
      u = (x + (row % 2) * 4) % 8;
    return mul(c, (y % 8 > 5 ? 0.62 : 1.05 - (y % 8) * 0.03) * (u < 1 ? 0.8 : u > 5 ? 0.9 : 1));
  });
  return p.levels();
}

/** 看板。絵柄は 0 波と太陽・1 矢印・2 縞と丸 */
export function billboard(k: 0 | 1 | 2): Levels {
  const p = pix(41 + k, 5);
  p.rect(24, 70, 5, 58, [112, 96, 86])
    .rect(99, 70, 5, 58, [92, 78, 70])
    .line(26, 126, 60, 74, 3, [84, 72, 64])
    .line(102, 126, 68, 74, 3, [84, 72, 64]);
  p.rect(2, 8, 124, 70, [238, 232, 218]).rect(2, 74, 124, 4, [150, 140, 126]);
  if (k === 0) {
    p.rect(6, 12, 116, 58, (_x, y) => mix([250, 176, 92], [232, 92, 88], (y - 12) / 58));
    p.oval(64, 46, 19, 19, [255, 232, 150]);
    p.rect(6, 50, 116, 20, (x, y) => (Math.sin(x * 0.27 + (y - 50) * 0.5) > 0.5 ? [230, 240, 236] : [30, 116, 150]));
  } else if (k === 1) {
    p.rect(6, 12, 116, 58, [34, 60, 118]);
    for (const x of [20, 52, 84])
      p.poly(
        [
          [x, 18],
          [x + 12, 18],
          [x + 30, 41],
          [x + 12, 64],
          [x, 64],
          [x + 18, 41],
        ],
        [250, 206, 60],
      );
  } else {
    p.rect(6, 12, 116, 58, (x) => (Math.floor((x - 6) / 14.5) % 2 ? [230, 72, 66] : [246, 240, 226]));
    p.oval(64, 41, 24, 24, [40, 124, 132]).oval(64, 41, 15, 15, [246, 240, 226]).oval(64, 41, 7, 7, [230, 72, 66]);
  }
  return p.levels();
}

/** 街灯（幅 4 m・高さ 8 m）。腕は右へ伸びる */
export function lamp(col: RGB = [206, 212, 214], glow: RGB = [255, 240, 196]): Levels {
  const p = pix(51, 5);
  p.rect(24, 12, 5, 116, (x) => mul(col, x < 26 ? 1 : 0.7)).rect(21, 114, 11, 14, mul(col, 0.7));
  p.line(26, 13, 62, 6, 3.4, col).line(62, 6, 92, 6, 3.4, col);
  p.rect(74, 5, 36, 5, mul(col, 0.8)).rect(77, 9, 30, 4, glow);
  return p.levels();
}

/** 橋の欄干（長さ 4 m・高さ 1.2 m のくり返し） */
export function railing(col: RGB): Levels {
  const p = pix(53, 5);
  for (let x = 4; x < PX; x += 16) p.rect(x, 24, 4, 90, (a) => mul(col, a % 16 < 6 ? 0.95 : 0.7));
  p.rect(0, 14, PX, 12, (_x, y) => mul(col, y < 18 ? 1.05 : 0.8)).rect(0, 62, PX, 5, mul(col, 0.85));
  p.rect(0, 104, PX, 24, (_x, y) => mul([176, 172, 162], y < 108 ? 1.1 : 0.86));
  p.rect(58, 10, 12, 98, (x) => mul(col, x < 62 ? 1.05 : 0.75));
  return p.levels();
}

/** 曲がりを知らせる矢印の板（幅 1.2 m・高さ 1.8 m） */
export function chevron(): Levels {
  const p = pix(59, 4);
  p.rect(58, 60, 12, 68, [168, 172, 174]);
  p.rect(8, 4, 112, 66, [30, 34, 40]).rect(12, 8, 104, 58, [246, 200, 44]);
  for (const x of [22, 62])
    p.poly(
      [
        [x, 14],
        [x + 16, 14],
        [x + 36, 37],
        [x + 16, 60],
        [x, 60],
        [x + 20, 37],
      ],
      [30, 34, 40],
    );
  return p.levels();
}

/** 低い草むらと花 */
export function shrub(base: RGB, flower: RGB | null, seed: number): Levels {
  const p = pix(seed, 14);
  for (let i = 0; i < 26; i++) {
    const x = p.rnd(18, 110),
      r = p.rnd(10, 19),
      y = p.rnd(82, 112) + Math.abs(x - 64) * 0.12;
    p.oval(x, y, r, r * 0.9, (a, b) => mul(base, 1.02 - (a - x + b - y) / (r * 4.4)));
  }
  if (flower)
    for (let i = 0; i < 46; i++) p.oval(p.rnd(18, 110), p.rnd(74, 116), 2.4, 2.4, mul(flower, p.rnd(0.85, 1.1)));
  p.rect(6, 120, 116, 8, (x, y) => ((x * 7 + y * 3) % 11 < 7 ? mul(base, 0.6) : null));
  return p.levels();
}

/** 電柱（幅 3 m・高さ 9 m） */
export function pole(): Levels {
  const p = pix(81, 6);
  p.rect(60, 2, 8, 126, (x) => mul([168, 162, 152], x < 63 ? 1.08 : x > 65 ? 0.7 : 0.92));
  for (const y of [10, 24]) {
    p.rect(22, y, 84, 4, [122, 118, 112]);
    for (const x of [26, 52, 74, 100]) p.rect(x - 2, y - 5, 4, 5, [232, 232, 226]);
  }
  p.rect(68, 34, 18, 20, (x) => mul([148, 152, 152], x < 73 ? 1.1 : 0.76)).rect(66, 32, 22, 3, [104, 106, 106]);
  p.rect(60, 96, 8, 20, (x, y) => ((x + y) % 10 < 5 ? [236, 196, 48] : [44, 44, 46]));
  return p.levels();
}
/** 電線（長さ 30 m・高さ 1.6 m）。両端の高さから下へたるむ */
export function wire(): Levels {
  const p = pix(83, 0);
  for (let x = 0; x < PX; x++) {
    const u = (x + 0.5) / PX,
      y = 20 + 52 * 4 * u * (1 - u);
    p.rect(x, y, 1, 6, [52, 56, 62]);
  }
  return p.levels();
}
/** のり面を押さえるコンクリートの格子（5 m × 5 m のくり返し、ますは 2.5 m） */
export function lattice(): Levels {
  const p = pix(85, 12);
  p.fill((x, y) => {
    const u = x % 64,
      v = y % 64;
    if (u < 13 || v < 13)
      return mul([190, 186, 174], (u < 13 ? u === 12 : v === 12) ? 0.68 : u < 2 || v < 2 ? 1.08 : 0.96);
    return mul([92, 128, 62], u < 19 || v < 20 ? 0.62 : 0.92 + 0.12 * Math.sin(u * 0.5 + v * 0.7));
  });
  return p.levels();
}
/** 鉄骨の斜材（長さ 10 m・高さ 6.5 m のくり返し） */
export function truss(c: RGB): Levels {
  const p = pix(87, 5);
  p.line(0, 120, 64, 12, 7, mul(c, 0.86)).line(64, 12, 128, 120, 7, mul(c, 0.74));
  p.rect(0, 4, PX, 12, (_x, y) => mul(c, y < 8 ? 1.12 : 0.84)).rect(0, 112, PX, 16, (_x, y) =>
    mul(c, y < 116 ? 1.1 : 0.72),
  );
  p.rect(60, 12, 8, 104, (x) => mul(c, x < 63 ? 1.05 : 0.76))
    .rect(0, 12, 4, 104, mul(c, 1.04))
    .rect(124, 12, 4, 104, mul(c, 0.76));
  for (let x = 6; x < PX; x += 12) p.dot(x, 10, mul(c, 0.5));
  return p.levels();
}
/** 橋の上の横材（幅 10.4 m・高さ 1.8 m） */
export function crossbeam(c: RGB): Levels {
  const p = pix(89, 5);
  p.rect(0, 0, PX, 24, (_x, y) => mul(c, y < 6 ? 1.12 : 0.86)).rect(0, 104, PX, 24, (_x, y) =>
    mul(c, y < 110 ? 1.06 : 0.74),
  );
  for (let x = 0; x < PX; x += 32)
    p.line(x, 110, x + 16, 14, 6, mul(c, 0.8)).line(x + 16, 14, x + 32, 110, 6, mul(c, 0.7));
  return p.levels();
}
/** トンネルの坑口（幅 24 m・高さ 12 m）。穴は半分の幅 6 m・高さ 6.4 m */
export function portal(c: RGB): Levels {
  const p = pix(91, 8);
  p.fill((x, y) => {
    const X = ((x + 0.5) / PX) * 24 - 12,
      Y = 12 - ((y + 0.5) / PX) * 12,
      r = tube(Math.abs(X));
    if (Math.abs(X) < 6 && Y < r) return null;
    if (Math.abs(X) < 6.7 && Y < tube(Math.max(0, Math.abs(X) - 0.6)) + 0.6) return mul(c, 1.16);
    if (Y > 11.2) return mul(c, 1.1);
    return mul(c, (y % 16 < 1 || (x + (Math.floor(y / 16) % 2) * 12) % 24 < 1 ? 0.72 : 0.92) * (Y > 10.9 ? 0.75 : 1));
  });
  p.rect(48, 14, 32, 13, [52, 60, 66]).rect(50, 16, 28, 9, [214, 212, 200]);
  for (const x of [54, 61, 68]) p.rect(x, 18, 5, 5, [52, 60, 66]);
  return p.levels();
}
/** トンネルの天井の高さ [m]。x は中心からの横 */
export const tube = (x: number): number =>
  x > 4.2 ? 3.4 + ((6 - x) / 1.8) * 1.8 : 5.2 + 1.2 * Math.sqrt(Math.max(0, 1 - (x / 4.2) ** 2));
/** トンネルの内側の下の壁（5 m のくり返し） */
export function tunnelWall(tile: RGB, stripe: RGB): Levels {
  const p = pix(93, 6);
  p.fill((x, y) =>
    mul(y > 44 && y < 54 ? stripe : tile, (x % 32 < 1 || y % 21 < 1 ? 0.7 : 0.96) * (y > 112 ? 0.55 : 1)),
  );
  return p.levels();
}
export function concrete(): Levels {
  const p = pix(95, 10);
  p.fill((x, y) => mul([150, 148, 142], (x < 2 ? 0.66 : 0.92) + 0.05 * Math.sin(y * 0.15 + x * 0.05)));
  return p.levels();
}
/** 火の見やぐら（幅 4 m・高さ 13 m） */
export function firetower(): Levels {
  const p = pix(97, 5),
    c: RGB = [120, 128, 134];
  p.line(38, 127, 54, 34, 4, c).line(90, 127, 74, 34, 4, mul(c, 0.72));
  for (let i = 0; i < 5; i++) {
    const y = 127 - i * 19,
      w = 26 - i * 3.6,
      v = w - 3.6;
    p.line(64 - w, y, 64 + v, y - 19, 2, mul(c, 0.86))
      .line(64 + w, y, 64 - v, y - 19, 2, mul(c, 0.7))
      .line(64 - v, y - 19, 64 + v, y - 19, 2.4, c);
  }
  p.rect(44, 28, 40, 5, mul(c, 0.8)).rect(48, 14, 3, 16, c).rect(77, 14, 3, 16, mul(c, 0.7)).rect(46, 20, 36, 2, c);
  p.oval(64, 21, 4, 5, [170, 138, 70]).poly(
    [
      [38, 15],
      [64, 1],
      [90, 15],
    ],
    [150, 66, 54],
  );
  return p.levels();
}
/** 自動販売機（2 台並び、幅 2.4 m・高さ 2.4 m） */
export function vending(): Levels {
  const p = pix(99, 4);
  for (const [x, c] of [
    [8, [206, 56, 50]],
    [66, [54, 104, 172]],
  ] as const) {
    p.rect(x, 26, 54, 100, c)
      .rect(x + 5, 34, 44, 46, [232, 236, 232])
      .rect(x + 50, 26, 4, 100, mul(c, 0.7));
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 6; i++)
        p.rect(
          x + 7 + i * 7,
          37 + j * 14,
          5,
          9,
          (
            [
              [214, 84, 60],
              [66, 142, 96],
              [230, 178, 60],
              [70, 108, 176],
            ] as RGB[]
          )[(i * 2 + j) % 4],
        );
    p.rect(x + 8, 100, 38, 13, [40, 44, 50]).rect(x + 38, 84, 9, 10, [190, 194, 194]);
  }
  return p.levels();
}

/** ビルの壁（24 m × 24 m のくり返し）。灯る窓は乱数で決める。k は 0 四角い窓・1 横に長い窓・2 集合住宅 */
export function facade(k: 0 | 1 | 2, wall: RGB, on: RGB, rate: number, seed: number): Levels {
  const p = pix(seed, 6);
  p.fill(wall);
  const cell = k === 0 ? 16 : k === 1 ? 32 : 16,
    row = 16;
  for (let y = 0; y < PX; y += row) {
    const busy = p.rnd(0.4, 1.5);
    for (let x = 0; x < PX; x += cell) {
      const lit = p.rnd() < rate * busy,
        c = lit ? mul(on, p.rnd(0.68, 0.92)) : mul(wall, 0.62);
      if (k === 0) p.rect(x + 3, y + 4, 10, 9, c).rect(x + 7.5, y + 4, 1, 9, mul(wall, 0.8));
      else if (k === 1) p.rect(x + 1, y + 5, 30, 7, c);
      else {
        p.rect(x + 2, y + 3, 12, 8, c);
        p.rect(x, y + 11, 16, 3, mul(wall, 1.5)).rect(x + 14.6, y, 1.4, 16, mul(wall, 1.3));
      }
    }
  }
  return p.levels();
}
/** 行き先の案内板（幅 14 m・高さ 9 m）。緑の板に矢印と線 */
export function gantry(): Levels {
  const p = pix(131, 4),
    post: RGB = [126, 132, 138];
  p.rect(2, 20, 4, 108, post)
    .rect(122, 20, 4, 108, mul(post, 0.75))
    .rect(2, 22, 124, 4, post)
    .rect(2, 46, 124, 3, mul(post, 0.8));
  for (let x = 6; x < 120; x += 12)
    p.line(x, 47, x + 6, 25, 1.6, mul(post, 0.8)).line(x + 6, 25, x + 12, 47, 1.6, mul(post, 0.65));
  for (const [x, w] of [
    [14, 46],
    [66, 48],
  ] as const) {
    p.rect(x, 8, w, 48, [214, 232, 222]).rect(x + 2, 10, w - 4, 44, [22, 116, 82]);
    p.rect(x + 7, 16, w * 0.5, 6, [220, 236, 228])
      .rect(x + 7, 27, w * 0.36, 3, [190, 216, 204])
      .rect(x + 7, 34, w * 0.5, 6, [220, 236, 228]);
    const a = x + w - 11;
    p.rect(a - 2, 24, 4, 24, [220, 236, 228]).poly(
      [
        [a - 7, 27],
        [a, 15],
        [a + 7, 27],
      ],
      [220, 236, 228],
    );
  }
  return p.levels();
}
/** 遮音壁（長さ 4 m・高さ 3.4 m のくり返し）。下はコンクリート、上は半透明の板 */
export function barrier(): Levels {
  const p = pix(133, 5);
  p.fill((x, y) => {
    if (x < 5) return x < 2 ? [186, 192, 200] : [120, 126, 136];
    if (y > 86) return mul([164, 164, 166], y < 90 ? 1.1 : y > 122 ? 0.7 : 0.92);
    if (y < 5 || (y > 42 && y < 47)) return [150, 158, 168];
    return mul([76, 104, 124], 0.94 + 0.24 * (1 - y / 86) + ((x + y) % 46 < 9 ? 0.16 : 0));
  });
  return p.levels();
}
/** 光る看板。k ごとに色と形を変える（文字は入れない） */
export function neon(k: 0 | 1 | 2): Levels {
  const p = pix(137 + k, 4);
  if (k === 0) {
    p.rect(20, 4, 88, 120, [38, 22, 52]);
    for (let i = 0; i < 4; i++)
      p.oval(64, 64, 40 - i * 10, 52 - i * 13, i % 2 ? [38, 22, 52] : i ? [92, 214, 232] : [244, 84, 150]);
  } else if (k === 1) {
    p.rect(4, 26, 120, 76, [20, 32, 62]).rect(8, 30, 112, 68, [28, 66, 130]);
    for (const x of [18, 46, 74])
      p.poly(
        [
          [x, 40],
          [x + 11, 40],
          [x + 31, 64],
          [x + 11, 88],
          [x, 88],
          [x + 20, 64],
        ],
        [252, 210, 84],
      );
  } else {
    p.rect(36, 2, 56, 124, [30, 24, 34]);
    const c: RGB[] = [
      [250, 108, 76],
      [252, 206, 92],
      [104, 222, 160],
      [92, 178, 250],
    ];
    for (let i = 0; i < 4; i++) p.rect(42, 8 + i * 30, 44, 24, c[i]).rect(48, 14 + i * 30, 32, 12, mul(c[i], 0.35));
  }
  return p.levels();
}
/** 斜張橋の主塔（幅 26 m・高さ 60 m、道の面から上） */
export function pylon(): Levels {
  const p = pix(141, 5),
    c: RGB = [128, 140, 164];
  const leg = (s: number) =>
    p.poly(
      [
        [64 + s * 36, 128],
        [64 + s * 28, 128],
        [64 + s * 5, 4],
        [64 + s * 13, 4],
      ],
      (_x, y) => mul(c, (s < 0 ? 1.02 : 0.74) * (0.72 + 0.3 * (y / PX))),
    );
  leg(-1);
  leg(1);
  p.rect(38, 92, 52, 8, mul(c, 0.8)).rect(52, 40, 24, 6, mul(c, 0.76)).rect(56, 4, 16, 34, mul(c, 0.86));
  p.rect(61, 0, 6, 5, [255, 78, 60]).rect(40, 88, 5, 4, [255, 78, 60]).rect(83, 88, 5, 4, [255, 78, 60]);
  return p.levels();
}
/** ケーブル 1 本ぶんの細い面 */
export function cable(): Levels {
  return pix(143, 0).rect(0, 56, PX, 16, [214, 222, 234]).levels();
}
/** 観覧車（36 m 四方）。輪と 12 色の灯り */
export function wheel(): Levels {
  const p = pix(147, 4);
  p.line(64, 64, 40, 127, 3, [150, 160, 184]).line(64, 64, 88, 127, 3, [120, 130, 154]);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2,
      x = 64 + 54 * Math.cos(a),
      y = 60 + 54 * Math.sin(a),
      b = a + Math.PI / 12;
    const c: RGB = [170 + 80 * Math.cos(a), 160 + 80 * Math.cos(a + 2.1), 190 + 60 * Math.cos(a + 4.2)];
    p.line(x, y, 64 + 54 * Math.cos(b), 60 + 54 * Math.sin(b), 3, c).line(64, 60, x, y, 1.2, mul(c, 0.55));
    if (i % 2) p.oval(x, y, 4, 4, mul(c, 1.1));
  }
  p.oval(64, 60, 7, 7, [250, 226, 160]);
  return p.levels();
}
/** 岸壁の門形クレーン（30 m 四方） */
export function crane(): Levels {
  const p = pix(149, 5),
    c: RGB = [214, 84, 62];
  for (const x of [34, 84]) p.rect(x, 40, 6, 88, (a) => mul(c, a < x + 3 ? 0.96 : 0.66));
  p.line(38, 90, 86, 60, 3, mul(c, 0.6))
    .rect(30, 86, 64, 5, mul(c, 0.8))
    .rect(4, 38, 120, 8, (_x, y) => mul(c, y < 41 ? 1.1 : 0.76));
  p.line(62, 8, 8, 38, 2.4, mul(c, 0.8))
    .line(62, 8, 120, 38, 2.4, mul(c, 0.7))
    .rect(58, 6, 7, 34, c)
    .rect(50, 46, 14, 9, [220, 226, 220]);
  for (const [x, y] of [
    [62, 4],
    [6, 35],
    [122, 35],
  ])
    p.oval(x, y, 2.6, 2.6, [255, 92, 70]);
  return p.levels();
}
/** 積んだコンテナ（12 m × 7.8 m、3 段） */
export function containers(seed: number): Levels {
  const p = pix(seed, 6),
    cs: RGB[] = [
      [196, 78, 58],
      [54, 112, 158],
      [70, 138, 100],
      [214, 160, 64],
      [150, 156, 164],
    ];
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 2; i++) {
      const c = cs[(seed + j * 2 + i * 3) % 5];
      p.rect(i * 64, j * 42.6, 63, 42, (x, y) =>
        mul(c, (x % 6 < 2 ? 0.78 : 1) * (y % 43 < 3 ? 1.15 : y % 43 > 39 ? 0.55 : 0.95)),
      );
      p.rect(i * 64 + 8, j * 42.6 + 12, 24, 7, mul(c, 1.5));
    }
  return p.levels();
}
