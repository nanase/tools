/**
 * 断面の図の画素: 岩・飛ぶ物・圧力・熱の光を 1 枚の画像にまとめる。計算の範囲の中は粒子をつないでなめらかに描き、
 * 外は深さの色で塗る。文字やマークは fig.ts が上に重ねる
 */
import { lcgNr } from '@lib/num/rng';
import { coolTable, EMIT, HEAT, IMPACTOR, PRESS, pressAlpha, pressLevel, rockColor, SKY, SPACE } from './fig-color';
import { BODIES } from './model';
import type { Frame, Run } from './run';
import { WAVE_DECADES, WAVE_LO, type WaveFrame } from './sim-wave';

/** 大気の上端の目安（スケールハイトの倍数。地球で 100 km） */
export const ATM_TOP = 12.5;

/** 画像の上の位置: s は 1 m あたりの画素、(Ox, Oy) は衝突点の画素 */
export interface Place {
  rw: number;
  rh: number;
  s: number;
  Ox: number;
  Oy: number;
}

/** 粒子ごとの色（少しだけばらつかせる） */
function particleColors(run: Run): Float32Array {
  if (run.col) return run.col;
  const I = run.info;
  if (!I) return new Float32Array(0);
  const col = new Float32Array(I.n * 3),
    rnd = lcgNr(7),
    inner = Math.min(I.D, I.R);
  for (let p = 0; p < I.n; p++) {
    const j = 1 + (rnd() - 0.5) * 0.09;
    if (I.band[p] === 8) for (let k = 0; k < 3; k++) col[p * 3 + k] = IMPACTOR[k] * j;
    else rockColor(col, p * 3, I.depth[p], I.band[p], j, run.c.body, run.c.tgt, I.R, inner);
  }
  run.col = col;
  return col;
}

/** 圧力の色を粒子で描く割合。計算の範囲の端では粒子が粗く波も吸収するので、範囲の外の波（sim-wave.ts）に替える */
function inBox(x: number, y: number, I: { D: number; whole: boolean }): number {
  if (I.whole) return 1;
  const m = Math.max(0, Math.min(1, (0.78 - Math.abs(x) / I.D) / 0.2, (0.47 + y / I.D) / 0.15));
  return m * m * (3 - 2 * m);
}

/** 離れた粒をずらす向きと大きさ（格子の幅の倍数） */
function scatter(run: Run): Float32Array {
  if (run.jit) return run.jit;
  const rnd = lcgNr(11);
  run.jit = Float32Array.from({ length: (run.info?.n ?? 0) * 2 }, () => (rnd() - 0.5) * 1.8);
  return run.jit;
}

interface Bg {
  key: string;
  rgb: Uint8ClampedArray;
  /** 岩を塗った画素なら 1 */
  solid: Uint8Array;
  /** 計算の範囲の端で岩を背景へ溶かす割合（1 は粒子だけ） */
  fd: Float32Array;
  /** 天体全体を解くときの、大気の色の割合。天体の形が変わると薄れる */
  halo: Float32Array | null;
}

const FIELDS = ['cov', 'r', 'g', 'b', 'p', 'dc', 'dr', 'dg', 'db', 'er', 'eg', 'eb'] as const;
type Buf = Record<(typeof FIELDS)[number], Float32Array> & { n: number };

/** にじむ光の画像の縮小率 */
const GLOW = 4;
/** 天体全体を解くときに、離れた粒をずらす幅の倍率。粒の間が大きく開くので、並びの跡が目立つ */
const WIDE = 2.5;
/** 1 画素の光の上限 */
const MAX_LIGHT = 700;

export class Raster {
  private buf: Buf | null = null;
  private bg: Bg | null = null;
  private img: ImageData | null = null;
  private readonly glow = {
    n: 0,
    w: 0,
    h: 0,
    a: [] as Float32Array[],
    b: [] as Float32Array[],
    t: new Float32Array(0),
  };

