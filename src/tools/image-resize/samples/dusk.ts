/** ドット絵: 夕暮れの丘を横から見た場面。128 × 96 */
import type { Img } from '../resample';
import { dots, rnd } from './dots';

const HERO = [
  '    kkkkk    ',
  '   krrrrrk   ',
  '  krRRrrrrk  ',
  '  krrrrrrrk  ',
  '  khhssksk   ',
  '  khsssksk   ',
  '  kkssssk    ',
  '   kyyyk     ',
  '  kbBbbbk    ',
  ' kskBbbbsk   ',
  ' kskyyyysk   ',
  '  kkbbbbk    ',
  '   kbkkbk    ',
  '   kbk kbk   ',
  '  knnk knnk  ',
  '  kkkk kkkk  ',
];
const GEM = ['  kkk  ', ' kwWBk ', 'kwWWBbk', 'kWWBBbk', ' kWBbk ', '  kBk  ', '   k   '];
const CHEST = [
  ' kkkkkkkkkkk ',
  'kNNNNNNNNNNNk',
  'kNnnnkyknnnnk',
  'kkkkkkYkkkkkk',
  'knnnnkykknnnk',
  'knNNNNkNNNNnk',
  'knnnnnnnnnnnk',
  'kkkkkkkkkkkkk',
];
const PAL = {
  k: 0x1d1526,
  r: 0x8a4a2a,
  R: 0xd08a4a,
  h: 0x6b3a2a,
  s: 0xf5bd8c,
  y: 0xf5c542,
  Y: 0xfff3a8,
  o: 0xc77a22,
  b: 0x2b7a78,
  B: 0x58c0a8,
  n: 0x7a4526,
  N: 0xb8743a,
  w: 0xfdf2df,
  W: 0x9ff0e0,
};

