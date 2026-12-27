/** 手書き文字認識のしくみの工程。図は初期データから作る（ビルド時） */
import type { HowStep } from '@lib/ui/how';
import { PRESET, PRESET_LABELS } from './data';
import { BOX, D, decode, Learner, N, normalize, type Vec } from './model';

const S = decode(PRESET, PRESET_LABELS),
  L = new Learner();
L.load('0123456789', S);
const max = (v: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i]));
  return m || 1;
};
/** 16×16 の絵を、濃さを不透明度にしたマスで描く。neg があれば負の値を別の色にする。
 * wrap があれば、マスを wrap(i) が返す開きタグごとの g にまとめる（押すと動く部品。外枠は包まない） */
function cells(
  v: ArrayLike<number>,
  x0: number,
  y0: number,
  c: number,
  cls = 'c',
  neg = '',
  wrap?: (i: number) => string,
): string {
  const m = max(v),
    gs = new Map<string, string>();
  let o = '';
  for (let i = 0; i < D; i++) {
    const q = v[i] / m;
    if (Math.abs(q) < 0.08 || (q < 0 && !neg)) continue;
    const r = `<rect class="${q < 0 ? neg : cls}" x="${x0 + (i % N) * c}" y="${y0 + Math.floor(i / N) * c}" width="${c}" height="${c}" fill-opacity="${Math.min(1, Math.abs(q) * 1.2).toFixed(2)}"/>`;
    if (!wrap) o += r;
    else {
      const t = wrap(i);
      gs.set(t, (gs.get(t) ?? '') + r);
    }
  }
  for (const [t, r] of gs) o += `${t}${r}</g>`;
  return `<rect class="g" x="${x0}" y="${y0}" width="${N * c}" height="${N * c}"/>${o}`;
}
/** 再生の t% で進み具合 v を通る緩急（styles/how.css の --how-e）。0 から始まり、最後の点のあとは 1 */
const ease = (...k: readonly (readonly [number, number])[]): string =>
  `linear(0,${k.map(([v, t]) => `${v} ${t}%`).join(',')},1)`;
/** 押すと動く部品を包む g */
const kg = (k: string, e?: string): string => `<g${k ? ` class="${k}"` : ''}${e ? ` style="--how-e:${e}"` : ''}>`;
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
/** 線の太さの範囲を塗った濃さの格子（一辺 sz、1 単位 1 画素、4×4 のサブサンプルで縁をなめらかに） */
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
const SEVEN_G = stroke(SEVEN, SEVEN_W, 90),
  SEVEN_PX = normalize(SEVEN_G, 90, 90) as Vec;
/** 7 の線を引く動きの、ペンが進むのを終える時（%）。マスはその 15% 遅れでペンを追って塗る */
const PEN = 50,
  LAG = 15,
  BINS = 8;
/** 墨の外接矩形 [x0, y0, x1, y1]（normalize と同じしきい値 0.1） */
const SEVEN_BOX = SEVEN_G.reduce(
  (b, q, k) => {
    if (q <= 0.1) return b;
    const x = k % 90,
      y = Math.floor(k / 90);
    return [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
  },
  [90, 90, -1, -1],
);
/** 16×16 のマスの中心が、描いた線の始めから何割の所にあたるか（normalize の置き方を逆にたどる） */
function along(i: number): number {
  const [x0, y0, x1, y1] = SEVEN_BOX,
    s = BOX / Math.max(x1 - x0 + 1, y1 - y0 + 1),
    px = ((i % N) - N / 2 + 0.5) / s + (x0 + x1 + 1) / 2,
    py = (Math.floor(i / N) - N / 2 + 0.5) / s + (y0 + y1 + 1) / 2;
  let best = Infinity,
    at = 0,
    run = 0;
  for (let k = 1; k < SEVEN.length; k++) {
    const [ax, ay] = SEVEN[k - 1],
      [bx, by] = SEVEN[k],
      len = Math.hypot(bx - ax, by - ay),
      t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / (len * len))),
      d = Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
    if (d < best) {
      best = d;
      at = run + t * len;
    }
    run += len;
  }
  return at / run;
}
/** 線の始めに近いマスから順に、ペンを追って塗る g */
const sevenWrap = (i: number): string => {
  const b = Math.min(BINS - 1, Math.floor(along(i) * BINS));
  return kg('hw-k-in', ease([0, LAG + (PEN * b) / BINS], [1, LAG + (PEN * (b + 1)) / BINS]));
};

/* 近傍の図: 3 つのまとまりと、入力から近い 5 件への線。線は文字の手前で止め、入力の点も文字に重ねない */
const NEAR_PTS: readonly (readonly [string, number, number])[] = [
  ['1', 22, 22],
  ['1', 34, 14],
  ['1', 30, 32],
  ['1', 44, 24],
  ['7', 92, 38],
  ['7', 128, 40],
  ['7', 124, 72],
  ['7', 94, 74],
  ['1', 72, 48],
  ['0', 170, 20],
  ['0', 184, 30],
  ['0', 176, 44],
  ['0', 192, 52],
];
const IN = [108, 50] as const;
/** 文字の中心は字の並びの基準線より 4.5 上。線はそこから 7 手前で止める */
const NEAR_CY = 4.5,
  NEAR_GAP = 7;