  private buildBg(run: Run, at: Place, key: string): Bg {
    const { rw, rh, s, Ox, Oy } = at,
      I = run.info as NonNullable<Run['info']>,
      body = BODIES[run.c.body],
      airy = run.pl.e.kind !== 'none',
      sky = airy ? SKY[run.c.body] : SPACE,
      { bandH, D, R, whole } = I,
      hw = I.Rw / 2,
      dep = I.nyB * I.dx,
      /* 範囲の外側の部分は下に岩を描いて、粒子を溶かす */
      fadeW = 0.7 * I.swW,
      fadeD = 0.7 * I.swD,
      holeW = hw - fadeW,
      holeD = dep - fadeD,
      sub = I.dx / 2,
      smallB = bandH * s < 1.6,
      grain = sub * s >= 1,
      nb = rw * rh,
      rgb = new Uint8ClampedArray(nb * 3),
      solid = new Uint8Array(nb),
      fd = new Float32Array(nb).fill(1),
      halo = whole && airy ? new Float32Array(nb) : null,
      /* 引いて見ても大気が見える厚さを保つ */
      atmS = Math.max(2.5 * body.H, 2 / s),
      inner = Math.min(D, R);
    for (let y = 0; y < rh; y++) {
      const wy = (Oy - y - 0.5) / s,
        yc = wy + R,
        row = y * rw;
      for (let x = 0; x < rw; x++) {
        const wx = (x + 0.5 - Ox) / s,
          h = Math.sqrt(wx * wx + yc * yc) - R,
          id = row + x,
          o = id * 3;
        if (whole) {
          for (let k = 0; k < 3; k++) rgb[o + k] = SPACE[k];
          if (halo) halo[id] = h > 0 ? Math.exp(-h / atmS) : 0;
          continue;
        }
        /* 計算の範囲の中は粒子で描く */
        const inside = wx > -holeW && wx < holeW && wy > -holeD;
        if (h < 2 * I.dx && !inside) {
          const a = Math.min(1, Math.max(0, (hw - Math.abs(wx)) / fadeW)),
            b = Math.min(1, Math.max(0, (dep + wy) / fadeD)),
            m = Math.min(a, b);
          fd[id] = m * m * (3 - 2 * m);
        }
        if (h > 0 || inside) {
          const a = airy ? (h > 0 ? Math.exp(-h / atmS) : 1) : 0,
            /* 地面より深い穴の中は空の色にしない */
            hole = h < 0 ? Math.min(1, -h / (ATM_TOP * body.H)) : 0;
          rgb[o] = (SPACE[0] + (sky[0] - SPACE[0]) * a) * (1 - hole) + 22 * hole;
          rgb[o + 1] = (SPACE[1] + (sky[1] - SPACE[1]) * a) * (1 - hole) + 12 * hole;
          rgb[o + 2] = (SPACE[2] + (sky[2] - SPACE[2]) * a) * (1 - hole) + 10 * hole;
        } else {
          let j = 1,
            off = 0;
          if (grain) {
            const hs = ((Math.floor(wx / sub) * 73856093) ^ (Math.floor(-h / sub) * 19349663)) >>> 0,
              nz = ((hs * 2654435761) >>> 0) / 4294967296 - 0.5;
            j = 1 + nz * 0.09;
            off = nz * sub;
          }
          const band = smallB ? -1 : ((Math.floor((off - h) / bandH) % 6) + 6) % 6;
          rockColor(rgb, o, -h, band, j, run.c.body, run.c.tgt, R, inner);
          solid[id] = 1;
        }
      }
    }
    return { key, rgb, solid, fd, halo };
  }

  private buffers(n: number): Buf {
    if (!this.buf || this.buf.n !== n)
      this.buf = { n, ...Object.fromEntries(FIELDS.map((k) => [k, new Float32Array(n)])) } as Buf;
    else for (const k of FIELDS) this.buf[k].fill(0);
    return this.buf;
  }

