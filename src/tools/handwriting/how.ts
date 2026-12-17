/** 手書き文字認識のしくみの工程。図は初期データから作る（ビルド時） */
import type { HowStep } from '@lib/ui/how';
import { PRESET, PRESET_LABELS } from './data';
import { D, decode, Learner, N, normalize, type Vec } from './model';

const S = decode(PRESET, PRESET_LABELS),
  L = new Learner();
L.load('0123456789', S);
const max = (v: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i]));
  return m || 1;
};
/** 16×16 の絵を、濃さを不透明度にしたマスで描く。neg があれば負の値を別の色にする */
function cells(v: ArrayLike<number>, x0: number, y0: number, c: number, cls = 'c', neg = ''): string {
  const m = max(v);
  let o = `<rect class="g" x="${x0}" y="${y0}" width="${N * c}" height="${N * c}"/>`;
  for (let i = 0; i < D; i++) {
    const q = v[i] / m;
    if (Math.abs(q) < 0.08 || (q < 0 && !neg)) continue;
    o += `<rect class="${q < 0 ? neg : cls}" x="${x0 + (i % N) * c}" y="${y0 + Math.floor(i / N) * c}" width="${c}" height="${c}" fill-opacity="${Math.min(1, Math.abs(q) * 1.2).toFixed(2)}"/>`;
  }
  return o;
}
const arrow = (x0: number, x1: number, y: number): string =>
  `<path class="ar" d="M${x0} ${y}H${x1 - 6}"/><path class="ah" d="M${x1} ${y}l-7 -4v8Z"/>`;
const fig = (s: string): string => `<svg class="hw-mini" viewBox="0 0 220 90" aria-hidden="true">${s}</svg>`;
const pick = (l: string, k: number): Vec => S.filter((s) => s.l === l)[k].v;

/* 縮小の図: 左に描いた 7 の線を画素に塗り、ページと同じ normalize で 16×16 にする */
const SEVEN: readonly (readonly [number, number])[] = [
  [18, 22],
  [66, 22],
  [40, 76],
];
const SEVEN_W = 7;
function segDist(px: number, py: number, [ax, ay]: readonly number[], [bx, by]: readonly number[]): number {
  const dx = bx - ax,
    dy = by - ay,
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** 線の太さの範囲を塗った濃さの格子（一辺 sz、1 単位 1 画素、4×4 の副標本で縁をなめらかに） */
function stroke(pts: readonly (readonly [number, number])[], w: number, sz: number): Float32Array {
  const g = new Float32Array(sz * sz);
  for (let y = 0; y < sz; y++)
    for (let x = 0; x < sz; x++) {
      let n = 0;
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++) {
          const px = x + (i + 0.5) / 4,
            py = y + (j + 0.5) / 4;
          for (let k = 1; k < pts.length; k++)
            if (segDist(px, py, pts[k - 1], pts[k]) <= w / 2) {
              n++;
              break;
            }
        }
      g[y * sz + x] = n / 16;
    }
  return g;
}
const SEVEN_PX = normalize(stroke(SEVEN, SEVEN_W, 90), 90, 90) as Vec;

/* 近傍の図: 3 つのまとまりと、入力から近い 5 件への線 */
const NEAR_PTS: readonly (readonly [string, number, number])[] = [
  ['1', 22, 22],
  ['1', 34, 14],
  ['1', 30, 32],
  ['1', 44, 24],
  ['7', 92, 46],
  ['7', 104, 36],
  ['7', 112, 54],
  ['7', 100, 62],
  ['1', 84, 30],
  ['0', 170, 20],
  ['0', 184, 30],
  ['0', 176, 44],
  ['0', 192, 52],
];
const IN = [110, 48] as const;
const near5 = [...NEAR_PTS]
  .sort((a, b) => Math.hypot(a[1] - IN[0], a[2] - IN[1]) - Math.hypot(b[1] - IN[0], b[2] - IN[1]))
  .slice(0, 5);
const nearFig =
  near5.map(([, x, y]) => `<path class="kl" d="M${IN[0]} ${IN[1]}L${x} ${y - 4}"/>`).join('') +
  NEAR_PTS.map(
    ([l, x, y]) =>
      `<text x="${x}" y="${y}" text-anchor="middle"${near5.some((p) => p[1] === x && p[2] === y) ? ' class="on"' : ''}>${l}</text>`,
  ).join('') +
  `<circle class="k" cx="${IN[0]}" cy="${IN[1]}" r="5"/>`;

export const HOW: readonly HowStep[] = [
  {
    h: '16×16 に縮小',
    fig: fig(
      `<path d="M${SEVEN.map(([x, y]) => `${x} ${y}`).join('L')}" fill="none" stroke="var(--ink)" stroke-width="${SEVEN_W}" stroke-linecap="round" stroke-linejoin="round"/>` +
        arrow(84, 120, 45) +
        cells(SEVEN_PX, 130, 5, 5),
    ),
    p: '描いた絵を外枠が 12 マスになるよう縮めて 16×16 マスの中央に置きます。',
  },
  {
    h: '平均',
    fig: fig(
      [0, 1, 2].map((k) => cells(pick('3', k * 7), 4 + k * 40, 26, 2.25)).join('') +
        arrow(126, 150, 45) +
        cells(L.mean('3') as Vec, 158, 15, 3.75),
    ),
    p: '文字ごとの平均の絵と入力の重なりを比べて最も重なる文字を答えにします。',
    sub: 'テンプレートマッチング',
  },
  {
    h: '重み',
    fig: fig(
      `${cells(L.W.get('0') as Vec, 40, 5, 5, 'a', 'b')}<text x="138" y="36">加点</text><rect class="a" x="124" y="27" width="10" height="10"/><text x="138" y="62">減点</text><rect class="b" x="124" y="53" width="10" height="10"/>`,
    ),
    p: '加点と減点の合計を得点とし、間違えたときだけ重みを直します。',
    sub: 'パーセプトロン',
  },
  {
    h: '近傍',
    fig: fig(nearFig),
    p: '学習データのうち入力に近い 5 件の多数決で答えの文字を決めます。',
    sub: 'k 近傍法',
  },
];
