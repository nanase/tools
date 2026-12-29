/**
 * 「1 発」の映像。狙いを決め、打ち、弾の道と大砲・天体・名前を重ねて描く。
 * 背景（sky.ts）と画面の部品（client.ts）には触れないので、キャンバスの代わりを渡せばテストでも動く
 */
import { mix as blend } from '@lib/gfx/color';
import { drawMoon, drawSystem } from './bodies';
import { behind } from './camera';
import { drawCannon, drawSmoke, drawTower } from './cannon';
import { heading, type Way } from './climb';
import { type Ball, Overlay } from './overlay';
import { BARREL, Sim } from './sim';
import { AU, CENTER, E_DIR, earthAt, KPC, LY, PIVOT, R_E, SUN_DIR } from './space';
import { barrel, type End, type Site, siteFor, Track } from './track';
import { add, dot, len, mix, smoothLog, unit, type V } from './vec';

/** 行き先ごとの線の色 */
export const COLOR: Record<End, string> = {
  fall: '#f0785a',
  orbit: '#f2c230',
  sun: '#ffb45c',
  sunfall: '#f0785a',
  galaxy: '#c79bff',
  free: '#5fd0ea',
};

export interface Aim {
  /** 打ち出しの速さ [km/s] */
  v: number;
  /** 砲身の角度 [度]。水平が 0、真上が 90 */
  angle: number;
  /** 大砲の高度 [km] */
  alt: number;
  way: Way;
}

/** 大砲の画面での位置と大きさ */
interface Gun {
  /** 砲耳の位置（座標と、カメラから見た位置） */
  p: V;
  r: V;
  x: number;
  y: number;
  /** 塔の上で、砲口を道の始まりに合わせるためにずらす量 [px] */
  dx: number;
  dy: number;
  s: number;
  up: number;
  dir: number;
}

/** 道の色。受ける重力が替わる前後でなめらかに替える */
function colorsOf(tr: Track): (t: number) => string {
  const steps: [number, string][] = [[0, tr.leaveEarth < Infinity ? COLOR.orbit : COLOR[tr.end]]];
  if (tr.leaveEarth < Infinity) steps.push([tr.leaveEarth, tr.leaveSun < Infinity ? COLOR.sun : COLOR[tr.end]]);
  if (tr.leaveSun < Infinity) steps.push([tr.leaveSun, COLOR[tr.end]]);
  return (t) => {
    let i = steps.length - 1;
    while (i > 0 && t <= steps[i][0]) i--;
    if (!i) return steps[0][1];
    const k = Math.round(Math.min(1, Math.log(t / steps[i][0]) / 1.2) * 10) / 10;
    return k < 1 ? blend(steps[i - 1][1], steps[i][1], k) : steps[i][1];
  };
}

export class Stage {
  readonly sim: Sim;
  readonly overlay: Overlay;
  aim: Aim;
  /** 砲弾が砲口から出てからの時間 [秒] と、出たか */
  private fired = 9;
  private out = false;
  /** 打つ指示を受けて、大砲まで戻るのを待っている */
  private pending = false;
  /** 狙いに合う大砲の場所。向きを変えても空の星が飛ばないように、少しずつ移る */
  private site: Site;
  /** 前に打った弾の道（大砲の上と水平の向きの長さ [km]） */
  private past: [number, number][][] = [];
  private colors: (t: number) => string = () => COLOR.orbit;
  /** 1 秒に進む時間 [秒] */
  private rate = 0;
  /** 角度のつまみの画面での位置。大砲が見えない間は null */
  private tip: [number, number] | null = null;

  constructor(c: CanvasRenderingContext2D, aim: Aim, calm: boolean) {
    this.aim = aim;
    this.site = siteFor(heading(aim.way, aim.v), aim.angle, aim.v, aim.alt);
    this.sim = new Sim(this.site);
    this.sim.earth0 = earthAt(0);
    this.sim.calm = calm;
    this.overlay = new Overlay(c, this.sim.cam);
    this.setAim(aim);
    this.sim.cam.scale = this.sim.home;
  }

  /** 弾が飛んでいるか、打つ指示を受けている */
  get busy(): boolean {
    return !!this.sim.track || this.pending;
  }
  get color(): string {
    return this.colors(this.sim.t);
  }