  /** コマ f と g の間（割合 u）を描き、画像を返す。before は衝突の前か */
  draw(run: Run, at: Place, f: Frame, g: Frame, u: number, before: boolean, showP: boolean): ImageData {
    const I = run.info as NonNullable<Run['info']>,
      { rw, rh, s, Ox, Oy } = at,
      { Tg, dx, D } = I,
      nb = rw * rh,
      B = this.buffers(nb),
      col = particleColors(run),
      t = before ? 0 : f.t + (g.t - f.t) * u,
      /* 粒子の圧力の色は、波が範囲を抜けたら消す。天体全体を解くときは、波が裏側に着いたら消す */
      p0 = I.whole ? 0.9 * I.tPass : Math.min(0.25 * Tg, 0.6 * I.tPass),
      p1 = I.whole ? 0.5 * I.tPass : Math.min(0.35 * Tg, 0.45 * I.tPass),
      pFade = Math.max(0, Math.min(1, 1 - (t - p0) / p1)),
      size = I.whole ? 2 * I.R : run.pl.size,
      /* 温度の冷め方: 破片と溶けた岩は放射で冷める。落ちた物は薄く広がるので早く冷める */
      coolDust = coolTable(t, Math.max(size / 300, 0.5)),
      coolLand = coolTable(t, Math.max(size / 6000, 0.1)),
      coolRock = coolTable(t, size / 10),
      /* 天体全体を解くときは岩が大きくかき混ざって粒の間隔が乱れるので、広めにつないですき間を出さない */
      Rk = Math.max(1.5, dx * s * (I.whole ? 0.95 : 0.62)),
      spacing = (dx / 2) * s,
      thr = (I.whole ? 0.3 : 0.45) * Math.max((Math.PI * Rk * Rk) / (3 * spacing * spacing), 0.45),
      /* 飛ぶ物の半径 [画素] */
      Rd = Math.max(1.25, Math.min(2, dx * s * 0.2)),
      jit = scatter(run),
      wide = I.whole ? WIDE : 1;

    const splat = (X: number, Y: number, Rp: number, cr: number, cg: number, cb: number, pl: number): void => {
      const iR = Math.ceil(Rp),
        iR2 = 1 / (Rp * Rp);
      if (X < -iR || Y < -iR || X > rw + iR || Y > rh + iR) return;
      const xa = Math.max(0, Math.floor(X - iR)),
        xb = Math.min(rw - 1, Math.ceil(X + iR)),
        ya = Math.max(0, Math.floor(Y - iR)),
        yb = Math.min(rh - 1, Math.ceil(Y + iR));
      for (let yy = ya; yy <= yb; yy++) {
        const dy = yy + 0.5 - Y,
          row = yy * rw;
        for (let xx = xa; xx <= xb; xx++) {
          const ddx = xx + 0.5 - X,
            d = (ddx * ddx + dy * dy) * iR2;
          if (d >= 1) continue;
          const k = (1 - d) * (1 - d),
            id = row + xx;
          B.cov[id] += k;
          B.r[id] += k * cr;
          B.g[id] += k * cg;
          B.b[id] += k * cb;
          B.p[id] += k * pl;
        }
      }
    };
    /** 光を足す（v は温度の値の 4 倍） */
    const emit = (id: number, v: number, k: number): void => {
      B.er[id] += HEAT[v] * k;
      B.eg[id] += HEAT[v + 1] * k;
      B.eb[id] += HEAT[v + 2] * k;
    };
    /** 飛ぶ物: 縁のなめらかな小さな粒。c は色を借りる粒子、v は温度の値の 4 倍、glow は光の強さ */
    const dot = (X: number, Y: number, c: number, v: number, glow: number, up = 1.35): void => {
      if (X < 2 || Y < 2 || X > rw - 3 || Y > rh - 3) return;
      const e = EMIT[v >> 2],
        r = e > 1 ? Rd * 1.2 : Rd,
        iR2 = 1 / (r * r),
        w = HEAT[v + 3],
        /* 光らない粒は、引いた図でも暗い背景から見分けられるよう少し明るくする */
        lift = up + (1 - up) * w,
        cr = (col[c] * (1 - w) + HEAT[v] * w) * lift,
        cg = (col[c + 1] * (1 - w) + HEAT[v + 1] * w) * lift,
        cb = (col[c + 2] * (1 - w) + HEAT[v + 2] * w) * lift;
      for (let yy = Math.floor(Y - r); yy <= Y + r; yy++)
        for (let xx = Math.floor(X - r); xx <= X + r; xx++) {
          const d = ((xx + 0.5 - X) ** 2 + (yy + 0.5 - Y) ** 2) * iR2;
          if (d >= 1) continue;
          const k = 1 - d,
            id = yy * rw + xx;
          B.dc[id] += k;
          B.dr[id] += k * cr;
          B.dg[id] += k * cg;
          B.db[id] += k * cb;
          if (e > 0) emit(id, v, k * e * glow);
        }
    };

    /* 残った天体は自転する */
    const rot = (f.rot ?? 0) + ((g.rot ?? f.rot ?? 0) - (f.rot ?? 0)) * u,
      cR = Math.cos(rot),
      sR = Math.sin(rot),
      ccx = g.cx ?? 0,
      ccy = g.cy ?? 0,
      turnX = (x: number, y: number): number => (rot ? ccx + (x - ccx) * cR + (y - ccy) * sR : x),
      turnY = (x: number, y: number): number => (rot ? ccy - (x - ccx) * sR + (y - ccy) * cR : y);

    const q16 = dx / 16,
      { xy: xa, heat, pr, jv } = f,
      xb = g.xy,
      same = xa === xb;
    for (let p = 0; p < I.n; p++) {
      const ax = xa[p * 2];
      if (ax === -32768 || (before && I.band[p] === 8)) continue;
      let sx = ax,
        sy = xa[p * 2 + 1];
      if (!same && xb[p * 2] !== -32768) {
        sx += (xb[p * 2] - ax) * u;
        sy += (xb[p * 2 + 1] - sy) * u;
      }
      const wx = sx * q16,
        wy = sy * q16,
        X = Ox + turnX(wx, wy) * s,
        Y = Oy - turnY(wx, wy) * s,
        v = coolRock[heat[p]] * 4,
        c = p * 3;
      if (pr[p] >> 6) {
        /* 離れた粒は、並びの跡が見えないよう少しずらして描く */
        const k = Math.max(0, Math.min(1, (jv[p] / 64 - 1) / 1.5)) * wide * dx * s;
        dot(X + jit[p * 2] * k, Y + jit[p * 2 + 1] * k, c, v, 0.9);
        continue;
      }
      const w = HEAT[v + 3],
        /* ふくらんだ岩は半径を広げ、すき間を出さない */
        grow = jv[p] > 64 ? Math.sqrt(Math.sqrt(jv[p] / 64)) : 1;
      splat(
        X,
        Y,
        Rk * grow * (I.coarse[p] ? 2 : 1),
        col[c] * (1 - w) + HEAT[v] * w,
        col[c + 1] * (1 - w) + HEAT[v + 1] * w,
        col[c + 2] * (1 - w) + HEAT[v + 2] * w,
        /* 30 GPa で 1 になる値にする */
        ((pr[p] & 63) / 42) * pFade * inBox(wx, wy, I),
      );
      const e = EMIT[v >> 2];
      if (e > 0 && X >= 0 && Y >= 0 && X < rw && Y < rh)
        emit((Y | 0) * rw + (X | 0), v, e * 0.12 * Math.min(4, spacing * spacing));
    }
    /* 落ちた物: 着いたあとに地面が動いても、今の地面の上に置く */
    const land = run.land,
      surf = I.whole ? undefined : f.surf,
      ground = (x: number, y: number): number => {
        if (!surf || y + I.R <= 0) return y;
        const k = Math.floor((x + I.Rw / 2) / dx);
        return k >= 0 && k < surf.length && surf[k] > -1e8 ? surf[k] : y;
      };
    for (let i = 0; i < (before ? 0 : f.landN); i += 4) {
      const id = land[i],
        p = id >= I.n ? I.fragPar[id - I.n] : id,
        lx = land[i + 1],
        ly = ground(lx, land[i + 2]);
      dot(Ox + turnX(lx, ly) * s, Oy - turnY(lx, ly) * s, p * 3, coolLand[land[i + 3] | 0] * 4, 0.25, 1);
    }
    if (!before) this.flying(run, at, f, g, u, B, coolDust, dot, emit, D);

    const key = [s, Ox, Oy, rw, run.c.body, run.c.tgt, run.pl.e.kind === 'none', D, dx].join(':');
    if (!this.bg || this.bg.key !== key) this.bg = this.buildBg(run, at, key);
    return this.compose(run, at, f, g, u, before, showP, thr, t, pFade);
  }

