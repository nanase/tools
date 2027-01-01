/**
 * 「しくみ」の 8 つの図（172 × 104）。文は steps.ts にある。
 * 色は上の図と同じで、黄が光の振動、青からオレンジが分子の向きの変わり方、灰色の板が偏光板。配色の設定に関わらず暗い。
 * 止まっているときは完成した絵で、図を押すと初めから順に進む
 */
import { linearToSrgb } from '@lib/gfx/color';
import { mix, smooth } from '@lib/num/mix';
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { FCSS, FILTER, PAPER } from './bench';
import { FONT, lean, SEGS } from './digits';
import { LIGHT } from './glyph';

type G = CanvasRenderingContext2D;
type XY = readonly [number, number];
const [W, H] = [172, 104];
const BG = '#0b0e12';
const INK = '#d5dde2';
const DIM = '#5b6771';
const VOLT = '#ff9d4a';
const TAU = 2 * Math.PI;

function line(g: G, ps: readonly XY[], c: string, w = 1.4, dash: readonly number[] = []): void {
  g.beginPath();
  for (const p of ps) g.lineTo(...p);
  g.strokeStyle = c;
  g.lineWidth = w;
  g.lineCap = g.lineJoin = 'round';
  g.setLineDash([...dash]);
  g.stroke();
  g.setLineDash([]);
}
function area(g: G, ps: readonly XY[], c: string): void {
  g.beginPath();
  for (const p of ps) g.lineTo(...p);
  g.closePath();
  g.fillStyle = c;
  g.fill();
}
function text(g: G, s: string, x: number, y: number, c = INK): void {
  g.font = '500 10.5px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = c;
  g.fillText(s, x, y);
}
const css = (c: readonly number[]): string =>
  `rgb(${c.map((v) => Math.round(255 * linearToSrgb(Math.min(1, Math.max(0, v))))).join(' ')})`;
/** 分子の色。go は電圧で向きが変わった割合 */
const tint = (go: number): string =>
  `rgb(${[mix(100, 255, go), mix(178, 157, go), mix(214, 74, go)].map(Math.round).join(' ')})`;
/** 分子。(dx, dy) は中心から端まで */
function rod(g: G, [x, y]: XY, [dx, dy]: XY, go = 0, w = 4.6): void {
  const ps: XY[] = [
    [x - dx, y - dy],
    [x + dx + 0.01, y + dy],
  ];
  line(g, ps, BG, w + 1.8);
  line(g, ps, tint(go), w);
}
/** 振動の矢印。(dx, dy) は中心から先まで */
function swing(g: G, [x, y]: XY, [dx, dy]: XY, alpha = 1): void {
  if (alpha <= 0) return;
  g.globalAlpha = alpha;
  const t = Math.atan2(dy, dx);
  const ps: XY[][] = [
    [
      [x - dx, y - dy],
      [x + dx, y + dy],
    ],
  ];
  for (const s of [1, -1])
    for (const k of [2.55, -2.55])
      ps.push([
        [x + s * dx, y + s * dy],
        [x + s * (dx + 4 * Math.cos(t + k)), y + s * (dy + 4 * Math.sin(t + k))],
      ]);
  for (const p of ps) line(g, p, BG, 3.6);
  for (const p of ps) line(g, p, LIGHT, 1.6);
  g.globalAlpha = 1;
}

