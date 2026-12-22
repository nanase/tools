/**
 * 波紋。塔と反射した壁から広がる輪を、送った音で間隔を変えながら描く。輪の濃さは、その点の電界強度で決める。
 * 電界強度は粗い格子で求め、半分の解像度の絵の点ごとに直線でつないで持つ。コマごとに変わるのは輪の位置だけ
 */
import { clamp } from '@lib/num/clamp';
import { context } from '@lib/radio/canvas';
import { TAU } from './dsp';
import type { Geometry, Pt } from './geometry';
import type { Palette } from './palette';
import { type Reading, type Reception, wallAmp } from './reception';

/** 格子の間隔と、絵の点の間隔 [px] */
const CELL = 6,
  DOT = 2;
/** 輪の進む速さ [px/s] と、変調していないときの間隔 [px] */
export const WAVE_SPEED = 80;
const SPACING = 34;
/** 1 px 進むごとに、音の大きさへ近づく割合。輪の速さによらず、0.08 秒ほどで追いつく */
const FOLLOW = 1 - Math.exp(-1 / (0.08 * WAVE_SPEED));
/** 輪の並びを持つ長さ [px]（2 の累乗）。1 px ごとに 1 点 */
const RING = 8192,
  MASK = RING - 1;
const FARTHEST = 4000;
/** 描く反射の数と、いちばん強い経路との差の下限 [dB] */
const ECHOES = 2,
  ECHO_FLOOR = 24;
/** 見えない所の電界強度の代わり */
const NONE = -99;

/** 電界強度 [dBµV/m] → 濃さ 0〜1 */
const density = (E: number) => clamp((E - 18) / 78, 0, 1) ** 1.25;

/** 1 つの源から広がる輪。点ごとの濃さと、源からの距離 [px] */
interface Layer {
  alpha: Float32Array;
  dist: Uint16Array;
}

export class Waves {
  readonly canvas = document.createElement('canvas');
  private readonly q = context(this.canvas);
  private image: ImageData;
  private readonly iw: number;
  private readonly ih: number;
  private readonly gw: number;
  private readonly gh: number;
  private readonly grid: Float32Array;
  /** 格子の列ごとの、地面の海抜 [m] */
  private readonly land: Float32Array;
  private readonly main: Layer;
  private readonly echoes: Layer[];
  private readonly other: Layer;
  private echoCount = 0;
  private two = false;

  constructor(private readonly g: Geometry) {
    this.iw = Math.ceil(g.w / DOT);
    this.ih = Math.ceil(g.ground / DOT) + 1;
    this.canvas.width = this.iw;
    this.canvas.height = this.ih;
    this.image = this.q.createImageData(this.iw, this.ih);
    this.gw = Math.ceil(g.w / CELL) + 2;
    this.gh = Math.ceil(g.ground / CELL) + 2;
    this.grid = new Float32Array(this.gw * this.gh);
    this.land = Float32Array.from({ length: this.gw }, (_, k) => g.terrain.height(this.kmOf(k)));
    const n = this.iw * this.ih,
      layer = (): Layer => ({ alpha: new Float32Array(n), dist: new Uint16Array(n) });
    this.main = layer();
    this.echoes = Array.from({ length: ECHOES }, layer);
    this.other = layer();
  }

  private kmOf(k: number): number {
    return clamp(this.g.kmAt(k * CELL), 0, this.g.km);
  }

  /** 格子の点の濃さを求める。地面のずっと下は求めない */
  private fill(field: (km: number, h: number) => number): void {
    const { g, grid, gw, gh, land } = this;
    for (let j = 0, i = 0; j < gh; j++) {
      const h = Math.max(1, g.meters(g.ground - j * CELL));
      for (let k = 0; k < gw; k++, i++) grid[i] = h < land[k] - 60 ? 0 : density(field(this.kmOf(k), h));
    }
  }

  /** 格子から絵の点へ広げる。from は源の場所、off は源までに進んだ距離 [px]。side は広がる側（0 は両側） */
  private spread(l: Layer, from: Pt, off: number, side: number): void {
    const { grid, gw, iw, ih } = this,
      sx = from.x / DOT,
      sy = from.y / DOT;
    for (let j = 0, i = 0; j < ih; j++) {
      const fy = (j * DOT) / CELL,
        y0 = Math.floor(fy),
        v = fy - y0;
      for (let k = 0; k < iw; k++, i++) {
        const fx = (k * DOT) / CELL,
          x0 = Math.floor(fx),
          u = fx - x0,
          q = y0 * gw + x0,
          top = grid[q] + (grid[q + 1] - grid[q]) * u,
          bottom = grid[q + gw] + (grid[q + gw + 1] - grid[q + gw]) * u;
        l.alpha[i] = side && (k - sx) * side < 0 ? 0 : top + (bottom - top) * v;
        l.dist[i] = Math.min(FARTHEST, off + DOT * Math.hypot(k - sx, j - sy));
      }
    }
  }