export function genDusk(): Img {
  const W = 128,
    H = 96,
    g = dots(W, H),
    G = 76;
  /* 空: 色の段の境目を 1 段だけ市松に混ぜる */
  const SKY = [0x2b2a5c, 0x3f3473, 0x5f3f85, 0x8a4a8c, 0xb95a86, 0xe07370, 0xf39860, 0xfbc266, 0xffe08c];
  for (let y = 0; y < G; y++)
    for (let x = 0; x < W; x++) {
      const t = y / 6.6,
        i = Math.floor(t),
        e = t - i > 0.7 && (x + y) & 1 ? 1 : 0;
      g.px(x, y, SKY[Math.min(SKY.length - 1, i + e)]);
    }
  for (const [x, y] of [
    [9, 4],
    [27, 9],
    [44, 3],
    [63, 11],
    [81, 5],
    [99, 9],
    [118, 3],
    [107, 15],
    [16, 16],
  ])
    g.px(x, y, 0xfdf2df);
  /* 日 */
  for (let y = -11; y <= 11; y++)
    for (let x = -11; x <= 11; x++) {
      const r = Math.hypot(x, y);
      if (r < 10.4) g.px(66 + x, 46 + y, r < 8.6 ? 0xfff7cf : 0xffe9a0);
    }
  /* 雲: 丸をつなぎ、上を明るく下を暗くする */
  const cloud = (x: number, y: number, s: readonly (readonly [number, number, number])[]): void => {
    for (const [dx, dy, r] of s)
      for (let j = -r; j <= r; j++)
        for (let i = -r - 1; i <= r + 1; i++) {
          if (j > 1 || (i / (r + 1)) ** 2 + (j / r) ** 2 > 1) continue;
          g.px(x + dx + i, y + dy + j, j < -r * 0.45 ? 0xffd9b0 : j < 0 ? 0xf2a08c : 0xb96a8e);
        }
  };
  cloud(24, 27, [
    [-10, 0, 3],
    [-3, 0, 5],
    [5, 0, 6],
    [13, 0, 4],
    [19, 0, 2],
  ]);
  cloud(98, 20, [
    [-9, 0, 2],
    [-3, 0, 4],
    [4, 0, 5],
    [11, 0, 3],
  ]);
  /* 遠い山: 左の面を明るくする */
  const range = (base: number, pk: readonly (readonly [number, number])[], lit: number, dk: number): void => {
    for (const [cx, h] of pk)
      for (let j = 0; j < h; j++)
        for (let i = -j - 1; i <= j; i++) {
          const y = base - h + j,
            ridge = Math.round(Math.sin(j * 0.55 + cx) * 1.6);
          g.px(cx + i, y, i < ridge - (j % 7 > 4 ? 1 : 0) ? lit : dk);
        }
  };
  range(
    66,
    [
      [12, 22],
      [38, 16],
      [96, 26],
      [120, 20],
    ],
    0x9a5f95,
    0x6f4683,
  );
  /* 山のふもと。城と山が浮かないように、丘の手前まで続ける */
  g.rect(0, 66, W, G - 66, 0x47356b);
  range(
    70,
    [
      [26, 14],
      [54, 10],
      [84, 14],
      [108, 12],
    ],
    0x5e4480,
    0x47356b,
  );
  /* 遠くの城 */
  const st = 0x3a2c58,
    sl = 0x57427a;
  g.rect(80, 44, 26, 22, st);
  for (const [x, y, w, h] of [
    [78, 38, 6, 28],
    [90, 31, 7, 35],
    [102, 40, 6, 26],
  ] as const) {
    g.rect(x, y, w, h, st);
    g.rect(x, y, 2, h, sl);
    for (let j = 0; j < 7; j++)
      g.rect(x + (j >> 1) - 0, y - j - 1, Math.max(1, w - 2 * (j >> 1)), 1, j < 6 ? 0x8d3550 : st);
    g.px(x + 3, y + 4, 0xffe08c);
    g.px(x + 3, y + 5, 0xffb84d);
  }
  for (let x = 80; x < 104; x += 3) g.rect(x, 42, 2, 2, st);
  for (const x of [84, 99]) g.rect(x, 50, 1, 2, 0xffe08c);
  /* 丘と木立 */
  for (let x = 0; x < W; x++) {
    const y = Math.round(67 - 5 * Math.sin((x + 8) / 21) - 2 * Math.sin(x / 7.3));
    g.rect(x, y, 1, G - y, 0x2f5a4a);
    g.px(x, y, 0x5f9a5a);
    if (rnd(x, 3) > 0.55) g.px(x, y + 1, 0x5f9a5a);
  }
  /* 家 */
  const hx = 8,
    hy = 45;
  g.rect(hx + 5, hy + 15, 24, 16, 0xe8b877);
  for (let j = 0; j < 16; j += 3) g.rect(hx + 5, hy + 15 + j, 24, 1, 0xc08a52);
  g.rect(hx + 25, hy + 15, 4, 16, 0xb67a48);
  g.rect(hx + 5, hy + 15, 1, 16, PAL.k);
  g.rect(hx + 28, hy + 15, 1, 16, PAL.k);
  g.rect(hx + 23, hy - 1, 5, 9, 0x8f5a4a);
  g.rect(hx + 23, hy - 1, 2, 9, 0xb87a62);
  g.rect(hx + 22, hy - 2, 7, 2, PAL.k);
  for (let j = 0; j < 16; j++) {
    const x0 = hx + 16 - j - 1,
      n = 2 * j + 3;
    for (let i = 0; i < n; i++) {
      const row = j >> 2,
        seam = (i + (row & 1) * 2 + 40 - j) % 4 === 0,
        c = j % 4 === 3 ? 0x7c2536 : seam ? 0xa1303c : i < n * 0.45 ? 0xe8604c : 0xc8404a;
      g.px(x0 + i, hy + j, i === 0 || i === n - 1 ? PAL.k : c);
    }
  }
  g.rect(hx, hy + 16, 34, 1, PAL.k);
  g.rect(hx + 5, hy + 17, 24, 1, 0x8a5a3c);
  /* 窓の灯りと戸 */
  g.rect(hx + 8, hy + 19, 8, 7, PAL.k);
  g.rect(hx + 9, hy + 20, 6, 5, 0xffe08c);
  g.rect(hx + 12, hy + 20, 1, 5, 0x9a5a2e);
  g.rect(hx + 9, hy + 22, 6, 1, 0x9a5a2e);
  g.px(hx + 9, hy + 20, 0xfff7cf);
  g.rect(hx + 19, hy + 20, 7, 11, PAL.k);
  g.rect(hx + 20, hy + 21, 5, 10, 0x7a4526);
  g.rect(hx + 21, hy + 21, 1, 10, 0xa0663a);
  g.px(hx + 24, hy + 26, 0xf5c542);
  /* 煙 */
  g.ball(hx + 27, hy - 7, 2.5, 2.2, [0xb58aa6, 0xe8c0b8]);
  g.ball(hx + 30, hy - 13, 3.2, 2.6, [0xb58aa6, 0xe8c0b8]);
  /* 大きな木 */
  g.rect(50, 58, 4, 18, 0x5a3426);
  g.rect(50, 58, 2, 18, 0x8f5a3a);
  g.px(49, 75, 0x5a3426);
  g.px(54, 75, 0x5a3426);
  const LEAF = [0x173a3c, 0x1f5a45, 0x2f7f4a, 0x5fae4e, 0xa9d65c];
  g.ball(45.5, 55, 6.5, 5.5, LEAF, 0.35);
  g.ball(58.5, 54.5, 6.5, 5.5, LEAF, 0.35);
  g.ball(52, 48.5, 9, 7.5, LEAF, 0.35);
  for (const [x, y] of [
    [47, 47],
    [55, 50],
    [44, 56],
    [59, 56],
    [51, 53],
  ]) {
    g.rect(x, y, 2, 2, 0xe8404a);
    g.px(x, y, 0xffb0a0);
  }
  /* 地面: 草のふちと石積み */
  g.rect(0, G, W, H - G, 0x6b3f3a);
  for (let j = 0; j < 3; j++)
    for (let i = -1; i < 14; i++) {
      const x = i * 10 + (j & 1) * 5,
        y = G + 5 + j * 5,
        t = rnd(i, j);
      g.rect(x, y, 9, 4, t > 0.6 ? 0x9a5f4c : t > 0.3 ? 0x8a5246 : 0x7a4840);
      g.rect(x, y, 9, 1, 0xb87a5c);
      g.rect(x, y, 1, 4, 0xb87a5c);
      g.rect(x + 1, y + 3, 8, 1, 0x5a3434);
    }
  g.rect(0, G + 4, W, 1, 0x3e2430);
  for (let x = 0; x < W; x++) {
    const d = [3, 4, 5, 4, 3, 2, 3, 4][x % 8] - (rnd(x, 9) > 0.7 ? 1 : 0);
    g.rect(x, G, 1, d, 0x3a8a48);
    g.px(x, G, 0xa9d65c);
    if (x % 3) g.px(x, G + 1, 0x6cbf52);
    g.px(x, G + d, 0x1f4a3c);
  }
  /* 水場と橋 */
  g.rect(94, G, 28, 20, 0x274a86);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 28; x++) {
      const w = Math.sin((x + y * 2.7) * 0.55) + Math.sin(x * 0.23 - y);
      g.px(94 + x, G + y, y < 1 ? 0xf8c890 : w > 1.25 ? 0x7fc4e8 : w > 0.6 ? 0x3f78bc : y > 12 ? 0x1f3568 : 0x2c5a9c);
    }
  for (let i = 0; i < 5; i++) g.rect(105 + (i & 1), G + 2 + i * 3, 7 - i, 1, 0xffd98a);
  g.rect(92, G - 2, 32, 3, PAL.k);
  for (let x = 93; x < 123; x += 5) {
    g.rect(x, G - 2, 4, 2, 0xb8743a);
    g.rect(x, G - 2, 4, 1, 0xe0a058);
  }
  for (const x of [93, 121]) g.rect(x, G - 8, 2, 7, 0x7a4526);
  for (let x = 95; x < 121; x++) g.px(x, G - 6 + Math.round(2 * Math.sin(((x - 94) / 27) * Math.PI)), 0xe0a058);
  /* 旗: 斜めの線と階段状の縁 */
  g.rect(88, 52, 1, 24, PAL.k);
  g.rect(87, 51, 3, 1, 0xf5c542);
  for (let j = 0; j < 9; j++) {
    const n = 11 - Math.abs(j - 4) * 2;
    g.rect(88 - n, 53 + j, n, 1, j < 3 ? 0xf26a4b : j > 6 ? 0x8a2438 : 0xc22f3a);
  }
  /* 宝箱・宝石・人物 */
  g.spr(74, 68, CHEST, PAL);
  for (const [x, y] of [
    [62, 33],
    [71, 29],
    [80, 33],
  ])
    g.spr(x, y, GEM, PAL);
  g.spr(58, 60, HERO, PAL);
  /* 草花 */
  for (const [x, c] of [
    [3, 0xffd0e0],
    [6, 0xfff3a8],
    [42, 0xffd0e0],
    [47, 0xfff3a8],
    [71, 0xffd0e0],
    [125, 0xfff3a8],
  ] as const) {
    g.rect(x, G - 3, 1, 3, 0x6cbf52);
    g.px(x - 1, G - 4, c);
    g.px(x + 1, G - 4, c);
    g.px(x, G - 5, c);
    g.px(x, G - 4, 0xc77a22);
  }
  return g.img();
}