  /** 飛んでいる物と蒸発した物 */
  private flying(
    run: Run,
    at: Place,
    f: Frame,
    g: Frame,
    u: number,
    B: Buf,
    cool: Uint8Array,
    dot: (X: number, Y: number, c: number, v: number, glow: number) => void,
    emit: (id: number, v: number, k: number) => void,
    D: number,
  ): void {
    const I = run.info as NonNullable<Run['info']>,
      { rw, rh, s, Ox, Oy } = at,
      A = f.air,
      N = g.air,
      VR = Math.max(3, I.dx * s * 1.5),
      iV = 1 / (VR * VR);
    let j = 0;
    for (let i = 0; i < A.length; i += 5) {
      const pid = A[i],
        p = pid >= I.n ? I.fragPar[pid - I.n] : pid;
      while (j < N.length && N[j] < pid) j += 5;
      let wx = A[i + 1],
        wy = A[i + 2],
        mx = 0,
        my = 0;
      if (j < N.length && N[j] === pid) {
        mx = (N[j + 1] - wx) * s;
        my = -(N[j + 2] - wy) * s;
        wx += (N[j + 1] - wx) * u;
        wy += (N[j + 2] - wy) * u;
      } else if (u > 0.5 && f !== g) continue;
      const k = pid < I.n && A[i + 3] === 1 ? (I.whole ? WIDE : 1) * I.dx * s : 0,
        jit = scatter(run),
        X = Ox + wx * s + (k && jit[p * 2] * k),
        Y = Oy - wy * s + (k && jit[p * 2 + 1] * k);
      if (A[i + 3] === 1) {
        const v = cool[A[i + 4] | 0] * 4,
          e = EMIT[v >> 2],
          ml = Math.hypot(mx, my);
        /* 熱い破片は飛んできた跡に光の筋を引く */
        if (e > 0.05 && ml > 0.5 && X > 16 && Y > 16 && X < rw - 16 && Y < rh - 16) {
          const len = Math.min(14, 2 + ml * 0.6),
            k = Math.min(1, e) * 0.35;
          for (let m = 1; m <= len; m++)
            emit(Math.round(Y - (my / ml) * m) * rw + Math.round(X - (mx / ml) * m), v, k * (1 - m / len));
        }
        dot(X, Y, p * 3, v, 0.9);
        continue;
      }
      /* 蒸発した物: 光を足す */
      if (X < -VR || Y < -VR || X > rw + VR || Y > rh + VR) continue;
      const fade = 1 / (1 + (Math.hypot(wx, wy) / (0.12 * D)) ** 2);
      for (let yy = Math.max(0, Math.floor(Y - VR)); yy <= Math.min(rh - 1, Y + VR); yy++)
        for (let xx = Math.max(0, Math.floor(X - VR)); xx <= Math.min(rw - 1, X + VR); xx++) {
          const d = ((xx - X) ** 2 + (yy - Y) ** 2) * iV;
          if (d >= 1) continue;
          const k = (1 - d) * (1 - d) * fade,
            id = yy * rw + xx;
          B.er[id] += 80 * k;
          B.eg[id] += 46 * k;
          B.eb[id] += 18 * k;
        }
    }
  }

