/**
 * 光路の図の背景: 巻雲の高さから見下ろした雲海と、まわりに浮かぶ同じ姿勢の氷の粒。
 * 粒の向きは選んだハロの結晶の種類から引くので、板は水平にそろい、向きのそろわない結晶はばらばらに散る
 */
import { dot, type RGB, type View } from './ice';
import type { V3 } from './labels';
import { orient, type Population, Rng } from './trace';

type P2 = [number, number];
/** 左・上・右・下 */
export type Box = [number, number, number, number];
const f1 = (v: number) => String(Math.round(v * 10) / 10);
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + t * (b[0] - a[0]),
  a[1] + t * (b[1] - a[1]),
  a[2] + t * (b[2] - a[2]),
];
const rgb = (c: RGB) => `rgb(${c.map((x) => Math.round(x)).join(' ')})`;
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 空の上・地平線・遠い雲・近い雲・雲の日なたの色 */
type Tone = [RGB, RGB, RGB, RGB, RGB];
const DAY: Tone = [
    [22, 56, 98],
    [128, 168, 198],
    [104, 143, 176],
    [24, 50, 84],
    [168, 196, 216],
  ],
  DUSK: Tone = [
    [24, 34, 72],
    [214, 138, 92],
    [136, 98, 112],
    [26, 32, 62],
    [232, 158, 112],
  ],
  NIGHT: Tone = [
    [6, 11, 24],
    [36, 52, 80],
    [30, 44, 70],
    [8, 15, 30],
    [74, 96, 132],
  ];

/** 背景のキャッシュ（高度が 14° より上なら色が変わらないので、高度を動かす間も作り直さない） */
const kept = new Map<string, string>();
export function backdrop(e: number, moon: boolean, W = 560, H = 380): string {
  const t = moon ? 1 : Math.round(20 * step(1, 14, e)) / 20,
    key = `${moon}|${t}`,
    s = kept.get(key) ?? sea(t, moon, W, H);
  kept.set(key, s);
  return s;
}

function sea(t: number, moon: boolean, W: number, H: number): string {
  const [top, hz, far, nr, lit] = moon ? NIGHT : (DUSK.map((c, i) => mix(c, DAY[i], t)) as Tone),
    g = new Rng(5),
    hy = 92;
  let defs = `<linearGradient id="xsk" x2="0" y2="1"><stop stop-color="${rgb(top)}"/><stop offset="1" stop-color="${rgb(hz)}"/></linearGradient>`,
    s = `<rect x="-12" y="-10" width="${W + 24}" height="${hy + 14}" fill="url(#xsk)"/><rect x="-12" y="${hy}" width="${W + 24}" height="${H - hy + 10}" fill="${rgb(hz)}"/>`;
  /* 雲海: 奥の列ほど低く細かい。大きなうねりに小さなこぶを重ね、上の縁だけ明るくする */
  const N = 8;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1),
      y = hy + 4 + (H - hy) * 0.8 * u ** 1.6,
      amp = 3 + 20 * u,
      w0 = 10 + 44 * u,
      base = mix(far, nr, u ** 0.8),
      hi = mix(base, lit, 0.34 - 0.22 * u),
      p1 = 6.3 * g.next(),
      p2 = 6.3 * g.next(),
      wave = (x: number) =>
        y - amp * (0.5 * Math.sin(x / (30 + 90 * u) + p1) + 0.35 * Math.sin(x / (13 + 41 * u) + p2));
    let x = -20 - w0 * g.next(),
      d = `M${f1(x)} ${H + 10}L${f1(x)} ${f1(wave(x))}`;
    while (x < W + 14) {
      const w = w0 * (0.5 + g.next()),
        r = w * (0.52 + 0.1 * g.next());
      d += `A${f1(r)} ${f1(r * 0.82)} 0 0 1 ${f1(x + w)} ${f1(wave(x + w))}`;
      x += w;
    }
    defs += `<linearGradient id="xcl${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${f1(y - amp * 1.5)}" x2="0" y2="${f1(y + amp * 1.3)}"><stop stop-color="${rgb(hi)}"/><stop offset="1" stop-color="${rgb(base)}"/></linearGradient>`;
    s += `<path d="${d}V${H + 10}Z" fill="url(#xcl${i})"/>`;
  }
  return `<defs>${defs}</defs>${s}`;
}

/** 氷の粒 1 つ。faces は見えている面の法線とパス */
interface Grain {
  x: number;
  y: number;
  r: number;
  faces: { n: V3; d: string }[];
}
/** 粒のキャッシュ。場所と向きは結晶の種類だけで決めるので、高度を動かしても粒は跳ばない */
const grains = new WeakMap<Population, Grain[]>();