const nearLen = ([, x, y]: readonly [string, number, number]): number => Math.hypot(x - IN[0], y - NEAR_CY - IN[1]);
/** 近い 5 件の多数決 */
const vote = (ps: readonly (readonly [string, number, number])[]): string => {
  const n = new Map<string, number>();
  for (const [l] of ps) n.set(l, (n.get(l) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0][0];
};
const near5 = [...NEAR_PTS].sort((a, b) => nearLen(a) - nearLen(b)).slice(0, 5);
/** 線を伸ばす動き: 入力の点が出てから（NEAR_T0%）どの線も同じ速さで伸び、いちばん遠い線が 65% で文字の手前に着く。
 * 線の破線の長さ NEAR_DASH は style.css の .hw-k-kl と同じ。文字はその線が着いたときに選ばれた色になる */
const NEAR_T0 = 12,
  NEAR_DASH = 40,
  nearLine = (p: readonly [string, number, number]): number => nearLen(p) - NEAR_GAP,
  NEAR_MAX = Math.max(...near5.map(nearLine)),
  nearAt = (len: number): number => +(NEAR_T0 + ((65 - NEAR_T0) * len) / NEAR_MAX).toFixed(1);
const nearFig =
  kg('', ease([0, NEAR_T0], [1, nearAt(NEAR_DASH)])) +
  near5
    .map((p) => {
      const [, x, y] = p,
        k = nearLine(p) / nearLen(p);
      return `<path class="kl hw-k-kl" d="M${IN[0]} ${IN[1]}L${+(IN[0] + (x - IN[0]) * k).toFixed(1)} ${+(IN[1] + (y - NEAR_CY - IN[1]) * k).toFixed(1)}"/>`;
    })
    .join('') +
  '</g>' +
  NEAR_PTS.map((p) => {
    const [l, x, y] = p;
    if (!near5.includes(p)) return `<text x="${x}" y="${y}" text-anchor="middle">${l}</text>`;
    const t = nearAt(nearLine(p));
    return `${kg('', ease([0, t - 1], [1, t]))}<text x="${x}" y="${y}" text-anchor="middle" class="on hw-k-on">${l}</text></g>`;
  }).join('') +
  `<circle class="k hw-k-pop" cx="${IN[0]}" cy="${IN[1]}" r="5"/>` +
  `${kg('hw-k-in', ease([0, 64], [1, 65]))}<text class="hw-ans" x="186" y="80" text-anchor="end">答え</text><text class="on hw-ans-v" x="192" y="81">${vote(near5)}</text></g>`;

/* 平均の図: 3 枚の見本が左から 1 枚ずつ出て、出るたびに平均の絵が 3 分の 1 ずつ濃くなる */
const MEAN_T: readonly (readonly [number, number])[] = [
  [8, 16],
  [32, 40],
  [57, 65],
];
const MEAN_E = ease(
  ...MEAN_T.flatMap(([a, b], i) => [[+(i / 3).toFixed(2), a] as const, [+((i + 1) / 3).toFixed(2), b] as const]),
);
/* 重みの図: 間違えたときだけ直すので、重みはとびとびに 4 回だけ濃くなり、その間は変わらない。
   直す時（FIX_T の % から 3% かけて）に、凡例の下の「間違い」の右へ × を 1 つずつ出す */
const FIX_T = [6, 27, 40, 62] as const;
const FIX = ease(
  ...FIX_T.flatMap((t, i) => [[[0, 0.3, 0.55, 0.8][i], t] as const, [[0.3, 0.55, 0.8, 1][i], t + 3] as const]),
);
const MISS =
  '<text class="hw-xl" x="124" y="84">間違い</text>' +
  FIX_T.map(
    (t, i) =>
      `${kg('hw-k-in', ease([0, t], [1, t + 1]))}<path class="hw-x" d="M${164 + i * 13} 76l8 8m0 -8l-8 8"/></g>`,
  ).join('');

export const HOW: readonly HowStep[] = [
  {
    h: '16×16 に縮小',
    fig: fig(
      `<path class="hw-k-pen" d="M${SEVEN.map(([x, y]) => `${x} ${y}`).join('L')}" fill="none" stroke="var(--ink)" stroke-width="${SEVEN_W}" stroke-linecap="round" stroke-linejoin="round"/>` +
        arrow(84, 120, 45) +
        cells(SEVEN_PX, 130, 5, 5, 'c', '', sevenWrap),
    ),
    p: '描いた字の縦横の長いほうが 12 マスになるよう縮小し、16×16 マスの中央に置きます。',
    anim: 4,
  },
  {
    h: '平均',
    fig: fig(
      [0, 1, 2]
        .map(
          (k) =>
            kg('hw-k-in', ease([0, MEAN_T[k][0]], [1, MEAN_T[k][1]])) +
            cells(pick('3', k * 7), 4 + k * 40, 26, 2.25) +
            '</g>',
        )
        .join('') +
        arrow(126, 150, 45) +
        cells(L.mean('3') as Vec, 158, 15, 3.75, 'c', '', () => kg('hw-k-in', MEAN_E)),
    ),
    p: '学習データを文字ごとに平均した画像を作り、入力と最も重なる文字を答えにします。',
    sub: 'テンプレートマッチング',
    anim: 4.5,
  },
  {
    h: '重み',
    fig: fig(
      `${cells(L.W.get('0') as Vec, 40, 5, 5, 'a', 'b', () => kg('hw-k-in', FIX))}<text x="138" y="36">加点</text><rect class="a" x="124" y="27" width="10" height="10"/><text x="138" y="62">減点</text><rect class="b" x="124" y="53" width="10" height="10"/>${MISS}`,
    ),
    p: '入力の線が通るマスの加点と減点を足して得点とし、間違えたときだけ重みを直します。',
    sub: 'パーセプトロン',
    anim: 4,
  },
  {
    h: '近傍',
    fig: fig(nearFig),
    p: '学習データのうち入力に近い 5 件の多数決で答えの文字を決めます。',
    sub: 'k 近傍法',
    anim: 4.5,
  },
];
