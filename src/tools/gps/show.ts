/** 4 つのシーンの進み方とカメラの動き。計算の結果を、描くもの（Shot）とラベルの位置にする */
import { type Axes, behind, Camera, look, strike, swing, turn } from './camera';
import { clockErr, clockPos } from './dial';
import { solve } from './fix';
import { type Craft, GLOW, type Ring, type Shot } from './gl';
import { Ink } from './ink';
import { PHONE } from './models';
import { add, C, cross, dot, len, RE, scale, sub, unit, type V3 } from './orbit';
import { climb, D, dodge, ease, GLIDE, HEAD, mix, POSES, type Pose, RISE, type Scene } from './path';
import { Space } from './space';
import { Spread } from './spread';
import { DOME, Street } from './street';
import { Tags } from './tags';
import { hit, type Town, walkable } from './town';
import { flight, type Star, type World } from './world';

/** 1 コマを描く間、街と宇宙の描画が共に使うもの */
export interface Frame {
  /** 街の軸（地球に固定した座標）と、街の座標でのカメラ */
  F: Axes;
  eye: V3;
  /** CSS の 1 画素が描く画素のいくつ分か */
  px: number;
  still: boolean;
  space: Ink;
  shade: Ink;
  street: Ink;
  /** 衛星を向き dir・距離 d の所に、幅 span 画素で置く */
  craft: (q: Star, dir: V3, d: number, span: number, tint: number, fade: number) => void;
}

/** 粒の数 */
const DOTS = 1500;
/** 電波のシーンの遅さ。1000 ミリ秒を何倍に引き延ばすか */
const SLOW = 75;
const HOLD = 3.4;
/** 受信の解説で、4 機目を待たせる時間と、初めから繰り返すまでの時間 [s] */
const LAST = 3.2;
const AGAIN = 18;
/** 軌道の解説で、受信機をめぐらせる所（緯度・経度）と、1 か所にいる時間 [s] */
const TOUR: readonly (readonly [number, number])[] = [
  [1.3, 103.8],
  [19.1, 72.9],
  [-1.3, 36.8],
  [48.9, 2.4],
  [14.7, -17.4],
  [-23.5, -46.6],
  [19.4, -99.1],
  [61.2, -149.9],
  [35.68, 139.75],
];
const STAY = 3.8;

/** 時刻と受信の解説で使う衛星の高さの下限 [°] */
const LOW = 11;

export class Show {
  scene: Scene = 'rx';
  /** 0 = 地上、1 = 宇宙 */
  climbT = 0;
  private readonly pose: Pose = { ...POSES.orbit };
  private from: Pose = { ...POSES.orbit };
  glide = 1;
  readonly cam = new Camera();
  /** 場所を動かしたとき、遅れてついていく向き */
  private anchor: V3;
  /** 利用者が回した角度 */
  private readonly spin: Record<Scene, [number, number]> = { rx: [0, 0], orbit: [0, 0], wave: [0, 0], clock: [0, 0] };
  /** 街の中の人 */
  readonly man = { x: -9, z: 6, tx: -9, tz: 6, yaw: 0, step: 0, walk: 0 };
  readonly dots = new Spread(DOTS);
  readonly got = new Map<number, number>();
  readonly sent = new Map<number, number>();
  flash = 0;
  private key = '';
  private age = 0;
  time = 0;
  private hazeZoom = 0;
  /** 電波のシーンの、出てからの時間 [ms] と、繰り返しの薄れ */
  tau = 0;
  private hold = 0;
  veil = 1;
  /** 時刻のシーン */
  locks = [0, 0, 0, 0];
  /** 前のコマで使っていたか */
  private used = [true, true, true, true];
  /** 時間を進めているか */
  private running = true;
  private clockAge = 0;
  private idle = 0;
  held = false;
  /** 測位が終わったか（時計が合った） */
  solved = false;
  /** 4 機から求めた受信機の場所 */
  found: V3 | null = null;
  private wander = 0;
  solvedAt = 0;
  readonly tags = new Tags(this.cam);
  private readonly town2d = new Street();
  private readonly sky2d = new Space();
  /** 止めていても進む時計。雑音のちらつきに使う */
  tick = 0;
  /** 縦長の画面か */
  tall = false;
  /** 図の幅 [CSS の画素] */
  width = 1280;
  private readonly inks = { space: new Ink(), shade: new Ink(), street: new Ink() };
  /** 時刻のシーンで使う 4 機 */
  main: Star[];
  /** 解説を開いているか。0 = 閉じている、2 = 時刻のシーンの 2 つ目 */
  tell = 0;
  private tellT = 0;
  private four: Star[] = [];
  private tour = -1;
  private from0: readonly [number, number] | null = null;
  /** 信号の解説で表示する、電波が進んだ距離のラベル */
  km: { x: number; y: number; v: number; done: boolean } | null = null;
  /** 解説で囲む、輪が交わった所 */
  spot: readonly [number, number] | null = null;
  /** 縦長の画面で、解説の分だけ絵を上げる量（画面の半分を 1 とする） */
  lift = 0;
  private lifted = 0;

