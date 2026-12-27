/**
 * 弦の図の動かない部分（DOM に依存しない）: ケース・響板・駒・鉄骨・ピン・弦の振動しない部分と、打弦点のマークを SVG の文字列にする。
 * 形は駒の位置（弦の奥の端）から作るので、ピアノの大きさで弦長が変わっても崩れない。
 * - ケースと響板の外周は、駒からの高さを決めた点を通るなめらかな曲線。響板は 1 枚の面で、木目の向きをそろえる
 * - 鉄骨は 3 本の支柱で 4 区画に分け、低音側から 1 区画目は二重の縁と長穴 1 つ、2 区画目は長穴 2 つと縁の盛り上がった
 *   丸穴 2 つ、3 区画目はだんだん太くなる部分に丸穴 2 つ、4 区画目は二重の縁で穴なし。ボルトは外周の縁の上
 * - 弦は駒を越えて奥のヒッチピンまで延びる（その部分は振動しない）。駒は巻弦の短駒と、途切れない長駒
 * - 手前は鉄骨・チューニングピン 2 列（千鳥）・アグラフ（低音〜中音）・カポ（高音の 2 区画）
 * 座標は鍵盤と弦の図（keys.ts）の単位。y は下向き
 */

type Pt = readonly [number, number];

/** 弦の図の動かない部分を描く寸法（鍵の低い順） */
export interface SceneGeo {
  /** 鍵ごとの弦の横位置・駒の y（弦の奥の端）・打つ点の y */
  x: readonly number[];
  bridge: readonly number[];
  hit: readonly number[];
}

/** 弦の手前の端（アグラフ・カポ）の y と、手前の鉄骨の上端・下端 */
export const FRONT_Y = 252;
const BAND_Y0 = 250.7,
  BAND_Y1 = 264;
/** 左右の端: 鉄骨と響板の外周・ケースの下端・開口の左右の端 */
const XL = 5,
  XR = 995,
  CASE_Y = 266,
  OPEN_L = 8.5,
  OPEN_R = 991.5;
/** 支柱を置く所（左から何本目の弦の後ろか）。1 本目の左は巻弦の短駒、2 本目の左はアグラフ、右はカポ */
const STRUT_AT = [25, 51, 70];
/** 支柱の胴の半幅、開口の奥の縁の、駒の y からの距離 */
const HALF = 3,
  OPEN_GAP = 7;
/** ヒッチピン（駒より奥の弦の端）の、駒の y からの距離 */
export const PIN_GAP = 12;
/** チューニングピン（手前の弦の端）の y。隣どうしで前後に互い違い */
export const TUNE_Y = [256.5, 261] as const;
const tuneY = (i: number): number => TUNE_Y[i % 2];
/** ヒッチピンの台の奥の縁の、駒の y からの距離・外周の縁の幅・中間の桟の半幅・桟と長穴の間 */
const RAIL = 19,
  FL = 6.5,
  RIB = 2.2,
  GAP = 2.6;
/** ケースを響板の外周から外へ出す幅と、鉄骨を響板の縁より外へ張り出す幅 */
const CASE_OUT = 5.4,
  PLATE_OUT = 1.8;
/** 4 区画目のボルトを並べる右の端 */
const BOLT_R = 962;
/** ダンパーのフェルトの、打つ点からの隙間と長さ */
export const DMP_GAP = 4,
  DMP_LEN = 11;

/**
 * 響板の外周の奥の縁を通す点: [x, 駒の y からの高さ]。左の辺の上の点から右の辺の上の点まで。
 * 1 区画目は一定の幅（約 30）、2 区画目から太り始め、3 区画目の終わりで約 47 に届き、4 区画目はその太さのまま高音の角へ回る
 */
const CTRL: Pt[] = [
  [5, -12.73],
  [5.6, 9.32],
  [10, 22.67],
  [24, 30.28],
  [60, 35.65],
  [130, 37.06],
  [200, 37.56],
  [285, 39.01],
  [350, 41.88],
  [430, 43.87],
  [500, 46.75],
  [578, 49.15],
  [680, 52.0],
  [790, 53.93],
  [880, 54.04],
  [940, 49.98],
  [975, 39.28],
  [991.5, 19.67],
  [995, -2.15],
];