function grow(pop: Population, V: View, W: number, H: number): Grain[] {
  const g = new Rng(23),
    M = new Float64Array(9),
    spots: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < 900 && spots.length < 56; i++) {
    const x = W * g.next(),
      y = H * g.next(),
      r = 3.5 + 12.5 * g.next() ** 2.6;
    /* 画面の端で切れる粒は置かない。中央の結晶は空ける */
    if (x < r + 4 || x > W - r - 4 || y < r + 4 || y > H - r - 4) continue;
    if (Math.hypot((x - W / 2) / 1.25, y - H / 2) < 128 + r) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 1.7 * (s.r + r) + 6)) continue;
    spots.push({ x, y, r });
  }
  spots.sort((a, b) => a.r - b.r);
  return spots.map(({ x, y, r }) => {
    orient({ ...pop, tilt: Math.max(pop.tilt, 2) }, g, M);
    const w = (a: number, b: number, c: number): V3 => [
      M[0] * a + M[1] * b + M[2] * c,
      M[3] * a + M[4] * b + M[5] * c,
      M[6] * a + M[7] * b + M[8] * c,
    ];
    /* 六角形の角と、上下の底面（錐面のある結晶は、縮めた底面と胴の 4 段） */
    const p = Math.max(0, Math.min(1, pop.pyr ?? 0)),
      hz = pop.ca,
      zt = hz + p * (Math.sqrt(3) / 2) * Math.tan((62 * Math.PI) / 180),
      rows: [number, number][] = p
        ? [
            [zt, 1 - p],
            [hz, 1],
            [-hz, 1],
            [-zt, 1 - p],
          ]
        : [
            [hz, 1],
            [-hz, 1],
          ],
      R = rows.map(([z, q]) =>
        Array.from({ length: 6 }, (_, i) => {
          const a = ((i + 0.5) * Math.PI) / 3;
          return w(q * Math.cos(a), q * Math.sin(a), z);
        }),
      ),
      sc = r / Math.max(1, zt),
      pr = (v: V3) => `${f1(x + sc * dot(v, V.rt))} ${f1(y - sc * dot(v, V.up))}`;
    const faces: Grain['faces'] = [],
      put = (n: V3, q: V3[]) => {
        if (dot(n, V.cam) > 0.01) faces.push({ n, d: `M${q.map(pr).join('L')}Z` });
      };
    put(w(0, 0, 1), R[0]);
    put(w(0, 0, -1), R[R.length - 1]);
    for (let j = 1; j < R.length; j++)
      for (let i = 0; i < 6; i++) {
        const t = ((i + 1) * Math.PI) / 3,
          sl = p && j !== 2 ? (62 * Math.PI) / 180 : Math.PI / 2,
          c = Math.cos(sl) * (j === 1 ? 1 : -1);
        put(w(Math.sin(sl) * Math.cos(t), Math.sin(sl) * Math.sin(t), c), [
          R[j - 1][i],
          R[j - 1][(i + 1) % 6],
          R[j][(i + 1) % 6],
          R[j][i],
        ]);
      }
    return { x, y, r, faces };
  });
}

/** まわりの氷の粒。lum は面の向きから明るさ（0〜1）を返す。光の通り道と文字の範囲 keep に重なる粒は出さない。lines は画面の点の列で、初めの列の両端に矢印と文字が付く */
export function flock(
  pop: Population,
  V: View,
  W: number,
  H: number,
  moon: boolean,
  lum: (n: V3) => number,
  lines: P2[][],
  keep: Box[],
): string {
  const all = grains.get(pop) ?? grow(pop, V, W, H);
  grains.set(pop, all);
  const paths = new Map<number, string>(),
    dark: RGB = moon ? [40, 58, 88] : [70, 112, 152],
    light: RGB = moon ? [176, 196, 222] : [246, 252, 255],
    [ray] = lines,
    p0 = ray[0],
    p1 = ray[ray.length - 1];
  for (const { x, y, r, faces } of all) {
    if (keep.some((b) => x + r > b[0] - 4 && x - r < b[2] + 4 && y + r > b[1] - 4 && y - r < b[3] + 4)) continue;
    if (Math.hypot(x - p1[0], y - p1[1]) < 46 + r || Math.hypot(x - p0[0], y - p0[1]) < 30 + r) continue;
    const hit = (l: P2[]) =>
      l.some((b, j) => {
        if (!j) return false;
        const [ax, ay] = l[j - 1],
          dx = b[0] - ax,
          dy = b[1] - ay,
          t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x - ax - t * dx, y - ay - t * dy) < r * 1.3 + 16;
      });
    if (lines.some(hit)) continue;
    const o = Math.round(2 * step(3, 16, r));
    for (const f of faces) {
      const key = 10 * o + Math.round(8 * Math.min(1, lum(f.n)));
      paths.set(key, (paths.get(key) ?? '') + f.d);
    }
  }
  /* 粒どうしも、1 つの粒の見えている面どうしも重ならないので、色ごとに 1 本のパスへまとめる */
  let s = '';
  for (const [key, d] of paths)
    s += `<path class="xgr" fill="${rgb(mix(dark, light, (key % 10) / 8))}" fill-opacity="${[0.5, 0.7, 0.9][Math.floor(key / 10)]}" d="${d}"/>`;
  return s;
}
