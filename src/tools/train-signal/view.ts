/** 街の立体図。線路・信号・列車・駅・建物 */
import { xorshift32 } from '@lib/num/rng';
import { type Palette, type RGB, rgb, tone } from '@lib/street/colors';
import { HERE, type Mesh, type Place, type Point, placed } from '@lib/street/mesh';
import { type SceneGL, SPAN } from '@lib/street/scene-gl';
import { StreetView } from '@lib/street/view';
import { cssVars } from '@lib/ui/theme';
import { brake, LENGTH, LIMIT, MARGIN, STOPS, TRAIN } from './line';
import type { Model } from './model';
import { SIDE } from './net';
import { beside, pathAt, UNIT } from './path';
import { type Run, type State, stateAt } from './sim';

const CARS = 4,
  CAR = TRAIN / CARS;
const mix = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** 幹線道路の x と、線路に沿う道の y */
const CROSS = [-22, 12] as const;
const LANES = [-15, 15, 45] as const;

export class View extends StreetView {
  private lamp: RGB[] = [];
  private body: RGB = [1, 1, 1];
  private late: RGB = [1, 0, 1];
  private express: RGB = [0, 0, 1];
  private arrow: RGB = [1, 1, 1];
  private model: Model | null = null;
  private key = '';

  constructor(canvas: HTMLCanvasElement, gl: SceneGL, onChange: () => void) {
    super(canvas, gl, onChange, {
      turn: canvas.clientWidth < 600 ? -1.25 : -0.42,
      tilt: canvas.clientWidth < 600 ? 1.05 : 0.8,
      near: 40,
      far: 190,
    });
    this.dist = this.reach();
    this.colors();
  }
  private colors(): void {
    const c = cssVars();
    this.lamp = [0, 1, 2, 3, 4].map((i) => rgb(c(`--trs-a${i}`)));
    this.late = rgb(c('--trs-late'));
    this.express = rgb(c('--trs-run'));
    this.arrow = this.palette.night ? rgb('#f4f7f8') : rgb('#ffffff');
    this.body = this.palette.night ? rgb('#c9ced2') : rgb('#f7f7f3');
  }
  override recolor(): void {
    super.recolor();
    this.colors();
  }
  protected reach(): number {
    return 156;
  }
  private get run(): Run | null {
    return this.model?.run ?? null;
  }
  setModel(m: Model): void {
    const key = `${m.net.id},${m.setup.blocks},${m.setup.mode}`;
    this.model = m;
    if (key !== this.key) {
      this.key = key;
      this.rebuild();
    }
  }

  protected rebuild(): void {
    const { palette: p } = this;
    this.lay(
      false,
      (g) => this.ground(g, p),
      (m) => this.town(m, p),
    );
  }

  /** 線路をなぞる */
  private trace(g: CanvasRenderingContext2D): void {
    g.beginPath();
    for (const { from, to, off } of this.run?.net.rails ?? [])
      for (let s = from; ; s = Math.min(to, s + 12)) {
        const q = beside(pathAt(s), off(s));
        if (s === from) g.moveTo(q.x, q.y);
        else g.lineTo(q.x, q.y);
        if (s >= to) break;
      }
  }
  private ground(g: CanvasRenderingContext2D, p: Palette): void {
    g.fillStyle = p.css.grass;
    g.fillRect(-SPAN, -SPAN, 2 * SPAN, 2 * SPAN);
    const r = xorshift32(9);
    g.fillStyle = p.css['grass-2'];
    for (let i = 0; i < 130; i++) {
      g.beginPath();
      g.ellipse((r() - 0.5) * 2 * SPAN, (r() - 0.5) * 2 * SPAN, 1 + r() * 3.6, 0.8 + r() * 2, r() * 3, 0, 7);
      g.fill();
    }
    /* 道 */
    const road = (draw: () => void): void => {
      for (const [w, c] of [
        [4.4, p.css.walk],
        [3, p.css.road],
      ] as const) {
        g.strokeStyle = c;
        g.lineWidth = w;
        draw();
      }
    };
    road(() => {
      g.beginPath();
      for (const y of LANES) {
        const [a, b] = y === -15 ? [-84, 40] : y === 15 ? [-40, 84] : [-84, 84];
        g.moveTo(a, y);
        g.lineTo(b, y);
      }
      for (const x of CROSS) {
        g.moveTo(x, -84);
        g.lineTo(x, 84);
      }
      g.stroke();
    });
    /* 線路 */
    g.strokeStyle = p.css['walk-2'];
    g.lineWidth = 4.2;
    this.trace(g);
    g.stroke();
    g.strokeStyle = p.css.trunk;
    g.lineWidth = 2.7;
    g.setLineDash([0.34, 0.62]);
    this.trace(g);
    g.stroke();
    g.setLineDash([]);
  }