  setAim(aim: Aim): void {
    const { sim } = this;
    if (aim.alt !== this.aim.alt) this.past = [];
    this.aim = aim;
    this.site = siteFor(heading(aim.way, aim.v), aim.angle, aim.v, aim.alt);
    sim.angle = aim.angle;
    sim.home = aim.alt ? 1.25 * aim.alt * (1 + 1.6 * Math.min(1, aim.alt / 6400)) : 0.011;
    sim.cam.alt = aim.alt;
  }

  launch(): void {
    this.pending = true;
    this.sim.rush();
  }
  /** 打ち出す前に戻す */
  home(): void {
    this.pending = false;
    const { track, t } = this.sim;
    if (!track) return;
    if (track.leaveEarth === Infinity) {
      const { up, side } = track.site,
        p: [number, number][] = [];
      for (let i = 0; i < track.t.length && track.t[i] <= t; i++) {
        const q = add(track.p[i], earthAt(track.t[i]), -1);
        p.push([dot(q, up), dot(q, side)]);
      }
      this.past = [p, ...this.past].slice(0, 6);
    }
    this.sim.reset();
  }

  private shoot(): void {
    const { sim, aim } = this,
      dir = heading(aim.way, aim.v);
    this.pending = false;
    this.out = false;
    this.fired = 9;
    this.rate = 0;
    sim.cam.site = this.site;
    sim.cam.face(dir, aim.way === 'with');
    const track = new Track(this.site, aim.angle, aim.v, aim.alt);
    this.colors = colorsOf(track);
    sim.launch(track);
  }

  resize(w: number, h: number): void {
    const { cam } = this.sim,
      small = w < 620;
    if (cam.w !== w || cam.h !== h) cam.resize(w, h, { l: 0, r: small ? 58 : 60, t: small ? 48 : 50, b: 0 });
  }

  advance(dt: number): void {
    const { sim } = this;
    this.fired += dt;
    if (!sim.track) {
      const { cam } = sim,
        k = sim.calm ? 1 : 1 - Math.exp(-dt * 9),
        m = mix(cam.site.up, this.site.up, k),
        up = len(m) > 1e-3 ? unit(m) : this.site.up,
        side = mix(cam.site.side, this.site.side, k);
      cam.site = { up, side: unit(add(side, up, -dot(side, up))) };
      if (this.pending && !sim.returning) this.shoot();
    }
    const t = sim.t;
    sim.advance(dt);
    if (dt > 0) this.rate += ((sim.t - t) / dt - this.rate) * 0.2;
  }

  /** 大砲の位置。地上では砲耳を、塔の上では砲口を、道の始まりに合わせる（塔の上では大砲を実物より大きく描くため） */
  private gun(earth: V): Gun {
    const { cam } = this.sim,
      { up, side } = cam.site,
      { alt, angle } = this.aim,
      p = add(earth, up, R_E + alt + PIVOT),
      w = cam.scale * 0.05,
      r = cam.relative(p),
      [x, y] = cam.screen(r),
      above = cam.project(add(p, up, w)),
      ahead = cam.project(add(p, barrel({ up, side }, angle), w)),
      s = this.sim.gun(),
      dir = Math.atan2(ahead[1] - y, ahead[0] - x),
      dx = alt ? -BARREL * s * Math.cos(dir) : 0,
      dy = alt ? -BARREL * s * Math.sin(dir) : 0;
    return { p, r, x: x + dx, y: y + dy, dx, dy, s, up: Math.atan2(above[0] - x, y - above[1]), dir };
  }
  /** 砲身の中にある点を落とし、砲口の先から始まる線にする */
  private fromMuzzle(ps: V[], g: Gun): V[] {
    if (this.aim.alt) return ps;
    const { cam } = this.sim,
      inside = (p: V): boolean => {
        const [x, y] = cam.project(p);
        return Math.hypot(x - g.x, y - g.y) < BARREL * g.s;
      },
      i = ps.findIndex((p) => !inside(p));
    if (i <= 0) return i ? [] : ps;
    let a = 0,
      b = 1;
    for (let k = 0; k < 24; k++) {
      const m = (a + b) / 2;
      if (inside(mix(ps[i - 1], ps[i], m))) a = m;
      else b = m;
    }
    return [mix(ps[i - 1], ps[i], b), ...ps.slice(i)];
  }

