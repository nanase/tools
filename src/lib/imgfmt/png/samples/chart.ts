/**
 * テスト画像: 棚の 6 段。物の並び方が、段ごとに効くフィルタを決める
 * 寝かせた本 = Sub、立てた本 = Up、磨いた陶器 = Paeth、毛糸 = Average、窓の星空 = None、絵付けのタイル = 繰り返し
 */
import { xorshift32 } from '@lib/num/rng';

export const CHART_W = 384;
export const CHART_H = 288;
/** 1 段の高さ */
export const CHART_BAND = 48;
/** 各段で最も小さくなるフィルタ（最後の段は一致を見せる段なので決めない） */
export const CHART_FILTERS = [1, 2, 4, 3, 0] as const;
const W = CHART_W,
  H = CHART_H,
  B = CHART_BAND;
type V3 = readonly [number, number, number];
const mul = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export function chart(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4),
    r = xorshift32(7),
    set = (x: number, y: number, c: V3): void => {
      if (x < 0 || x >= W) return;
      const i = (y * W + x) * 4;
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = 255;
    };
  /**
   * 左と上の平均に小さな揺れを足していく雑音。毛羽や砂の粒に見え、Average の予測がよく当たる。
   * 揺れは 3 色に共通
   */
  const NW = W + 60,
    grain = (k: number): Float32Array => {
      const f = new Float32Array(NW * (B + 40));
      for (let i = NW + 1; i < f.length; i++) f[i] = k * (f[i - 1] + f[i - NW]) + r() - 0.5;
      return f;
    },
    all = grain(0.48),
    fuzz = (c: V3, x: number, v: number, a: number): V3 => {
      const n = all[(v + 40) * NW + x + 60] * a;
      return [c[0] + n, c[1] + n, c[2] + n];
    };
  /** 棚板の厚み */
  const S = 4,
    F = B - S;
  const shelf = (k: number): void => {
    for (let v = F; v < B; v++)
      for (let x = 0; x < W; x++)
        set(
          x,
          k * B + v,
          (
            [
              [214, 160, 104],
              [178, 122, 74],
              [150, 98, 58],
              [66, 40, 28],
            ] as const
          )[v - F],
        );
  };

  /* 1 段目 寝かせた本: 紙の 1 枚ごとに明るさと傾きが違う。横にはなめらかに変わる */
  for (let v = 0; v < F; v++) for (let x = 0; x < W; x++) set(x, v, [40, 30, 30]);
  const COVER: readonly V3[] = [
    [188, 58, 50],
    [44, 92, 142],
    [222, 168, 60],
    [62, 126, 92],
    [122, 72, 132],
    [214, 110, 58],
    [58, 66, 92],
  ];
  const STACK = [
    [4, 124, [11, 9, 12, 8]],
    [132, 120, [13, 10, 9, 11]],
    [258, 122, [9, 12, 8, 11]],
  ] as const;
  STACK.forEach(([x0, w0, hs], s) => {
    let v = F;
    hs.forEach((h, j) => {
      const c = COVER[(s * 3 + j * 2 + (s === 2 ? 1 : 0)) % 7],
        o = Math.floor(r() * 9),
        w = w0 - o - Math.floor(r() * 9);
      v -= h;
      for (let q = 0; q < h; q++) {
        const edge = q < 2 || q >= h - 2,
          bri = edge ? (q === 0 ? 1.15 : q === 1 ? 0.92 : q === h - 1 ? 0.6 : 0.8) : 0.64 + r() * 0.6,
          sl = edge ? 0.0012 : 0.0004 + r() * 0.006;
        for (let i = 0; i < w; i++) {
          /* 左端は丸い背、右は小口の紙 */
          const spine = i < 7,
            round = spine ? 0.62 + 0.4 * Math.sin(((i + 1) / 8) * Math.PI) : 1;
          if (spine && (q === 0 || q === h - 1) && i < 2) continue;
          if (!edge && !spine && i >= w - 3) continue;
          set(
            x0 + o + i,
            v + q,
            edge || spine
              ? mul(c, (spine ? 0.95 : bri) * round * (1 - i * 0.0014))
              : mul([250, 236, 206], bri - i * sl + 0.06),
          );
        }
      }
    });
  });
  shelf(0);

  /* 2 段目 立てた本: 背は縦にほとんど変わらない */
  for (let v = 0; v < F; v++) for (let x = 0; x < W; x++) set(x, B + v, [40, 30, 30]);
  for (let x = 3; x < W - 8; ) {
    const w = 7 + Math.floor(r() * 11),
      top = [3, 3, 7][Math.floor(r() * 3)],
      c = mix(COVER[Math.floor(r() * 7)], [r() * 255, r() * 255, r() * 255], 0.25),
      gold = r() < 0.42,
      label = gold && w > 11 && r() < 0.6,
      rib = Array.from({ length: w }, () => (r() - 0.5) * 0.36);
    if (x + w > W - 3) break;
    for (let i = 0; i < w; i++) {
      const k = 0.5 + 0.62 * Math.sin(((i + 0.8) / (w + 0.6)) * Math.PI) ** 0.7 + rib[i];
      for (let v = top; v < F; v++) {
        /* 上からの光で、下へ行くほど少しずつ暗い */
        const t = v - top,
          lit = 1.08 - Math.floor(v / 6) * 0.012,
          line = gold && w > 8 && ((v >= 14 && v < 16) || (v >= F - 8 && v < F - 6));
        set(x + i, B + v, line ? mul([242, 206, 120], k * lit) : t === 0 ? mul(c, k * 1.35) : mul(c, k * lit));
      }
      if (label && i > 2 && i < w - 3)
        for (let v = 20; v < 30; v++) set(x + i, B + v, mul([236, 222, 190], k * (1.08 - Math.floor(v / 6) * 0.012)));
    }
    x += w + (r() < 0.12 ? 5 : 0);
  }
  for (let v = 0; v < F; v++)
    for (let i = (B + v) * W * 4; i < (B + v + 1) * W * 4; i++)
      if (i % 4 < 3) d[i] += Math.floor((v + 2) / 6) * -6 + 18;
  shelf(1);

  /* 3 段目 磨いた陶器: 縦にも横にもなめらか */
  for (let v = 0; v < F; v++)
    for (let x = 0; x < W; x++)
      set(x, 2 * B + v, [58 + x * 0.1 + v * 0.5, 72 + x * 0.06 + v * 0.7, 92 + x * 0.04 + v * 0.8]);
  const POT = [
    [30, 21, [88, 176, 190]],
    [80, 24, [236, 150, 92]],
    [134, 22, [126, 176, 98]],
    [188, 26, [228, 226, 214]],
    [244, 22, [92, 120, 196]],
    [296, 25, [214, 96, 96]],
    [350, 23, [232, 192, 96]],
  ] as const;
  for (const [cx, R, c] of POT)
    for (let v = 0; v < F; v++)
      for (let x = cx - R; x <= cx + R; x++) {
        /* 丸い壺: 口・胴・高台 */
        const y = v + 0.5,
          u = x - cx,
          neck = y < 7 ? R * 0.5 : y < 10 ? R * 0.42 : 0,
          body = y >= 9 ? Math.sqrt(Math.max(0, 1 - ((y - 27) / 19) ** 2)) * R : 0,
          foot = y > 40 ? R * 0.5 : 0,
          w = Math.max(neck, body, foot);
        if (y < 3 || Math.abs(u) > w) continue;
        const nx = u / R,
          ny = (y - 27) / 26,
          l = 0.72 - 0.36 * nx - 0.34 * ny,
          k = Math.max(0.28, l),
          hx = u + R * 0.36,
          hy = y - 18,
          g = Math.max(0, 1 - Math.hypot(hx, hy * 1.2) / 9);
        set(x, 2 * B + v, mix(mul(c, y < 5 ? k * 1.15 : k), [255, 255, 255], g * 0.85));
      }
  shelf(2);

  /* 4 段目 毛糸玉: なめらかな丸みに細かい毛羽 */
  for (let v = 0; v < F; v++)
    for (let x = 0; x < W; x++) {
      set(x, 3 * B + v, fuzz([104 + v * 0.5, 86 + v * 0.4, 76 + v * 0.3], x, v, 10));
    }
  const YARN: readonly V3[] = [
    [226, 104, 112],
    [240, 190, 104],
    [120, 184, 160],
    [108, 142, 206],
    [240, 226, 206],
    [178, 126, 190],
    [232, 140, 88],
  ];
  for (const [row, off, cy] of [
    [0, 30, 26],
    [1, 4, 24],
  ] as const)
    for (let i = 0; i < 8; i++) {
      const cx = off + i * 54,
        R = row ? 20 : 18,
        c = YARN[(i * 2 + row * 3) % 7],
        a = i * 1.1 + row;
      for (let v = Math.max(0, cy - R); v < Math.min(F, cy + R + 1); v++)
        for (let x = cx - R; x <= cx + R; x++) {
          const u = (x + 0.5 - cx) / R,
            w = (v + 0.5 - cy) / R,
            q = u * u + w * w;
          if (q > 1) continue;
          const z = Math.sqrt(1 - q),
            st = Math.sin((u * Math.cos(a) + w * Math.sin(a) + 0.3 * z) * 14),
            l = Math.max(0.3, 0.32 + 0.62 * (z * 0.7 - u * 0.4 - w * 0.5)) + st * 0.04,
            e = mul(c, l);
          if (x >= 0 && x < W) set(x, 3 * B + v, fuzz(e, x, v, 10));
        }
    }
  shelf(3);

  /* 5 段目 窓の星空: 平らな黒と、離れた明るい画素 */
  for (let v = 0; v < B; v++) for (let x = 0; x < W; x++) set(x, 4 * B + v, [0, 0, 0]);
  for (let i = 0; i < 760; i++) {
    const x = Math.floor(r() * W),
      v = Math.floor(r() * B),
      band = Math.exp(-(((v - 24 - 14 * Math.sin(x / 62)) / 10) ** 2));
    if (r() > 0.25 + band) continue;
    const c: V3 = [130 + r() * 125, 130 + r() * 125, 140 + r() * 115];
    set(x, 4 * B + v, c);
  }

  /* 三日月 */
  for (let v = 0; v < B; v++)
    for (let x = 300; x < 340; x++)
      if (Math.hypot(x - 318, v - 20) < 12)
        set(x, 4 * B + v, Math.hypot(x - 323, v - 17) < 10.5 ? [0, 0, 0] : [255, 236, 176]);
  /* 6 段目 絵付けのタイル: 48×48 の同じ絵 */
  for (let v = 0; v < B; v++)
    for (let x = 0; x < W; x++) {
      const u = Math.abs((x % 48) - 23.5),
        w = Math.abs(v - 23.5),
        q = Math.hypot(u, w),
        a = Math.atan2(w, u),
        pet = 15 * Math.abs(Math.cos(2 * a)) + 3,
        cor = Math.hypot(23.5 - u, 23.5 - w);
      let c: V3 = [244, 240, 228];
      if (u > 22.6 || w > 22.6) c = [176, 170, 158];
      else if (cor < 6) c = [232, 170, 52];
      else if (cor < 9) c = [30, 74, 142];
      else if (cor < 13 && cor > 11) c = [92, 148, 206];
      else if (q < 3.6) c = [232, 170, 52];
      else if (q < pet - 3) c = [92, 148, 206];
      else if (q < pet) c = [30, 74, 142];
      else if (Math.abs(u + w - 23) < 1.2) c = [30, 74, 142];
      set(x, 5 * B + v, c);
    }
  return d;
}
