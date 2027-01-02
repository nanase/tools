/**
 * 「しくみ」の 4 つの図（172 × 104）。文は steps.ts にある。
 * 光の色と強さは上の図と同じ計算で求める。配色の設定に関わらず暗い。
 * 止まっているときは完成した絵で、図を押すと初めから順に進む
 */
import { line } from '@lib/gfx/figure-marks';
import { mix, smooth } from '@lib/num/mix';
import type { Pt } from '@lib/ui/figure-notes';
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { css, emission, hot, type RGB, VISIBLE } from './light';
import { pure } from './spectrum';

type G = CanvasRenderingContext2D;
const [W, H] = [172, 104];
const BG = '#0b0e12';
const INK = '#d5dde2';
const METAL = '#8d9aa5';
/** 家庭用電球の標準の温度 [K] */
const USUAL = 2772;

function text(g: G, s: string, x: number, y: number, c = INK, align: CanvasTextAlign = 'center'): void {
  g.font = '500 10.5px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif';
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = c;
  g.fillText(s, x, y);
}
function dot(g: G, x: number, y: number, r: number, c: string): void {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}
/** ぼやけた光 */
function glow(g: G, x: number, y: number, rx: number, ry: number, c: RGB, a: number): void {
  if (a <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const q = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  const [r, v, b] = c.map((k) => Math.round(255 * Math.min(1, k) ** 0.45));
  for (const [at, k] of [
    [0, 1],
    [0.35, 0.42],
    [0.7, 0.1],
    [1, 0],
  ] as const)
    q.addColorStop(at, `rgb(${r} ${v} ${b} / ${k * a})`);
  g.fillStyle = q;
  g.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  g.restore();
}
/** 折れ線を、角を丸めてなぞる */
function stroke(g: G, p: readonly Pt[], c: string, width: number): void {
  g.lineCap = g.lineJoin = 'round';
  line(g, p, c, width);
}
/** x0 から x1 まで、半径 r で n 回巻いた線を横から見た形 */
function coil(x0: number, x1: number, y: number, r: number, n: number): Pt[] {
  return Array.from({ length: n * 16 + 1 }, (_, i) => {
    const a = (i / 16) * 2 * Math.PI;
    return [mix(x0, x1, i / (n * 16)) + 0.35 * r * Math.sin(a), y - r * Math.cos(a)];
  });
}

/* ---------- 01 電流で熱くなる ---------- */
function heat(g: G, k: number): void {
  const T = mix(293, USUAL, smooth(0.08, 0.8, k));
  const c = hot(T);
  const y = 40;
  const path: Pt[] = [[34, 90], [34, y + 8], ...coil(40, 132, y, 8, 11), [138, y + 8], [138, 90]];
  glow(g, 86, y, 84, 46, c, 0.6 * Math.max(...c));
  for (const x of [34, 138]) {
    stroke(
      g,
      [
        [x, 90],
        [x, y - 4],
      ],
      METAL,
      5,
    );
    dot(g, x, y - 4, 3.6, METAL);
  }
  stroke(
    g,
    [[34, y - 4], ...coil(40, 132, y, 8, 11), [138, y - 4]],
    css(c.map((v, i) => 0.9 * v + [0.13, 0.14, 0.16][i])),
    2.6,
  );
  /* 左から入って右へ抜ける電流 */
  const walk = [path[0], path[1]];
  for (const [x, way] of [
    [walk[0][0], -1],
    [138, 1],
  ] as const)
    for (let i = 0; i < 3; i++) {
      const u = (i / 3 + k * 3) % 1;
      const at = way < 0 ? mix(88, 44, u) : mix(44, 88, u);
      g.globalAlpha = Math.min(1, 5 * u, 5 * (1 - u));
      g.beginPath();
      g.moveTo(x - 3, at - way * 2);
      g.lineTo(x, at + way * 2);
      g.lineTo(x + 3, at - way * 2);
      g.strokeStyle = '#0b0e12';
      g.lineWidth = 1.8;
      g.stroke();
      g.globalAlpha = 1;
    }
  text(g, '電流', 16, 68);
  text(g, `${Math.round((T - 273) / 100) * 100 || 20} ℃`, 86, 76);
}

/* ---------- 02 温度と光の色 ---------- */
/** 図に入れる波長の範囲 [nm] */
const RANGE = [300, 2600] as const;
const [LEFT, RIGHT, FLOOR, TALL] = [10, 162, 82, 62];
const xOf = (nm: number): number => mix(LEFT, RIGHT, (nm - RANGE[0]) / (RANGE[1] - RANGE[0]));
const PEAK = Math.max(...Array.from({ length: 60 }, (_, i) => emission(400 + i * 30, USUAL)));
const curve = (T: number): Pt[] =>
  Array.from({ length: 116 }, (_, i) => {
    const nm = RANGE[0] + i * 20;
    return [xOf(nm), FLOOR - (TALL * emission(nm, T)) / PEAK];
  });
function spectrum(g: G, k: number): void {
  const T = mix(1900, USUAL, smooth(0.1, 0.85, k));
  const p = curve(T);
  const area = (): void => {
    g.beginPath();
    g.moveTo(LEFT, FLOOR);
    for (const q of p) g.lineTo(...q);
    g.lineTo(RIGHT, FLOOR);
    g.closePath();
  };
  area();
  g.fillStyle = '#4a525a';
  g.fill();
  g.save();
  area();
  g.clip();
  const [a, b] = VISIBLE;
  for (let nm = a; nm < b; nm += 4) {
    const c = pure(nm + 2);
    const top = Math.max(...c, 0.25);
    g.fillStyle = css(c.map((v) => v / top));
    g.fillRect(xOf(nm), 0, xOf(nm + 4) - xOf(nm) + 0.4, FLOOR);
  }
  g.restore();
  line(g, p, '#e6e8e4', 1.5);
  line(
    g,
    [
      [LEFT - 2, FLOOR],
      [RIGHT + 2, FLOOR],
    ],
    METAL,
    1.2,
  );
  /* その温度での光の色 */
  const c = hot(T);
  glow(g, 142, 24, 26, 26, c, 0.5);
  dot(g, 142, 24, 9, css(c));
  text(g, `${Math.round((T - 273) / 100) * 100} ℃`, 142, 46);
  text(g, '可視光', (xOf(a) + xOf(b)) / 2 + 3, 94);
  text(g, '赤外線', xOf(1500), 94);
}

/* ---------- 03 封入ガスと蒸発 ---------- */
const [GLASS, SKIN] = [13, 76];
const GOLD = css(hot(USUAL));
/** 飛び出す原子の道すじ。初めに飛び出す時刻と、通る点 */
type Flight = readonly [number, readonly Pt[]];
const FREE: readonly Flight[] = [
  [
    0,
    [
      [20, 70],
      [13, GLASS + 5],
    ],
  ],
  [
    0.16,
    [
      [46, 70],
      [58, GLASS + 5],
    ],
  ],
  [
    0.34,
    [
      [32, 70],
      [35, GLASS + 5],
    ],
  ],
  [
    0.5,
    [
      [64, 70],
      [72, GLASS + 5],
    ],
  ],
];
const GAS: readonly Pt[] = [
  [104, 31],
  [121, 47],
  [139, 30],
  [157, 48],
  [110, 62],
  [147, 64],
  [125, 24],
  [161, 27],
];
const HELD: readonly Flight[] = [
  [
    0,
    [
      [107, 70],
      [117, 53],
      [122, 70],
    ],
  ],
  [
    0.2,
    [
      [134, 70],
      [136, 38],
      [131, 70],
    ],
  ],
  [
    0.4,
    [
      [146, 70],
      [153, 54],
      [162, 70],
    ],
  ],
  [
    0.5,
    [
      [100, 70],
      [95, GLASS + 5],
    ],
  ],
];
function along(p: readonly Pt[], u: number): Pt {
  const n = p.length - 1;
  const i = Math.min(n - 1, Math.floor(u * n));
  const f = u * n - i;
  return [mix(p[i][0], p[i + 1][0], f), mix(p[i][1], p[i + 1][1], f)];
}
function evaporate(g: G, k: number): void {
  for (const [x, flights, gas] of [
    [6, FREE, []],
    [90, HELD, GAS],
  ] as const) {
    g.fillStyle = '#9fb4c0';
    g.fillRect(x, GLASS - 5, 76, 5);
    const lit = g.createLinearGradient(0, GLASS, 0, SKIN);
    lit.addColorStop(0, 'rgb(255 190 110/.03)');
    lit.addColorStop(1, 'rgb(255 190 110/.3)');
    g.fillStyle = lit;
    g.fillRect(x, GLASS, 76, SKIN - GLASS);
    for (const q of gas) dot(g, q[0], q[1], 3.4, '#6fa9d8');
    for (let i = 0; i < 11; i++) dot(g, x + 4 + i * 6.8, SKIN + 3, 3.9, GOLD);
    for (const [at, path] of flights) {
      const u = smooth(0, 1, (k - at) / 0.5);
      if (k <= at) continue;
      const [end, back] = [path[path.length - 1], path.length > 2];
      for (let j = 1; j < path.length; j++) {
        const from = (j - 1) / (path.length - 1);
        if (u <= from) break;
        line(g, [path[j - 1], along(path, Math.min(u, j / (path.length - 1)))], 'rgb(255 226 160/.55)', 1.2, [2, 2.5]);
      }
      /* ガラスに付いた原子は冷えて黒く見える */
      const stuck = !back && u >= 1;
      dot(g, ...(u >= 1 ? end : along(path, u)), 3.9, stuck ? '#3b3f46' : GOLD);
      if (stuck) {
        g.strokeStyle = '#8b949c';
        g.lineWidth = 0.9;
        g.stroke();
      }
    }
  }
  text(g, '真空', 44, 95);
  text(g, 'アルゴン入り', 128, 95);
}

/* ---------- 04 巻く理由 ---------- */
/** 熱い気体の層の厚さ。線の形によらず同じとみなす */
const LAYER = 8;
function wind(g: G, k: number): void {
  const draw = (p: readonly Pt[]): void => {
    for (const [d, a] of [
      [LAYER, 0.2],
      [LAYER * 0.66, 0.26],
      [LAYER * 0.33, 0.34],
    ] as const) {
      /* 重なった所が濃くならないよう、1 本の線としてまとめて塗る */
      stroke(g, p, `rgb(214 104 48/${a})`, 2 * d + 2);
    }
    stroke(g, p, GOLD, 2);
  };
  draw([
    [16, 21],
    [156, 21],
  ]);
  const u = smooth(0.1, 0.85, k);
  /* 線の長さを変えずに、まっすぐな線から巻いていく */
  const r = 7.5 * u;
  const n = 7;
  const half = Math.sqrt(70 ** 2 - Math.min(69, r * 2 * n * 0.62) ** 2);
  const p = Array.from({ length: n * 20 + 1 }, (_, i): Pt => {
    const a = (i / 20) * 2 * Math.PI;
    return [86 + mix(-half, half, i / (n * 20)) + 0.4 * r * Math.sin(a), 62 - r * Math.cos(a) + r * 0.2];
  });
  draw(p);
  text(g, 'まっすぐな線', 86, 39);
  text(g, 'コイル', 86, 95);
}

const FIGS: readonly HowFig[] = [
  { draw: heat, dur: 4 },
  { draw: spectrum, dur: 4 },
  { draw: evaporate, dur: 5 },
  { draw: wind, dur: 4 },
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