  /** 線と名前を描く。背景は、先に同じカメラで描いておく */
  draw(dt: number, dpr: number): void {
    const { sim, overlay: o } = this,
      { cam, track, t } = sim,
      earth = sim.earth(),
      sun = sim.sun(),
      s = cam.scale;
    cam.update(earth, sun);
    o.begin(dpr);
    this.tip = null;
    const g = this.gun(earth),
      close = 1 - smoothLog(s, 4 * R_E, 14 * R_E),
      far = smoothLog(s, 1.2 * KPC, 5 * KPC);
    if (track) this.nameBall(track, sun);
    drawMoon(o, earth, t);
    drawSystem(o, sun, earth, t, this.rate);
    this.drawSun(sun, far);
    this.drawPast(earth, g);
    if (track) {
      this.drawHeading(track, earth);
      this.drawStart(track, earth, far);
    }
    if (close > 0.02) this.drawGun(g, earth, close);
    if (track) this.drawShot(track, earth, g);
    if (close > 0.3 && this.fired < 1.2) {
      const d = (BARREL + 1) * g.s;
      drawSmoke(o.c, g.x + Math.cos(g.dir) * d, g.y + Math.sin(g.dir) * d, g.dir, this.fired / 1.2, g.s);
    }
    o.end(dt);
  }

  private nameBall(track: Track, sun: V): void {
    const { cam } = this.sim,
      o = this.overlay,
      s = cam.scale,
      [x, y] = cam.project(track.at(this.sim.t)),
      at = cam.project(sun),
      alpha = smoothLog(s, 300 * LY, 2 * KPC),
      earth = track.earth(this.sim.t),
      hidden = s < 200 * R_E && behind(cam.relative(track.at(this.sim.t)), cam.relative(earth), R_E / s);
    o.labels.point(x, y, 9);
    if (hidden && this.out && s > 0.8 * R_E)
      o.name('弾', '地球の裏側', x, y, '#e6e8e4', { alpha: 0.85, gap: 12, side: 'left' });
    const together = Math.hypot(x - at[0], y - at[1]) < 14;
    o.name('弾', together ? '弾と太陽' : '弾', x, y, '#fff', { alpha, gap: 12 });
  }

  private drawSun(sun: V, far: number): void {
    const { cam } = this.sim,
      o = this.overlay,
      s = cam.scale,
      [x, y] = cam.project(sun),
      { track, t } = this.sim;
    if (far > 0.02) {
      /* 明るい中心に名前を重ねない */
      const [cx, cy] = cam.project(CENTER);
      if (far > 0.5) o.labels.point(cx, cy, Math.max(7, ((1.2 * KPC) / s) * cam.half));
      o.dot(x, y, 3, '#ffd98a', far);
      o.labels.point(x, y, 4);
      const ball = track && cam.project(track.at(t));
      if (!ball || Math.hypot(ball[0] - x, ball[1] - y) >= 14) o.name('太陽', '太陽', x, y, '#ffe2a6', { alpha: far });
    } else if (s > 30 * AU && s < 2000 * LY) {
      o.dot(x, y, 2, '#ffd98a');
      o.labels.point(x, y, 3);
      o.name('太陽', '太陽', x, y, '#ffe2a6', { alpha: smoothLog(s, 60 * AU, 200 * AU) });
    }
  }

  /** 前に打った弾の道 */
  private drawPast(earth: V, g: Gun): void {
    const { cam } = this.sim,
      s = cam.scale,
      { up, side } = cam.site,
      alpha = 0.55 * smoothLog(s, 20, 60) * (1 - smoothLog(s, 9 * R_E, 40 * R_E)),
      ball: Ball = [earth, R_E];
    if (alpha < 0.01) return;
    for (const p of this.past) {
      const ps = p.map(([a, b]) => add(add(earth, up, a), side, b));
      this.overlay.line(this.fromMuzzle(ps, g), '#aab8c4', 1.3, { alpha, ball });
    }
  }

  /** 地球を離れる弾に、公転の向きの矢印を添える */
  private drawHeading(track: Track, earth: V): void {
    if (track.leaveEarth === Infinity) return;
    const s = this.sim.cam.scale,
      alpha = smoothLog(s, 2.2 * R_E, 4 * R_E) * (1 - smoothLog(s, 16 * R_E, 40 * R_E));
    if (alpha < 0.03) return;
    const fast = this.aim.v >= 100,
      dir = fast ? SUN_DIR : E_DIR,
      from = Math.max(R_E * 1.15, s * 0.1),
      a = add(earth, dir, from),
      q = this.overlay.arrow(a, add(earth, dir, from + s * 0.24), '#8fc7ff', 2, alpha * 0.9, [earth, R_E]);
    if (q.length > 14)
      this.overlay.name('公転', fast ? '太陽系の公転' : '公転', q.x, q.y, '#8fc7ff', { alpha, gap: 8 });
  }

