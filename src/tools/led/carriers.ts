/**
 * バンド図の上の電子と正孔の動き。立体の図と平面の図で共有する。
 * 粒の数と速さは見やすさで決めたもので、実際の値ではない
 */
import { clamp } from '@lib/num/clamp';
import { random } from '@lib/num/rng';
import { DIM } from './circuit';
import type { Kind } from './kinds';
import { HALF_X, HALF_Z, type Land, landOf, lower, RAMP, upper, WELL } from './land';

/** 電子と正孔の、それぞれの数 */
export const COUNT = 18;
const EDGE = WELL + RAMP;

/** 電子か正孔 1 つ。q は中央からの距離で、電子は右、正孔は左へ測る */
export interface Carrier {
  q: number;
  z: number;
  /** 乗っている段の高さ。段の境目で急に飛ばないよう、少し遅れて追いつく */
  y: number;
  vq: number;
  vz: number;
  /** 外側を漂う・中央へ進む・坂の途中で戻る・発光層に着いた */
  mode: 'drift' | 'go' | 'back' | 'arrived';
  /** 発光層の中で止まる所 */
  goal: number;
  age: number;
}
/** 正孔へ落ちている電子。(x0, z0) から (x1, z1) へ、t は 0〜1 */
export interface Drop {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  t: number;
}
/** 光の粒。(x, y, z) で生まれて (u, v, w) の向きへ飛ぶ。t は生まれてからの時間 [s] */
export interface Photon {
  x: number;
  y: number;
  z: number;
  u: number;
  v: number;
  w: number;
  t: number;
}
/** 光の粒の速さと、消えるまでに進む長さ */
export const PHOTON_SPEED = 5.2,
  PHOTON_REACH = 5.6;

const between = (a: number, b: number): number => a + random() * (b - a);
const fresh = (q = between(EDGE + 0.3, HALF_X - 0.2)): Carrier => ({
  q,
  z: between(-HALF_Z + 0.3, HALF_Z - 0.3),
  y: Number.NaN,
  vq: between(-0.5, 0.5),
  vz: between(-0.4, 0.4),
  mode: 'drift',
  goal: 0,
  age: 0,
});
/** 電極から入ってくる粒 */
const entering = (): Carrier => ({ ...fresh(HALF_X + 0.1), vq: -between(0.8, 2.4) });
const crowd = (): Carrier[] => Array.from({ length: COUNT }, () => fresh());

export class Carriers {
  electrons = crowd();
  holes = crowd();
  drops: Drop[] = [];
  photons: Photon[] = [];
  /** 図に出している電圧 [V]。変えたときは少し遅れて追いつく */
  volts = 0;
  /** 電流が止まってからの時間 [s] */
  private idle = 0;
  private due = 0;