  private town(m: Mesh, p: Palette): void {
    const r = xorshift32(41),
      crowd = xorshift32(7),
      net = this.run?.net,
      used: [number, number, number][] = [];
    const clear = (x: number, y: number, d: number): boolean => {
      if (Math.hypot(x, y) > SPAN - 5) return false;
      for (let s = -900; s <= LENGTH + 900; s += 30) {
        const q = pathAt(s);
        if (Math.hypot(q.x - x, q.y - y) < d + 5.6) return false;
      }
      for (const c of CROSS) if (Math.abs(x - c) < d + 1.6) return false;
      for (const l of LANES) if (Math.abs(y - l) < d + 1.6) return false;
      return used.every(([a, b, c]) => Math.hypot(a - x, b - y) > c + d);
    };
    /* 駅 */
    const L = TRAIN / UNIT / 2 + 0.8;
    for (const f of net?.platforms ?? []) {
      const c = pathAt(STOPS[f.station] - TRAIN / 2),
        at = placed(c.x, c.y, c.hx, c.hy),
        /* 部品の座標は右が正なので、左へのずれの符号を返す */
        y0 = -f.hi,
        y1 = -f.lo,
        w = y1 - y0,
        /* 線路に面した縁 */
        near = Math.abs(f.lo) < Math.abs(f.hi) ? y1 : y0;
      m.box(at, [-L, L, y0, y1], 0, 0.85, tone(p.rgb.walk, 0.98), p.rgb['walk-2']);
      m.box(
        at,
        [-L, L, Math.min(near, near + (near === y1 ? -0.3 : 0.3)), Math.max(near, near + (near === y1 ? -0.3 : 0.3))],
        0.85,
        0.88,
        p.rgb.bus,
      );
      for (const x of [-L * 0.62, 0, L * 0.62])
        m.box(
          at,
          [x - 0.1, x + 0.1, y0 + w * (near === y1 ? 0.35 : 0.65) - 0.1, y0 + w * (near === y1 ? 0.35 : 0.65) + 0.1],
          0.85,
          2.9,
          p.rgb.pole,
        );
      /* 屋根は、列車を隠さないように外側へ寄せる */
      m.box(
        at,
        [-L * 0.8, L * 0.8, near === y1 ? y0 + 0.1 : y1 - w * 0.58, near === y1 ? y0 + w * 0.58 : y1 - 0.1],
        2.9,
        3.1,
        p.sets.roof[0],
      );
      for (let i = 0; i < 6; i++) {
        const x = -L * 0.75 + crowd() * L * 1.5,
          y = y0 + w * (0.3 + crowd() * 0.4);
        m.box(at, [x - 0.16, x + 0.16, y - 0.2, y + 0.2], 0.85, 1.75, p.sets.wear[i % 6]);
        m.ball(at, x, y, 1.95, 0.2, p.rgb.skin, 6, 4);
      }
    }
    for (const f of STOPS) {
      const c = pathAt(f - TRAIN / 2);
      used.push([c.x, c.y, 7.4]);
    }
    /* レール */
    for (const { from, to, off } of net?.rails ?? [])
      for (const d of [-0.62, 0.62])
        for (let q = Math.max(from, -840); q < Math.min(to, LENGTH + 840) - 1; q += 22) {
          const e = Math.min(to, q + 22),
            u = pathAt(q),
            v = pathAt(e),
            a = [beside(u, off(q) + d - 0.09), beside(u, off(q) + d + 0.09)],
            b = [beside(v, off(e) + d - 0.09), beside(v, off(e) + d + 0.09)];
          m.quad(
            [a[0].x, a[0].y, 0.13],
            [b[0].x, b[0].y, 0.13],
            [b[1].x, b[1].y, 0.13],
            [a[1].x, a[1].y, 0.13],
            tone(p.rgb.pole, 0.72),
            true,
          );
        }
    /* 終点の車止め */
    if (net?.id === 'turn')
      for (const o of [SIDE, -SIDE]) {
        const c = pathAt(STOPS[3] + 32);
        m.box(placed(c.x, c.y, c.hx, c.hy), [0, 0.5, -o - 0.95, -o + 0.95], 0, 1.3, p.rgb.bus, rgb('#2c3338'));
      }
    /* 信号の柱 */
    for (const q of this.posts()) {
      m.box(q.at, [-0.13, 0.13, -0.13, 0.13], 0, 3.1, p.rgb.pole);
      m.box(q.at, [-0.35, 0.35, -0.52, 0.52], 2.7, 4.6, rgb('#2c3338'));
    }
    /* 建物 */
    for (let n = 0, k = 0; n < 1600 && k < 74; n++) {
      const x = (r() - 0.5) * 156,
        y = (r() - 0.5) * 156,
        w = 3.4 + r() * 3.4,
        l = 3.2 + r() * 2.8,
        d = Math.hypot(w, l) / 2;
      if (!clear(x, y, d)) continue;
      used.push([x, y, d + 0.7]);
      const floors = y < -40 ? 2 + Math.floor(r() * 4) : 1 + Math.floor(r() * 2),
        wall = p.sets.wall[k % 3],
        roof = p.sets.roof[(k * 7 + 1) % 3],
        at = placed(x - w / 2, y - l / 2, 1, 0),
        h = floors * 1.5 + 0.3;
      if (floors > 2) {
        m.box(at, [0, w, 0, l], 0, h, tone(wall, 0.94), wall);
        m.box(at, [0.3, w - 0.3, 0.3, l - 0.3], h, h + 0.25, tone(roof, 1.1));
      } else {
        m.box(at, [0, w, 0, l], 0, h, wall);
        m.block(
          at,
          h,
          [-0.3, w + 0.3, -0.3, l + 0.3],
          h + 1.5,
          [-0.3 + w * 0.12, w * 0.88 + 0.3, l / 2 - 0.05, l / 2 + 0.05],
          roof,
          roof,
        );
      }
      const pane = p.rgb.pane;
      for (let f = 0; f < floors; f++)
        for (const y0 of [-0.03, l + 0.03])
          for (let i = 0; i < Math.floor(w / 1.3); i++) {
            const c = ((i + 0.5) * w) / Math.floor(w / 1.3),
              z = f * 1.5 + 0.55,
              lit = p.night && (i * 5 + f * 3 + k) % 3 !== 0;
            m.quad(
              at(c - 0.35, y0, z),
              at(c + 0.35, y0, z),
              at(c + 0.35, y0, z + 0.75),
              at(c - 0.35, y0, z + 0.75),
              lit ? pane : tone(pane, p.night ? 0.3 : 1),
              lit,
            );
          }
      k++;
    }
    for (let n = 0, k = 0; n < 1500 && k < 80; n++) {
      const x = (r() - 0.5) * 2 * SPAN,
        y = (r() - 0.5) * 2 * SPAN,
        z = 0.9 + r() * 0.9;
      if (!clear(x, y, z)) continue;
      used.push([x, y, z]);
      m.post(HERE, x, y, 0.16, 0, z, p.rgb.trunk, 5);
      m.ball(HERE, x, y, z * 1.75, z, p.rgb.tree, 7, 5, 1.1);
      k++;
    }
  }