  /** 地球や太陽が動いていく図では、打ち出した位置を示す */
  private drawStart(track: Track, earth: V, far: number): void {
    const { cam, t } = this.sim,
      s = cam.scale,
      o = this.overlay;
    let p = track.p[0],
      alpha = 0;
    if (track.leaveSun < Infinity && far > 0) {
      p = add(p, track.sun(t), 1 - smoothLog(s, 0.8 * KPC, 5 * KPC));
      alpha = track.end === 'free' ? smoothLog(s, 3 * KPC, 6 * KPC) : 0;
    } else if (track.leaveEarth < Infinity) {
      const e = cam.project(earth),
        q = cam.project(p);
      if (Math.hypot(q[0] - e[0], q[1] - e[1]) > 30)
        alpha = smoothLog(s, 0.9 * AU, 2 * AU) * (1 - smoothLog(s, 9 * AU, 20 * AU));
    }
    if (alpha < 0.03) return;
    const [x, y] = cam.project(p);
    o.dot(x, y, 3, '#fff', alpha);
    o.labels.point(x, y, 4);
    o.name('打ち出した位置', '打ち出した位置', x, y, '#dfe5e9', { alpha, side: 'left' });
  }

  private drawShot(track: Track, earth: V, g: Gun): void {
    const { cam, t } = this.sim,
      o = this.overlay,
      s = cam.scale,
      { loop, p } = track.seen(t, s),
      ball: Ball | undefined = s < 200 * R_E ? [earth, R_E] : undefined,
      now = track.at(t);
    /* 同じ色が続く所ごとに分けて描く */
    const runs: { color: string; p: V[] }[] = [];
    for (const [i, q] of p.entries()) {
      const color = this.colors(!loop && i === p.length - 1 ? t : track.t[i]),
        last = runs[runs.length - 1];
      last?.p.push(q);
      if (last?.color !== color) runs.push({ color, p: [q] });
    }
    if (runs.length && s < 60 * R_E) runs[0].p = this.fromMuzzle(runs[0].p, g);
    for (const r of runs) if (r.p.length > 1) o.line(r.p, r.color, 2.2, { ball, glow: true, avoid: 'path' });

    const r = cam.relative(now),
      [x, y] = cam.screen(r);
    if (!this.out && t > 0 && (this.aim.alt || Math.hypot(x - g.x, y - g.y) >= BARREL * g.s)) {
      this.out = true;
      this.fired = 0;
    }
    if (!this.out) return;
    const alpha = ball && behind(r, cam.relative(earth), R_E / s) ? 0.55 : 1;
    o.dot(x, y, 9, '#fff', 0.18 * alpha);
    /* 明るい空の前では弾を暗くする */
    o.dot(x, y, 4.2, blend('#23282d', '#f4f5f1', smoothLog(s, 0.05, 1)), alpha);
  }

  private drawGun(g: Gun, earth: V, alpha: number): void {
    const { cam } = this.sim,
      { c } = this.overlay,
      s = cam.scale;
    if (s > 200 && behind(g.r, cam.relative(earth), R_E / s)) return;
    const ux = Math.sin(g.up),
      uy = -Math.cos(g.up),
      /* 車輪が乗る所 */
      x = g.x - ux * 13 * g.s,
      y = g.y - uy * 13 * g.s;
    if (this.aim.alt) {
      const foot = cam.project(add(earth, cam.site.up, R_E)),
        fx = foot[0] + g.dx,
        fy = foot[1] + g.dy;
      if (Math.hypot(x - fx, y - fy) > 3 && (x - fx) * ux + (y - fy) * uy > 0)
        drawTower(c, [fx, fy], [x, y], g.s, alpha);
    } else if (s < 1) {
      c.save();
      c.globalAlpha = 0.34 * alpha * (1 - smoothLog(s, 0.1, 1));
      c.fillStyle = '#0a1006';
      c.beginPath();
      c.ellipse(x - 5 * g.s, y + 0.5 * g.s, 26 * g.s, 2.6 * g.s, g.up, 0, 2 * Math.PI);
      c.fill();
      c.restore();
    }
    if (!this.busy && alpha > 0.4) this.drawAngle(g, alpha);
    const kick = this.busy && this.out ? 5 * g.s * Math.max(0, 1 - this.fired * 4) : 0;
    drawCannon(c, x - Math.cos(g.dir) * kick, y - Math.sin(g.dir) * kick, g.up, g.dir, g.s, alpha);
  }

