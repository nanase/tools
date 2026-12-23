/**
 * 映像のテクスチャ: 道路（256 × 256）と 2 種の木（64 × 64、透明の地）。画素を式で決め、ミップマップの組にする。
 * DOM に依存しない
 */
import { lcgAnsiC31Step } from '@lib/num/rng';
import { ROAD_L, ROAD_W } from './drive';
import { mipChain, TS } from './filter';

export type RGBA = readonly [number, number, number, number];

function make(size: number, alpha: boolean, fn: (x: number, y: number) => RGBA): Uint8ClampedArray[] {
  const L0 = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const c = fn(x, y),
        i = (y * size + x) * 4;
      L0[i] = c[0];
      L0[i + 1] = c[1];
      L0[i + 2] = c[2];
      L0[i + 3] = c[3];
    }
  return mipChain(L0, size, alpha);
}

/** 決まった乱数（0〜1） */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = lcgAnsiC31Step(s);
    return (s % 1000) / 1000;
  };
}

const WHITE: RGBA = [235, 235, 228, 255];
/** 木の絵の透明な所。色は葉に近くし、補間で縁が黒ずまないようにする */
const CLEAR: RGBA = [40, 110, 45, 0];

/**
 * 道路: 行は進む向き（行 0 が手前）。中央の破線（8 m 引いて 12 m 空ける）・車線の外側の線・縁石（2.5 m ごとに赤と白）・
 * 草（10 m ごとに明るい縞と暗い縞）。アスファルトと草には粒を散らす。verge は縁石の外を草の代わりに塗る色
 */
export function roadLevels(verge?: (x: number, y: number, n: number) => RGBA): Uint8ClampedArray[] {
  const r = rng(9);
  return make(TS, false, (px, py) => {
    const x = ((px + 0.5) / TS) * ROAD_W - ROAD_W / 2,
      y = ((py + 0.5) / TS) * ROAD_L,
      ax = Math.abs(x),
      n = Math.floor(r() * 12);
    if (ax < 0.08 && y < 8) return WHITE;
    if (ax > 3.35 && ax < 3.5) return WHITE;
    if (ax < 3.7) {
      /* 左右のタイヤが通る筋。白線の幅と間隔は変えない */
      const dist = Math.abs(ax - 1.75) - 0.78,
        a = 68 + n - 10 * Math.max(0, 1 - (dist / 0.36) ** 2);
      return [a, a + 4, a + 11, 255];
    }
    if (ax < 4.3) {
      /* 縁石の面取りと継ぎ目 */
      const shade = y % 2.5 < 0.08 ? -44 : ax < 3.8 ? -32 : ax > 4.2 ? 18 : 0,
        v = shade + n * 0.5;
      return Math.floor(y / 2.5) % 2 ? [229 + v, 229 + v, 222 + v, 255] : [205 + v, 44 + v, 38 + v, 255];
    }
    if (verge) return verge(x, y, n);
    if (ax < 4.55) return [149 + n, 131 + n, 96 + n, 255];
    return y < 10 ? [109 + n, 156 + n, 67 + n, 255] : [86 + n, 136 + n, 60 + n, 255];
  });
}

/** 木の絵の一辺 [画素] */
export const TREE_PX = 64;

/** 木: 0 は 3 段に重なるとがった木、1 は丸い木。行 0 が上 */
export function treeLevels(k: 0 | 1): Uint8ClampedArray[] {
  const r = rng(71 + k);
  /* 丸い木は枝先ごとに葉をまとめ、左上に光が当たるようにする */
  const clusters = [
    [30, 29, 19],
    [20, 33, 11],
    [41, 34, 11],
    [47, 24, 9],
    [16, 23, 10],
    [38, 17, 12],
    [29, 29, 11],
    [24, 15, 12],
  ];
  return make(TREE_PX, true, (x, y) => {
    const dx = x - 31.5,
      ax = Math.abs(dx),
      n = r() - 0.5;
    if (k === 0) {
      /* 梢から下へ広がる 3 段の枝。枝先をずらし、上の枝が落とす影を付ける */
      for (let i = 0; i < 3; i++) {
        const h = y - 2 - i * 11,
          w = h * (0.6 + i * 0.15) + Math.sin(y + i + dx * 0.2) + n;
        if (h >= 0 && ax < w && h < 22 + i * 3 - ax * 0.18 + Math.cos(dx * 0.7) + n) {
          const a = 27 * n - 1.5 * dx - 1.4 * h - (i && h < 11 ? 27 : 0);
          return [40 + a * 0.55, 126 + a, 81 + a * 0.45, 255];
        }
      }
    } else {
      for (const [cx, cy, radius] of clusters) {
        const u = x - cx,
          v = y - cy;
        if (u * u + v * v < (radius + n * 1.6) ** 2) {
          const a = 25 * n - 1.1 * dx - 1.7 * (y - 22) - 2 * (u + v);
          return [77 + a, 143 + a, 55 + a * 0.4, 255];
        }
      }
    }
    const fork = k === 1 && y > 37 && y < 53 && Math.abs(ax - (52 - y) * 0.85) < 1.5;
    if (fork || (y > 36 && ax < 2.5 + Math.max(0, y - 59) * 0.55)) {
      const a = 14 * n - 8 * dx - (y < 52 ? 24 : 0);
      return [98 + a, 69 + a, 46 + a, 255];
    }
    if (y >= 62 && Math.abs(dx - 5) < (y === 63 ? 17 : 11)) return [48, 88, 48, 255];
    return CLEAR;
  });
}
