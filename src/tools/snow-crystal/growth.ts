/**
 * 枝 1 本ぶんの結晶の成長（六角の格子 × 高さ、上半分だけ）。
 * 水蒸気の拡散は氷の伸びよりずっと速いので、いつも釣り合ったラプラス方程式とみなし、SOR で追いかける。
 * 氷に触れた点では、面の過飽和度 σ に応じた速さ α σ（α = exp(−σ0/σ)、段のある所は 1）で氷がたまり、1 になると凍る。
 * 高さの向きは、結晶のある所を等間隔に、その上を遠いほど広い間隔にする
 */
import { clamp } from '@lib/num/clamp';
import { Lattice } from './lattice';
import { barriers, CELL_UM, iceDensity, vaporRatio, waterExcess } from './physics';

/** 1 手で氷がたまる量の上限（平らな面・段のある所） */
const FILL_FLAT = 0.35;
const FILL_STEP = 1;
/** 1 手ごとに水蒸気を追いかける回数と、SOR の加速の係数 */
const SWEEPS = 2;
const OMEGA = 1.6;
/** 水蒸気が面に付く速さと拡散の比を決める長さ [µm]（Libbrecht の X0） */
const X0 = 0.15;
const KX = CELL_UM / X0;
/** 六角の格子で、横の隣との受け渡しに掛ける係数 */
const SIDE = 2 / 3;
/** 結晶より上の段の間隔を広げる比 */
const STRETCH = 1.32;
/** 育ち始める前に、水蒸気だけを落ち着かせる手数 */
const SETTLE = 12;
/** 分子の拡散係数 [m²/s] を µm² に直した値 */
const DIFFUSION = 2e7;

/** 点の状態 */
const AIR = 0;
const EDGE = 1;
const ICE = 2;

/** 形の乱れ: 付いた粒の数と、枝が折れる確率 */
const SPOTS = 46;
const SNAP_CHANCE = 0.32;