  constructor(
    readonly w: World,
    readonly town: Town,
  ) {
    this.anchor = w.s.u;
    this.main = this.pickFour();
  }
  get up(): boolean {
    return this.climbT > 0.55;
  }
  /** 受信できている衛星の番号 */
  get fixed(): readonly number[] {
    return [...this.got.keys()];
  }
  get error(): number | null {
    return this.dots.error;
  }
  isBlocked(q: Star): boolean {
    return hit(this.town.blocks, this.phone(), this.dirOf(q)) < DOME;
  }

  /** 空に広がり、建物に隠れない 4 機。受信と時刻のシーンで同じ組になる */
  private pickFour(): Star[] {
    const { w, four } = this,
      open = (q: Star): boolean => q.el > LOW && !this.isBlocked(q),
      keep = four.map((q) => w.sats[q.i]);
    if (keep.length === 4 && keep.every(open)) return keep;
    const up = w.sats.filter((q) => q.el > LOW),
      free = up.filter(open);
    return w.four(free.length > 3 ? free : up);
  }

  go(s: Scene): void {
    if (s === this.scene) return;
    this.scene = s;
    this.age = 0;
    this.restore();
    if (s !== 'rx') {
      if (this.climbT < 0.05) Object.assign(this.pose, POSES[s]);
      this.from = { ...this.pose };
      this.glide = 0;
    }
    if (s === 'wave') this.restartWave();
    if (s === 'clock') {
      this.main = this.pickFour();
      this.restartClock();
    }
    if (this.tell) this.explain(1);
  }
  /** 解説を開く・替える・閉じる。その話をしている所を、初めから見せ直す */
  explain(k: number): void {
    const { w } = this;
    this.tell = k;
    this.tellT = 0;
    this.restore();
    if (!k) return;
    if (this.scene === 'rx') this.replay();
    if (this.scene === 'orbit') {
      this.from0 = [w.lat, w.lon];
      this.tour = 0;
    }
    if (this.scene === 'wave') this.restartWave();
    if (this.scene === 'clock') {
      for (const q of this.main) w.off.delete(q.i);
      this.idle = 0;
      this.solved = false;
      this.clockAge = 0;
      this.locks = k === 1 && this.running ? [0, 0, 0, 0] : [1, 1, 1, 1];
      if (k === 1 && Math.abs(w.err) < 1e-6) w.err = 0.0043;
    }
  }
  /** 軌道の解説でめぐらせた受信機を、元の場所へ戻す */
  private restore(): void {
    if (this.from0 && this.tour >= 0) this.w.move(...this.from0);
    this.from0 = null;
    this.tour = -1;
  }
  private replay(): void {
    this.got.clear();
    this.sent.clear();
    this.four = [];
    this.tellT = 0;
    this.age = 0;
  }
  /** 利用者が選んだ場所へ受信機を移す。解説でめぐるのはやめる */
  move(lat: number, lon: number): void {
    this.tour = -1;
    this.w.move(lat, lon);
    if (this.scene !== 'clock') return;
    this.main = this.pickFour();
    this.restartClock();
  }
  private restartWave(): void {
    this.tau = 0;
    this.hold = 0;
    this.veil = 0;
  }
  private restartClock(): void {
    this.clockAge = 0;
    /* 止めている間は、重ね終わった所から見せる */
    this.locks = this.running ? [0, 0, 0, 0] : [1, 1, 1, 1];
    this.solved = false;
    this.idle = 0;
    if (Math.abs(this.w.err) < 1e-6) this.w.err = 0.0043;
  }
  /** 街の軸 */
  private axes(u = this.w.s): Axes {
    const s = Math.sin(HEAD),
      c = Math.cos(HEAD);
    return [add(scale(u.e, c), u.n, -s), u.u, add(scale(u.e, -s), u.n, -c)];
  }
  /** 衛星の向きを街の座標で */
  dirOf(q: Star): V3 {
    const s = Math.sin(HEAD),
      c = Math.cos(HEAD),
      [e, n, u] = q.dir;
    return [e * c - n * s, u, -e * s - n * c];
  }
  phone(): V3 {
    const { x, z, yaw } = this.man,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    return [x + PHONE[0] * c + PHONE[2] * s, PHONE[1] + 0.14, z - PHONE[0] * s + PHONE[2] * c];
  }
  /** 地上のカメラの位置と向き（街の座標） */
  private ground(): { eye: V3; ax: Axes } {
    const [a, b] = this.spin.rx,
      yaw = a,
      pitch = 13 * D + b,
      f: V3 = [Math.sin(yaw), 0, -Math.cos(yaw)],
      r: V3 = [Math.cos(yaw), 0, Math.sin(yaw)],
      { x, z } = this.man,
      o: V3 = [x, 2.2, z],
      want = add(add(scale(f, this.tall ? -11 : -10.5), r, this.tall ? 0.3 : -0.7), [0, 0.65, 0]),
      L = len(want),
      free = hit(this.town.blocks, o, scale(want, 1 / L)),
      eye = add(o, want, Math.min(1, Math.max(1.5, free - 1.8) / L)),
      g = add(scale(f, Math.cos(pitch)), [0, Math.sin(pitch), 0]);
    return { eye, ax: look(g, [0, 1, 0]) };
  }
  /** 利用者がドラッグした分だけ回す */
  rotate(dx: number, dy: number): void {
    const { scene } = this,
      rx = scene === 'rx',
      s = this.spin[scene],
      k = rx ? 0.0032 : 0.0055;
    s[0] -= dx * k;
    s[1] += dy * k;
    const p = scene === 'rx' ? 13 * D : POSES[scene].pitch,
      [lo, hi] = rx ? [-18 * D, 62 * D] : [-10 * D, 86 * D];
    s[1] = Math.max(lo - p, Math.min(hi - p, s[1]));
  }
  home(): void {
    this.spin[this.scene] = [0, 0];
  }
  /** 画面の点が指す所。街なら歩く先、宇宙なら地球の上の緯度・経度 */
  pick(x: number, y: number): { x: number; z: number } | { lat: number; lon: number } | null {
    const d = this.cam.ray(x, y);
    if (!this.up) {
      const [X, U, Z] = this.axes(),
        g = this.ground(),
        v: V3 = [dot(d, X), dot(d, U), dot(d, Z)];
      if (v[1] > -0.01) return null;
      const t = -g.eye[1] / v[1];
      if (t > 160) return null;
      return { x: g.eye[0] + v[0] * t, z: g.eye[2] + v[2] * t };
    }
    const p = strike(this.cam.pos, d, RE);
    return p && { lat: Math.asin(p[2] / RE) / D, lon: Math.atan2(p[1], p[0]) / D };
  }
  walk(x: number, z: number): void {
    [this.man.tx, this.man.tz] = walkable(this.town.blocks, x, z);
  }
  /** 人の画面の位置と大きさ */
  manAt(): { x: number; y: number; r: number } {
    const g = this.ground(),
      v = this.rel([this.man.x, 0.9, this.man.z], g.eye),
      p = this.cam.seen(v);
    return { x: p[0], y: p[1], r: this.cam.px(Math.max(1, p[2])) * 1.1 };
  }
  /** 街の点の、カメラからの相対の位置（地球に固定した軸） */
  rel(p: V3, eye: V3): V3 {
    const [X, U, Z] = this.axes(),
      v = sub(p, eye);
    return add(add(scale(X, v[0]), U, v[1]), Z, v[2]);
  }

