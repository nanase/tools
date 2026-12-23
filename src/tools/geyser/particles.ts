/** 図の中で動く粒。噴き上がる水・しぶき・湯気・縦穴の中の泡・壁から落ちる水。時間は見た目の秒で進める */
import { clamp } from '@lib/num/clamp';
import { random as rnd } from '@lib/num/rng';
import { DEPTH, sliceAt } from './conduit';
import type { Moment } from './model';
import { groundAt } from './terrain';

const G = 9.8,
  WIND = 1.6;
/** 粒の数の上限 */
const DROPS = 5200,
  PUFFS = 330,
  BUBBLES = 700;

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  /** 泡立って広がる水か、しずくか */
  foam: boolean;
  age: number;
  seed: number;
}
interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  size: number;
  thick: number;
  age: number;
  life: number;
  look: readonly [number, number, number];
}
/** 泡のいる所: shaft 縦穴、side 横の空洞、duct 横の空洞から縦穴へ出る途中 */
interface Bubble {
  x: number;
  depth: number;
  size: number;
  phase: number;
  where: 'shaft' | 'side' | 'duct';
}
interface Fall {
  x: number;
  depth: number;
  vx: number;
  v: number;
}

const keepLast = <T>(list: T[], max: number): T[] => (list.length > max ? list.slice(-max) : list);

export class Particles {
  time = 0;
  /** 口のまわりの濡れ具合（0〜1） */
  wet = 0;
  drops: Drop[] = [];
  puffs: Puff[] = [];
  bubbles: Bubble[] = [];
  falls: Fall[] = [];
  /** もう見せたしぶきと、横の空洞の泡の時刻 */
  private splashed = 0;
  private slugged = 0;
  private owed = 0;

  /** 粒を消し、m の時点までのしぶきと泡を見せたことにする */
  reset(m: Moment): void {
    this.drops = [];
    this.puffs = [];
    this.bubbles = [];
    this.falls = [];
    this.splashed = m.splashAt;
    this.slugged = m.slugAt;
  }

  move(m: Moment, dt: number): void {
    this.time += dt;
    const erupting = m.phase === 'erupt';
    if (erupting && m.height > 0.5) this.spout(m, dt);
    if (!erupting && m.splashAt !== this.splashed && m.t - m.splashAt < 4) {
      this.splashed = m.splashAt;
      this.splash();
    }
    this.moveDrops(m.height, dt);
    this.moveSteam(m, erupting, dt);
    const wet = erupting ? 1 : m.phase === 'pre' ? 0.35 : 0;
    this.wet += (wet - this.wet) * Math.min(1, dt * (erupting ? 0.8 : 0.12));
    if (erupting) {
      this.bubbles = [];
      this.falls = [];
      return;
    }
    this.addBubbles(m, dt);
    this.moveBubbles(m, dt);
    this.moveFalls(m, dt);
  }