  /** にじむ光: 光を縮めた画像に集めてぼかす。細いにじみと広いにじみを重ねる */
  private bloom(rw: number, rh: number, B: Buf): boolean {
    const G = this.glow,
      w = Math.ceil(rw / GLOW),
      h = Math.ceil(rh / GLOW),
      n = w * h;
    if (G.n !== n) {
      G.n = n;
      G.a = [0, 1, 2].map(() => new Float32Array(n));
      G.b = [0, 1, 2].map(() => new Float32Array(n));
      G.t = new Float32Array(n);
    }
    G.w = w;
    G.h = h;
    let lit = false;
    /* 引いた図で多くの粒が 1 画素に重なっても、光る面の明るさは決まった値より上がらない */
    for (let id = 0; id < rw * rh; id++) {
      const m = Math.max(B.er[id], B.eg[id], B.eb[id]);
      if (m <= 0) continue;
      const k = MAX_LIGHT / (MAX_LIGHT + m);
      B.er[id] *= k;
      B.eg[id] *= k;
      B.eb[id] *= k;
    }
    [B.er, B.eg, B.eb].forEach((src, c) => {
      const a = G.a[c].fill(0);
      for (let y = 0; y < rh; y++) {
        const row = ((y / GLOW) | 0) * w;
        for (let x = 0; x < rw; x++) {
          const v = src[y * rw + x];
          if (v > 0) {
            a[row + ((x / GLOW) | 0)] += v / (GLOW * GLOW);
            lit = true;
          }
        }
      }
    });
    if (!lit) return false;
    const t = G.t;
    /** 幅 2r + 1 の平均を縦横に掛ける。3 回重ねると、四角ではなく丸くにじむ */
    const blur = (a: Float32Array, r: number): void => {
      const k = 1 / (2 * r + 1);
      for (let pass = 0; pass < 3; pass++) {
        for (let y = 0; y < h; y++) {
          const row = y * w;
          let sum = 0;
          for (let x = -r; x <= r; x++) sum += x >= 0 && x < w ? a[row + x] : 0;
          for (let x = 0; x < w; x++) {
            t[row + x] = sum * k;
            sum += (x + r + 1 < w ? a[row + x + r + 1] : 0) - (x - r >= 0 ? a[row + x - r] : 0);
          }
        }
        for (let x = 0; x < w; x++) {
          let sum = 0;
          for (let y = -r; y <= r; y++) sum += y >= 0 && y < h ? t[y * w + x] : 0;
          for (let y = 0; y < h; y++) {
            a[y * w + x] = Math.max(0, sum * k);
            sum += (y + r + 1 < h ? t[(y + r + 1) * w + x] : 0) - (y - r >= 0 ? t[(y - r) * w + x] : 0);
          }
        }
      }
    };
    for (let c = 0; c < 3; c++) {
      G.b[c].set(G.a[c]);
      blur(G.a[c], 1);
      blur(G.b[c], 5);
    }
    return true;
  }

