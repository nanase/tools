/**
 * トランペットの3D モデル（DOM に依存しない）。x と y は横から見た図（side.ts）の実測の座標、奥行き z はつながり方と
 * 太さから決めた。奏者の右側から見ているので、手前（z が正）が奏者の右手の側になる。
 * リードパイプはピストンのケースの手前、ベル管は奥を通る。空気の通る管は見る側を細長く切り開き、内側の面に圧力の色を塗る
 */
import { add, type Geo, LID, len, MAT, Mesh, type Ring, sub, unit, type V3 } from './mesh';
import { mpIn, OUT, RIM } from './shapes';
import { AIR_N, VX } from './side';
import { SIDE_TOWARD } from './solid-view';

const PXM = 1.73;
const Y_LP = 142.5,
  Y_LOW = 240;
/** 奥行き: リードパイプ・主管抜差しの下の管・第 3 抜差し・第 1 抜差し・ベル管の下の管・ベル管 */
const Z = { lp: 29, main: 11, s3: -11.5, s1: 9.5, low: -9, bell: -35 };
const PISTON_R = 17.6;
/** 切り開く角の半分 [rad] */
const OPEN = (46 * Math.PI) / 180;
/** ベル管の切り口を閉じ終える x */
const END = 884;

/** 読む点の列の中の、要素 el の位置 s の番号（小数） */
export const airAt = (el: number, s: number) => {
  let k = 0;
  for (let i = 0; i < el; i++) k += AIR_N[i];
  const n = AIR_N[el];
  return k + Math.min(n - 1, Math.max(0, s * n - 0.5));
};
export const AIR_POINTS = AIR_N.reduce((a, b) => a + b, 0);

const lerp = (T: readonly (readonly [number, number])[], x: number) => {
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (x - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T[T.length - 1][1];
};
const line = (a: V3, b: V3, ds = 60): V3[] => {
  const n = Math.max(1, Math.ceil(len(sub(b, a)) / ds));
  return Array.from({ length: n + 1 }, (_, i) => add(a, sub(b, a), i / n));
};
/** xy の円弧（角度は度、y は下向き）。z は z0 から z1 へなめらかに移る */
const arc = (cx: number, cy: number, r: number, a0: number, a1: number, z0: number, z1 = z0, ds = 4.5): V3[] => {
  const n = Math.max(4, Math.ceil((Math.abs(a1 - a0) * Math.PI * r) / 180 / ds));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      a = ((a0 + (a1 - a0) * t) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a), z0 + (z1 - z0) * t * t * (3 - 2 * t)];
  });
};
const chain = (...q: V3[][]): V3[] => {
  const out: V3[] = [];
  for (const s of q) for (const p of s) if (!out.length || len(sub(out[out.length - 1], p)) > 0.05) out.push(p);
  return out;
};
/** 点の列をなめらかにつなぐ（Catmull-Rom） */
export const curve = (c: readonly V3[], n = 6): V3[] => {
  const out: V3[] = [c[0]];
  for (let i = 0; i + 1 < c.length; i++) {
    const p = [c[Math.max(0, i - 1)], c[i], c[i + 1], c[Math.min(c.length - 1, i + 2)]];
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        f = (j: 0 | 1 | 2) =>
          0.5 *
          (2 * p[1][j] +
            (p[2][j] - p[0][j]) * t +
            (2 * p[0][j] - 5 * p[1][j] + 4 * p[2][j] - p[3][j]) * t * t +
            (3 * p[1][j] - p[0][j] - 3 * p[2][j] + p[3][j]) * t * t * t);
      out.push([f(0), f(1), f(2)]);
    }
  }
  return out;
};
/** 線の長さの累計 */
const lengths = (p: readonly V3[]) => {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + len(sub(p[i], p[i - 1])));
  return L;
};

const BELL_Y: readonly (readonly [number, number])[] = [
  [195.5, 114.2],
  [462, 112.1],
  [600, 110.7],
  [840, 108.75],
  [926, 108.5],
];
/** ベル管の外の半幅（写真から。縁の近くは 107 − 6.73 d^0.58） */
const BELL: readonly (readonly [number, number])[] = [
  [195.5, 11.5],
  [260, 12.5],
  [345, 14.1],
  [466, 16],
  [580, 18.5],
  [640, 19.8],
  [700, 22.4],
  [740, 24.6],
  [780, 27.3],
  [820, 32.1],
  [840, 35.2],
  [860, 40.2],
  [880, 48.4],
  [890, 54.2],
  [900, 62.4],
  ...Array.from({ length: 22 }, (_, i): [number, number] => [905 + i, Math.min(106.5, 107 - 6.73 * (21 - i) ** 0.58)]),
];