  /** 条件が変わったときに、濃さを求め直す */
  rebuild(r: Reception, now: Reading): void {
    const { g } = this,
      { tx, tx2 } = r.s,
      mast = r.mast(tx),
      from = g.mastTip(tx);
    this.fill((x, h) => r.field(mast, x, h).E);
    this.spread(this.main, from, 0, 0);
    const walls = now.rays
      .filter((p) => p.kind === 'building' && p.R > now.best.R - ECHO_FLOOR)
      .sort((a, b) => b.R - a.R)
      .slice(0, ECHOES);
    this.echoCount = walls.length;
    walls.forEach((p, n) => {
      const b = p.building;
      if (!b) return;
      const side = Math.sign(tx.x - b.x),
        e = r.field(mast, b.x, p.h),
        src = { x: g.x(b.x) + ((side * b.px) / 2) * g.sx, y: g.ground - g.up(p.h) },
        /* 壁で折り返した向きのまわりだけに広げる */
        mirror = Math.atan2(src.y - from.y, Math.abs(src.x - from.x)) * 0.6;
      this.fill((x, h) => {
        if ((x - b.x) * side < 0) return NONE;
        const d = Math.max(50, Math.hypot((x - b.x) * 1000, h - p.h)),
          turn = Math.atan2(g.ground - g.up(h) - src.y, Math.abs(g.x(x) - src.x) + 1) - mirror;
        return e.E - 34 * turn * turn + 20 * Math.log10(wallAmp(b, e.d, d));
      });
      this.spread(this.echoes[n], src, Math.hypot(src.x - from.x, src.y - from.y), side);
    });
    this.two = tx2.on;
    if (tx2.on) {
      const m2 = r.mast(tx2);
      this.fill((x, h) => r.field(m2, x, h).E);
      this.spread(this.other, g.mastTip(tx2), 0, 0);
    }
  }

  /** 今の輪の位置で絵を作る */
  paint(train: WaveTrain, c: Palette): void {
    const { image, main, echoes, other, echoCount, two } = this,
      d = image.data,
      n = this.iw * this.ih,
      { a: ringA, b: ringB } = train,
      head = train.head + RING,
      /* 輪の間の明るさと、輪の明るさ */
      base = c.dark ? 24 : 30,
      peak = c.dark ? 178 : 150,
      [e0, e1] = echoes;
    for (let i = 0, q = 3; i < n; i++, q += 4) {
      let a = main.alpha[i] * (base + peak * ringA[(head - main.dist[i]) & MASK]);
      if (echoCount) a += e0.alpha[i] * peak * ringA[(head - e0.dist[i]) & MASK];
      if (echoCount > 1) a += e1.alpha[i] * peak * ringA[(head - e1.dist[i]) & MASK];
      const b = two ? other.alpha[i] * (base + peak * ringB[(head - other.dist[i]) & MASK]) : 0,
        s = a + b;
      if (s < 1) {
        d[q] = 0;
        continue;
      }
      const u = b / s;
      d[q - 3] = c.a[0] + (c.b[0] - c.a[0]) * u;
      d[q - 2] = c.a[1] + (c.b[1] - c.a[1]) * u;
      d[q - 1] = c.a[2] + (c.b[2] - c.a[2]) * u;
      d[q] = s;
    }
    this.q.putImageData(image, 0, 0);
  }
}

/** 送った音で間隔の変わる輪の並び。head から r px 手前が、源から r px の所の輪の高さ */
export class WaveTrain {
  readonly a = new Float32Array(RING);
  readonly b = new Float32Array(RING);
  head = 0;
  /** 音の大きさ（間隔の変わる割合）の行き先 */
  target = 0;
  private mod = 0;
  private phaseA = 0;
  private phaseB = 0;
  private rest = 0;

  constructor() {
    this.advance(RING);
  }

  /** 輪を px だけ進める */
  advance(px: number): void {
    const turn = TAU / SPACING,
      crest = (ph: number) => (0.5 + 0.5 * Math.cos(ph)) ** 3;
    for (this.rest += px; this.rest >= 1; this.rest--) {
      this.head = (this.head + 1) & MASK;
      this.mod += (this.target - this.mod) * FOLLOW;
      this.phaseA += turn * (1 + clamp(this.mod, -0.62, 1.1));
      this.phaseB += turn * (1 + clamp(-this.mod * 0.6, -0.5, 0.8));
      this.a[this.head] = crest(this.phaseA);
      this.b[this.head] = crest(this.phaseB);
    }
  }
}