/** 座標の数字（小数 1 桁、末尾の 0 は省く） */
const f = (v: number): string => {
  const s = v.toFixed(1);
  return s === '-0.0' || s === '0.0' ? '0' : s.endsWith('.0') ? s.slice(0, -2) : s;
};
const poly = (pl: readonly Pt[]): string => pl.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');

/* ---------- 曲線の道具 ---------- */
/** Catmull-Rom の曲線を細かい折れ線にする（両端の点は繰り返す） */
function catmull(pts: readonly Pt[], n = 24): Pt[] {
  const out: Pt[] = [],
    P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t,
        c = (j: 0 | 1) =>
          0.5 *
          (2 * p1[j] +
            (-p0[j] + p2[j]) * t +
            (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
            (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** 折れ線の点を、およそ step ごとに間引く */
function resample(pl: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = [pl[0]];
  let acc = 0;
  for (let i = 1; i < pl.length; i++) {
    acc += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
    if (acc >= step) {
      out.push(pl[i]);
      acc = 0;
    }
  }
  const last = pl[pl.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** 折れ線を、進む向きの左（左の辺を上り、奥を右へ、右の辺を下る順なら外側）へ d ずらす */
function offset(pl: readonly Pt[], d: number): Pt[] {
  return pl.map((p, i) => {
    const a = pl[Math.max(i - 1, 0)],
      b = pl[Math.min(i + 1, pl.length - 1)],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = Math.hypot(dx, dy) || 1;
    return [p[0] + (d * dy) / L, p[1] - (d * dx) / L];
  });
}

/** 折れ線の、横位置 x でのいちばん奥（上）の y。交わらなければ NaN */
function yAt(pl: readonly Pt[], x: number): number {
  let best = Number.NaN;
  for (let i = 1; i < pl.length; i++) {
    const [ax, ay] = pl[i - 1],
      [bx, by] = pl[i];
    if (Math.min(ax, bx) <= x && x <= Math.max(ax, bx) && ax !== bx) {
      const y = ay + ((by - ay) * (x - ax)) / (bx - ax);
      if (!(y >= best)) best = y;
    }
  }
  return best;
}

/** 横位置 x0〜x1 を、およそ step ごとに分けた点の x */
function steps(x0: number, x1: number, step = 4): number[] {
  const n = Math.max(2, Math.trunc((x1 - x0) / step));
  return Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n);
}

/** 関数 fn の x0〜x1 の線 */
const line = (fn: (x: number) => number, x0: number, x1: number): string =>
  `M${poly(steps(x0, x1).map((x) => [x, fn(x)] as const))}`;

/** 中心 (x, y)・半径 r の円を、path の部分路にする（evenodd で穴を抜く） */
const circ = (x: number, y: number, r: number): string =>
  `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;

/** 点を並べる path（長さ 0 の線を丸い端で描く。太さが直径） */
const dots = (pts: readonly Pt[]): string => pts.map(([x, y]) => `M${f(x)} ${f(y)}h0`).join('');

/* ---------- 図 ---------- */
/** 弦の図の動かない部分。back は弦より奥（下に描く）、front は弦より手前（弦の上に描く）の SVG */
export function sceneSvg(g: Pick<SceneGeo, 'x' | 'bridge'>): { back: string; front: string } {
  const n = g.x.length,
    S: Pt[] = g.x.map((x, i) => [x, g.bridge[i]]);
  /** 駒の y（弦の点を直線でつなぎ、端は外挿） */
  const bridge = (x: number): number => {
    let i = 0;
    while (i < n - 2 && x > S[i + 1][0]) i++;
    const [x0, y0] = S[i],
      [x1, y1] = S[i + 1];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
  const struts = STRUT_AT.map((k) => (g.x[k - 1] + g.x[k]) / 2),
    [s1, s2, s3] = struts;

  /* 響板の外周（= 鉄骨の外周の基準）・ケース・鉄骨の外周 */
  const ctrl: Pt[] = CTRL.map(([x, h]) => [x, bridge(x) - h]);
  const [xl, yl] = ctrl[0],
    [xr, yr] = ctrl[ctrl.length - 1];
  const board = resample(
    [
      [xl, BAND_Y1],
      ...catmull([[xl, yl + 30], ...ctrl, [xr, yr + 30]]).filter(
        (p) => !((p[0] === xl && p[1] > yl) || (p[0] === xr && p[1] > yr)),
      ),
      [xr, BAND_Y1],
    ],
    1.6,
  );
  const side = board.filter((p) => p[1] < BAND_Y1),
    cs = offset(side, CASE_OUT),
    caseLine: Pt[] = [[cs[0][0], CASE_Y], ...cs, [cs[cs.length - 1][0], CASE_Y]];
  const ps = offset(side, PLATE_OUT).filter((p) => p[1] < 246),
    plateLine: Pt[] = [
      [XL, BAND_Y1],
      [XL, 251.5],
      [ps[0][0], 247],
      ...ps,
      [ps[ps.length - 1][0], 247],
      [XR, 251.5],
      [XR, BAND_Y1],
    ];
  const top = plateLine.filter((p) => p[1] < 246),
    po = (x: number) => yAt(top, x),
    rail = (x: number) => bridge(x) - RAIL,
    /* 外周の縁の内側の線（尾と高音の角では辺に沿って回り込む） */
    inner = offset(top, -FL),
    flange = (x: number) => yAt(inner, x),
    h = (x: number) => rail(x) - flange(x);

  /* 開口（支柱の間の 4 つの区画）。奥の縁は駒の y − OPEN_GAP、手前の縁は y 250。四隅を丸める */
  const comps: Pt[] = [
    [OPEN_L, s1 - HALF],
    [s1 + HALF, s2 - HALF],
    [s2 + HALF, s3 - HALF],
    [s3 + HALF, OPEN_R],
  ];
  const opening = ([x0, x1]: Pt, rt = 3, rb = 4): string => {
    const ot = (x: number) => bridge(x) - OPEN_GAP,
      mid = S.filter(([x]) => x0 + 1 < x && x < x1 - 1).map(([x]) => [x, ot(x)] as const);
    return (
      `M${f(x0)} ${f(ot(x0) + rt)}Q${f(x0)} ${f(ot(x0))} ${f(x0 + rt)} ${f(ot(x0 + rt))}L${poly(mid)}` +
      `L${f(x1 - rt)} ${f(ot(x1 - rt))}Q${f(x1)} ${f(ot(x1))} ${f(x1)} ${f(ot(x1) + rt)}` +
      `V${f(250 - rb)}Q${f(x1)} 250 ${f(x1 - rb)} 250H${f(x0 + rb)}Q${f(x0)} 250 ${f(x0)} ${f(250 - rb)}Z`
    );
  };

  /* 奥の鉄骨の長穴・丸穴とボルト */
  const slots: Pt[] = [],
    holeX: number[] = [],
    bolts: number[] = [];
  /* 1 区画目: 長穴 1 つ。左の端は尾の角の詰まった所まで */
  let x0 = 20;
  while (x0 < s1 && h(x0) < 6.5) x0++;
  slots.push([x0 + 4, s1 - HALF - GAP]);
  bolts.push(x0);
  /* 2 区画目: 支柱の間を 4 等分し、低音側の 2 つに長穴、高音側の 2 つに丸穴。ボルトは桟の先と丸穴の間 */
  const a2 = s1 + HALF,
    b2 = s2 - HALF,
    cells = [0, 1, 2, 3].map((i) => [a2 + ((b2 - a2) * i) / 4, a2 + ((b2 - a2) * (i + 1)) / 4] as const);
  slots.push([cells[0][0] + GAP, cells[0][1] - RIB - GAP], [cells[1][0] + RIB + GAP, cells[1][1] - RIB - GAP]);
  holeX.push((cells[2][0] + cells[2][1]) / 2, (cells[3][0] + cells[3][1]) / 2);
  bolts.push(cells[1][0], cells[2][0], cells[3][0]);
  /* 3 区画目: だんだん太くなる部分に丸穴 2 つ。ボルトは穴の間 */
  holeX.push(s2 + (s3 - s2) * 0.25, s2 + (s3 - s2) * 0.75);
  bolts.push((s2 + s3) / 2);
  /* 4 区画目: 穴なし。ボルトは縁に沿って等間隔。支柱の先にもボルト */
  bolts.push(...[1, 2, 3].map((i) => s3 + ((BOLT_R - s3) * i) / 3), ...struts);
  /* 丸穴の径は、その場の段の高さに合わせる */
  const holes = holeX.map((x) => [x, (rail(x) + flange(x)) / 2, Math.min(10, 0.5 * h(x) - 4.2)] as const);

  const slotPath = ([x0, x1]: Pt): string => {
    const r0 = Math.min(3.5, h(x0) / 2),
      r1 = Math.min(3.5, h(x1) / 2),
      n = Math.max(2, Math.trunc((x1 - x0 - r0 - r1) / 4)),
      xs = Array.from({ length: n + 1 }, (_, i) => x0 + r0 + ((x1 - r1 - x0 - r0) * i) / n),
      tp = xs.map((x) => [x, flange(x)] as const),
      bt = xs.map((x) => [x, rail(x)] as const).reverse();
    return (
      `M${f(x0)} ${f(flange(x0) + r0)}Q${f(x0)} ${f(flange(x0))} ${f(xs[0])} ${f(tp[0][1])}L${poly(tp)}` +
      `Q${f(x1)} ${f(flange(x1))} ${f(x1)} ${f(flange(x1) + r1)}V${f(rail(x1) - r1)}Q${f(x1)} ${f(rail(x1))} ${f(bt[0][0])} ${f(bt[0][1])}L${poly(bt)}` +
      `Q${f(x0)} ${f(rail(x0))} ${f(x0)} ${f(rail(x0) - r0)}Z`
    );
  };
  const plate =
    `M${poly(plateLine)}Z` +
    comps.map((c) => opening(c)).join('') +
    slots.map(slotPath).join('') +
    holes.map(([x, y, r]) => circ(x, y, r)).join('');

  /* 二重の縁（ヒッチピンの台の奥の縁と外周の縁）: 長穴のない所だけに引き、長穴の上下の縁へつなぐ。
     尾の側は長穴の縁がそのまま二重の縁になるので引かない。高音の角では 2 本の線が出会う所を丸める */
  let xa = 20;
  while (xa < XR && h(xa) < 4) xa += 0.5;
  let xb = 985;
  while (xb > XL && h(xb) < 4) xb -= 0.5;
  const stretches: Pt[] = [];
  let cur = xa;
  for (const [e0, e1] of slots) {
    const r0 = Math.min(3.5, h(e0) / 2),
      r1 = Math.min(3.5, h(e1) / 2);
    stretches.push([cur, e0 + r0]);
    cur = e1 - r1;
  }
  stretches.push([cur, xb]);
  const [ra] = stretches[stretches.length - 1];
  let xc = ra;
  while (xc < XR && h(xc + 0.25) > 0) xc += 0.25;
  /* 外周の縁の線は xe まで、台の縁の線は xt から。角を丸めてつなぐ */
  const xe = xc - 3.5,
    xt = xc - 9;
  const dbl =
    stretches
      .slice(1, -1)
      .filter(([a, b]) => b - a > 1)
      .map(([a, b]) => line(flange, a, b) + line(rail, a, b))
      .join('') +
    `M${poly(steps(ra, xe).map((x) => [x, flange(x)] as const))}` +
    `Q${f(xc)} ${f(rail(xc))} ${f(xt)} ${f(rail(xt))}` +
    `L${poly(
      steps(ra, xt)
        .map((x) => [x, rail(x)] as const)
        .reverse(),
    )}`;
  const ridge = comps.map(([a, b]) => line((x) => rail(x) + 1.2, a + 3, b - 3)).join('');

  /* 支柱 3 本（胴・縁・稜線の光）。縁の線は外周の縁まで通す */
  let st = '',
    se = '',
    sh = '';
  for (const xs of struts) {
    const yt = bridge(xs) - OPEN_GAP,
      a = xs - HALF,
      b = xs + HALF;
    st += `M${f(a)} ${f(yt - 4)}V239Q${f(a)} 246 ${f(xs - 5)} 251H${f(xs + 5)}Q${f(b)} 246 ${f(b)} 239V${f(yt - 4)}Z`;
    se +=
      `M${f(a)} ${f(flange(a) + 0.4)}V239Q${f(a)} 246 ${f(xs - 5)} 250.5` +
      `M${f(b)} ${f(flange(b) + 0.4)}V239Q${f(b)} 246 ${f(xs + 5)} 250.5`;
    sh += `M${f(xs - 1.1)} ${f(flange(xs) + 1)}V244`;
  }
  const rings = (dr: number) =>
    holes.map(([x, y, r]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r + dr)}"/>`).join('');
  const boltSvg = bolts
    .sort((a, b) => a - b)
    .map((x) => `<circle cx="${f(x)}" cy="${f(po(x) + FL / 2)}" r="1.5"/>`)
    .join('');

  /* 駒: 巻弦の短駒と長駒（各弦の奥の端を通り、両端を 4 だけ延ばす） */
  const span = (lo: number, hi: number): string => {
    const xa = g.x[lo] - 4,
      xb = g.x[hi] + 4;
    return `M${poly([[xa, bridge(xa)], ...S.slice(lo, hi + 1), [xb, bridge(xb)]])}`;
  };
  const br = span(0, STRUT_AT[0] - 1) + span(STRUT_AT[0], n - 1);

  /* 木目（全体で同じ傾き） */
  let grain = '';
  for (let c = -230; c < 270; c += 34) grain += `M0 ${c}L1000 ${f(c + 240)}`;

  const all = [...Array(n).keys()];
  const back =
    `<path class="pno-case" d="M${poly(caseLine)}Z"/>` +
    `<path class="pno-board" d="M${poly(board)}Z"/>` +
    `<clipPath id="pno-clip"><path d="M${poly(board)}Z"/></clipPath>` +
    `<path class="pno-grain" clip-path="url(#pno-clip)" d="${grain}"/>` +
    `<g class="pno-br"><path class="pno-br0" transform="translate(0 3)" d="${br}"/><path class="pno-br1" d="${br}"/>` +
    `<path class="pno-br2" d="${br}"/><path class="pno-br3" transform="translate(0 2)" d="${br}"/></g>` +
    `<path class="pno-plate" d="${plate}"/>` +
    `<path class="pno-dbl" d="${dbl}"/>` +
    `<path class="pno-ridge" d="${ridge}"/>` +
    `<g class="pno-rh">${rings(1.7)}</g><g class="pno-re">${rings(2.9)}</g>` +
    `<path class="pno-strut" d="${st}"/><path class="pno-se" d="${se}"/><path class="pno-sh" d="${sh}"/>` +
    `<g class="pno-bolt">${boltSvg}</g>` +
    `<path class="pno-pin pno-hitch" d="${dots(S.map(([x, y]) => [x, y - PIN_GAP]))}"/>` +
    `<path class="pno-dead" d="${S.map(([x, y]) => `M${f(x)} ${f(y - PIN_GAP)}V${f(y)}`).join('')}"/>` +
    `<rect class="pno-band" x="${XL}" y="${BAND_Y0}" width="${XR - XL}" height="${f(BAND_Y1 - BAND_Y0)}"/>` +
    `<path class="pno-bandl" d="M${XL} ${BAND_Y0}V${BAND_Y1}H${XR}V${BAND_Y0}"/>` +
    `<path class="pno-pin pno-tune" d="${dots(all.map((i) => [g.x[i], tuneY(i)]))}"/>` +
    `<path class="pno-agr" d="${dots(all.filter((i) => i < STRUT_AT[1]).map((i) => [g.x[i], FRONT_Y]))}"/>` +
    `<path class="pno-capo" d="M${f(s2 + HALF)} ${FRONT_Y}H${f(s3 - HALF)}M${f(s3 + HALF)} ${FRONT_Y}H${f(OPEN_R - HALF)}"/>` +
    `<path class="pno-capohi" d="M${f(s2 + HALF)} 254.2H${f(s3 - HALF)}M${f(s3 + HALF)} 254.2H${f(OPEN_R - HALF)}"/>` +
    `<path class="pno-dead pno-dead2" d="${all.map((i) => `M${f(g.x[i])} ${FRONT_Y}V${tuneY(i)}`).join('')}"/>`;
  /* 弦の上に描く: 駒ピン（弦の奥の端） */
  const front = `<path class="pno-pin pno-head" d="${dots(S)}"/><path class="pno-head2" d="${dots(S)}"/>`;
  return { back, front };
}

/** 打弦点のマーク（ダンパーより上に描く） */
export const hitDots = (g: Pick<SceneGeo, 'x' | 'hit'>): string =>
  `<path class="pno-ham" d="${dots(g.x.map((x, i) => [x, g.hit[i]]))}"/>`;