  private stepMan(dt: number): void {
    const m = this.man,
      dx = m.tx - m.x,
      dz = m.tz - m.z,
      L = Math.hypot(dx, dz),
      go = Math.min(L, 4.2 * dt);
    m.walk += ((L > 0.15 ? 1 : 0) - m.walk) * Math.min(1, dt * 7);
    if (L > 0.02) {
      let x = m.x + (dx / L) * go,
        z = m.z + (dz / L) * go;
      [x, z] = walkable(this.town.blocks, x, z);
      if (Math.hypot(x - m.x, z - m.z) < go * 0.2) {
        m.tx = m.x;
        m.tz = m.z;
      }
      m.x = x;
      m.z = z;
      m.step += go * 2.3;
      if (L > 0.3) {
        let a = Math.atan2(-dx, -dz) - m.yaw;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        m.yaw += a * Math.min(1, dt * 6);
      }
    } else if (m.walk < 0.05) {
      /* 止まったら通りの奥へ向き直る */
      const a = Math.atan2(Math.sin(-this.spin.rx[0] - m.yaw), Math.cos(-this.spin.rx[0] - m.yaw));
      m.yaw += a * Math.min(1, dt * 1.6);
    }
  }

  /** 受信のシーン: 電波を順に届かせ、候補を絞る */
  private stepRx(dt: number, still: boolean): void {
    const { w } = this,
      /* 正面の空に見える衛星から先に */
      front = (q: Star): number => (this.dirOf(q)[2] < -0.55 ? 0 : 1),
      list = w.sats.filter((q) => q.up).sort((a, b) => front(a) - front(b) || b.el - a.el);
    let n = 0;
    if (this.tell) {
      /* 解説の間は 4 機だけを使い、3 機で止まる所を見せる */
      this.tellT += dt;
      if (this.tellT > AGAIN && !still) this.replay();
      const free = list.filter((q) => !w.off.has(q.i) && !this.isBlocked(q));
      if (this.four.length !== Math.min(4, free.length) || this.four.some((q) => !free.some((v) => v.i === q.i))) {
        const high = free.filter((q) => q.el > LOW);
        this.four = w.four(high.length > 3 ? high : free);
      }
    }
    for (const q of list) {
      const ok = !w.off.has(q.i) && !this.isBlocked(q) && (!this.tell || this.four.some((v) => v.i === q.i));
      if (!ok) {
        this.got.delete(q.i);
        this.sent.delete(q.i);
        continue;
      }
      if (!this.sent.has(q.i)) {
        /* 初めは 1 機ずつ、あとから見えた衛星はすぐに */
        const wait = still
          ? -9
          : this.got.size === 0 && this.age < 14
            ? 0.4 + n * 1.5 + (this.tell && n === 3 ? LAST : 0)
            : 0;
        this.sent.set(q.i, this.time + wait);
      }
      n++;
      const t0 = this.sent.get(q.i) as number;
      if (!this.got.has(q.i) && this.time - t0 > 2.4) {
        this.got.set(q.i, this.time);
        this.flash = 1;
      }
    }
    for (const i of [...this.got.keys()]) if (!w.sats[i].up) this.got.delete(i);
    /* 場所や時刻が変わると、同じ衛星でも向きが変わる */
    const key = [w.lat, w.lon, w.t, ...[...this.got.keys()].sort((a, b) => a - b)].join();
    if (key !== this.key) {
      this.key = key;
      this.dots.aim([...this.got.keys()].map((i) => ({ i, dir: this.dirOf(w.sats[i]) })));
      /* 街の座標は（右・上・手前）なので、上の広がりを 2 番目へ */
      if (still) this.dots.snap();
    }
    this.dots.step(dt);
    this.flash = Math.max(0, this.flash - dt * 0.9);
  }
  /** 利用者が受信機の時計をずらす。直し始めるまで、いつも少し待つ */
  turnClock(err: number): void {
    this.w.err = err;
    this.idle = 0;
  }
  /** dt は自動で進む分。止めている間は 0 で、時計や衛星を変えたときだけ応える */
  private stepClock(dt: number, still: boolean): void {
    const { w } = this,
      on = this.main.map((q) => !w.off.has(q.i)),
      n = on.filter(Boolean).length;
    this.clockAge += dt;
    const back = on.map((v, k) => v && !this.used[k]);
    this.used = on;
    this.locks = this.locks.map((v, k) => {
      if (!on[k]) return 0;
      /* 止めている間に戻した衛星は、すぐに合わせる */
      if (back[k] && !this.running) return 1;
      const slow = this.tell === 1,
        go = this.tell === 2 || this.clockAge > (slow ? 0.8 + k * 2.1 : 1.4 + k * 1.25) || still;
      return go ? Math.min(1, v + (still ? 1 : dt / (slow ? 2 : 1.1))) : v;
    });
    if (this.tell && this.explainClock(dt, still)) return;
    const ready = this.locks.filter((v, k) => on[k] && v >= 1).length === n;
    this.idle = this.held || !ready ? 0 : this.idle + dt;
    if (n === 4 && ready && !this.held) {
      /* 4 機の擬似距離から、場所と時計のずれをいっしょに求める。求めたずれの分だけ時計を戻していく */
      const f = solve(
        this.main.map((q) => q.pos),
        this.main.map((q) => q.r + C * w.err),
        w.s.pos,
      );
      if (!f) return;
      this.found = f.x;
      const pos = clockPos(f.b / C);
      if (Math.abs(w.err) > 1e-9 && (still || (dt > 0 && this.idle > 1.5))) {
        const v = 0.085 + Math.abs(pos) * 0.16,
          next = Math.sign(pos) * Math.max(0, Math.abs(pos) - v * dt * Math.min(1, (this.idle - 1.5) * 1.6));
        w.err = still || Math.abs(next) < 1e-5 ? 0 : clockErr(next);
      }
      const ok = Math.abs(w.err) < 2e-6;
      if (ok && !this.solved) {
        w.err = 0;
        this.solvedAt = this.time;
      }
      this.solved = ok;
    } else {
      if (this.solved && this.held && Math.abs(w.err) < 2e-6) return;
      this.solved = false;
      if (n === 3 && ready && !this.held && this.idle > 1.2) {
        /* 3 機では時計が決まらず、場所も動く */
        this.wander += dt;
        const goal = 0.0021 * Math.sin(this.wander * 0.75);
        w.err += (goal - w.err) * Math.min(1, dt * 1.2);
      }
    }
  }