/** 3 つの整数から決まる乱数。[0, 1) */
function hash(a: number, b: number, c: number): number {
  let h =
    Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^
    Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** 隣の枝との境にある点の氷と水蒸気。s が負の点は氷 */
export interface Border {
  /** 1 段の点の数と、段の数 */
  n: number;
  h: number;
  ice: Uint8Array;
  s: Float32Array;
}

/** 付いた粒: 位置・半径・乱れがどれだけ強いと現れるか */
type Spot = readonly [x: number, y: number, r: number, at: number];

export class Growth {
  readonly grid: Lattice;
  /** 氷の広がり（半径・上半分の高さ）と、結晶全体での値 */
  maxR = 0;
  maxZ = 0;
  wholeR = 0;
  wholeZ = 0;
  /** 育った時間 [s]・1 手の時間 [s]・手数 */
  time = 0;
  dt = 0;
  steps = 0;
  /** この時刻より先へは進めない（0 なら決めない） */
  until = 0;
  /** 今凍る点に付ける番号（温度の色に使う） */
  age = 1;
  broken = false;

  /** 使っている列の数と段の数 */
  cols = 0;
  layers = 0;
  /** 状態・たまった氷の量・凍ったときの番号。段ごとに cols 個ずつ並ぶ */
  state = new Uint8Array(0);
  mass = new Float32Array(0);
  born = new Uint16Array(0);
  private vapor = new Float32Array(0);
  /** 氷に触れている隣の数（横・上下） */
  private sideIce = new Uint8Array(0);
  private vertIce = new Uint8Array(0);
  private ease = new Float32Array(0);

  /** 等間隔の段の数、段の高さ、上下の段との受け渡しの係数 */
  private even = 0;
  private height = new Float32Array(1);
  private upK = new Float32Array(0);
  private downK = new Float32Array(0);

  private front: number[] = [];
  private flux = new Float32Array(64);
  private uptake = 0;

  private far = 0;
  private basal = 0;
  private prism = 0;
  private rate = 1;

  private amp = 0;
  private seed = 1;
  private arm = 0;
  private spots: Spot[] = [];
  private slow = 0;
  private snap: { at: number; keep: number; p: number } | null = null;

  constructor(
    private readonly radius: number,
    private readonly halfHeight: number,
  ) {
    this.grid = new Lattice(radius);
  }

  /** まわりの空気を変える。t は温度 [°C]、g は余分な水蒸気 [g/m³] */
  air(t: number, g: number): void {
    const { basal, prism } = barriers(t),
      water = waterExcess(t),
      wet = (1 + g / iceDensity(t)) / (1 + water);
    this.far = Math.max(1e-4, (1 + water) * wet - 1);
    this.basal = basal;
    this.prism = prism;
    this.rate = vaporRatio(t);
  }

  /** 形の乱れの強さ（0〜1）。これから育つ部分に反映する */
  disorder(amp: number): void {
    this.amp = amp;
  }

  /** 小さな六角の芽から始める。先に air と disorder を呼ぶ */
  reset(seed: number, arm: number): void {
    this.cols = this.layers = this.even = 0;
    this.front = [];
    this.maxR = this.maxZ = this.wholeR = this.wholeZ = 0;
    this.uptake = this.time = this.dt = this.steps = 0;
    this.until = 0;
    this.age = 1;
    this.seed = seed;
    this.arm = arm;
    this.broken = false;
    this.reserve(60, 34);
    this.vapor.fill(this.far);
    this.spread(10);
    this.plan();
    const { along, aside } = this.grid;
    for (let i = 0; i < this.cols; i++) if (along[i] + aside[i] <= 2) this.freeze(i);
  }

  /** 決めた大きさまで育ったか */
  get full(): boolean {
    return this.maxR >= this.radius || this.maxZ >= this.halfHeight;
  }

  /* ---------- 場所の確保 ---------- */

  /** 半径 rad・段の数 lay まで場所を広げる。今より狭くはしない */
  private reserve(rad: number, lay: number): void {
    const { dist, size } = this.grid,
      w0 = this.cols,
      z0 = this.layers;
    let w = 0;
    while (w < size && dist[w] <= rad) w++;
    w = Math.max(w, w0);
    const h = Math.max(lay, z0),
      n = w * h;
    const grow = <T extends Uint8Array | Uint16Array | Float32Array>(from: T, to: T): T => {
      for (let z = 0; z < z0; z++) to.set(from.subarray(z * w0, z * w0 + w0), z * w);
      return to;
    };
    this.vapor = grow(this.vapor, new Float32Array(n));
    this.mass = grow(this.mass, new Float32Array(n));
    this.state = grow(this.state, new Uint8Array(n));
    this.sideIce = grow(this.sideIce, new Uint8Array(n));
    this.vertIce = grow(this.vertIce, new Uint8Array(n));
    this.born = grow(this.born, new Uint16Array(n));
    this.ease = grow(this.ease, new Float32Array(n));
    for (let z = 0; z < h; z++) this.vapor.fill(this.far, z * w + (z < z0 ? w0 : 0), z * w + w);
    if (w0) this.front = this.front.map((k) => Math.floor(k / w0) * w + (k % w0));
    this.cols = w;
    this.layers = h;
  }

  /** even 段までを等間隔にし、その上の間隔を広げる。前の間隔で持っていた水蒸気は、新しい高さへ移す */
  private spread(even: number): void {
    const n = this.layers,
      w = this.cols,
      z0 = this.even,
      old = this.height,
      zp = new Float32Array(n + 1),
      up = new Float32Array(n),
      down = new Float32Array(n);
    let step = 1;
    for (let z = 1; z <= n; z++) {
      if (z > even) step *= STRETCH;
      zp[z] = zp[z - 1] + step;
    }
    for (let z = 0; z < n; z++) {
      const u = zp[z + 1] - zp[z],
        d = z ? zp[z] - zp[z - 1] : u;
      up[z] = 2 / (u * (u + d));
      down[z] = 2 / (d * (u + d));
    }
    if (z0) {
      const was = this.vapor.slice(z0 * w),
        top = old.length - 2;
      for (let z = z0 + 1; z < n; z++) {
        let k = z0;
        while (k < top - 1 && old[k + 1] < zp[z]) k++;
        const f = clamp((zp[z] - old[k]) / (old[k + 1] - old[k]), 0, 1),
          a = (k - z0) * w,
          b = Math.min(k + 1 - z0, n - 1 - z0) * w;
        for (let i = 0; i < w; i++) this.vapor[z * w + i] = was[a + i] * (1 - f) + was[b + i] * f;
      }
    }
    this.height = zp;
    this.upK = up;
    this.downK = down;
    this.even = even;
  }

  /** z 段の氷の上に、等間隔の段が足りるようにする */
  private headroom(z: number): void {
    while (z + 5 > this.even) {
      if (this.even + 26 > this.layers) this.reserve(0, this.even + 40);
      this.spread(this.even + 6);
    }
  }

  /* ---------- 氷 ---------- */

  private freeze(k: number): void {
    const { cols: w, state, grid } = this;
    if (state[k] === ICE) return;
    state[k] = ICE;
    this.vapor[k] = 0;
    this.mass[k] = 1;
    this.born[k] = this.age;
    const z = Math.floor(k / w),
      i = k - z * w;
    this.maxR = Math.max(this.maxR, grid.along[i] + grid.aside[i]);
    this.maxZ = Math.max(this.maxZ, z);
    for (let j = 0; j < 6; j++) this.touch(z, grid.near[i * 6 + j]);
    this.touch(z + 1, i);
    if (z > 0) this.touch(z - 1, i);
  }

  /** 隣が凍った点を、氷に触れている点として数え直す */
  private touch(z: number, i: number): void {
    const { cols: w, state, grid } = this,
      k = z * w + i;
    if (state[k] === ICE) return;
    if (state[k] === AIR) {
      state[k] = EDGE;
      this.mass[k] = 0;
      this.ease[k] = this.easeAt(i);
      this.front.push(k);
    }
    let side = 0;
    for (let j = 0; j < 6; j++) if (state[z * w + grid.near[i * 6 + j]] === ICE) side++;
    /* 中央の面は上下が対称なので、下の隣は上の隣と同じ */
    const below = (z === 0 ? 1 : z - 1) * w + i;
    this.sideIce[k] = side;
    this.vertIce[k] = Number(state[k + w] === ICE) + Number(state[below] === ICE);
  }

  /* ---------- 形の乱れ ---------- */

  /** 付いた粒の場所・枝の遅れ・枝が折れる時期を決める。種と枝の番号だけで決まる */
  private plan(): void {
    const h = (k: number, c: number): number => hash(this.seed * 7 + this.arm, k, c),
      R = this.radius;
    this.spots = Array.from({ length: SPOTS }, (_, i): Spot => {
      const r = 7 + (R - 7) * Math.sqrt(h(i, 1)),
        a = (h(i, 2) - 0.5) * 0.92;
      return [r * Math.cos(a), r * Math.sin(a), 1.1 + 2.4 * h(i, 3) ** 2, h(i, 4)];
    });
    this.slow = h(90, 1);
    this.snap =
      h(91, 1) < SNAP_CHANCE ? { at: R * (0.3 + 0.5 * h(92, 1)), keep: 0.5 + 0.32 * h(93, 1), p: h(91, 2) } : null;
  }

  /** その場所の縁の育ちやすさ。隣の枝との境（±30 度）では 1 に近づけ、枝どうしをつなぐ */
  private easeAt(i: number): number {
    const amp = this.amp;
    if (!amp) return 1;
    const [q, r] = this.grid.axial(i),
      [x, y] = this.grid.xy(i),
      inner = Math.max(0, 1 - (Math.abs(Math.atan2(y, x)) / 0.5236) ** 4),
      c = this.seed * 13 + this.arm,
      fine = hash(q + 500, r + 500, c) - 0.5,
      coarse = hash((q + 600) >> 2, (r + 600) >> 2, c + 77) - 0.5,
      lag = 1 - amp * inner * 0.42 * this.slow * Math.min(1, this.grid.dist[i] / 14),
      f = Math.exp(amp * inner * (1.5 * fine + 1.7 * coarse)) * lag,
      spot = this.spots.some(([X, Y, R, at]) => at < amp * 0.85 && (X - x) ** 2 + (Y - y) ** 2 < R * R);
    return spot ? f * 0.02 : f;
  }

  /** 枝を、先端までの長さの keep の所で折る */
  private breakOff(keep: number): void {
    const { cols: w, even: h, state, grid } = this,
      cut = this.maxR * keep,
      c = this.seed + this.arm,
      tilt = (hash(5, 5, c) - 0.5) * 1.4;
    for (let i = 0; i < w; i++) {
      const [x, y] = grid.xy(i),
        edge = cut + (hash(grid.axial(i)[1] + 500, 7, c) - 0.5) * 5 + y * tilt;
      if (x <= edge || Math.abs(y) >= x * 0.5) continue;
      for (let z = 0; z < h; z++) {
        const k = z * w + i;
        if (state[k] === AIR) continue;
        state[k] = AIR;
        this.mass[k] = 0;
        this.vapor[k] = this.far * 0.4;
      }
    }
    /* 残った氷のまわりを数え直す */
    for (const k of this.front) if (state[k] === EDGE) state[k] = AIR;
    this.front = [];
    let r = 0;
    for (let z = 0; z < h - 1; z++)
      for (let i = 0; i < w; i++) {
        if (state[z * w + i] !== ICE) continue;
        r = Math.max(r, grid.along[i] + grid.aside[i]);
        for (let j = 0; j < 6; j++) this.touch(z, grid.near[i * 6 + j]);
        this.touch(z + 1, i);
        if (z) this.touch(z - 1, i);
      }
    this.maxR = r;
    this.broken = true;
  }

  /* ---------- 1 手 ---------- */

  /** 面に届いた分子が付く割合。横にも上下にも氷がある所は段なので、必ず付く */
  private attach(side: number, vert: number, s: number): number {
    if (side && vert) return 1;
    if (vert) return Math.exp(-this.basal / s);
    return side <= 2 ? Math.exp(-this.prism / s) : 1;
  }

  step(): void {
    const { snap } = this;
    if (snap && snap.p < this.amp && !this.broken && this.maxR > snap.at && this.maxR > this.maxZ * 2)
      this.breakOff(snap.keep);
    const R = Math.max(this.maxR, this.wholeR),
      Z = Math.max(this.maxZ, this.wholeZ),
      big = Math.max(R, Z),
      rad = Math.min(this.grid.reach - 1, R + 0.4 * big + 9),
      top = Z + 0.45 * big + 9;
    if (this.maxZ + 5 > this.even) this.headroom(this.maxZ);
    if (rad + 2 > this.grid.dist[this.cols - 1] && this.cols < this.grid.size) this.reserve(rad * 1.3 + 4, 0);
    this.diffuse(rad, top);
    this.accrete();
  }

  /** 半径 rad・高さ top までの水蒸気を、今の氷の形に合わせる */
  private diffuse(rad: number, top: number): void {
    const { cols: w, vapor: s, state, sideIce, vertIce, ease, height, upK, downK } = this,
      { near, dist, colors } = this.grid;
    let zd = this.even;
    while (zd < this.layers - 1 && height[zd] < top) zd++;
    /* 計算する列は 0〜inner。その外側の 1 周と一番上の段は、結晶を 1 点の吸い込み口とみなした値にする */
    let inner = 0,
      hi = w;
    while (inner < hi) {
      const c = (inner + hi) >> 1;
      if (dist[c] <= rad) inner = c + 1;
      else hi = c;
    }
    let outer = inner;
    while (outer < w && dist[outer] <= rad + 1.01) outer++;
    const sink = this.uptake / (4 * Math.PI);
    for (let z = 0; z <= zd; z++)
      for (let i = z === zd ? 0 : inner; i < outer; i++)
        s[z * w + i] = Math.max(0, this.far - sink / Math.sqrt(dist[i] * dist[i] + height[z] * height[z]));
    const counts = colors.map((c) => {
      let lo = 0,
        up = c.length;
      while (lo < up) {
        const m = (lo + up) >> 1;
        if (c[m] < inner) lo = m + 1;
        else up = m;
      }
      return lo;
    });
    for (let sweep = 0; sweep < SWEEPS; sweep++) {
      const down = (this.steps + sweep) & 1;
      for (let zz = 0; zz < zd; zz++) {
        const z = down ? zd - 1 - zz : zz,
          o = z * w,
          up = o + w,
          dn = z === 0 ? up : o - w,
          A = upK[z],
          B = downK[z],
          inv = 1 / (4 + A + B),
          clear = z >= this.maxZ + 2;
        for (let c = 0; c < 3; c++) {
          const list = colors[c],
            n = counts[c];
          for (let p = 0; p < n; p++) {
            const i = list[p],
              e = i * 6,
              k = o + i,
              f = clear ? AIR : state[k];
            if (f === ICE) continue;
            if (f === AIR) {
              const g =
                  ((s[o + near[e]] +
                    s[o + near[e + 1]] +
                    s[o + near[e + 2]] +
                    s[o + near[e + 3]] +
                    s[o + near[e + 4]] +
                    s[o + near[e + 5]]) *
                    SIDE +
                    s[up + i] * A +
                    s[dn + i] * B) *
                  inv,
                x = s[k] + OMEGA * (g - s[k]);
              s[k] = x < 0 ? 0 : x;
              continue;
            }
            /* 氷に触れた点: 届いた分と、面に付いて減る分を釣り合わせる */
            let sh = 0,
              nh = 0,
              sv = 0,
              nv = 0;
            for (let j = 0; j < 6; j++) {
              const u = o + near[e + j];
              if (state[u] !== ICE) {
                sh += s[u];
                nh++;
              }
            }
            if (state[up + i] !== ICE) {
              sv += s[up + i];
              nv++;
            }
            if (state[dn + i] !== ICE) {
              sv += s[dn + i];
              nv++;
            }
            const a =
                this.attach(sideIce[k], vertIce[k], Math.max(s[k], 1e-7)) * (sideIce[k] ? Math.min(1.5, ease[k]) : 1),
              g = (sh * SIDE + sv) / (nh * SIDE + nv + ((6 - nh) * SIDE + 2 - nv) * a * KX);
            s[k] = 0.5 * (s[k] + g);
          }
        }
      }
    }
  }

  /** 氷に触れた点に氷をためて、いっぱいになった点を凍らせる */
  private accrete(): void {
    const { cols: w, front, mass, state, vapor, sideIce, vertIce, ease } = this,
      { weight } = this.grid;
    if (this.flux.length < front.length) this.flux = new Float32Array(front.length * 2 + 64);
    const flux = this.flux;
    let n = 0,
      flat = 0,
      stepped = 0,
      total = 0;
    for (const k of front) {
      if (state[k] !== EDGE) continue;
      const h = sideIce[k],
        v = vertIce[k],
        s = Math.max(vapor[k], 1e-7),
        y = (h * SIDE + v) * this.attach(h, v, s) * (h ? ease[k] : 1) * KX * s;
      front[n] = k;
      flux[n++] = y;
      const z = Math.floor(k / w);
      total += y * weight[k - z * w] * (z ? 2 : 1);
      if (h >= 3 || (h && v)) stepped = Math.max(stepped, y);
      else flat = Math.max(flat, y / Math.max(0.05, 1 - mass[k]));
    }
    front.length = n;
    this.uptake += 0.3 * (total * (Math.sqrt(3) / 2) - this.uptake);
    if (this.steps++ < SETTLE) {
      this.dt = 0;
      return;
    }
    const unit = (CELL_UM * CELL_UM) / DIFFUSION / this.rate;
    let dt = Math.min(FILL_FLAT / (flat + 1e-30), FILL_STEP / (stepped + 1e-30));
    if (this.until && this.time + dt * unit > this.until) dt = Math.max(0, (this.until - this.time) / unit);
    this.dt = dt * unit;
    this.time += this.dt;
    /* 丸めの差で左右の形がずれないよう、たまった量の端数を落とす */
    for (let j = 0; j < n; j++) mass[front[j]] = Math.round((mass[front[j]] + flux[j] * dt) * 16384) / 16384;
    for (let j = 0; j < n; j++) if (mass[front[j]] >= 0.999) this.freeze(front[j]);
  }

  /* ---------- 隣の枝とのやり取り ---------- */

  /** side（0: +30 度、1: −30 度）の境にある点の今の状態 */
  border(side: 0 | 1): Border {
    const line = this.grid.borders[side],
      n = line.length,
      h = this.maxZ + 3,
      w = this.cols,
      ice = new Uint8Array(n * h),
      s = new Float32Array(n * h).fill(-1);
    for (let z = 0; z < h; z++)
      for (let a = 1; a < n; a++) {
        const i = line[a];
        if (i < 0 || i >= w) break;
        const frozen = this.state[z * w + i] === ICE;
        ice[z * n + a] = Number(frozen);
        if (!frozen) s[z * n + a] = this.vapor[z * w + i];
      }
    return { n, h, ice, s };
  }

  /** 隣の枝の境の状態を取り込む。氷はそのままつなぎ、水蒸気は間の値にする */
  join(side: 0 | 1, from: Border): void {
    const line = this.grid.borders[side],
      { n, h, ice, s } = from;
    this.headroom(h);
    for (let z = 0; z < h; z++)
      for (let a = 1; a < n; a++) {
        const i = line[a],
          j = z * n + a;
        if (i < 0) break;
        if (ice[j] && i >= this.cols) this.reserve(this.grid.dist[i] * 1.2 + 6, 0);
        if (i >= this.cols) break;
        const k = z * this.cols + i;
        if (this.state[k] === ICE) continue;
        if (ice[j]) this.freeze(k);
        else if (s[j] >= 0) this.vapor[k] = 0.5 * (this.vapor[k] + s[j]);
      }
  }

  /** 平面で見た形の量。どれも結晶全体での値 */
  measure(): Measure {
    const { cols: w, state, grid } = this,
      h = this.maxZ + 1,
      end = Math.max(1, Math.round(this.maxZ * 0.92)),
      covered = new Uint8Array(grid.size),
      m: Measure = { area: 0, edge: 0, volume: 0, middle: 0, end: 0 };
    for (let i = 0; i < w; i++) {
      let n = 0;
      for (let z = 0; z < h; z++) if (state[z * w + i] === ICE) n++;
      if (!n) continue;
      const r = grid.along[i] + grid.aside[i];
      covered[i] = 1;
      m.area += grid.weight[i];
      m.volume += grid.weight[i] * n;
      if (state[i] === ICE) m.middle = Math.max(m.middle, r);
      if (state[end * w + i] === ICE) m.end = Math.max(m.end, r);
    }
    for (let i = 0; i < w; i++)
      if (covered[i]) for (let j = 0; j < 6; j++) if (!covered[grid.near[i * 6 + j]]) m.edge += grid.weight[i];
    return m;
  }
}

export interface Measure {
  /** 上から見た面積と縁の長さ（格子の点の数） */
  area: number;
  edge: number;
  /** 上半分の体積 */
  volume: number;
  /** 高さの中央の面と、端に近い面の半径 */
  middle: number;
  end: number;
}