  /** 砲身の先の、角度の目盛りとつまみ */
  private drawAngle(g: Gun, alpha: number): void {
    const { cam } = this.sim,
      { c, labels } = this.overlay,
      reach = (cam.w < 620 ? 84 : 108) * (1 - 0.22 * Math.min(1, this.aim.alt / 6400)),
      at = (a: number): [number, number] => {
        const [x, y] = cam.project(add(g.p, barrel(cam.site, a), (reach / cam.half) * cam.scale));
        return [x + g.dx, y + g.dy];
      },
      [x, y] = at(this.aim.angle);
    this.tip = [x, y];
    labels.point(x, y, 14);
    c.save();
    c.globalAlpha = alpha * 0.75;
    c.strokeStyle = cam.scale < 1 ? '#fff' : '#cfd6db';
    c.lineWidth = 1.6;
    c.setLineDash([2, 5]);
    c.beginPath();
    for (let a = 0; a <= 90; a += 3) c.lineTo(...at(a));
    c.stroke();
    c.globalAlpha = alpha;
    for (const [w, col] of [
      [5, 'rgba(6,10,16,.75)'],
      [2.2, '#ffd24a'],
    ] as const) {
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = w;
      c.setLineDash([4, 5]);
      c.beginPath();
      c.moveTo(g.x + Math.cos(g.dir) * 38 * g.s, g.y + Math.sin(g.dir) * 38 * g.s);
      c.lineTo(x, y);
      c.stroke();
      c.setLineDash([]);
      c.beginPath();
      for (const side of [-1, 1]) {
        const n = g.dir + (side * Math.PI) / 2,
          ax = x + Math.cos(n) * 24,
          ay = y + Math.sin(n) * 24;
        c.moveTo(ax + Math.cos(n + 2.35) * 7, ay + Math.sin(n + 2.35) * 7);
        c.lineTo(ax, ay);
        c.lineTo(ax + Math.cos(n - 2.35) * 7, ay + Math.sin(n - 2.35) * 7);
      }
      c.stroke();
      c.beginPath();
      c.arc(x, y, 6.5, 0, 2 * Math.PI);
      c.stroke();
      c.fill();
    }
    c.restore();
  }

  /** 画面の点が、砲身かつまみをつかめる近さにあるか */
  grabs(x: number, y: number, r: number): boolean {
    if (this.busy || !this.tip) return false;
    const g = this.gun(this.sim.earth0);
    return Math.hypot(x - this.tip[0], y - this.tip[1]) < r || Math.hypot(x - g.x, y - g.y) < r;
  }
  /** 砲身を画面の点へ向けるときの角度 [度]。水平と真上には吸い付く */
  angleTo(x: number, y: number): number {
    const { cam } = this.sim,
      g = this.gun(this.sim.earth0),
      want = Math.atan2(y - g.y, x - g.x);
    let best = 0,
      least = Infinity;
    for (let a = 0; a <= 90; a++) {
      const [px, py] = cam.project(add(g.p, barrel(cam.site, a), cam.scale * 0.3)),
        d = Math.atan2(py + g.dy - g.y, px + g.dx - g.x) - want,
        off = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      if (off < least) {
        least = off;
        best = a;
      }
    }
    return best < 4 ? 0 : best > 86 ? 90 : best;
  }

  /** 描く線の始まりと砲口の先のずれ [px]。線がまだ砲身の中なら 0 */
  muzzleGap(): number {
    const { cam, track, t } = this.sim;
    if (!track) return 0;
    const g = this.gun(track.earth(t)),
      [p] = this.fromMuzzle(track.seen(t, cam.scale).p, g);
    if (!p) return 0;
    const [x, y] = cam.project(p);
    return Math.hypot(x - g.x - BARREL * g.s * Math.cos(g.dir), y - g.y - BARREL * g.s * Math.sin(g.dir));
  }
}