  /** 時刻の解説。1 では模様を重ねる所を繰り返し、2 では時計をずらして直す所を繰り返す */
  private explainClock(dt: number, still: boolean): boolean {
    const { w } = this;
    if (this.held) return false;
    this.tellT += dt;
    if (this.tell === 1) {
      this.idle = 0;
      if (this.clockAge > 14 && !still) {
        this.clockAge = 0;
        this.locks = [0, 0, 0, 0];
      }
      this.solved = false;
      return true;
    }
    if (still) return false;
    if (this.solved && this.time - this.solvedAt < 3.6) return false;
    if (this.solved) {
      this.solved = false;
      this.tellT = 0;
    }
    /* はじめに 1.6 秒かけて時計を進め、少し止めてから直す */
    if (this.tellT < 1.6) w.err += (0.0062 - w.err) * Math.min(1, dt * 4);
    if (this.tellT < 2.4) {
      this.idle = 0;
      return true;
    }
    return false;
  }

  /** run が false なら時間だけを止め、操作とカメラには応える */
  step(dt: number, still = false, run = true): void {
    const { w } = this,
      go = run ? dt : 0;
    this.running = run;
    this.time += go;
    this.age += dt;
    const ground = this.scene === 'rx',
      goal = ground ? 0 : 1;
    if (still) this.climbT = goal;
    this.climbT = ground ? Math.max(0, this.climbT - dt / RISE) : Math.min(1, this.climbT + dt / RISE);
    if (this.scene !== 'rx') {
      this.glide = still ? 1 : Math.min(1, this.glide + dt / GLIDE);
      const p = POSES[this.scene],
        t = ease(0, 1, this.glide),
        aside = this.scene === 'wave' && !this.tall ? dodge(this.width) : { ox: 0, k: 1 },
        far = this.tall && this.scene !== 'clock' ? Math.max(1, 1.02 / this.cam.asp) : 1 / aside.k,
        to: Pose = {
          ...p,
          dist: p.dist * far,
          ox: p.ox + aside.ox,
          ...(this.tall ? (this.scene === 'clock' ? { ox: 0, oy: 0.44, tan: 0.5 } : { ox: 0, oy: 0.04 }) : {}),
        };
      for (const k of Object.keys(to) as (keyof Pose)[])
        this.pose[k] =
          k === 'dist' ? Math.exp(mix(Math.log(this.from[k]), Math.log(to[k]), t)) : mix(this.from[k], to[k], t);
    }
    this.lifted += (this.lift - this.lifted) * (still ? 1 : 1 - Math.exp(-dt / 0.28));
    this.anchor = swing(this.anchor, w.s.u, still ? 1 : 1 - Math.exp(-dt / (this.tour >= 0 ? 1.7 : 0.9)));
    this.stepMan(dt);
    if (this.scene === 'orbit' && this.climbT > 0.6) {
      w.t += go * 330;
      if (this.tour >= 0 && !still) {
        this.tellT += go;
        if (this.tellT > STAY) {
          this.tellT = 0;
          w.move(...TOUR[this.tour % TOUR.length]);
          this.tour++;
        }
      }
      w.update();
    }
    if (this.climbT < 0.3) this.stepRx(dt, still || !run);
    if (this.scene === 'wave' && this.climbT > 0.75) {
      const last = Math.max(...w.seen.map((q) => flight(q.r)), 60);
      this.veil = Math.min(1, this.veil + dt * 1.5);
      this.tau = still ? last + 1 : Math.min(last + 1, this.tau + (go * 1000) / SLOW);
      if (this.tau > last) {
        this.hold += go;
        if (this.hold > HOLD + (this.tell ? 2.5 : 0) && !still) {
          this.veil = Math.max(0, 1 - (this.hold - HOLD - (this.tell ? 2.5 : 0)) * 1.6);
          if (this.veil <= 0) this.restartWave();
        }
      }
    }
    if (this.scene === 'clock' && this.climbT > 0.8) this.stepClock(go, still);
    this.aim();
  }