/* ---------- 光が左から右へ進む図（02〜04） ---------- */
const MID = 46;
/** 光の進む向きに直角な面の上の向き（a = 0 が奥行き、90° が縦）を、斜めから見た図の向きにする */
const aim = (a: number, r: number): XY => [r * Math.cos(a) * 0.5, -r * Math.sin(a) - r * Math.cos(a) * 0.3];
const UP = TAU / 4;
/** 透過軸が a の向きの偏光板 */
function plate(g: G, x: number, a: number): void {
  const at = (u: number, v: number): XY => [x + u * 0.5, MID - v - u * 0.3];
  const R = 23;
  const edge: XY[] = [at(-R, -R), at(R, -R), at(R, R), at(-R, R)];
  area(g, edge, 'rgb(120 140 156/.4)');
  for (let i = -3; i <= 3; i++) {
    const s = i * 6.4;
    line(g, a ? [at(s, -R), at(s, R)] : [at(-R, s), at(R, s)], 'rgb(206 226 240/.55)', 0.8);
  }
  line(g, [...edge, edge[0]], '#aebfca', 1.2);
}
/** 前の偏光板から出た光が届く、右端の四角 */
function patch(g: G, v: number): void {
  g.beginPath();
  g.roundRect(153, MID - 16, 13, 32, 3);
  g.fillStyle = css([0.9 * v + 0.012, 0.88 * v + 0.014, 0.8 * v + 0.018]);
  g.fill();
  g.strokeStyle = DIM;
  g.lineWidth = 1.2;
  g.stroke();
}
/** 光の道すじ。x まで届いた所を明るくする */
function path(g: G, x: number, end = 152): void {
  line(
    g,
    [
      [4, MID],
      [end, MID],
    ],
    'rgb(255 212 94/.2)',
    1.2,
  );
  line(
    g,
    [
      [4, MID],
      [Math.min(x, end), MID],
    ],
    'rgb(255 212 94/.75)',
    1.6,
  );
}
/** いろいろな向きの振動 */
function mixed(g: G, x: number): void {
  for (const a of [0.1, 0.9, 1.7, 2.5]) swing(g, [x, MID], aim(a, 13));
}
const [REAR, FRONT] = [38, 134];
/** ねじれた並び（u = 0）から、起き上がった並び（u = 1）まで。03 と 04 で同じ配置にする */
function twisted(g: G, u: number, k: number): void {
  const x = mix(4, 153, smooth(0, 1, k));
  path(g, x, u > 0.5 ? FRONT : 152);
  plate(g, REAR, UP);
  for (let i = 0; i < 7; i++) {
    const s = i / 6;
    /* 膜に触れる両端の分子は、電圧をかけても起き上がらない */
    const up = u * Math.min(1, Math.sin(s * Math.PI) * 1.5);
    const [dx, dy] = aim(UP * (1 - s), 14);
    rod(g, [55 + i * 9.4, MID], [mix(dx, 5, up), mix(dy, 0, up)], up);
  }
  plate(g, FRONT, 0);
  mixed(g, 16);
  const seen = (at: number): number => (x >= at ? 1 : 0);
  swing(g, [47, MID], aim(UP, 17), seen(47));
  /* 液晶を出た所の振動。分子がねじれていれば、前の偏光板の透過軸にそろう */
  swing(g, [121, MID], aim(u > 0.5 ? UP : 0, 17), seen(121));
  if (x > 55 && x < 115) swing(g, [x, MID], aim(u > 0.5 ? UP : UP * (1 - (x - 55) / 60), 17));
  swing(g, [146, MID], aim(0, 13), u > 0.5 ? 0 : seen(146));
  patch(g, u > 0.5 ? 0 : seen(152));
}