  /** 岩・圧力・飛ぶ物・光を重ねて画素にする */
  private compose(
    run: Run,
    at: Place,
    f: Frame,
    g: Frame,
    u: number,
    before: boolean,
    showP: boolean,
    thr: number,
    t: number,
    pFade: number,
  ): ImageData {
    const I = run.info as NonNullable<Run['info']>,
      { rw, rh, s, Ox, Oy } = at,
      B = this.buf as Buf,
      { rgb, solid, fd, halo } = this.bg as Bg,
      sky = SKY[run.c.body],
      haloK = halo ? Math.max(0, 1 - t / (0.35 * I.Tg)) : 0,
      wave = showP && !before && f.wave ? waveSampler(run, f.wave, g.wave, u, t, pFade) : null,
      lit = this.bloom(rw, rh, B),
      G = this.glow,
      lo = thr * 0.7,
      /* 天体全体を解くときは、圧力の色の下に熱と核が見えるようにする */
      most = I.whole ? 0.75 : 1,
      hiInv = 1 / (thr * 0.5);
    if (!this.img || this.img.width !== rw || this.img.height !== rh) this.img = new ImageData(rw, rh);
    const d = this.img.data;
    for (let y = 0; y < rh; y++)
      for (let x = 0; x < rw; x++) {
        const id = y * rw + x,
          o = id * 4,
          o3 = id * 3,
          c = B.cov[id];
        let r = rgb[o3],
          gr = rgb[o3 + 1],
          b = rgb[o3 + 2],
          rock = solid[id];
        if (haloK > 0 && halo) {
          const k = halo[id] * haloK;
          r += (sky[0] - r) * k;
          gr += (sky[1] - gr) * k;
          b += (sky[2] - b) * k;
        }
        if (c > lo) {
          const a = Math.min(1, (c - lo) * hiInv) * fd[id],
            ic = 1 / c;
          let pr = B.r[id] * ic,
            pg = B.g[id] * ic,
            pb = B.b[id] * ic;
          if (showP) {
            const pp = B.p[id] * ic,
              al = pressAlpha(pp) * most;
            if (al > 0) {
              const k = Math.min(255, pressLevel(pp) | 0) * 3;
              pr += (PRESS[k] - pr) * al;
              pg += (PRESS[k + 1] - pg) * al;
              pb += (PRESS[k + 2] - pb) * al;
            }
          }
          r += (pr - r) * a;
          gr += (pg - gr) * a;
          b += (pb - b) * a;
          rock = Math.max(rock, a);
        }
        if (wave && rock > 0) {
          const al = wave.at((x + 0.5 - Ox) / s, (Oy - y - 0.5) / s) * rock;
          if (al > 0) {
            const k = wave.level * 3;
            r += (PRESS[k] - r) * al;
            gr += (PRESS[k + 1] - gr) * al;
            b += (PRESS[k + 2] - b) * al;
          }
        }
        const dc = B.dc[id];
        if (dc > 0) {
          const a = 1 - Math.exp(-2.2 * dc),
            k = 1 / dc;
          r += (Math.min(255, B.dr[id] * k) - r) * a;
          gr += (Math.min(255, B.dg[id] * k) - gr) * a;
          b += (Math.min(255, B.db[id] * k) - b) * a;
        }
        if (lit) {
          /* ぼかした光を画素の位置で補間して足す。明るい所は色を保ったまま頭打ちにする */
          const gx = Math.max(0, Math.min(G.w - 1.001, (x + 0.5) / GLOW - 0.5)),
            gy = Math.max(0, Math.min(G.h - 1.001, (y + 0.5) / GLOW - 0.5)),
            i = gx | 0,
            j = gy | 0,
            p = gx - i,
            q = gy - j,
            k0 = j * G.w + i,
            w0 = (1 - p) * (1 - q),
            w1 = p * (1 - q),
            w2 = (1 - p) * q,
            w3 = p * q;
          let lr = B.er[id] * 0.35,
            lg = B.eg[id] * 0.35,
            lb = B.eb[id] * 0.35;
          const near = (a: Float32Array) => a[k0] * w0 + a[k0 + 1] * w1 + a[k0 + G.w] * w2 + a[k0 + G.w + 1] * w3;
          lr += near(G.a[0]) * 0.5 + near(G.b[0]) * 0.55;
          lg += near(G.a[1]) * 0.42 + near(G.b[1]) * 0.36;
          lb += near(G.a[2]) * 0.24 + near(G.b[2]) * 0.1;
          const m = Math.max(lr, lg, lb);
          if (m > 0.5) {
            const k = (210 * (1 - Math.exp(-m / 210))) / m;
            r += (255 - r) * ((lr * k) / 255);
            gr += (255 - gr) * ((lg * k) / 255);
            b += (255 - b) * ((lb * k) / 255);
          }
        }
        d[o] = r;
        d[o + 1] = gr;
        d[o + 2] = b;
        d[o + 3] = 255;
      }
    return this.img;
  }
}