  /** いまのカメラを決める */
  private eyeLocal: V3 = [0, 0, 0];
  private aim(): void {
    const { cam, pose, climbT: T } = this,
      s = this.w.s,
      F = this.axes(),
      sp = this.scene === 'rx' ? ([0, 0] as const) : this.spin[this.scene],
      U = this.anchor,
      E = unit(cross([0, 0, 1], U)),
      N = cross(U, E),
      yaw = pose.yaw + sp[0],
      pit = pose.pitch + sp[1],
      out = add(add(scale(E, Math.sin(yaw) * Math.cos(pit)), N, -Math.cos(yaw) * Math.cos(pit)), U, Math.sin(pit)),
      at = scale(U, pose.tr),
      eyeQ = add(at, out, pose.dist),
      axQ = look(scale(out, -1), U),
      g = this.ground(),
      world = (a: Axes): Axes => a.map((v) => add(add(scale(F[0], v[0]), F[1], v[1]), F[2], v[2])) as unknown as Axes,
      gTan = this.tall ? 0.72 : 0.6;
    if (T >= 1) {
      cam.pos = eyeQ;
      cam.ax = axQ;
    } else {
      const h = 10 ** climb(T, Math.log10(len(eyeQ) - RE)),
        f: V3 = [Math.sin(this.spin.rx[0]), 0, -Math.cos(this.spin.rx[0])];
      if (T < 0.45) {
        const k = ease(0, 0.4, T);
        this.eyeLocal =
          T <= 0 ? g.eye : [mix(g.eye[0], this.man.x, k), Math.max(g.eye[1], h), mix(g.eye[2], this.man.z + 0.01, k)];
        cam.pos = add(add(add(s.pos, F[0], this.eyeLocal[0]), F[1], this.eyeLocal[1]), F[2], this.eyeLocal[2]);
        cam.ax = world(turn(g.ax, look([0, -1, 0], f), ease(0.01, 0.42, T)));
      } else {
        const k = ease(0.5, 1, T),
          dir = swing(s.u, unit(eyeQ), k);
        cam.pos = scale(dir, RE + h);
        cam.ax = turn(look(scale(dir, -1), add(N, s.u, -dot(N, s.u))), axQ, k);
        this.eyeLocal = [0, 1e6, 0];
      }
    }
    cam.tan = mix(gTan, pose.tan, ease(0.2, 0.9, T));
    const v = ease(0.6, 1, T);
    cam.ox = pose.ox * v;
    cam.oy = pose.oy * v + this.lifted;
  }