  /** 図に出す信号。移動閉そくでは、進路を取る信号だけが残る */
  private posts(): { at: Place; i: number }[] {
    const { run } = this;
    if (!run) return [];
    return run.net.posts.flatMap((q, i) => {
      if (q.m < -400 || q.m > LENGTH + 300 || (run.setup.mode === 'moving' && !q.gate)) return [];
      const c = pathAt(q.m),
        o = beside(c, q.off + q.dir * 2.25);
      return [{ at: placed(o.x, o.y, c.hx * q.dir, c.hy * q.dir), i }];
    });
  }

  /** 線路の上の細長い面 */
  private strip(m: Mesh, from: number, to: number, off: (m: number) => number, c: RGB, z = 0.07): void {
    const a0 = Math.max(from, -760),
      b0 = Math.min(to, LENGTH + 760);
    if (b0 <= a0) return;
    const n = Math.max(1, Math.ceil((b0 - a0) / 40));
    let a = this.edge(a0, off, z);
    for (let i = 1; i <= n; i++) {
      const b = this.edge(a0 + ((b0 - a0) * i) / n, off, z);
      m.quad(a[0], b[0], b[1], a[1], c, true);
      a = b;
    }
  }
  private edge(s: number, off: (m: number) => number, z: number): [Point, Point] {
    const p = pathAt(s),
      o = off(s),
      a = beside(p, o + 0.95),
      b = beside(p, o - 0.95);
    return [
      [a.x, a.y, z],
      [b.x, b.y, z],
    ];
  }
  /** 単線の向きを示す矢印 */
  private chevrons(m: Mesh, from: number, to: number, dir: number): void {
    const n = Math.max(1, Math.round((to - from) / 95));
    for (let i = 0; i < n; i++) {
      const c = pathAt(from + ((to - from) * (i + 0.5)) / n),
        q = placed(c.x, c.y, c.hx * dir, c.hy * dir);
      for (const y of [-1, 1])
        m.quad(q(0.75, 0, 0.17), q(0.2, 0, 0.17), q(-0.75, 0.72 * y, 0.17), q(-0.2, 0.72 * y, 0.17), this.arrow, true);
    }
  }

