/** 点の出やすさの山。U₁ が山の段を、U₂ がその段の上の場所を決め、奥の壁に x と y の分布が映る */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { GL_PAUSED, onContextLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { glNote } from '@lib/gfx/gl-art';
import { ContextLostError } from '@lib/gfx/gl-program';
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { cssVars } from '@lib/ui/theme';
import { Camera, GAP, type P3, TILT, TOP_EL, WALL } from './camera';
import { COS, N, onCurve, Sculpt, SIN } from './curve';
import { BINS, binAt } from './density';
import { type Color, HillGL } from './hill-gl';
import type { Naming } from './place';
import { Relief } from './relief';
import { COUNT, histogram, PACE, type Sim } from './sim';

/** 1 点ずつの動きの区切り [s]: 段が決まる → 段の上の場所が決まる → 壁に映る → 次の点へ */
const RING = 0.7,
  ALONG = 1.7,
  CAST = 2.4,
  NEXT = 3.6,
  FADE = 0.35;
/** 1 点ずつ見せる (U₁, U₂)。段と場所がよく変わる順に並べた */
const SHOWN: readonly (readonly [number, number])[] = [
  [0.42, 0.13],
  [0.75, 0.62],
  [0.2, 0.4],
  [0.55, 0.87],
  [0.33, 0.25],
  [0.88, 0.05],
  [0.12, 0.7],
  [0.62, 0.34],
];
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** ヒストグラムの区間の数 */
const BARS = 52;
/** 開いたときにすでにある点の数 */
const FIRST = 500;
/** 指で曲線をつかめる距離 [px] */
const GRAB_PX = 30;

export interface HillOptions {
  /** 図の中に出す分布の名前 */
  naming(): Naming;
  /** 真上から見て引いた曲線 */
  onBend(rho: Float64Array): void;
  /** 向きを手で変えたとき */
  onTurn(): void;
}

export class Hill {
  private readonly cam = new Camera();
  private readonly gl: HillGL;
  private readonly relief = new Relief();
  private readonly sculpt = new Sculpt();
  private readonly goal = { ...TILT };
  private readonly css = cssVars();
  private readonly over: HTMLCanvasElement;
  private readonly cv: HTMLCanvasElement;
  private readonly face: HTMLElement;
  private readonly say: HTMLElement;
  /** 真上から見ているか */
  private top = false;
  private born = RM.matches ? COUNT : FIRST;
  private walk = { on: true, t: 0, n: 0 };
  private readonly loop = frameLoop((dt) => this.frame(dt), { maxDt: 0.05 });
  private seen = true;

  constructor(
    private readonly box: HTMLElement,
    private readonly sim: Sim,
    private readonly opt: HillOptions,
  ) {
    this.cv = $<HTMLCanvasElement>('.bm-gl', box);
    this.over = $<HTMLCanvasElement>('.bm-over', box);
    this.face = $('.bm-turn', box);
    this.say = $('.bm-u', box);
    this.gl = new HillGL(this.cv, this.cam);
    onContextLoss(this.cv, {
      lost: () => {
        this.gl.drop();
        this.tell(GL_PAUSED);
      },
      restored: () => void this.start(),
    });
    this.listen();
    new ResizeObserver(() => this.wake()).observe(box);
    new IntersectionObserver((es) => {
      this.seen = !!es.at(-1)?.isIntersecting;
      this.wake();
    }).observe(box);
  }

  /** シェーダを用意して描き始める */
  async start(): Promise<void> {
    try {
      await this.gl.init();
      this.tell('');
    } catch (e) {
      /* コンテキストを失ったメッセージは、失ったときに表示している */
      if (e instanceof ContextLostError) return;
      this.tell(
        isUnsupportedGL(e)
          ? 'このブラウザでは WebGL2 を使えないため、山を表示できません。'
          : '山を準備できませんでした。',
      );
    }
    $('.busy-mark', this.box).hidden = true;
    this.wake();
  }
  private tell(text: string): void {
    const m = $('.bm-msg', this.box);
    setText(m, text);
    m.hidden = !text;
    glNote(m, !!text);
    this.box.classList.toggle('bm-nogl', !!text);
  }

  /** 点の条件が変わったとき */
  update(): void {
    this.relief.aim(this.sim.radius, this.sim.rhoTo);
    this.wake();
  }
  /** 描き直す。止まっていれば動かす */
  wake(): void {
    if (this.seen) this.loop.resume();
  }
  /** 斜めか真上から見る */
  look(top: boolean): void {
    this.top = top;
    /* 真上では、x が右を向くようにそろえる */
    this.goal.az = top ? Math.round(this.cam.pose.az / (2 * Math.PI)) * 2 * Math.PI : TILT.az;
    this.goal.el = top ? TOP_EL : TILT.el;
    if (RM.matches) Object.assign(this.cam.pose, this.goal);
    this.wake();
  }
  /** 1 点ずつ見せるか */
  step(on: boolean): void {
    this.walk = { ...this.walk, on, t: 0 };
    this.wake();
  }

  /* ---------- 時間を進める ---------- */
  private frame(dt: number): boolean {
    const { sim, cam, goal, walk } = this,
      moving = sim.step(dt),
      turn = Math.abs(goal.az - cam.pose.az) + Math.abs(goal.el - cam.pose.el) > 0.0008,
      k = 1 - Math.exp(-dt * 9);
    this.relief.approach(moving ? 1 - Math.exp(-dt * PACE) : 1);
    cam.pose.az = turn ? cam.pose.az + (goal.az - cam.pose.az) * k : goal.az;
    cam.pose.el = turn ? cam.pose.el + (goal.el - cam.pose.el) * k : goal.el;
    if (this.born < COUNT) this.born = Math.min(COUNT, this.born + (60 + this.born * 0.5) * dt);
    const still = RM.matches;
    if (still) walk.t = NEXT - FADE;
    else if (walk.on) {
      walk.t += dt;
      if (walk.t > NEXT) {
        walk.t = 0;
        walk.n = (walk.n + 1) % SHOWN.length;
      }
    }
    this.draw();
    return this.seen && this.gl.ready && (moving || turn || this.born < COUNT || (walk.on && !still));
  }

  /* ---------- 描く ---------- */
  private color(name: string, a = 1): Color {
    const v = Number.parseInt(this.css(name).slice(1), 16);
    return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, a];
  }
  private draw(): void {
    const { gl, cam, sim, relief, walk } = this,
      w = this.box.clientWidth,
      h = this.box.clientHeight;
    if (w < 10 || h < 10 || !gl.ready) return;
    const dpr = pixelRatio(2),
      landed = Math.floor(this.born),
      ink = this.color('--ink');
    resizeCanvas(this.cv, w, h, dpr);
    cam.place(w, h);
    gl.begin();
    this.floor();
    this.wall(0, landed);
    this.wall(1, landed);
    gl.flush();
    relief.build(sim.rho, sim.lim);
    gl.hill(relief.mesh, {
      foot: this.color('--bm-foot'),
      top: this.color('--bm-top'),
      line: this.color('--surface'),
    });
    gl.dots(this.points(landed), this.color('--ink', walk.on ? 0.3 : 0.45), (w < 490 ? 2.1 : 2.6) * dpr);
    /* 元の曲線の大きさの所。上限のある分布では、いちばん外の縁 */
    const edge = this.unit();
    gl.strokes.line(this.ring(edge, relief.heightAt(edge * 0.9999) + 0.004), 3.4, ink, 0.003);
    if (walk.on) this.single(dpr);
    else {
      gl.flush();
      setText(this.say, '');
    }
    this.labels();
  }
  /** 太い線で描く曲線の倍率 */
  private unit(): number {
    const { end } = this.sim.radius;
    return end < 9 ? end : 1;
  }
  private get grid(): number {
    return this.sim.lim > 3.2 ? 2 : 1;
  }
  private floor(): void {
    const { strokes } = this.gl,
      { lim } = this.sim,
      thin = this.color('--grid'),
      e: P3[] = [
        [-1, -1, 0],
        [1, -1, 0],
        [1, 1, 0],
        [-1, 1, 0],
      ];
    strokes.quad([e[0], e[1], e[2], e[3]], this.color('--surface'));
    for (let q = -Math.floor(lim / this.grid) * this.grid; q <= lim; q += this.grid) {
      const v = q / lim;
      strokes.line(
        [
          [v, -1, 0],
          [v, 1, 0],
        ],
        1,
        thin,
      );
      strokes.line(
        [
          [-1, v, 0],
          [1, v, 0],
        ],
        1,
        thin,
      );
    }
    strokes.line([...e, e[0]], 1.2, this.color('--grid-2'));
  }
  /** 壁の縦の縮尺。x と y でそろえる */
  private rise(): number {
    const { dx, dy, lim } = this.sim;
    let top = 0.42;
    for (let i = 0; i < BINS; i++)
      if (Math.abs(binAt(i)) < lim) top = Math.max(top, Math.min(1, dx[i]), Math.min(1, dy[i]));
    return 0.74 / top;
  }
  private wall(axis: 0 | 1, landed: number): void {
    const { cam, sim } = this,
      { strokes } = this.gl,
      [r, g, b] = this.color('--surface'),
      bar = this.color('--bm-bar'),
      rise = this.rise(),
      at = (t: number, v: number): P3 => cam.wall(axis, t, Math.min(WALL, v)),
      bars = histogram(axis ? sim.y : sim.x, sim.rank, landed, sim.lim, BARS),
      d = axis ? sim.dy : sim.dx,
      curve: P3[] = [];
    strokes.quad([at(-1, 0), at(1, 0), at(1, WALL), at(-1, WALL)], [r, g, b, 0.65]);
    strokes.line([at(-1, 0), at(-1, WALL), at(1, WALL), at(1, 0)], 1, this.color('--grid-2'));
    bars.forEach((v, i) => {
      const t0 = ((i + 0.06) / BARS) * 2 - 1,
        t1 = ((i + 0.94) / BARS) * 2 - 1;
      if (v) strokes.quad([at(t0, 0), at(t1, 0), at(t1, v * rise), at(t0, v * rise)], bar);
    });
    for (let i = 0; i < BINS; i += 2)
      if (Math.abs(binAt(i)) <= sim.lim) curve.push(at(binAt(i) / sim.lim, d[i] * rise));
    strokes.line(curve, 2.2, this.color('--ink'));
  }
  private points(landed: number): Float32Array {
    const { sim, relief } = this,
      out = new Float32Array(landed * 3);
    let n = 0;
    for (let i = 0; i < COUNT; i++) {
      if (sim.rank[i] >= landed) continue;
      const x = sim.x[i] / sim.lim,
        y = sim.y[i] / sim.lim;
      if (Math.abs(x) > 1 || Math.abs(y) > 1) continue;
      out[n++] = x;
      out[n++] = y;
      out[n++] = relief.heightAt(sim.r[i]) + 0.004;
    }
    return out.subarray(0, n);
  }
  /** 曲線を r 倍した輪。to は U₂ の割合で、そこまでを描く */
  private ring(r: number, z: number, to = 1): P3[] {
    const { rho, swept, lim } = this.sim,
      k = r / lim,
      out: P3[] = [];
    if (to >= 1) {
      for (let i = 0; i <= N; i += 6) {
        const n = i % N;
        out.push([rho[n] * COS[n] * k, rho[n] * SIN[n] * k, z]);
      }
      return out;
    }
    const m = Math.max(2, Math.ceil(to * 160));
    for (let i = 0; i <= m; i++) {
      const p = onCurve(rho, swept, (to * i) / m);
      out.push([p[0] * k, p[1] * k, z]);
    }
    return out;
  }
  /** 1 点ずつ: U₁ で決まる輪、U₂ で決まる位置、壁に映る x と y */
  private single(dpr: number): void {
    const { gl, cam, sim, relief, walk } = this,
      { strokes } = gl,
      [u1, u2] = SHOWN[walk.n],
      { t } = walk,
      { x, y, r } = sim.at(u1, u2),
      z = relief.heightAt(r) + 0.006,
      ringed = ease(t / RING),
      along = ease((t - RING) / (ALONG - RING)),
      cast = ease((t - ALONG) / (CAST - ALONG)),
      fade = 1 - ease((t - NEXT + FADE) / FADE),
      [cr, cg, cb] = this.color('--bm-now'),
      acc: Color = [cr, cg, cb, fade],
      X = x / sim.lim,
      Y = y / sim.lim,
      inside = Math.abs(X) < 1 && Math.abs(Y) < 1;
    strokes.line(this.ring(r, z), 1 + 2.4 * ringed, [cr, cg, cb, 0.55 * ringed * fade], 0.006);
    if (along) strokes.line(this.ring(r, z, Math.max(0.002, u2 * along)), 5, acc, 0.007);
    const on = onCurve(sim.rho, sim.swept, u2 * along),
      p: P3 = [(on[0] * r) / sim.lim, (on[1] * r) / sim.lim, z];
    if (cast && inside) {
      const zw = cam.fold > 0.4 ? 0.02 : Math.min(0.8, z);
      for (const [axis, v] of [
        [0, X],
        [1, Y],
      ] as const) {
        const e = cam.wall(axis, v, zw),
          mid = (i: 0 | 1 | 2): number => p[i] + (e[i] - p[i]) * cast;
        strokes.line([p, [mid(0), mid(1), mid(2)]], 2.2, acc, 0.007);
        if (cast > 0.98) strokes.line([cam.wall(axis, v, 0), e], 3, acc, 0.002);
      }
    }
    gl.flush(0.3);
    if (inside && ringed > 0.3) {
      const at = new Float32Array(p),
        [sr, sg, sb] = this.color('--surface');
      gl.dots(at, [sr, sg, sb, fade], 16 * dpr, true);
      gl.dots(at, acc, 12 * dpr, true);
    }
    const first = t < 0.12 ? '' : `U₁ = ${u1.toFixed(2)}`;
    setText(this.say, t > RING ? `${first}　U₂ = ${(u2 * along).toFixed(2)}` : first);
  }
  /** 軸・目盛り・分布の名前 */
  private labels(): void {
    const s = clearedSurface(this.over);
    if (!s) return;
    const { g, w } = s,
      { cam, css, grid } = this,
      { lim } = this.sim,
      put = (text: string, p: P3): void => g.fillText(text, ...cam.screen(p)),
      sx = -cam.sideX,
      sy = -cam.sideY;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = css('--ink-2');
    g.font = `italic 17px ${css('--math')}`;
    put('x', [0, sy * (GAP + 0.22), 0]);
    put('y', [sx * (GAP + 0.22), 0, 0]);
    g.font = `11.5px ${css('--mono')}`;
    g.fillStyle = css('--ink-3');
    const end = lim * 0.96;
    for (let q = -Math.floor(end / grid) * grid; q <= end; q += grid) {
      const n = String(q).replace('-', '−');
      put(n, [q / lim, sy * (GAP + 0.06), 0]);
      put(n, [sx * (GAP + 0.06), q / lim, 0]);
    }
    const { name, independent } = this.opt.naming(),
      write = (text: string, y: number, font: string, color: string): void => {
        g.font = `${font} ${css('--sans')}`;
        g.fillStyle = css(color);
        g.strokeText(text, 14, y);
        g.fillText(text, 14, y);
      };
    g.textAlign = 'left';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeStyle = css('--screen');
    write(name, 23, `700 ${w < 490 ? 17 : 20}px`, '--ink');
    write(`x と y は${independent ? '独立' : '独立でない'}`, 44, '13px', '--ink-2');
  }

  /* ---------- 操作 ---------- */
  /** 真上から見ているとき、ポインタの位置を元の曲線の大きさで表した座標。図の外なら null */
  private spot(e: { clientX: number; clientY: number }): [number, number] | null {
    if (!this.top) return null;
    const b = this.cv.getBoundingClientRect(),
      [x, y] = this.cam.floor(e.clientX - b.left, e.clientY - b.top);
    if (Math.abs(x) > 1 || Math.abs(y) > 1) return null;
    const k = this.sim.lim / this.unit();
    return [x * k, y * k];
  }
  /** ポインタの位置が、曲線をつかめる近さか */
  private onLine(e: { clientX: number; clientY: number }): boolean {
    const p = this.spot(e);
    if (!p) return false;
    const turn = Math.atan2(p[1], p[0]) / (2 * Math.PI),
      px = (this.cam.screen([1, 0, 0])[0] - this.cam.screen([0, 0, 0])[0]) * (this.unit() / this.sim.lim);
    return Math.abs(Math.hypot(...p) - this.sim.rho[(Math.round(turn * N) + N) % N]) * px < GRAB_PX;
  }
  private bend(e: PointerEvent): void {
    const p = this.spot(e);
    if (!p) return;
    const rho = this.sim.rhoTo.slice();
    this.sculpt.move(rho, ...p);
    this.opt.onBend(rho);
  }
  private turn(az: number, el: number): void {
    if (this.top) return;
    this.goal.az += az;
    this.goal.el = Math.min(1.45, Math.max(0.08, this.goal.el + el));
    this.opt.onTurn();
    this.wake();
  }
  private listen(): void {
    const { face } = this;
    let hold: { x: number; y: number } | null = null,
      bending = false;
    /* 図の上からも画面を送れるよう、指では曲線をつかんだときだけ送りを止める */
    face.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1 && this.onLine(e.touches[0])) e.preventDefault();
      },
      { passive: false },
    );
    face.addEventListener('pointerdown', (e) => {
      if (e.button || hold || bending) return;
      if (this.top) {
        bending = e.pointerType === 'touch' ? this.onLine(e) : !!this.spot(e);
        if (!bending) return;
        this.bend(e);
      } else hold = { x: e.clientX, y: e.clientY };
      face.setPointerCapture(e.pointerId);
    });
    face.addEventListener('pointermove', (e) => {
      if (!face.hasPointerCapture(e.pointerId)) return;
      if (bending) this.bend(e);
      else if (hold) {
        /* 指の縦の動きは、画面を送るのに使う */
        const dy = e.pointerType === 'touch' ? 0 : e.clientY - hold.y;
        this.turn((hold.x - e.clientX) * 0.008, dy * 0.006);
        hold = { x: e.clientX, y: e.clientY };
      }
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      face.addEventListener(t, () => {
        hold = null;
        bending = false;
        this.sculpt.end();
      });
    const KEYS: Partial<Record<string, readonly [az: number, el: number]>> = {
      ArrowLeft: [0.12, 0],
      ArrowRight: [-0.12, 0],
      ArrowUp: [0, 0.06],
      ArrowDown: [0, -0.06],
    };
    face.addEventListener('keydown', (e) => {
      const d = KEYS[e.key];
      if (!d || this.top || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.turn(...d);
    });
  }
}