  /** 宇宙の点。地球に隠れる所は見えなくする */
  sees(p: V3): boolean {
    return !behind(this.cam.pos, p, RE);
  }

  shot(px: number, still: boolean): Shot {
    const { cam, climbT: T, inks } = this,
      F = this.axes(),
      { space, shade, street } = inks,
      eye = this.eyeLocal,
      crafts: Craft[] = [],
      sun0: V3 = [GLOW[0] * 0.98, -0.09, GLOW[2] * 0.98],
      hi: V3 = unit([-0.55, 0.62, 0.55]),
      sl = T < 0.45 ? sun0 : hi,
      U = this.anchor,
      E = unit(cross([0, 0, 1], U)),
      sf: Axes = T < 0.45 ? F : [E, U, scale(cross(U, E), -1)],
      sun = unit(add(add(scale(sf[0], sl[0]), sf[1], sl[1]), sf[2], sl[2]));
    for (const k of [space, shade, street]) {
      k.w = cam.w;
      k.h = cam.h;
      k.clear();
    }
    this.tags.list = [];
    this.km = null;
    this.spot = null;
    const gnd = 1 - ease(0.12, 0.3, T),
      sky = ease(0.62, 0.85, T);

    const craft: Frame['craft'] = (q, dir, d, span, tint, fade) => {
      /* 実物の幅（約 15 m）を、画面で span 画素に見える大きさにする */
      const k = (span * px) / cam.px(d * -dot(dir, cam.ax[2])) / 14.8,
        y = unit(q.pos),
        o = unit(add(sun, y, -dot(sun, y))),
        x = cross(o, y),
        z = cross(x, y),
        m = new Float32Array(16);
      for (let j = 0; j < 3; j++) {
        m[j] = x[j] * k;
        m[4 + j] = y[j] * k;
        m[8 + j] = z[j] * k;
        m[12 + j] = dir[j] * d;
      }
      m[15] = 1;
      crafts.push({ m, tint, fade });
    };
    const fr: Frame = { F, eye, px, still, space, shade, street, craft };
    if (gnd > 0) this.town2d.draw(this, fr, gnd);
    const rings: Ring[] = sky > 0 ? this.sky2d.draw(this, fr, sky) : [];
    const haze = ease(0.27, 0.37, T) * (1 - ease(0.53, 0.7, T));
    this.hazeZoom = T * 5.5;
    const bodyM = ((): Float32Array[] => {
      const { x, z, yaw, step, walk } = this.man,
        c = Math.cos(yaw),
        s = Math.sin(yaw),
        bob = Math.abs(Math.sin(step)) * 0.03 * walk,
        base = (dx: number, y: number, a: number): Float32Array => {
          const ca = Math.cos(a),
            sa = Math.sin(a);
          /* 腰を中心に脚を振ってから、体の向きに回す */
          return new Float32Array([
            c,
            0,
            -s,
            0,
            s * sa,
            ca,
            c * sa,
            0,
            s * ca,
            -sa,
            c * ca,
            0,
            x + dx * c,
            y,
            z - dx * s,
            1,
          ]);
        };
      return [
        base(0, 0.14 + bob, 0),
        base(-0.095, 0.95, Math.sin(step) * 0.5 * walk),
        base(0.095, 0.95, -Math.sin(step) * 0.5 * walk),
      ];
    })();
    return {
      cam,
      eye,
      frame: F,
      low: T < 0.45 ? 1 : 0,
      town: T < 0.45 ? 1 : 0,
      haze,
      zoom: this.hazeZoom,
      high: ease(0.34, 0.55, T),
      sun,
      drift: this.time * 0.00002,
      rings,
      crafts,
      craftVP: cam.matrix(
        [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        [0, 0, 0],
      ),
      body: bodyM,
      space,
      shade,
      street,
    };
  }

  /** つなぎの動きの途中か */
  get moving(): boolean {
    return this.scene === 'rx' ? this.climbT > 0 : this.climbT < 1 || this.glide < 1;
  }
}