  private spout({ height, c }: Moment, dt: number): void {
    const top = Math.sqrt(2 * G * height),
      wide = c.neck > 0.3 ? 2.2 : 1,
      n = Math.min(26, 14 + height * 0.4) * dt * 34;
    for (let i = 0; i < n; i++) {
      const v = top * (0.52 + 0.5 * Math.sqrt(rnd())),
        a = rnd() * 2 * Math.PI,
        out = v * (0.035 + 0.05 * rnd()) * wide,
        foam = rnd() < 0.3;
      this.drops.push({
        x: Math.cos(a) * 0.2 * wide,
        y: Math.sin(a) * 0.3 * wide,
        z: 0,
        vx: Math.cos(a) * out,
        vy: Math.sin(a) * out,
        vz: v,
        size: foam ? 0.35 + 0.35 * rnd() : 0.025 + 0.05 * rnd(),
        foam,
        age: 0,
        seed: rnd(),
      });
    }
  }
  private splash(): void {
    const height = 2.2 + 5 * rnd();
    for (let i = 0; i < 320; i++) {
      const v = Math.sqrt(2 * G * height) * (0.4 + 0.65 * rnd()),
        a = rnd() * 2 * Math.PI,
        out = v * 0.13 * rnd(),
        foam = rnd() < 0.14;
      this.drops.push({
        x: Math.cos(a) * 0.2,
        y: Math.sin(a) * 0.3,
        z: -0.5 * rnd(),
        vx: Math.cos(a) * out,
        vy: Math.sin(a) * out,
        vz: v,
        size: foam ? 0.14 + 0.16 * rnd() : 0.03 + 0.05 * rnd(),
        foam,
        age: 0,
        seed: rnd(),
      });
    }
    for (let i = 0; i < 2; i++) this.puff(0, height * 0.4 * rnd(), 0.6, 1.4);
  }
  private moveDrops(height: number, dt: number): void {
    for (const d of this.drops) {
      const drag = (d.foam ? 0.25 : 0.1) * dt;
      d.age += dt;
      d.vz -= G * dt;
      d.vx += (WIND * 0.8 - d.vx) * drag;
      d.vy -= d.vy * drag;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.foam) d.size += dt * (0.32 + height * 0.004);
    }
    this.drops = keepLast(
      this.drops.filter((d) => d.z > groundAt(d.x, Math.abs(d.y)) && !(d.foam && d.age > 4.5)),
      DROPS,
    );
  }

  private puff(x: number, z: number, size: number, thick: number): void {
    this.puffs.push({
      x: x + (rnd() - 0.5) * 0.5,
      y: (rnd() - 0.3) * 0.8,
      z,
      vx: rnd() * 0.6,
      vz: 1.5 * thick + rnd(),
      size: size * (0.7 + 0.6 * rnd()),
      thick,
      age: 0,
      life: 6 + 6 * rnd(),
      look: [rnd(), rnd(), rnd()],
    });
  }
  private moveSteam(m: Moment, erupting: boolean, dt: number): void {
    const after = m.phase === 'steam' && m.steam > 0.02 ? 7 : 0;
    this.owed += (erupting ? 9 + m.height * 0.35 : Math.min(7, 0.8 + m.steam * 40 + after)) * dt;
    for (; this.owed > 1; this.owed--) {
      const z = erupting ? m.height * rnd() ** 0.8 * 0.95 : 0.2;
      this.puff(z * 0.03, z, erupting ? 1 + z * 0.045 : 0.45, erupting ? 1.4 : 1);
    }
    for (const p of this.puffs) {
      p.age += dt;
      p.vz += ((erupting ? 3.2 : 1.6) * p.thick * (1 - p.age / p.life) - p.vz * 0.5) * dt;
      p.vx += (WIND * (1 + p.z * 0.03) - p.vx) * dt * 0.7;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.size += dt * (0.55 + 0.03 * p.z) * p.thick;
    }
    this.puffs = keepLast(
      this.puffs.filter((p) => p.age < p.life),
      PUFFS,
    );
  }

  private addBubbles(m: Moment, dt: number): void {
    for (let k = 0; k < m.n; k++) {
      /* 沸点に近い所ほど、小さな泡が立つ */
      const near = m.fill[k] * Math.max(0, 1 - (m.boil[k] - m.temp[k]) / 7);
      if (rnd() >= (m.bubbles[k] * 22 + near * 0.5) * (61 / m.n) * dt) continue;
      const { south, north } = sliceAt(m.depth[k]);
      this.bubbles.push({
        x: south + (north - south) * (0.12 + 0.76 * rnd()),
        depth: m.depth[k],
        size: 0.035 + 0.05 * rnd(),
        phase: rnd() * 6,
        where: 'shaft',
      });
    }
    if (!m.c.side || m.level >= 14) return;
    if (rnd() < dt * 9)
      this.bubbles.push({
        x: -3.7 + (rnd() - 0.5) * 3,
        depth: 15.9,
        size: 0.04 + 0.05 * rnd(),
        phase: rnd() * 6,
        where: 'side',
      });
    if (m.slugAt === this.slugged) return;
    this.slugged = m.slugAt;
    for (let i = 0; i < 26; i++)
      this.bubbles.push({
        x: -1.9 - rnd() * 2.6,
        depth: 15.72 + rnd() * 0.3,
        size: 0.05 + 0.1 * rnd(),
        phase: rnd() * 6,
        where: 'duct',
      });
  }
  private moveBubbles(m: Moment, dt: number): void {
    for (const b of this.bubbles) {
      if (b.where === 'duct') {
        b.x += 1.7 * dt;
        if (b.x > -0.12) b.where = 'shaft';
      } else {
        b.depth -= (1.2 + b.size * 9) * dt;
        b.x += Math.sin(b.phase + this.time * 5) * 0.1 * dt;
      }
      /* 冷たい水の中では縮み、沸点に近い所では育つ */
      const k = clamp(Math.floor((DEPTH - b.depth) / m.dz), 0, m.n - 1),
        cold = m.boil[k] - m.temp[k];
      b.size *= 1 + dt * (cold > 6 ? -0.9 : cold > 2 ? -0.25 : 0.35);
      if (b.where !== 'shaft') continue;
      const { south, north } = sliceAt(b.depth),
        gap = b.size + 0.02;
      b.x = Math.max(south + gap, Math.min(north - gap, b.x));
    }
    this.bubbles = keepLast(
      this.bubbles.filter(
        (b) => b.depth > Math.max(m.level, b.where === 'side' ? 13.75 : 0) && b.size > 0.018 && b.size < 0.4,
      ),
      BUBBLES,
    );
  }
  private moveFalls(m: Moment, dt: number): void {
    if (m.inflow > 0.5 && m.level > 7.9)
      for (let i = 0; i < dt * 130; i++)
        this.falls.push({ x: -0.33 + 0.12 * rnd(), depth: 7.65, vx: 0.2 + 0.35 * rnd(), v: 0 });
    for (const f of this.falls) {
      f.v += G * dt;
      f.depth += f.v * dt;
      f.x += f.vx * dt;
    }
    this.falls = this.falls.filter(
      (f) => f.depth < m.level && f.x < sliceAt(f.depth).north - 0.05 && f.depth < DEPTH - 0.2,
    );
  }
}