/* ---------- 01 溝のある膜と分子 ---------- */
function groove(g: G, k: number): void {
  const at = (u: number, v: number, z = 0): XY => [86 + (u - v) * 0.82, 66 + (u + v) * 0.3 - z];
  area(g, [at(-46, -46), at(46, -46), at(46, 46), at(-46, 46)], '#26313a');
  for (let v = -42; v <= 42; v += 7) line(g, [at(-45, v), at(45, v)], '#4c5f6d', 1.6);
  const go = smooth(0.15, 0.75, k);
  /* 初めの向きと位置のばらつき。奥から順に描く */
  for (let i = 0; i < 16; i++) {
    const [c, r] = [i % 4, Math.floor(i / 4)];
    const off = 1.35 * Math.sin(i * 7.3 + 1) * (1 - go) + 0.1 * Math.sin(k * TAU * 2 + i * 2.1);
    const [u, v] = [(c - 1.5) * 26 + (r % 2 ? 5 : -5), (r - 1.5) * 22];
    const [a, b] = [at(u, v, 8), at(u + 8 * Math.cos(off), v + 8 * Math.sin(off), 8)];
    rod(g, a, [b[0] - a[0], b[1] - a[1]], 0, 5);
  }
}
/* ---------- 02 直角に置いた 2 枚 ---------- */
function crossed(g: G, k: number): void {
  const x = mix(4, 112, smooth(0, 0.85, k));
  path(g, x, 112);
  plate(g, 56, UP);
  plate(g, 112, 0);
  mixed(g, 24);
  swing(g, [84, MID], aim(UP, 17), x > 84 ? 1 : 0);
  patch(g, 0);
  text(g, '後ろ', 56, 92);
  text(g, '前', 112, 92);
}
/* ---------- 03・04 ねじれと電圧 ---------- */
function twist(g: G, k: number): void {
  twisted(g, 0, k);
  text(g, '電圧なし', 86, 92);
}
function stand(g: G, k: number): void {
  const on = k > 0.14;
  const u = smooth(0.16, 0.42, k);
  twisted(g, u, k < 0.42 ? 0 : (k - 0.42) / 0.5);
  if (u < 0.5) patch(g, 1);
  /* 液晶をはさむ電池とスイッチ */
  const c = on ? VOLT : DIM;
  line(
    g,
    [
      [50, 66],
      [50, 92],
      [66, 92],
    ],
    c,
  );
  line(
    g,
    [
      [66, 92],
      [77, on ? 92 : 84],
    ],
    c,
    2,
  );
  line(
    g,
    [
      [79, 92],
      [94, 92],
    ],
    c,
  );
  line(
    g,
    [
      [94, 85],
      [94, 99],
    ],
    c,
    1.6,
  );
  line(
    g,
    [
      [99, 88.5],
      [99, 95.5],
    ],
    c,
    3,
  );
  line(
    g,
    [
      [99, 92],
      [121, 92],
      [121, 66],
    ],
    c,
  );
}
/* ---------- 05 反射板のある 2 色の画面 ---------- */
function mirror(g: G, k: number): void {
  const v = smooth(0.08, 0.3, k);
  g.fillStyle = css(PAPER);
  g.fillRect(12, 12, 52, 80);
  for (const [i, s] of SEGS.entries()) {
    const dark = FONT[4].includes('abcdefg'[i]) ? v : 0;
    area(
      g,
      s.map(lean).map(([x, y]) => [20 + x * 3.5, 21 + y * 3.4]),
      css(PAPER.map((p) => mix(p * 0.93, 0.02, dark))),
    );
  }
  /* 断面。左が見る人の側 */
  const board = (x: number, w: number, c: string): void => {
    g.fillStyle = c;
    g.fillRect(x, 12, w, 80);
  };
  board(101, 4, '#8497a4');
  board(108, 24, '#16222b');
  board(135, 4, '#8497a4');
  board(150, 6, '#d8ddd0');
  g.fillStyle = VOLT;
  g.globalAlpha = 0.25 + 0.75 * v;
  g.fillRect(107, 56, 2.5, 32);
  g.globalAlpha = 1;
  for (const y of [21, 34, 47, 62, 72, 82])
    for (let i = 0; i < 3; i++) {
      const up = y > 55 ? v : 0;
      const a = UP * (1 - i / 2);
      rod(g, [114 + i * 6, y], [mix(0.01, 2.6, up), mix(-4 * Math.sin(a), 0, up)], up, 2.6);
    }
  const t = smooth(0.35, 0.95, k);
  const beam = (y: number, back: boolean): void => {
    const far = back ? 150 : 135;
    const go = mix(78, far, Math.min(1, t * 2));
    line(
      g,
      [
        [78, y],
        [go, y],
      ],
      LIGHT,
      1.8,
    );
    if (back && t > 0.5) {
      const x = mix(150, 78, t * 2 - 1);
      line(
        g,
        [
          [150, y],
          [150, y + 6],
          [x, y + 6],
        ],
        LIGHT,
        1.8,
      );
      line(
        g,
        [
          [x + 4, y + 3],
          [x, y + 6],
          [x + 4, y + 9],
        ],
        LIGHT,
        1.8,
      );
    }
    if (!back && t > 0.5)
      for (const s of [-3.5, 3.5])
        line(
          g,
          [
            [131.5, y - s],
            [138.5, y + s],
          ],
          LIGHT,
          1.8,
        );
  };
  if (t > 0) {
    beam(27, true);
    beam(77, false);
  }
}
/* ---------- 06 IPS 方式 ---------- */
function ips(g: G, k: number): void {
  const v = smooth(0.1, 0.45, k) - 0.75 * (smooth(0.5, 0.62, k) - smooth(0.7, 0.88, k));
  const a = ((8 + 45 * v) * TAU) / 360;
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? VOLT : '#9db8c6';
    g.globalAlpha = i % 2 ? 0.25 + 0.75 * v : 0.7;
    g.fillRect(10, 13 + i * 24, 92, 4);
  }
  g.globalAlpha = 1;
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++) rod(g, [22 + c * 23, 27 + r * 24], [8.5 * Math.cos(a), -8.5 * Math.sin(a)], v, 4.6);
  text(g, '電圧', 115, 94);
  g.fillStyle = '#26313a';
  g.fillRect(111, 13, 10, 68);
  g.fillStyle = VOLT;
  g.fillRect(111, 81 - 68 * v, 10, 68 * v);
  const t = Math.sin(2 * (a - (8 * TAU) / 360)) ** 2;
  g.beginPath();
  g.roundRect(135, 27, 30, 40, 3);
  g.fillStyle = css([0.012 + 0.9 * t, 0.014 + 0.9 * t, 0.018 + 0.9 * t]);
  g.fill();
  g.strokeStyle = DIM;
  g.lineWidth = 1.2;
  g.stroke();
  text(g, '明るさ', 150, 94);
}
/* ---------- 07 3 色の足し算 ---------- */
const COLORS: readonly (readonly [number, number, number])[] = [
  [0.1, 0.35, 1],
  [0.95, 0.9, 0.08],
  [0.8, 0.1, 0.75],
  [1, 0.38, 0.04],
];
function rgbs(g: G, k: number): void {
  const p = k * 3;
  const i = Math.min(2, Math.floor(p));
  const u = smooth(0.35, 0.95, p - i);
  const c = [0, 1, 2].map((j) => mix(COLORS[i][j], COLORS[i + 1][j], u));
  for (let j = 0; j < 3; j++) {
    const y = 22 + j * 30;
    /* 白い光は一定。液晶を通った後の明るさを、線の濃さで表す */
    line(
      g,
      [
        [6, y],
        [34, y],
      ],
      '#ffffff',
      9,
    );
    line(
      g,
      [
        [60, y],
        [74, y],
      ],
      css([c[j], c[j], c[j]]),
      9,
    );
    line(
      g,
      [
        [90, y],
        [112, y],
      ],
      css(FILTER[j].map((f) => f * c[j])),
      9,
    );
    g.fillStyle = '#16222b';
    g.fillRect(39, y - 12, 16, 24);
    const a = 0.12 + c[j] * 0.75;
    rod(g, [47, y], [6 * Math.cos(a), -6 * Math.sin(a)], c[j], 3.6);
    g.fillStyle = FCSS[j];
    g.fillRect(79, y - 12, 6, 24);
  }
  g.beginPath();
  g.roundRect(122, 22, 42, 60, 4);
  g.fillStyle = css([0, 1, 2].map((q) => c.reduce((s, v, j) => s + v * FILTER[j][q], 0)));
  g.fill();
}
/* ---------- 08 行ごとの書き込み ---------- */
const PATTERN = ['001100', '011110', '111111', '010010'];
function matrix(g: G, k: number): void {
  const [x0, y0, w, h] = [30, 22, 22, 19];
  /* 行の番号。最後の行まで書いたら、どの行も選ばない */
  const p = k * 4.6;
  const row = Math.floor(p);
  const cx = (c: number): number => x0 + c * w;
  for (let r = 0; r < 4; r++) {
    const on = r === row;
    const y = y0 + r * h - 3;
    line(
      g,
      [
        [10, y],
        [cx(6) - 4, y],
      ],
      on ? VOLT : DIM,
      on ? 2.4 : 1.2,
    );
    if (on)
      area(
        g,
        [
          [4, y - 4],
          [11, y],
          [4, y + 4],
        ],
        VOLT,
      );
  }
  for (let c = 0; c < 6; c++) {
    const lit = row < 4 && PATTERN[row][c] === '1';
    line(
      g,
      [
        [cx(c) - 3, 8],
        [cx(c) - 3, y0 + 4 * h - 4],
      ],
      lit ? '#fff' : DIM,
      lit ? 1.8 : 1.1,
    );
  }
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 6; c++) {
      const v = PATTERN[r][c] === '1' ? smooth(r + 0.15, r + 0.5, p) : 0;
      g.fillStyle = css([0.02 + 0.85 * v, 0.024 + 0.85 * v, 0.03 + 0.8 * v]);
      g.fillRect(cx(c), y0 + r * h, w - 6, h - 6);
      /* 行の線と列の線の交わる所のトランジスタ */
      g.fillStyle = r === row ? VOLT : '#8fa3b0';
      g.fillRect(cx(c) - 5, y0 + r * h - 5, 4.5, 4.5);
    }
}

const FIGS: readonly HowFig[] = [
  { draw: groove, dur: 5 },
  { draw: crossed, dur: 4 },
  { draw: twist, dur: 5 },
  { draw: stand, dur: 6 },
  { draw: mirror, dur: 6 },
  { draw: ips, dur: 6 },
  { draw: rgbs, dur: 7 },
  { draw: matrix, dur: 5 },
];
export function mountHow(host: HTMLElement): void {
  const figs = FIGS.map(({ draw, dur }) => ({
    dur,
    draw: (g: G, k: number): void => {
      g.fillStyle = BG;
      g.fillRect(0, 0, W, H);
      draw(g, k);
    },
  }));
  mountHowAnim(host, figs, { w: W, h: H, zoom: 2 });
}