/** ベル管の半幅。折れ線の角が映り込みに段を作るので、まわりを平均してなめらかにする */
const bellR = (x: number) => {
  const w = x < 860 ? 18 : Math.max(0, Math.min(18, (926 - x) * 0.3));
  let s = 0;
  for (let i = -4; i <= 4; i++) s += (5 - Math.abs(i)) * lerp(BELL, x + (w * i) / 4);
  return s / 25;
};

/**
 * モデルの面。組: 1〜3 は押したときの抜差し（切り開いた管）、−1〜−3 は押していないときの抜差し（閉じた管）、
 * 4〜6 は押すと下がる部品、LID からは切り口のふた
 */
export function brassMesh(): Geo {
  const M = new Mesh(SIDE_TOWARD),
    P0 = OPEN;
  type R = number | ((p: V3) => number);
  const w = (r: R, p: V3) => (typeof r === 'number' ? r : r(p));
  /** 切り開いた管。ends は両端で切り口を丸く閉じるか。s0・s1 は要素 el の中の範囲 */
  const cut = (
    pts: V3[],
    r: R,
    ri: R,
    el: number,
    s0: number,
    s1: number,
    q: { ends?: readonly [boolean, boolean]; g?: number; mat?: number; open?: number; seg?: number } = {},
  ) => {
    const L = lengths(pts),
      T = L[L.length - 1],
      [e0, e1] = q.ends ?? [false, false],
      rings = pts.map((p, i): Ring => {
        const ro = w(r, p),
          k = ro * 0.8,
          f = (d: number) => (d >= k ? 1 : Math.sqrt(Math.max(0, 1 - (1 - d / k) ** 2)));
        return {
          p,
          r: ro,
          ri: w(ri, p),
          open: (q.open ?? P0) * Math.min(e0 ? f(L[i]) : 1, e1 ? f(T - L[i]) : 1),
          a: airAt(el, s0 + ((s1 - s0) * L[i]) / T),
        };
      });
    M.tube(rings, { mat: q.mat ?? MAT.brass, g: q.g, seg: q.seg, lid: LID + (q.g ?? 0) });
  };
  const solid = (pts: V3[], r: R, g = 0, mat: number = MAT.brass, caps = false, seg = 32) =>
    M.tube(
      pts.map((p) => ({ p, r: w(r, p) })),
      { mat, g, caps, seg },
    );
  /** 管をまく輪（継ぎ目の金具） */
  const ring = (p: V3, d: V3, h0: number, h1: number, r: number, g = 0, mat: number = MAT.silver) =>
    M.lathe(
      p,
      unit(d),
      [
        [h0, r - 1.6],
        [h0, r - 0.7],
        [h0 + 0.7, r],
        [h1 - 0.7, r],
        [h1, r - 0.7],
        [h1, r - 1.6],
      ],
      mat,
      g,
    );
  /** 先を細かくした線（切り口の端を丸くするため） */
  const fine = (a: V3, b: V3, e0: boolean, e1: boolean): V3[] => {
    const d = sub(b, a),
      T = len(d),
      s = new Set<number>([0, T]);
    for (let x = 60; x < T; x += 60) s.add(x);
    for (const k of [0.15, 0.5, 1, 1.8, 2.8, 4, 6, 8]) {
      if (e0 && k < T) s.add(k);
      if (e1 && k < T) s.add(T - k);
    }
    return [...s].sort((x, y) => x - y).map((x) => add(a, d, x / T));
  };

  /* ---------- マウスピース（中心の線で切り開く）と受け口 ---------- */
  const mpOut = (p: V3) => lerp(RIM.slice(2).concat(OUT), p[0] / PXM) * PXM,
    xs = [
      0, 0.3, 0.8, 1.5, 2.5, 3.5, 4.7, 5.5, 8, 11, 15.2, 16, 16.6, 17.1, 18, 19, 20, 22, 25, 28, 31, 34, 36, 38, 39.3,
      40.2, 41, 41.6, 42.2, 43, 43.5, 46, 49.8, 50.7, 52, 53.3, 54.3, 55, 56, 57, 58, 59, 60, 65.5, 66.5, 67.4, 69, 72,
      76, 77.5, 84, 90, 100, 112, 125, 140, 152,
    ];
  M.tube(
    xs.map((x): Ring => {
      const p: V3 = [x, Y_LP, Z.lp];
      return {
        p,
        r: mpOut(p),
        ri: Math.min(mpOut(p) - 0.5, Math.max(1.6, mpIn(Math.max(0.5, x / PXM)) * PXM)),
        open: 1.0,
        a: airAt(0, (x / 152) * 0.261),
      };
    }),
    { mat: MAT.silver, cut: MAT.cutSilver, seg: 48, lid: LID },
  );
  const lpHw = (p: V3) => 8.6 + (1.6 * (p[0] - 183)) / 334,
    lpAir = (p: V3) => 7 + 2 * Math.min(1, Math.max(0, (p[0] - 184) / 333)),
    LP = (x: number): V3 => [x, Y_LP, Z.lp],
    X: V3 = [1, 0, 0];
  /* 受け口: マウスピースのシャンクを包む太い管 */
  M.tube(
    [108, 109, 111, 150, 178, 184].map((x) => ({
      p: LP(x),
      r: x < 109 ? 11.2 : 11.8,
      ri: x <= 152 ? Math.min(11, mpOut(LP(x)) + 0.05) : lpAir(LP(x)),
      open: 1.0,
      a: airAt(0, 0.261 + (0.739 * Math.max(0, x - 152)) / 548),
    })),
    { mat: MAT.brass, seg: 40, lid: LID },
  );
  ring(LP(108), X, -2.5, 2, 12.6);
  ring(LP(181), X, -1, 4, 12.6);
  /* ---------- リードパイプと主管抜差し ---------- */
  const s = (x: number) => 0.261 + (0.739 * (x - 152)) / 548;
  cut(fine(LP(184), LP(517), true, false), lpHw, lpAir, 0, s(184), s(517));
  cut(fine(LP(515), LP(674), false, false), 11.4, 9, 0, s(515), s(674));
  cut(fine(LP(672), LP(700), false, false), 10.6, 9, 0, s(672), 1);
  ring(LP(515), X, -1, 3, 12.2);
  ring(LP(670), X, 0, 5, 12.6);
  ring(LP(698), X, 0, 4.5, 12);
  const MC = { x: 737.75, rt: 35, rb: 41 },
    mid = Y_LP + MC.rt,
    bot = Y_LOW - MC.rb;
  const crook = chain(
    line(LP(700), LP(MC.x - MC.rt)),
    arc(MC.x - MC.rt, mid, MC.rt, -90, 0, 0),
    line([MC.x, mid, 0], [MC.x, bot, 0], 6),
    arc(MC.x - MC.rb, bot, MC.rb, 0, 90, 0),
    fine([MC.x - MC.rb, Y_LOW, 0], [VX[2] + 6, Y_LOW, 0], false, true),
  ).map(([x, y]): V3 => {
    /* 上の管から下の管へ、手前から奥へなめらかに移る */
    const t = (y - Y_LP) / (Y_LOW - Y_LP);
    return [x, y, Z.lp + (Z.main - Z.lp) * t * t * (3 - 2 * t)];
  });
  cut(crook, 10.9, 9, 1, 0, 1, { ends: [false, true] });
  /* ケースへ奥に曲がって入る端 */
  const elbow = (x: number, y: number, z: number, r: number, side: 1 | -1) =>
    M.lathe(
      [x, y, z],
      [side, 0, 0],
      Array.from({ length: 11 }, (_, i) => {
        const t = (Math.PI * i) / 20;
        return [r * 0.8 * Math.sin(t), r * Math.cos(t)] as const;
      }),
      MAT.brass,
    );
  elbow(VX[2] + 6, Y_LOW, Z.main, 10.9, -1);
  ring([698, Y_LOW, Z.main], X, 0, 4.5, 12);
  ring([660, Y_LOW, Z.main], X, 0, 9, 12.2);

  /* ---------- ピストンの間の管 ---------- */
  for (const [i, el] of [
    [2, 3],
    [1, 5],
  ] as const)
    cut(line([VX[i] - 15, Y_LOW, 0], [VX[i - 1] + 15, Y_LOW, 0], 3), 10.6, 9, el, 0, 1);

  /* ---------- 第 3 抜差し ---------- */
  const S3 = { yu: 208.5, x: 650, xe: VX[2] + 14 };
  {
    const y0 = (S3.yu + Y_LOW) / 2,
      pts = chain(
        line([S3.xe, S3.yu, Z.s3], [S3.x, S3.yu, Z.s3]),
        arc(S3.x, y0, (Y_LOW - S3.yu) / 2, -90, 90, Z.s3),
        line([S3.x, Y_LOW, Z.s3], [S3.xe, Y_LOW, Z.s3]),
      );
    cut(pts, 10.7, 9, 2, 0.05, 0.95, { g: 3 });
    solid(pts, 10.7, -3);
    ring([S3.xe, S3.yu, Z.s3], X, 2.5, 8.5, 12.8);
    ring([477.5, S3.yu, Z.s3], X, 0, 4, 12.3);
    ring([646, S3.yu, Z.s3], X, 0, 4.5, 12);
    ring([646, Y_LOW, Z.s3], X, 0, 4.5, 12);
  }
  /* ---------- 第 1 抜差し ---------- */
  const S1 = { yu: 219, yl: 255, x: 251, xe: 350 };
  {
    const up = line([S1.xe, S1.yu, Z.s1], [S1.x, S1.yu, Z.s1]),
      bend = arc(S1.x, (S1.yu + S1.yl) / 2, (S1.yl - S1.yu) / 2, 270, 90, Z.s1),
      pts = chain(up, bend, line([S1.x, S1.yl, Z.s1], [S1.xe, S1.yl, Z.s1]));
    cut(pts, 10, 8.5, 6, 0.06, 0.94, { g: 1 });
    solid(pts, 10, -1);
    elbow(S1.xe, S1.yu, Z.s1, 10, 1);
    elbow(S1.xe, S1.yl, Z.s1, 10, 1);
    for (const y of [S1.yu, S1.yl]) {
      ring([249, y, Z.s1], X, 0, 4, 11.4);
      ring([338, y, Z.s1], X, 0, 4.5, 11.4);
    }
    /* 引き手（曲がりの手前の短い円柱） */
    M.lathe(
      [232.6, 237, Z.s1 + 9],
      [0, 0, 1],
      [
        [0, 4.4],
        [5, 4.4],
        [6, 5.4],
        [8, 5.4],
        [9, 4.4],
        [9, 0],
      ],
      MAT.silver,
    );
  }
  /* ---------- 第 2 抜差し（ケースの手前の 2 つの口から、手前の左下へ出る U 字） ---------- */
  {
    const d: V3 = unit([-0.4, 0.17, 0.9]),
      u: V3 = [404, 220, 14],
      l: V3 = [404, 250.5, 14],
      a = add(u, d, 26),
      b = add(l, d, 26),
      m = add(add(u, sub(l, u), 0.5), d, 26),
      h = len(sub(l, u)) / 2,
      up = unit(sub(u, l)),
      bend = Array.from({ length: 17 }, (_, i): V3 => {
        const t = (Math.PI * i) / 16;
        return add(add(m, up, h * Math.cos(t)), d, h * Math.sin(t));
      }),
      pts = chain(line(u, a, 5), bend, line(b, l, 5));
    cut(pts, 9.6, 8, 4, 0.08, 0.92, { g: 2, open: 0.8 * P0 });
    solid(pts, 9.6, -2);
    for (const q of [u, l]) {
      ring(q, d, 2, 7, 11.2);
      ring(q, d, 15, 18.5, 10.8);
    }
    const k = add(m, d, h + 8.5);
    M.lathe(
      k,
      d,
      [
        [0, 3.6],
        [5, 3.6],
        [6, 4.8],
        [8.5, 4.8],
        [9.3, 4],
        [9.3, 0],
      ],
      MAT.silver,
    );
  }

  /* ---------- ベル管 ---------- */
  const by = (x: number) => lerp(BELL_Y, x),
    B = { x: 195.5, y: (by(195.5) + Y_LOW) / 2, r: (Y_LOW - by(195.5)) / 2 };
  cut(line([VX[0] - 14, Y_LOW, Z.low], [B.x, Y_LOW, Z.low], 10), 10.6, 9, 7, 0.1, 1);
  {
    const tail: V3[] = [];
    for (
      let x = B.x + 6;
      x < 926;
      x +=
        Math.abs(x - END) < 5
          ? 0.5
          : Math.abs(x - END) < 20
            ? 2
            : x < 640
              ? 20
              : x < 840
                ? 10
                : x < 880
                  ? 4
                  : x < 900
                    ? 2
                    : 1
    )
      tail.push([x, by(x), Z.bell]);
    tail.push([926, by(926), Z.bell]);
    const bow = chain(
        line([B.x + 8, Y_LOW, Z.low], [B.x, Y_LOW, Z.low], 4),
        arc(B.x, B.y, B.r, 90, 270, Z.low, Z.bell, 4),
      ),
      pts = chain(bow, tail),
      L = lengths(pts),
      T = L[L.length - 1],
      hw = (p: V3) => (p[0] < B.x || p[1] > 180 ? 10.6 + (0.9 * (Y_LOW - p[1])) / (2 * B.r) : bellR(p[0])),
      /* 朝顔の始まりで切り口を丸く閉じる */
      X1 = END,
      op = (x: number) => (x < X1 - 84 ? 1 : x >= X1 ? 0 : Math.sqrt(1 - ((x - X1 + 84) / 84) ** 2)),
      rings = pts.map(
        (p, i): Ring => ({
          p,
          r: hw(p),
          ri: hw(p) - 1.4,
          open: P0 * (p[0] < B.x ? 1 : op(p[0])),
          a: airAt(8, L[i] / T),
        }),
      ),
      k = rings.findIndex((q) => q.p[0] >= END + 2);
    M.tube(rings, { mat: MAT.brass, seg: 72, lid: LID });
    /* 朝顔の内側は真ちゅうにする（気柱の面の少し内側に重ねる） */
    M.tube(
      rings.slice(k).map((q) => ({ p: q.p, r: (q.ri ?? q.r) - 0.3 })),
      { mat: MAT.brass, seg: 72 },
    );
    /* 縁の巻き */
    M.lathe(
      [926, 108.5, Z.bell],
      X,
      Array.from({ length: 13 }, (_, i) => {
        const t = (i * Math.PI) / 6;
        return [2.6 * Math.sin(t), 106.2 + 2.6 * Math.cos(t)] as const;
      }),
      MAT.brass,
      0,
      96,
    );
    ring([318, by(318), Z.bell], X, 0, 4, 14.6);
    ring([204, Y_LOW, Z.low], X, 0, 4, 11.6);
  }

  /* ---------- ピストンのケース ---------- */
  const D: V3 = [0, 1, 0];
  VX.forEach((x, i) => {
    const C = (y: number): V3 => [x, y, 0],
      R = PISTON_R,
      g = 4 + i;
    M.lathe(
      C(0),
      D,
      [
        [114, R],
        [171, R],
        [171.5, R + 0.9],
        [173, R + 1.4],
        [175.5, R + 1.4],
        [177, R + 0.9],
        [177.5, R],
        [281, R],
      ],
      MAT.brass,
      0,
      56,
    );
    /* 上のキャップ */
    M.lathe(
      C(0),
      D,
      [
        [102.6, 8],
        [102.6, 17.6],
        [103.6, 19],
      ],
      MAT.silver,
      0,
      56,
    );
    M.lathe(
      C(0),
      D,
      [
        [103.6, 19],
        [111.5, 19],
      ],
      MAT.knurl,
      0,
      56,
    );
    M.lathe(
      C(0),
      D,
      [
        [111.5, 19],
        [112.2, 18.4],
        [115.5, 18.4],
        [116, 17],
      ],
      MAT.silver,
      0,
      56,
    );
    /* 下のキャップ */
    M.lathe(
      C(0),
      D,
      [
        [279.5, 17],
        [280, 18.2],
        [284, 18.2],
        [284.6, 18.8],
      ],
      MAT.silver,
      0,
      56,
    );
    M.lathe(
      C(0),
      D,
      [
        [284.6, 18.8],
        [291.5, 18.8],
      ],
      MAT.knurl,
      0,
      56,
    );
    M.lathe(
      C(0),
      D,
      [
        [291.5, 18.8],
        [293.4, 17.2],
        [296, 12],
        [296.6, 5],
        [298.4, 4.4],
        [298.4, 0],
      ],
      MAT.silver,
      0,
      56,
    );
    /* フェルト・軸・ボタン（押すと下がる） */
    M.lathe(
      C(0),
      D,
      [
        [101.4, 5],
        [101.4, 8.6],
        [102.8, 9],
      ],
      MAT.felt,
    );
    M.lathe(
      C(0),
      D,
      [
        [76, 4.4],
        [101.5, 4.4],
      ],
      MAT.silver,
      g,
    );
    M.lathe(
      C(0),
      D,
      [
        [79.6, 4.4],
        [79.6, 10],
        [77.4, 14],
        [76, 14.8],
        [74.4, 14.8],
        [73, 13.8],
        [73, 11.6],
      ],
      MAT.silver,
      g,
    );
    M.lathe(
      C(0),
      D,
      [
        [73.4, 11.7],
        [72.6, 9],
        [72.3, 5],
        [72.2, 0],
      ],
      MAT.pearl,
      g,
    );
  });
  /* ケースの間の支え（上と下の 2 か所） */
  for (const i of [0, 1])
    for (const y of [195, 268]) {
      const a: V3 = [VX[i] + 15, y, 0],
        b: V3 = [VX[i + 1] - 15, y, 0];
      solid(line(a, b, 3), (p) => 5 + 0.18 * Math.abs(p[0] - (a[0] + b[0]) / 2) ** 1.6, 0, MAT.silver);
    }

  /* ---------- 支え・指掛け・小物 ---------- */
  const rod = (pts: V3[], r: R, g = 0) => solid(pts, r, g, MAT.silver, true, 16);
  /** 管の面に付いたひし形の板（支えの足） */
  const foot = (c: V3, n: V3, rl: number, rw: number) => {
    const q = unit(n),
      t: V3 = [1, 0, 0],
      v = unit([0, -q[2], q[1]]);
    M.grid(
      [0, 0.55, 0.85, 1].map((k, j) =>
        Array.from({ length: 25 }, (_, i) => {
          const a = (i * Math.PI) / 12,
            h = [2.2, 1.9, 1.1, -0.6][j];
          return {
            p: add(add(add(c, t, rl * k * Math.cos(a)), v, rw * k * Math.sin(a)), q, h),
            n: unit(add(add(q, t, 0.55 * k * Math.cos(a)), v, 0.7 * k * Math.sin(a))),
          };
        }),
      ),
      MAT.silver,
    );
  };
  /* ベル管の下の壁から、リードパイプの奥の上の壁へ渡す（切り口に重ねない） */
  for (const [x, rb, rl] of [
    [236, 12.2, 9.2],
    [664, 20.6, 11.4],
  ] as const) {
    const n: V3 = unit([0, -0.72, -0.7]),
      a: V3 = [x, by(x) + rb, Z.bell],
      b = add([x, Y_LP, Z.lp], n, rl),
      q = add(a, [0, 1, 0], 3.4);
    foot(a, [0, 1, 0], 17, 6);
    foot(b, n, 14, 5);
    rod(curve([a, q, add(q, sub(b, q), 0.5), add(b, n, 3), b], 4), 2.6);
  }
  /* ケースとリードパイプ・ベル管の間の支え */
  for (const x of [VX[0], VX[2]]) {
    rod(line([x, 142.5, 15], [x, 142.5, 19.6], 3), 4.4);
    rod(line([x, 126, -13], [x, 120, -24], 3), 4);
  }
  /* 小指掛け */
  foot([490, Y_LP - 10.4, Z.lp], [0, -1, 0], 20, 5);
  rod(
    curve([
      [474, 131, Z.lp],
      [470.4, 121.5, Z.lp],
      [469.4, 111, Z.lp],
      [471.2, 102.8, Z.lp],
      [476.8, 97.4, Z.lp],
      [486, 93, Z.lp],
      [493, 90.6, Z.lp],
    ]),
    2.5,
  );
  /* 第 1 抜差しの親指掛け（U 字） */
  rod(
    curve([
      [302, 164, Z.s1],
      [301.9, 176, Z.s1],
      [302.6, 187, Z.s1],
      [306, 196, Z.s1],
      [312.6, 201.6, Z.s1],
      [320.3, 203.4, Z.s1],
      [328, 201.6, Z.s1],
      [334.6, 196, Z.s1],
      [338, 187, Z.s1],
      [338.7, 176, Z.s1],
      [338.6, 164, Z.s1],
    ]),
    2.6,
  );
  rod(line([320.3, 203, Z.s1], [320.3, 210, Z.s1], 3), 3.4);
  foot([320.3, 209.4, Z.s1], [0, -1, 0], 10, 4);
  /* 第 3 抜差しの指輪 */
  {
    const c: V3 = [519, 177.6, Z.s3],
      R = 18.4;
    M.grid(
      Array.from({ length: 49 }, (_, i) => {
        const t = (i * Math.PI) / 24,
          e: V3 = [Math.cos(t), Math.sin(t), 0];
        return Array.from({ length: 17 }, (_, j) => {
          const f = (j * Math.PI) / 8,
            n: V3 = [e[0] * Math.cos(f), e[1] * Math.cos(f), Math.sin(f)];
          return {
            p: [c[0] + e[0] * R + n[0] * 2, c[1] + e[1] * R + n[1] * 2, c[2] + n[2] * 4.2] as V3,
            n: unit([n[0] / 2, n[1] / 2, n[2] / 4.2]),
          };
        });
      }),
      MAT.silver,
    );
    foot([519, 198.6, Z.s3], [0, -1, 0], 17, 5.5);
  }
  /* 第 3 抜差しの止めの棒（主管抜差しの外管の金具から下の管へ） */
  rod(line([682, 153, Z.lp], [682, 163, Z.lp - 1], 4), 5);
  rod(line([682, 163, Z.lp - 1], [681, 222, Z.main + 1], 8), 2.4);
  rod(line([681, 219, Z.main + 1], [681, 229.6, Z.main], 4), 4.4);
  /* 第 3 抜差しの管の間の止め */
  for (const x of [599.5, 624.5]) rod(line([x, 218.8, Z.s3 - 3], [x, 229.8, Z.s3 - 3], 4), 3.2);
  /* 主管抜差しのウォーターキー */
  M.lathe(
    [722, 247, Z.main],
    D,
    [
      [0, 6],
      [2, 7.4],
      [7, 7.4],
      [8.4, 6],
      [8.4, 0],
    ],
    MAT.silver,
  );
  M.lathe(
    [722, 244.6, Z.main],
    D,
    [
      [0, 5.6],
      [2.4, 5.6],
    ],
    MAT.cork,
  );
  rod(
    curve([
      [722, 253.4, Z.main],
      [733, 251, Z.main + 2],
      [743.5, 243.4, Z.main + 4],
      [753, 232, Z.main + 7],
      [761.6, 218, Z.main + 9],
      [767, 205, Z.main + 10],
      [768.4, 196, Z.main + 10],
    ]),
    (p) => (p[1] < 214 ? 3.6 : 2.6),
  );
  /* 曲がりにろう付けした軸の台（2 枚の耳）と、軸 */
  for (const z of [Z.main - 1.5, Z.main + 8.5])
    M.plate(
      [
        [732.5, 236.5],
        [739, 230],
        [746.4, 240.6],
        [746.8, 244.4],
        [743.4, 246.8],
        [740, 245.6],
      ],
      z - 1.3,
      z + 1.3,
      MAT.silver,
    );
  M.lathe(
    [743.4, 243.4, Z.main - 4],
    [0, 0, 1],
    [
      [0, 0],
      [0, 2.6],
      [15.5, 2.6],
      [15.5, 0],
    ],
    MAT.silver,
  );
  /* 主管抜差しの下の管の下のねじ */
  M.lathe(
    [562, 249.6, Z.main],
    D,
    [
      [0, 3],
      [3, 3],
      [3, 6.4],
      [7, 6.4],
      [7, 0],
    ],
    MAT.silver,
  );
  return M.build();
}