  /** 図に出している形 */
  land(k: Kind): Land {
    return landOf(k, this.volts);
  }
  /** 止まった後に、残った光が消えていく度合い（1 → 0） */
  get fade(): number {
    return clamp(1 - this.idle / 0.3, 0, 1);
  }
  /** i は LED の電流 [A]、v は電圧 [V] */
  step(dt: number, k: Kind, v: number, i: number): void {
    this.volts += (v - this.volts) * Math.min(1, dt * 8);
    const on = i >= DIM,
      l = this.land(k);
    this.idle = on ? 0 : this.idle + dt;
    /* 1 秒に光る回数。実際は電流に比例するが、弱い電流でも光るようすが見えるよう差を縮める */
    const rate = on ? clamp(9 * (i / 0.02) ** 0.62, 0.3, 20) : 0;
    this.due = Math.min(2, this.due + dt * rate);
    const send = this.due >= 1;
    if (send) this.due--;
    /* 入れ替わりに入る粒の高さも下で決めるので、先に組にする */
    this.pair();
    for (const [set, height] of [
      [this.electrons, (q: number) => upper(l, q)],
      [this.holes, (q: number) => lower(l, -q)],
    ] as const) {
      this.choose(set, send, rate, l, dt);
      for (const c of set) move(c, l, dt);
      spread(set);
      for (const c of set) {
        const y = height(c.q);
        c.y = Number.isNaN(c.y) ? y : c.y + (y - c.y) * Math.min(1, dt * 36);
      }
    }
    this.fall(l, dt);
    this.photons = this.photons.filter((p) => {
      p.t += dt;
      return p.t * PHOTON_SPEED < PHOTON_REACH;
    });
    /* 止まった後に発光層へ着いた組も、光らせずに消す */
    if (this.idle > 0.3) {
      this.drops = [];
      this.photons = [];
    }
  }
  /** 中央へ進む粒と、坂を上りきれずに戻る粒を選ぶ */
  private choose(set: Carrier[], send: boolean, rate: number, l: Land, dt: number): void {
    const waiting = set.filter((c) => c.mode === 'drift' && c.age > 0.3).sort((a, b) => a.q - b.q);
    if (!waiting.length) return;
    if (send) {
      const c = waiting[Math.floor(random() * Math.min(4, waiting.length))];
      c.mode = 'go';
      c.goal = between(-WELL + 0.3, WELL - 0.35);
      c.vq = -2.6;
    } else if (rate < 4 && random() < dt * 1.6) {
      waiting[0].mode = 'back';
      waiting[0].vq = -between(1.1, 1.9) - (1 - clamp(l.step / 2.2, 0, 0.9));
    }
  }
  /** 発光層に着いた電子と正孔を組にする */
  private pair(): void {
    for (;;) {
      const a = this.electrons.findIndex((c) => c.mode === 'arrived'),
        b = this.holes.findIndex((c) => c.mode === 'arrived');
      if (a < 0 || b < 0) return;
      const e = this.electrons[a],
        h = this.holes[b];
      this.drops.push({ x0: e.q, z0: e.z, x1: -h.q, z1: h.z, t: 0 });
      this.electrons[a] = entering();
      this.holes[b] = entering();
    }
  }
  /** 電子が正孔まで落ちたら、光の粒を 1 つ、立体のどこかの向きへ出す */
  private fall(l: Land, dt: number): void {
    this.drops = this.drops.filter((d) => {
      d.t += dt / (0.2 + 0.1 * l.gap);
      if (d.t < 1) return true;
      const v = random() * 2 - 1,
        a = random() * 2 * Math.PI,
        s = Math.sqrt(1 - v * v);
      this.photons.push({ x: d.x1, y: lower(l, 0) + 0.2, z: d.z1, u: s * Math.cos(a), v, w: s * Math.sin(a), t: 0 });
      return false;
    });
  }
}

function move(c: Carrier, l: Land, dt: number): void {
  c.age += dt;
  if (c.mode === 'drift') {
    c.q += c.vq * dt;
    c.z += c.vz * dt;
    if (Math.abs(c.vq) > 0.3) c.vq *= 1 - dt * 1.2;
    if (c.q < EDGE + 0.12) c.vq = Math.abs(c.vq);
    if (c.q > HALF_X - 0.2) c.vq = -Math.max(0.15, Math.abs(c.vq));
    if (Math.abs(c.z) > HALF_Z - 0.24) c.vz = -Math.sign(c.z) * Math.abs(c.vz);
  } else if (c.mode === 'go') {
    c.vq = Math.max(-3.6, c.vq - dt * 2);
    c.q += c.vq * dt;
    if (c.q <= c.goal) {
      c.q = c.goal;
      c.mode = 'arrived';
    }
  } else if (c.mode === 'back') {
    if (c.q < EDGE) c.vq += dt * (2 + 3 * l.step);
    c.q += c.vq * dt;
    if (c.q < WELL + 0.16) {
      c.q = WELL + 0.16;
      c.vq = Math.abs(c.vq);
    }
    if (c.vq > 0 && c.q > EDGE + 0.25) {
      c.mode = 'drift';
      c.vq = between(0.4, 1.4);
    }
  }
}
/** 漂う粒どうしが重ならないよう、近いものを離す */
function spread(set: readonly Carrier[]): void {
  const free = set.filter((c) => c.mode === 'drift'),
    keep = (z: number): number => clamp(z, -HALF_Z + 0.22, HALF_Z - 0.22);
  free.forEach((a, n) => {
    for (const b of free.slice(n + 1)) {
      const dx = b.q - a.q,
        dz = b.z - a.z,
        d = Math.hypot(dx, dz) || 1e-3;
      if (d >= 0.5) continue;
      const m = ((0.5 - d) * 0.25) / d;
      a.q -= dx * m;
      b.q += dx * m;
      a.z = keep(a.z - dz * m);
      b.z = keep(b.z + dz * m);
    }
  });
}
/** 落ちている電子の、今の位置（段の上に乗る高さは含まない） */
export function dropAt(d: Drop, l: Land): [x: number, y: number, z: number] {
  const top = upper(l, 0);
  return [d.x0 + (d.x1 - d.x0) * d.t, top + (lower(l, 0) - top) * d.t * d.t, d.z0 + (d.z1 - d.z0) * d.t];
}