/** 色を付ける幅（いちばん強い波から何桁下までか） */
const SPREAD = (0.95 / WAVE_DECADES) * 255;

/**
 * 範囲の外まで伝わる波を、位置から読む。波は衝突点からの距離に反比例して弱まるので、その分を補ってから、
 * その時のいちばん強い波に濃さを合わせる。色は補う前の圧力で決める。
 * at は濃さを返し、圧力の値を level に置く
 */
function waveSampler(run: Run, a: WaveFrame, b: WaveFrame | undefined, u: number, t: number, pFade: number) {
  const I = run.info as NonNullable<Run['info']>,
    { nx, ny, dg, x0, y0 } = a,
    /* 格子が広がった直後のコマどうしは混ぜられない */
    p2 = b && b.dg === dg ? b.p : null,
    lv = new Float32Array(nx * ny);
  let top = 0;
  /* 波の先が進んだおよその距離。先からずっと遅れて残る揺れは描かない */
  const front = (I.D * t) / I.tPass,
    lag = (x: number, y: number): number => Math.max(0, Math.min(1, (Math.hypot(x, y) / front - 0.5) / 0.25));
  const far = (x: number, y: number): number => (Math.log10(Math.max(1, Math.hypot(x, y) / I.D)) / WAVE_DECADES) * 254;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        v = p2 ? a.p[k] + (p2[k] - a.p[k]) * u : a.p[k];
      lv[k] = v;
      const x = x0 + (i + 0.5) * dg,
        y = y0 + (j + 0.5) * dg;
      if (v >= 1) top = Math.max(top, v + far(x, y) + 30 * Math.log10(Math.max(lag(x, y), 1e-6)));
    }
  const late = Math.max(0, Math.min(1, (I.waveEnd - t) / (0.6 * I.waveEnd))),
    out = {
      level: 0,
      at(x: number, y: number): number {
        const fx = (x - x0) / dg - 0.5,
          fy = (y - y0) / dg - 0.5,
          i = Math.floor(fx),
          j = Math.min(ny - 2, Math.floor(fy));
        if (i < 0 || j < 0 || i + 1 >= nx) return 0;
        const px = fx - i,
          py = Math.min(1, fy - j),
          k = j * nx + i,
          v = (lv[k] * (1 - px) + lv[k + 1] * px) * (1 - py) + (lv[k + nx] * (1 - px) + lv[k + nx + 1] * px) * py;
        if (v < 1) return 0;
        /* 範囲の内側は、粒子の色が消えるまで粒子に任せる */
        const rel = Math.max(0, (v + far(x, y) - top + SPREAD) / SPREAD),
          abs = pressAlpha((((v - 1) / 254) * WAVE_DECADES + Math.log10(WAVE_LO) - 7.48) / 3);
        out.level = v | 0;
        return Math.max(abs * pFade, 0.8 * rel * rel * (3 - 2 * rel) * lag(x, y)) * (1 - inBox(x, y, I) * pFade) * late;
      },
    };
  return out;
}
