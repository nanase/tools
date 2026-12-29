/** 1 台の車の音。エンジン・タイヤの鳴り・ブレーキの音を、走りの値からサンプルごとに作る（AudioContext に依存しない） */
import { G } from './drive';
import { type Bank, CYCLES, NODES } from './engine-bank';

export interface Now {
  /** 速さ [m/s] */
  v: number;
  /** 横向きの加速度 [m/s²] */
  ay: number;
  /** 減速 [m/s²] */
  brake: number;
}
/** 1 km/h あたりの回転数と、下限の回転数 [rpm]。変速はしない */
const RPM = 32,
  IDLE = 800;
/** コーナリングパワーを、タイヤ 1 本に掛かる重さで割った値 [1/rad]。5 kN で 0.95 kN/deg（酒井 1994 の図 14） */
const CP = (0.95 / 5) * (180 / Math.PI);
/** 音ごとの大きさ */
const LEVEL = { engine: 0.1, squeal: 0.085, wet: 0.115, brake: 0.1 };
/** タイヤの 1 周 [m] */
const ROUND = 1.95;

const rpmOf = (v: number): number => Math.max(IDLE, v * 3.6 * RPM);
/** x が a から b へ進む間に、0 から 1 へなめらかに変わる */
function ramp(x: number, a: number, b: number): number {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
/** 横向きの力の、摩擦の限界に対する割合 */
const use = (q: Now, mu: number): number => Math.abs(q.ay) / (mu * G);
/** タイヤが横へ滑る速さ [m/s]。横向きの力と摩擦の限界から、ブラシモデルで求める */
const slipSpeed = (q: Now, mu: number): number =>
  q.v * Math.sin(((3 * mu) / CP) * (1 - Math.cbrt(1 - Math.min(1, use(q, mu)))));
/** タイヤの鳴りの強さ 0〜1。横滑りが 0.8 m/s を超え、横向きの力が限界に近いときだけ鳴る */
export const squealOf = (q: Now, mu: number): number => ramp(slipSpeed(q, mu), 0.8, 1.2) * ramp(use(q, mu), 0.72, 1.02);

/** 2 次の帯域通過フィルタ */
class Band {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private readonly b: number;
  private readonly a1: number;
  private readonly a2: number;
  constructor(f: number, q: number, fs: number) {
    const w = (2 * Math.PI * f) / fs,
      al = Math.sin(w) / (2 * q);
    this.b = al / (1 + al);
    this.a1 = (-2 * Math.cos(w)) / (1 + al);
    this.a2 = (1 - al) / (1 + al);
  }
  run(x: number): number {
    const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}
/** 周期の決まった雑音（xorshift）。−1〜1 */
class Noise {
  constructor(private s: number) {}
  next(): number {
    let { s } = this;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.s = s;
    return s / 2147483648;
  }
}

/** エンジン。近い 2 つの回転数の表を、同じ位相で混ぜる */
class Engine {
  private rpm = 0;
  /** 1 で踏んでいる、0 で放している */
  private load = 1;
  private lp = 0;
  private lp2 = 0;
  private hp = 0;
  private was = 0;
  private readonly air: Band;
  private readonly kl: number;
  private readonly kh: number;
  constructor(
    private readonly bank: Bank,
    private phase: number,
  ) {
    const { fs } = bank;
    this.air = new Band(900, 0.6, fs);
    this.kl = 1 - Math.exp((-2 * Math.PI * 2200) / fs);
    this.kh = Math.exp((-2 * Math.PI * 35) / fs);
  }
  start(q: Now): void {
    if (this.rpm) return;
    this.rpm = rpmOf(q.v);
    this.load = q.brake > 0.1 ? 0 : 1;
  }
  private read(table: Float32Array, span: number): number {
    const p = this.phase * span,
      a = Math.floor(p),
      x = table[a % table.length];
    return x + (table[(a + 1) % table.length] - x) * (p - a);
  }
  run(v: number, brake: number, z: number): number {
    const { fs, on, off, span } = this.bank,
      dt = 1 / fs;
    this.rpm += (rpmOf(v) - this.rpm) * (dt / 0.03);
    this.load += ((brake > 0.1 ? 0 : 1) - this.load) * (dt / 0.12);
    this.phase = (this.phase + (this.rpm / 120) * dt) % CYCLES;
    let j = 0;
    while (j < NODES.length - 2 && this.rpm > NODES[j + 1]) j++;
    const u = Math.log(this.rpm / NODES[j]) / Math.log(NODES[j + 1] / NODES[j]),
      w = Math.max(0, Math.min(1, u)),
      mix = (t: Float32Array[]): number => this.read(t[j], span[j]) * (1 - w) + this.read(t[j + 1], span[j + 1]) * w;
    let e = mix(on) * this.load;
    if (this.load < 0.999) e += mix(off) * (1 - this.load);
    this.lp += (e - this.lp) * this.kl;
    this.lp2 += (this.lp - this.lp2) * this.kl;
    this.hp = this.kh * (this.hp + this.lp2 - this.was);
    this.was = this.lp2;
    /* 排気の強弱に合わせた空気の音を少し足す */
    return this.hp + this.air.run(z * Math.abs(this.hp)) * 0.55;
  }
}

/** タイヤの鳴り。乾いた路面は 700 Hz とその倍音、濡れた路面は水を切る音 */
class Tire {
  private amp = 0;
  /** 高さの近い 2 つの音。p は位相、w・a・r は高さ・大きさ・速い震えの揺らぎ */
  private readonly tones: { f: number; p: number; w: number; a: number; r: number }[];
  private readonly rough: Band[];
  private readonly water: Band[];
  constructor(
    private readonly fs: number,
    private readonly noise: Noise,
    pitch: number,
  ) {
    this.tones = [1, 1.047].map((k, i) => ({ f: 700 * k * pitch, p: 0.3 * i, w: 0, a: 1, r: 0 }));
    this.rough = [700, 1400, 2100].map((f) => new Band(f, 9, fs));
    this.water = [new Band(2300, 0.7, fs), new Band(5200, 0.8, fs)];
  }
  run(goal: number, wet: boolean, z: number): number {
    const dt = 1 / this.fs;
    this.amp += (goal - this.amp) * (dt / (goal > this.amp ? 0.035 : 0.07));
    if (this.amp <= 1e-4) return 0;
    if (wet) return (this.water[0].run(z) + 0.7 * this.water[1].run(z)) * this.amp * LEVEL.wet;
    let y = this.rough[0].run(z * 5) + 0.8 * this.rough[1].run(z * 5) + 0.7 * this.rough[2].run(z * 5);
    for (const o of this.tones) y += this.tone(o, dt);
    return Math.tanh(y * 0.45) * 1.4 * this.amp ** 1.3 * LEVEL.squeal;
  }
  /** 高さと大きさは、ゴムの引っ掛かり方につれて揺れる */
  private tone(o: Tire['tones'][number], dt: number): number {
    const { noise } = this;
    o.w += (noise.next() * 9 - o.w) * dt * 28;
    o.a += (noise.next() * 9 - o.a) * dt * 16;
    o.r += (noise.next() * 7 - o.r) * dt * 230;
    const bend = 0.965 + 0.045 * this.amp + 0.022 * Math.max(-1, Math.min(1, o.w * 14));
    o.p = (o.p + o.f * bend * dt) % 1;
    const h = 2 * Math.PI * o.p,
      amp = Math.max(0.12, 0.8 + 12 * o.a) * (1 + 7 * Math.max(-0.1, Math.min(0.1, o.r)));
    return amp * (Math.sin(h) + 0.79 * Math.sin(2 * h + 0.6) + 0.63 * Math.sin(3 * h + 1.9) + 0.14 * Math.sin(4 * h));
  }
}

/** ブレーキ。パッドのこすれる音が、車輪の 1 回りごとに少し強弱する */
class Pads {
  private press = 0;
  private turn = 0;
  private readonly bands: Band[];
  constructor(private readonly fs: number) {
    this.bands = [new Band(1500, 0.8, fs), new Band(3600, 1.1, fs)];
  }
  run(v: number, brake: number, z: number): number {
    const dt = 1 / this.fs;
    this.press += (brake - this.press) * (dt / 0.05);
    if (this.press <= 1e-3) return 0;
    this.turn = (this.turn + (v / ROUND) * dt) % 1;
    const rub = this.bands[0].run(z) + 0.45 * this.bands[1].run(z),
      force = Math.min(1, this.press / 3) ** 0.8 * Math.min(1, v / 9);
    return rub * force * (1 + 0.32 * Math.sin(2 * Math.PI * this.turn)) * LEVEL.brake;
  }
}

export class Voice {
  private readonly noise: Noise;
  private readonly engine: Engine;
  private readonly tire: Tire;
  private readonly pads: Pads;
  /** id で、2 台の音の高さと揺らぎを少し変える */
  constructor({ fs, ...tables }: Bank, id: number) {
    this.noise = new Noise(0x1234567 + id * 0x3c6ef35);
    this.engine = new Engine({ fs, ...tables }, id * 5.37);
    this.tire = new Tire(fs, this.noise, id ? 1.018 : 1);
    this.pads = new Pads(fs);
  }
  /** out の at から n サンプルを書く。値は a から b へまっすぐ変える */
  run(out: Float32Array, at: number, n: number, a: Now, b: Now, mu: number, wet: boolean): void {
    const s0 = squealOf(a, mu),
      s1 = squealOf(b, mu);
    this.engine.start(a);
    for (let i = 0; i < n; i++) {
      const u = i / n,
        v = a.v + (b.v - a.v) * u,
        brake = a.brake + (b.brake - a.brake) * u,
        z = this.noise.next();
      out[at + i] =
        this.engine.run(v, brake, z) * LEVEL.engine +
        this.tire.run(s0 + (s1 - s0) * u, wet, z) +
        this.pads.run(v, brake, z);
    }
  }
}
