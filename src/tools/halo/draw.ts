/**
 * 結晶の中の光路の図の絵: 透き通った氷の結晶に、幅のある白い光を通す。光は波長ごとに同じ面の順で屈折させ、
 * 出た後の色の広がりだけを SPREAD 倍に広げる（順と向きは計算のまま）
 */
import type { FigRay } from './figure';
import { type Box, flock } from './flock';
import { add, dot, iceCells, type Plane, type RGB, reflect, refract, unit, viewFrom } from './ice';
import { N550, type V3 } from './labels';
import { nIce, type Population } from './trace';

export const SPREAD = 4;
/** 見る方位。光源の側面に近く回り込み、低い光源の光も上から来るように見せる */
const AZ = (-76 * Math.PI) / 180;
/** 斜め上からの見方（平行投影） */
export const V = viewFrom(AZ, (17 * Math.PI) / 180);
type P2 = [number, number];
/** スマホの文字の大きさ（viewBox の単位。style.css の 412 px 用と合わせる） */
const EM = 19;
/** 束を分ける波長 [nm] の数と、両端 */
const BANDS = 12,
  RED = 690,
  VIOLET = 415;
/** 波長の番号 i（0 が赤）の色。12 本を重ねると白に近づく */
function bandCol(i: number): string {
  const x = i / (BANDS - 1),
    g = (c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
  return `rgb(${[g(0.14, 0.27) + 0.42 * g(1, 0.2), 0.86 * g(0.47, 0.27), 1.05 * g(0.82, 0.25)].map((v) => Math.round(120 * Math.min(1, v))).join(' ')})`;
}
const f1 = (v: number) => String(Math.round(v * 10) / 10);
const hex = (c: RGB) =>
  `#${c
    .map((x) =>
      Math.round(255 * Math.min(1, Math.max(0, x)) ** (1 / 2.2))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + t * (b[0] - a[0]),
  a[1] + t * (b[1] - a[1]),
  a[2] + t * (b[2] - a[2]),
];
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 点 q0 から入った波長 1 つの光の道筋。面の外へ出るか、途中で全反射するなら null */
function follow(
  R: FigRay,
  planes: Map<number, Plane>,
  off: V3,
  n: number,
  slack = 1e-6,
): { pts: V3[]; dir: V3 } | null {
  const hit = (p: V3, d: V3, f: Plane): V3 => add(p, d, (f.h - dot(f.n, p)) / dot(f.n, d)),
    ok = (p: V3) => [...planes.values()].every((f) => dot(f.n, p) < f.h + slack),
    first = planes.get(R.path[0]);
  if (!first) return null;
  const pts = [hit(add(R.pts[0], off), R.inDir, first)];
  if (!ok(pts[0])) return null;
  if (R.path.length === 1) return { pts, dir: reflect(R.inDir, first.n) };
  let d = refract(R.inDir, first.n, 1 / n);
  if (!d) return null;
  for (let i = 1; i < R.path.length; i++) {
    const f = planes.get(R.path[i]);
    if (!f || dot(f.n, d) <= 0) return null;
    const p = hit(pts[pts.length - 1], d, f);
    if (!ok(p)) return null;
    pts.push(p);
    if (i < R.path.length - 1) d = reflect(d, f.n);
    else {
      const o = refract(d, [-f.n[0], -f.n[1], -f.n[2]], n);
      if (!o) return null;
      return { pts, dir: o };
    }
  }
  return null;
}

/** 点の集まりを囲む多角形。縦に並ぶ点の順が計算の末尾の桁で入れ替わらないよう、丸めてから並べる */
function hull(p: P2[]): P2[] {
  const s = p
      .map((v): P2 => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    x = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    half = (q: P2[]) => {
      const h: P2[] = [];
      for (const v of q) {
        while (h.length > 1 && x(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop();
        h.push(v);
      }
      h.pop();
      return h;
    };
  return [...half(s), ...half(s.reverse())];
}

/** 図の SVG（viewBox 0 0 560 380）の中身。背景（flock.ts の backdrop）は別に置く。small は全画面の左下の小さな図（粒と文字を省き、番号を大きくする） */
export function figureSvg(R: FigRay, pop: Population, moon: boolean, small = false): string {
  const W = 560,
    H = 380;
  let rad = 0;
  for (const v of R.verts) rad = Math.max(rad, Math.hypot(v[0], v[1], v[2]));
  const k = 124 / rad,
    cx = W / 2,
    cy = H / 2 + 4,
    pr = (v: V3): P2 => [cx + k * dot(v, V.rt), cy - k * dot(v, V.up)],
    s2 = (p: P2) => `${f1(p[0])} ${f1(p[1])}`,
    line = (p: P2[]) => `M${p.map(s2).join('L')}`;
  const planes = new Map(R.faces.map((f) => [f.id, { n: f.n, h: dot(f.n, f.c) }])),
    list = [...planes.values()],
    front = new Map(R.faces.map((f) => [f.id, dot(f.n, V.cam) > 0]));

  /* ---- 周りの明るさ: 上の大きな柔らかい光・光源の側の光・下の暗がり ---- */
  const toSun: V3 = [-R.inDir[0], -R.inDir[1], -R.inDir[2]],
    soft = unit(add(add(V.up, V.rt, -0.75), V.cam, 0.35)),
    rimL = unit(add(add(V.rt, V.up, 0.2), V.cam, -0.5)),
    back: V3 = [-V.cam[0], -V.cam[1], -V.cam[2]],
    lampL = unit(add(add(back, V.rt, -0.62), V.up, 0.12)),
    lampR = unit(add(add(back, V.rt, 0.8), V.up, -0.35)),
    env = (d: V3, p: V3): RGB => {
      const q = unit(add(d, p, 0.6 / rad)),
        c = mix([0.03, 0.09, 0.2], [0.26, 0.44, 0.6], step(-0.75, 0.6, dot(q, V.up))),
        a = step(0.62, 0.97, dot(q, soft)) * 0.75,
        b = step(0.8, 0.98, dot(q, rimL)) * 0.5,
        l = step(0.86, 0.985, dot(q, lampL)) * 0.32,
        r = step(0.9, 0.99, dot(q, lampR)) * 0.22,
        s = step(0.86, 0.99, dot(q, toSun)) * 0.55,
        x = a + b + l + r;
      return [c[0] + 0.62 * x + s, c[1] + 0.84 * x + 0.8 * s, c[2] + x + 0.5 * s];
    };
  const cells = iceCells(list, V, env, [0.62, 0.82, 0.9], 2);
  let defs = '',
    body = '';
  cells.forEach((c, i) => {
    const sc = (p: P2): P2 => [cx + k * p[0], cy - k * p[1]],
      a = sc(c.from),
      b = sc(c.to);
    /* 両端の色の差が目に見えない面は単色にし、作り直す要素を減らす */
    if (c.c0.every((v, j) => Math.abs(v ** (1 / 2.2) - c.c1[j] ** (1 / 2.2)) < 0.03)) {
      const col = hex(mix(c.c0, c.c1, 0.5));
      body += `<path d="${line(c.poly.map(sc))}Z" fill="${col}" stroke="${col}"/>`;
      return;
    }
    defs += `<linearGradient id="xc${i}" gradientUnits="userSpaceOnUse" x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}"><stop stop-color="${hex(c.c0)}"/><stop offset="1" stop-color="${hex(c.c1)}"/></linearGradient>`;
    body += `<path d="${line(c.poly.map(sc))}Z" fill="url(#xc${i})" stroke="url(#xc${i})"/>`;
  });

  /* ---- 辺 ---- */
  const seen = new Set<string>();
  let edges = '',
    hidden = '',
    hitF = '',
    hitB = '';
  for (const f of R.faces) {
    const q = f.poly.map((i) => pr(R.verts[i]));
    if (R.path.includes(f.id)) {
      if (front.get(f.id)) hitF += `${line(q)}Z`;
      else hitB += `${line(q)}Z`;
    }
    f.poly.forEach((a, j) => {
      const b = f.poly[(j + 1) % f.poly.length],
        key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) return;
      seen.add(key);
      const o = R.faces.find((g) => g !== f && g.poly.includes(a) && g.poly.includes(b)),
        s = line([pr(R.verts[a]), pr(R.verts[b])]);
      if (front.get(f.id) || (o && front.get(o.id))) edges += s;
      else hidden += s;
    });
  }
  const sil = line(hull(R.verts.map(pr)));

  /* ---- 水平面の円（奥の半分は結晶の後ろ） ---- */
  const hr = rad * 1.42;
  let far = '',
    near = '';
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI + AZ + Math.PI / 2,
      p = pr([hr * Math.cos(t), hr * Math.sin(t), 0]),
      q = pr([-hr * Math.cos(t), -hr * Math.sin(t), 0]);
    far += (i ? 'L' : 'M') + s2(p);
    near += (i ? 'L' : 'M') + s2(q);
  }

  /* ---- 光: 太さのある束を、縁の 12 本の光線で囲む ---- */
  const e1 = unit(Math.abs(R.inDir[2]) < 0.9 ? [-R.inDir[1], R.inDir[0], 0] : [1, 0, 0]),
    e2: V3 = [
      R.inDir[1] * e1[2] - R.inDir[2] * e1[1],
      R.inDir[2] * e1[0] - R.inDir[0] * e1[2],
      R.inDir[0] * e1[1] - R.inDir[1] * e1[0],
    ];
  const ring = (n: number, w: number, slack?: number) =>
    Array.from({ length: 12 }, (_, i) => {
      const t = (i / 12) * 2 * Math.PI;
      return follow(
        R,
        planes,
        add([w * Math.cos(t) * e1[0], w * Math.cos(t) * e1[1], w * Math.cos(t) * e1[2]], e2, w * Math.sin(t)),
        n,
        slack,
      );
    });
  let w = 0.024 * rad;
  const pass = () => ring(N550, w).filter((r) => r !== null);
  while (w > 0.012 * rad && pass().length < 12) w *= 0.86;
  /* 面をかすめて入る光は、面の上で広がって結晶からはみ出す。束の半分以上が通るまで細くする */
  while (w > 1e-4 * rad && pass().length < 8) w *= 0.7;
  const mid = pass(),
    p0 = R.pts[0],
    pl = R.pts[R.pts.length - 1];
  /* 画面の内側で止める長さ */
  const reach = (from: V3, d: V3, max: number, m: number): number => {
    const a = pr(from),
      b = pr(add(from, d));
    let t = max;
    for (const [x, dx, lo, hi] of [
      [a[0], b[0] - a[0], m, W - m],
      [a[1], b[1] - a[1], m, H - m - (small ? 0 : 38)],
    ]) {
      if (dx > 1e-9) t = Math.min(t, (hi - x) / dx);
      if (dx < -1e-9) t = Math.min(t, (lo - x) / dx);
    }
    return Math.max(t, 0.4 * rad);
  };
  const li = reach(p0, [-R.inDir[0], -R.inDir[1], -R.inDir[2]], 3 * rad, 26),
    lo = reach(pl, R.outDir, 3 * rad, 30),
    a0 = add(p0, R.inDir, -li),
    b1 = add(pl, R.outDir, lo);
  const grad = (id: string, a: V3, b: V3, col: string, o0: number, o1: number) => {
    const p = pr(a),
      q = pr(b);
    defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(q[0])}" y2="${f1(q[1])}"><stop stop-color="${col}" stop-opacity="${o0}"/><stop offset="1" stop-color="${col}" stop-opacity="${o1}"/></linearGradient>`;
  };
  const tube = (a: V3[], b: V3[]) => `${line(hull([...a, ...b].map(pr)))}Z`,
    starts = mid.map((r) => r.pts[0]);
  grad('xbi', a0, p0, '#fff3cf', 0, 0.62);
  const beamIn = `<path fill="url(#xbi)" d="${tube(
    starts.map((p) => add(p, R.inDir, -li - dot(add(p, p0, -1), R.inDir))),
    starts,
  )}"/>`;
  let beamMid = '';
  for (let i = 1; i < R.pts.length; i++)
    beamMid += `<path fill="#fff6dc" fill-opacity=".34" d="${tube(
      mid.map((r) => r.pts[i - 1]),
      mid.map((r) => r.pts[i]),
    )}"/>`;
  let beamOut = '';
  /* 波長の区切りごとの光線（隣り合う 2 つで 1 色を囲む）と、束の先をそろえた終わりの点 */
  const edge = Array.from({ length: BANDS + 1 }, (_, j) =>
    ring(nIce(RED + ((VIOLET - RED) * j) / BANDS), w, 0.06 * rad)
      .filter((x) => x !== null)
      .map((x) => {
        const p = x.pts[x.pts.length - 1],
          d = unit(add(R.outDir, add(x.dir, R.outDir, -1), SPREAD));
        return { p, e: add(p, d, lo * 1.05 - dot(add(p, pl, -1), R.outDir)) };
      }),
  );
  for (let i = 0; i < BANDS; i++) {
    const r = [...edge[i], ...edge[i + 1]];
    if (r.length < 14) continue;
    beamOut += `<path data-i="${i}" fill="${bandCol(i)}" fill-opacity=".85" d="${tube(
      r.map((x) => x.p),
      r.map((x) => x.e),
    )}"/>`;
  }
  /* 平行な面から出る光は色が分かれない */
  const lit = edge.filter((r) => r.length),
    [red, violet] = [lit[0]?.[0], lit[lit.length - 1]?.[0]],
    colored = !!red && !!violet && dot(unit(add(red.e, red.p, -1)), unit(add(violet.e, violet.p, -1))) < 0.99999;
  const head = (from: V3, to: V3, sz: number) => {
    const A = pr(from),
      B = pr(to),
      dx = B[0] - A[0],
      dy = B[1] - A[1],
      L = Math.hypot(dx, dy) || 1,
      ux = dx / L,
      uy = dy / L;
    return `${line([B, [B[0] - sz * ux + sz * 0.5 * uy, B[1] - sz * uy - sz * 0.5 * ux], [B[0] - sz * ux - sz * 0.5 * uy, B[1] - sz * uy + sz * 0.5 * ux]])}Z`;
  };
  const hs = small ? 24 : 13,
    rayIn = `<g class="hl-glow">${beamIn}</g><path class="xin" d="${line([a0, p0].map(pr))}"/><path class="xar1" d="${head(a0, add(a0, R.inDir, li * 0.4), hs)}"/>`,
    tip = add(pl, R.outDir, lo),
    rayOut = `<g class="hl-glow">${beamOut}</g><path class="xout" d="${line([pl, tip].map(pr))}"/><path class="xar" d="${head(pl, tip, hs)}"/>`,
    inFront = front.get(R.path[0]),
    outFront = front.get(R.path[R.path.length - 1]);

  /* ---- 板が回る軸（ローウィッツの姿勢）: 結晶の外へ延ばした線と、回る向きの弧 ---- */
  const ax3 = R.axis && (dot(R.axis, V.cam) > 0 ? R.axis : ([-R.axis[0], -R.axis[1], -R.axis[2]] as V3)),
    axL = 1.42 * rad;
  let axFar = '',
    axNear = '',
    axIn = '',
    axEnds: P2[] = [],
    turn: P2[] = [];
  if (ax3) {
    const at = (t: number): V3 => [t * ax3[0], t * ax3[1], t * ax3[2]],
      /* 軸が結晶の面から出る所 */
      s = Math.min(...list.map((q) => (dot(q.n, ax3) > 1e-6 ? q.h / dot(q.n, ax3) : 1e9)));
    axEnds = [pr(at(axL)), pr(at(-axL))];
    axNear = `<path class="hl-axis" d="${line([pr(at(s)), axEnds[0]])}"/>`;
    axFar = `<path class="hl-axis" d="${line([pr(at(-s)), axEnds[1]])}"/>`;
    axIn = `<path class="hl-axis in" d="${line([pr(at(-s)), pr(at(s))])}"/>`;
    if (!small) {
      const u = unit([-ax3[1], ax3[0], 0]),
        v: V3 = [ax3[1] * u[2] - ax3[2] * u[1], ax3[2] * u[0] - ax3[0] * u[2], ax3[0] * u[1] - ax3[1] * u[0]],
        ring3 = Array.from({ length: 25 }, (_, i) => {
          const t = ((-60 + 12 * i) * Math.PI) / 180;
          return add(add(at(1.24 * rad), u, 0.17 * rad * Math.cos(t)), v, 0.17 * rad * Math.sin(t));
        });
      turn = ring3.map(pr);
      axNear += `<path class="hl-turn" d="${line(turn)}"/><path class="hl-axh" d="${head(ring3[22], ring3[24], 9)}"/>`;
    }
  }

  /* ---- 面の番号: 重ならない所へずらす ---- */
  const placed: P2[] = [],
    rays = [a0, ...R.pts, b1].map(pr),
    near2 = (p: P2) => {
      let m = 1e9;
      for (let i = 1; i < rays.length; i++) {
        const a = rays[i - 1],
          b = rays[i],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        m = Math.min(m, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
      }
      return m;
    };
  let nums = '';
  const c0 = pr([0, 0, 0]);
  const areaPx = (q: P2[]) =>
    Math.abs(q.reduce((s, p, i) => s + p[0] * q[(i + 1) % q.length][1] - p[1] * q[(i + 1) % q.length][0], 0)) / 2;
  const order = [...R.faces].sort((a, b) => Number(R.path.includes(b.id)) - Number(R.path.includes(a.id)));
  for (const f of order) {
    const on = R.path.includes(f.id),
      vis = front.get(f.id);
    if (!(vis || on) || (small && !on)) continue;
    const q = f.poly.map((i) => pr(R.verts[i])),
      c: P2 = [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length],
      thin = areaPx(q) < 1500,
      cand: P2[] = [c];
    if (!on && areaPx(q) < 500) continue;
    for (const v of q)
      for (const t of [0.2, 0.4, 0.55]) cand.push([c[0] + t * (v[0] - c[0]), c[1] + t * (v[1] - c[1])]);
    /* 光が通る面の番号は、光が当たる点の近くに置く */
    const at = on ? pr(R.pts[R.path.indexOf(f.id)]) : c;
    if (on)
      for (const t of small ? [30, 40] : [18, 25, 34])
        for (let i = 0; i < 16; i++)
          cand.push([at[0] + t * Math.cos((i * Math.PI) / 8), at[1] + t * Math.sin((i * Math.PI) / 8)]);
    if (thin) {
      const dx = c[0] - c0[0],
        dy = c[1] - c0[1],
        l = Math.hypot(dx, dy) || 1;
      for (const t of [18, 24])
        for (const s of [-24, 0, 24])
          cand.push([c[0] + (t * dx) / l - (s * dy) / l, c[1] + (t * dy) / l + (s * dx) / l]);
    }
    /* 面の縁から内側への距離（外なら負） */
    const turn = Math.sign(
        q.reduce((s, p, i) => s + p[0] * q[(i + 1) % q.length][1] - p[1] * q[(i + 1) % q.length][0], 0),
      ),
      inset = (p: P2) =>
        Math.min(
          ...q.map((a, i) => {
            const b = q[(i + 1) % q.length];
            return (
              (turn * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))) /
              (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1)
            );
          }),
        );
    let best = cand[0],
      bs = -1e9;
    for (const p of cand) {
      let s =
        (on ? -0.6 : -0.25) * Math.hypot(p[0] - at[0], p[1] - at[1]) +
        1.4 * Math.min(small ? 30 : 17, near2(p)) +
        1.5 * Math.max(-10, Math.min(9, inset(p)));
      for (const o of placed) s += 1.6 * Math.min(26, Math.hypot(p[0] - o[0], p[1] - o[1])) - 40;
      if (s > bs + 1e-6) {
        bs = s;
        best = p;
      }
    }
    placed.push(best);
    nums += `<text class="xn${on ? ' on' : ''}${vis ? '' : ' hl-back'}" x="${f1(best[0])}" y="${f1(best[1] + (small ? 10 : 5))}" text-anchor="middle">${f.id}</text>`;
  }

  /* ---- 文字と、粒が避ける範囲（スマホの大きい文字 19 px で測る） ---- */
  let words = '';
  const keep: Box[] = [
    [0, H - 36, 14 + 8 * EM, H],
    [W - 14 - 6.6 * EM, H - 36, W, H],
  ];
  if (!small) {
    const A0 = pr(a0),
      T = pr(tip),
      ax = Math.max(14, Math.min(W - 14, A0[0])),
      /* 「目へ」は矢印の先のまわりで、光にも番号にもいちばん重ならない所へ */
      fan = edge.flatMap((r, i) =>
        r.length && i % 2 === 0
          ? [0.5, 0.62, 0.75, 0.87, 1].map((t) => pr(add(r[0].p, add(r[0].e, r[0].p, -1), t)))
          : [],
      ),
      far2 = (x: number, y: number) =>
        Math.min(22, near2([x, y])) +
        Math.min(22, ...fan.map((p) => Math.hypot(p[0] - x, p[1] - y))) +
        Math.min(16, ...placed.map((p) => Math.hypot(p[0] - x, p[1] - y)));
    let bx = T[0],
      by = T[1] + 26,
      bs = -1e9;
    for (const q of [26, 34, 44, 56, 70, 86, 102]) {
      /* far2 は最大 60。これより離しても良くならなければ終える */
      if (bs >= 60 - 0.15 * q) break;
      for (let i = 0; i < 16; i++) {
        const x = T[0] + 1.15 * q * Math.cos((i * Math.PI) / 8),
          y = T[1] + q * Math.sin((i * Math.PI) / 8);
        if (x < 29.9 || x > W - 29.9 || y < 21.9 || y > H - 39.9) continue;
        const v = Math.min(far2(x - 14, y), far2(x + 14, y), far2(x, y)) - 0.15 * q;
        if (v > bs + 1e-6) {
          bs = v;
          bx = x;
          by = y;
        }
      }
    }
    const ay = Math.max(20, A0[1] - 14),
      end = ax > cx;
    keep.push([end ? ax - 4 * EM : ax, ay - EM, end ? ax : ax + 4 * EM, ay + 5], [bx - EM, by - 14, bx + EM, by + 9]);
    if (ax3) {
      /* 「回転の軸」は軸の手前の端のまわりで、光・番号・ほかの文字から最も離れる所へ */
      const xs = turn.map((p) => p[0]),
        ys = turn.map((p) => p[1]);
      keep.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      const hw = 2 * EM + 2,
        hit = (x: number, y: number) =>
          keep.some((b) => x + hw > b[0] - 3 && x - hw < b[2] + 3 && y + 9 > b[1] - 3 && y - 14 < b[3] + 3) ||
          placed.some((p) => Math.abs(p[0] - x) < hw + 14 && Math.abs(p[1] - y) < 24);
      const body2 = hull(R.verts.map(pr)),
        /* 結晶の上に載るか */
        onIce = (x: number, y: number) => {
          const side = body2.map((a, i) => {
            const b = body2[(i + 1) % body2.length];
            return Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
          });
          return side.every((v) => v === side[0]);
        };
      let tx = 0,
        ty = 0,
        ts = -1e9;
      for (const q of [22, 30, 40, 52, 66, 82, 100])
        for (let i = 0; i < 24; i++) {
          const x = axEnds[0][0] + (hw + 0.5 * q) * Math.cos((i * Math.PI) / 12),
            y = axEnds[0][1] + q * Math.sin((i * Math.PI) / 12);
          if (x < hw + 4 || x > W - hw - 4 || y < 22 || y > H - 48 || hit(x, y)) continue;
          const v =
            Math.min(
              ...[-hw, -hw / 2, 0, hw / 2, hw].map(
                (o) => Math.min(far2(x + o, y - 3), 44) - (onIce(x + o, y - 3) ? 24 : 0),
              ),
            ) -
            0.3 * q;
          if (v > ts + 1e-6) {
            ts = v;
            tx = x;
            ty = y;
          }
        }
      if (ts > -1e9) {
        keep.push([tx - hw, ty - 14, tx + hw, ty + 9]);
        words = `<text class="hl-axt" x="${f1(tx)}" y="${f1(ty + 4)}" text-anchor="middle">回転の軸</text>`;
      }
    }
    words +=
      `<text x="${f1(ax)}" y="${f1(ay)}" text-anchor="${end ? 'end' : 'start'}">光源から</text>` +
      `<text class="xc" x="${f1(bx)}" y="${f1(by + 4)}" text-anchor="middle">目へ</text>` +
      `<text x="14" y="368">破線の円は水平面</text>${beamOut && colored ? `<text x="546" y="368" text-anchor="end">色の広がりは ${SPREAD} 倍</text>` : ''}`;
  }
  return (
    `<defs>${defs}</defs>` +
    (small
      ? ''
      : flock(
          pop,
          V,
          W,
          H,
          moon,
          (n) => {
            const a = env(reflect([-V.cam[0], -V.cam[1], -V.cam[2]], n), [0, 0, 0]);
            return Math.min(1, 0.05 + 0.4 * a[1] ** 0.6 + 0.6 * Math.max(0, dot(n, toSun)));
          },
          [
            rays,
            ...(ax3 ? [axEnds] : []),
            ...edge.flatMap((r, i) => (r.length && i % 3 === 0 ? [[pr(r[0].p), pr(r[0].e)]] : [])),
          ],
          keep,
        )) +
    `<path class="xhz" d="${far}"/>${axFar}${inFront ? '' : rayIn}${outFront ? '' : rayOut}` +
    `<g class="hl-ice">${body}</g><path class="xfe b" d="${hitB}"/><path class="xh" d="${hidden}"/>` +
    /* 結晶の向こうを通る光を、氷を透かして見せる */
    `<g class="hl-thru">${inFront ? '' : rayIn}${outFront ? '' : rayOut}</g>` +
    `${axIn}<g class="hl-glow">${beamMid}</g><path class="xray" d="${line(R.pts.map(pr))}"/>` +
    `<path class="xfe" d="${hitF}"/><path class="hl-edge" d="${sil}Z${edges}"/><path class="xe" d="${edges}"/>` +
    `${axNear}${inFront ? rayIn : ''}${outFront ? rayOut : ''}<path class="xhz n" d="${near}"/>${nums}${words}`
  );
}