  /** 前から i 両目の、中心と向き */
  private at(st: State, i: number): { x: number; y: number; hx: number; hy: number } {
    const s = st.s - (i + 0.5) * CAR,
      point = (q: number): { x: number; y: number } => beside(pathAt(st.leg.dir * q), st.leg.off(st.leg.dir * q)),
      a = point(s + CAR * 0.4),
      b = point(s - CAR * 0.4),
      d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, hx: (a.x - b.x) / d, hy: (a.y - b.y) / d };
  }

  private car(m: Mesh, st: State, i: number, fast: boolean, late: number, p: Palette): void {
    const first = i === 0,
      last = i === CARS - 1,
      c = this.at(st, i),
      q: Place = placed(c.x, c.y, c.hx, c.hy),
      body = fast ? this.express : this.body,
      L = CAR / UNIT / 2 - 0.09,
      W = 0.92,
      band = mix(fast ? this.body : this.palette.sets.car[4], this.late, late),
      glass = p.rgb.glass;
    m.box(q, [-L + 0.15, L - 0.15, -W + 0.15, W - 0.15], 0.12, 0.5, rgb('#3a4146'));
    m.box(q, [-L, L, -W, W], 0.5, 1.02, band);
    m.box(q, [-L, L, -W, W], 1.02, 2.3, tone(body, 0.97), body);
    m.block(q, 2.3, [-L, L, -W, W], 2.52, [-L + 0.1, L - 0.1, -W + 0.35, W - 0.35], tone(body, 0.86));
    m.box(q, [-0.55, 0.55, -0.4, 0.4], 2.52, 2.78, p.rgb.pole);
    for (const y of [-W - 0.02, W + 0.02])
      for (let i = 0; i < 4; i++) {
        const x = -L + ((i + 0.5) * 2 * L) / 4;
        m.quad(
          q(x - 0.28, y, 1.3),
          q(x + 0.28, y, 1.3),
          q(x + 0.28, y, 1.98),
          q(x - 0.28, y, 1.98),
          p.night ? p.rgb.pane : glass,
          !!p.night,
        );
      }
    for (const [on, x] of [
      [first, L + 0.02],
      [last, -L - 0.02],
    ] as const) {
      if (!on) continue;
      m.quad(q(x, -0.7, 1.3), q(x, 0.7, 1.3), q(x, 0.7, 2.1), q(x, -0.7, 2.1), glass);
      for (const y of [-0.62, 0.62])
        m.quad(
          q(x + (first ? 0.01 : -0.01), y - 0.16, 0.7),
          q(x, y + 0.16, 0.7),
          q(x, y + 0.16, 0.95),
          q(x, y - 0.16, 0.95),
          first ? [1, 0.97, 0.8] : [0.85, 0.16, 0.1],
          true,
        );
    }
  }

  draw(t: number, picked: number): void {
    const { run, model, palette: p } = this;
    if (!run || !model) return;
    const { net } = run,
      row = Math.min(Math.floor(t + 0.5), run.end),
      n = net.res.length,
      states = run.tracks.map((_, k) => stateAt(run, k, t)),
      fixed = run.setup.mode === 'fixed',
      bed = p.rgb['walk-2'];
    this.render((m) => {
      net.res.forEach((q, r) => {
        const tone0 = run.tones[row * n + r],
          /* 移動閉そくの単線で列車がいる区間は、列車の前と後ろを bands が塗り分ける */
          k = !fixed && !tone0 && q.group >= 0 ? 5 : tone0,
          c =
            k === 5
              ? tone(bed, p.night ? 1.25 : 0.93)
              : mix(bed, this.lamp[fixed ? k : 4], k === 4 || !fixed ? 0.5 : 0.95);
        for (const off of q.offs) this.strip(m, q.lo + 5, q.hi - 5, off, c);
      });
      if (!fixed) this.bands(m, states);
      for (let g = 0; g < net.groups; g++) {
        const w = run.ways[row * net.groups + g],
          q = net.res.filter((r, i) => r.group === g && r.offs.length === 1 && run.tones[row * n + i] !== 5);
        for (const r of w ? q : []) this.chevrons(m, r.lo, r.hi, w === 1 ? 1 : -1);
      }
      for (const q of this.posts()) {
        const a = run.lamps[row * net.posts.length + q.i];
        /* 今使っていない向きの信号は、停止の色を沈める */
        const off = a === 5;
        for (const x of [-0.42, 0.42])
          m.ball(
            q.at,
            x,
            0,
            3.65,
            off ? 0.42 : 0.62,
            off ? mix(this.lamp[0], rgb('#2c3338'), 0.62) : this.lamp[fixed || !a ? a : 4],
            9,
            6,
          );
      }
      states.forEach((s, k) => {
        if (!s || Math.max(s.head, s.tail) < -700 || Math.min(s.head, s.tail) > LENGTH + 700) return;
        const d = Math.min(1, model.lateAt(k, t) / 20);
        for (let i = 0; i < CARS; i++) this.car(m, s, i, !!run.services[k].fast, d, p);
        if (k === picked) {
          const c = this.at(s, CARS / 2 - 0.5);
          m.post(HERE, c.x, c.y, 0.02, 3.4, 4.8, this.late, 8, 0.7);
        }
      });
    });
  }

  /** 移動閉そくの色。前の列車の最後尾からの距離で、出せる速さを塗り分ける */
  private bands(m: Mesh, states: readonly (State | null)[]): void {
    const steps = [0, 1, 2, 3].map((k) => brake(LIMIT[k + 1]) + MARGIN),
      net = this.run?.net;
    for (const st of states) {
      if (!st || !net) continue;
      const { leg, s } = st,
        { dir, off } = leg,
        tail = s - TRAIN,
        lo = (r: number): number => (dir > 0 ? net.res[r].lo : -net.res[r].hi),
        draw = (a: number, b: number, c: RGB, z: number): void =>
          this.strip(m, Math.min(dir * a, dir * b), Math.max(dir * a, dir * b), off, c, z);
      let floor = leg.at[0];
      if (net.groups) {
        const hi = (r: number): number => (dir > 0 ? net.res[r].hi : -net.res[r].lo),
          all = leg.secs.flat(),
          /** 位置 q を含む単線の、始まりと終わり。駅の線路ならその区間 */
          around = (q: number): [number, number, boolean] => {
            const r = all.find((k) => lo(k) <= q && q < hi(k)) ?? all[0],
              g = net.res[r].group,
              part = g < 0 ? [r] : all.filter((k) => net.res[k].group === g);
            return [Math.min(...part.map(lo)), Math.max(...part.map(hi)), g >= 0];
          };
        /* 単線では、向かいの列車が次に使う所まで塗らない */
        floor = around(tail)[0];
        const [, end, single] = around(s);
        if (single) draw(s, end, mix(this.palette.rgb['walk-2'], this.lamp[4], 0.5), 0.08);
      }
      for (const o of states)
        if (o && o !== st && o.leg.dir === dir && o.s < s && Math.abs(o.leg.off(o.head) - off(o.head)) < 1)
          floor = Math.max(floor, o.s);
      draw(tail, s, this.lamp[0], 0.09);
      let z = tail;
      steps.forEach((d, k) => {
        const to = Math.max(floor, tail - d);
        if (to < z) draw(to, z, this.lamp[k], 0.09);
        z = Math.min(z, to);
      });
    }
  }

  /** 列車 k の真ん中を、画面の点へ移す。z は高さ */
  spot(st: State, z: number): { x: number; y: number } | null {
    const c = this.at(st, CARS / 2 - 0.5);
    return this.project(c.x, c.y, z);
  }
  /** 図の点に近い列車の番号 */
  pick(t: number, px: number, py: number): number {
    let best = -1,
      min = 34;
    const { run } = this;
    run?.tracks.forEach((_, k) => {
      const s = stateAt(run, k, t);
      if (!s || s.head < -300 || s.head > LENGTH + 300) return;
      for (let i = 0; i < CARS; i++) {
        const c = this.at(s, i),
          q = this.project(c.x, c.y, 1.2);
        if (!q) continue;
        const d = Math.hypot(q.x - px, q.y - py);
        if (d < min) {
          min = d;
          best = k;
        }
      }
    });
    return best;
  }
}
