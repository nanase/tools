/**
 * 立体の核図表（canvas 2D の平行投影）。マスを柱にし、高さは結合エネルギーの谷・同じ質量数での質量差・半減期から選ぶ。
 * 柱を奥から順に描き（画家の方法）、クリックした位置は手前の柱から面をたどって選ぶ。
 * 色・選択・系列・線の表示は平面の図（chart.ts）と同じものを使う
 */
import type { Chart } from './chart';
import { css, deep, mix, surface } from './colors';
import { BETA_LINE, grp, MAGIC, type Nuclide, type Table } from './data';
import type { Graph } from './decay';
import { sym } from './format';

export type HeightMode = 'e' | 'v' | 't';

export interface TerrainHooks {
  onSel(r: Nuclide | null): void;
  /** 描いた後（原子の粒を前面に描く） */
  over(): void;
}

type P2 = [number, number];
interface Face {
  r: Nuclide;
  face: Path2D;
  top: Path2D;
}

export class Terrain {
  heightMode: HeightMode = 'e';
  /** ドラッグで動かす（false なら回す） */
  pan = false;
  s = 1;
  w = 0;
  height = 0;
  private readonly base = document.createElement('canvas');
  private readonly c: CanvasRenderingContext2D;
  private readonly heights: Record<HeightMode, number[]>;
  private h: number[] = [];
  private d = 1;
  private yaw = -0.36;
  private pitch = 1.13;
  private co = 1;
  private si = 0;
  private cp = 1;
  private sp = 0;
  private gain = 0.78;
  private X = 0;
  private Y = 0;
  private faces: Face[] = [];
  /** 系列のラベルの四角（左・上・右・下）と、矢印の先の位置。押したときは柱より先に見る */
  private tags: { r: Nuclide; box: [number, number, number, number] }[] = [];
  private heads: { r: Nuclide; x: number; y: number }[] = [];
  private dirty = true;
  private raf = 0;

  constructor(
    private readonly t: Table,
    readonly cv: HTMLCanvasElement,
    private readonly chart: Chart,
    private readonly o: TerrainHooks,
  ) {
    const c = cv.getContext('2d');
    if (!c) throw new Error('canvas 2d');
    this.c = c;
    const floor: number[] = [];
    for (const r of t.list) if (r.me != null) floor[r.a] = Math.min(floor[r.a] ?? Infinity, r.me);
    this.heights = {
      e: t.list.map((r) => (r.be == null ? 42 : 0.6 + Math.max(0, Math.min(42, (8.8 - r.be) * 17)))),
      v: t.list.map((r) => (r.me == null ? 0.6 : 0.6 + Math.min(46, ((r.me - floor[r.a]) / 1000 / r.a) * 52))),
      t: t.list.map((r) => (r.k === 'S' ? 36 : r.s == null ? 0.6 : Math.max(0.6, ((Math.log10(r.s) + 9) / 41) * 34))),
    };
    this.bind();
  }

  project(x: number, y: number, z = 0): P2 {
    const { co, si, sp, cp, s, X, Y } = this;
    return [X + s * (x * co - y * si), Y - s * ((x * si + y * co) * sp + z * cp * this.gain)];
  }
  pos(r: Nuclide): P2 {
    return this.project(r.n, r.z, this.h[r.i]);
  }
  private orient(): void {
    this.co = Math.cos(this.yaw);
    this.si = Math.sin(this.yaw);
    this.cp = Math.cos(this.pitch);
    this.sp = Math.sin(this.pitch);
  }

  resizeCanvas(): void {
    const { w, h, d } = this.chart;
    this.w = w;
    this.height = h;
    this.d = d;
    for (const cv of [this.base, this.cv]) {
      cv.width = Math.round(w * d);
      cv.height = Math.round(h * d);
    }
    this.invalidate();
  }

  /** 全体か系列が収まるように寄る。reset なら向きも初めに戻す */
  frame(group: Graph | null, reset = true): void {
    const { w, h } = this.chart;
    if (!w || !h) return;
    this.resizeCanvas();
    this.h = this.heights[this.heightMode];
    if (reset) {
      this.yaw = group ? -0.33 : -0.36;
      this.pitch = group ? 1.04 : 1.13;
    }
    this.orient();
    this.s = 1;
    this.X = this.Y = 0;
    this.gain = group ? (this.heightMode === 't' ? 0.23 : 0.46) : 0.78;
    const pts = group ? group.nodes.map((n) => this.pos(n.r)) : this.t.list.map((r) => this.pos(r));
    if (!group)
      for (const p of [
        [0, 0],
        [180, 120],
        [180, 0],
        [0, 120],
      ] as const)
        pts.push(this.project(p[0], p[1]));
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const l = Math.min(...xs),
      r = Math.max(...xs),
      u = Math.min(...ys),
      b = Math.max(...ys);
    this.s = Math.max(1, Math.min(61, (w - 74) / Math.max(1, r - l + 3), (h - 100) / Math.max(1, b - u + 3)));
    this.X = w / 2 - ((l + r) * this.s) / 2;
    this.Y = h / 2 + 16 - ((u + b) * this.s) / 2;
    this.invalidate();
  }

  invalidate(): void {
    this.dirty = true;
    this.paint();
  }

  paint(): void {
    if (this.cv.hidden || this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!this.cv.hidden && this.h.length) this.draw();
    });
  }

  zoom(x: number, y: number, k: number): void {
    const f = Math.min(125, Math.max(0.8, this.s * k)) / this.s;
    this.s *= f;
    this.X = x + (this.X - x) * f;
    this.Y = y + (this.Y - y) * f;
    this.invalidate();
  }

  /** 画面の中央の点を保ったまま回す */
  private rotate(dx: number, dy: number): void {
    const cx = this.w / 2 - this.X,
      cy = this.Y - this.height / 2,
      z = this.chart.sel ? this.h[this.chart.sel.i] : 6,
      v = (cy / this.s - this.cp * z * this.gain) / this.sp,
      x = (this.co * cx) / this.s + this.si * v,
      y = (-this.si * cx) / this.s + this.co * v;
    this.yaw += dx * 0.008;
    this.pitch = Math.max(0.23, Math.min(1.49, this.pitch + dy * 0.006));
    this.orient();
    const p = this.project(x, y, z);
    this.X += this.w / 2 - p[0];
    this.Y += this.height / 2 - p[1];
    this.invalidate();
  }

  private build(): void {
    const c = this.base.getContext('2d');
    if (!c) return;
    const { T, g, lines, col } = this.chart,
      { s, w, height, d } = this;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, height);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const line = (a: P2, b: P2, color: string, lw = 1): void => {
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(...a);
      c.lineTo(...b);
      c.stroke();
    };
    for (let i = 0; i <= 180; i += 20) {
      line(this.project(i, 0), this.project(i, 120), T.line);
      if (i <= 120) line(this.project(0, i), this.project(180, i), T.line);
    }
    /* β 安定線をマスの境で分け、そのマスの上面だけに描く（手前の柱に隠れる） */
    const beta = new Map<Nuclide, [number, number, number, number][]>();
    if (lines.beta && !g)
      for (let j = 1; j < BETA_LINE.length; j++) {
        const [n, z] = BETA_LINE[j - 1],
          [u, v] = BETA_LINE[j],
          ts = [0, 1];
        for (const [from, to] of [
          [n, u],
          [z, v],
        ]) {
          const crossing = Math.floor(from + 0.5) + 0.5;
          if (crossing > from && crossing < to) ts.push((crossing - from) / (to - from));
        }
        ts.sort((a, b) => a - b);
        for (let i = 1; i < ts.length; i++) {
          const a = ts[i - 1],
            b = ts[i],
            mid = (a + b) / 2,
            r = this.t.at(Math.round(z + (v - z) * mid), Math.round(n + (u - n) * mid));
          if (!r) continue;
          const seg = beta.get(r) ?? [];
          seg.push([n + (u - n) * a, z + (v - z) * a, n + (u - n) * b, z + (v - z) * b]);
          beta.set(r, seg);
        }
      }
    this.faces = [];
    const order = this.t.list.map((r) => [r, r.n * this.si + r.z * this.co] as const).sort((a, b) => b[1] - a[1]);
    const bg = surface(T.dark),
      k = s < 8 ? 0.48 : 0.464;
    const poly = (points: P2[]): Path2D => {
      const p = new Path2D();
      p.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) p.lineTo(...points[i]);
      p.closePath();
      return p;
    };
    for (const [r] of order) {
      const [x, y] = this.pos(r),
        bottom = this.project(r.n, r.z)[1] - y;
      if (x < -s || x > w + s || y > height + s || y + bottom < -s) continue;
      const a = this.h[r.i],
        dim = g && !g.by.has(r),
        rgb = dim ? mix(col[r.i].c, bg, 0.71) : col[r.i].c;
      const q = (
        [
          [-k, -k],
          [k, -k],
          [k, k],
          [-k, k],
        ] as const
      ).map(([i, j]) => this.project(r.n + i, r.z + j, a));
      const face = new Path2D();
      for (const [i, f] of [
        [this.co >= 0 ? 0 : 2, 0.79],
        [this.si >= 0 ? 3 : 1, 0.62],
      ] as const) {
        const A = q[i],
          B = q[(i + 1) % 4],
          side = poly([A, B, [B[0], B[1] + bottom], [A[0], A[1] + bottom]]);
        c.fillStyle = css(rgb.map((v) => v * f) as unknown as typeof rgb);
        c.fill(side);
        face.addPath(side);
      }
      const top = poly(q);
      c.fillStyle = css(rgb);
      c.fill(top);
      face.addPath(top);
      this.faces.push({ r, face, top });
      const magicN = lines.magic && MAGIC.includes(r.n as never),
        magicZ = lines.magic && MAGIC.includes(r.z as never);
      if (magicN || magicZ || beta.has(r)) {
        c.save();
        c.clip(top);
        if (magicN) for (const i of [1, 3]) line(q[i], q[(i + 1) % 4], T.ink, 2.3);
        if (magicZ) for (const i of [0, 2]) line(q[i], q[i + 1], T.ink, 2.3);
        const segs = beta.get(r);
        if (segs) {
          c.beginPath();
          for (const [n, z, u, v] of segs) {
            c.moveTo(...this.project(n, z, a));
            c.lineTo(...this.project(u, v, a));
          }
          c.strokeStyle = T.surface;
          c.lineWidth = 3;
          c.stroke();
          c.strokeStyle = T.ink;
          c.lineWidth = 1.4;
          c.stroke();
        }
        c.restore();
      }
      if (!g && s * this.sp > 23) {
        c.fillStyle = col[r.i].f;
        c.font = `700 ${Math.min(17, s * 0.27)}px ${T.sans}`;
        c.fillText(sym(r), x, y);
      }
    }
    /* 床の軸の数は最後にまとめて置き、柱に隠れた数字の切れ端を残さない */
    const ticks: { x: number; y: number; half: number }[] = [];
    c.font = `600 10.5px ${T.sans}`;
    const tick = (axis: string, i: number, [x, y]: P2): void => {
      const label = `${axis} ${i}`,
        half = c.measureText(label).width / 2 + 4;
      if (
        x < half ||
        x > w - half ||
        y < 10 ||
        y > height - 10 ||
        ticks.some((t) => Math.abs(t.x - x) < t.half + half + 3 && Math.abs(t.y - y) < 17)
      )
        return;
      ticks.push({ x, y, half });
      c.fillStyle = T.surface;
      c.beginPath();
      c.roundRect(x - half, y - 8, half * 2, 16, 4);
      c.fill();
      c.fillStyle = T.ink2;
      c.fillText(label, x, y);
    };
    for (let i = 0; i <= 180; i += 20) {
      tick('N', i, this.project(i, -14 / s));
      if (i && i <= 120) tick('Z', i, this.project(-21 / s, i));
    }
    this.tags = [];
    this.heads = [];
    if (g) {
      for (const n of g.nodes)
        for (const e of n.out) {
          const [x, y] = this.pos(n.r),
            [u, v] = this.pos(e.to),
            a = (x + u) / 2,
            b = (y + v) / 2 - Math.min(42, s * 0.92);
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(a, b, u, v);
          c.strokeStyle = T.surface;
          c.lineWidth = 6;
          c.stroke();
          const col2 = deep(grp(e.m), T.dark);
          c.strokeStyle = col2;
          c.lineWidth = 3;
          c.stroke();
          const angle = Math.atan2(v - b, u - a);
          c.save();
          c.translate(u, v);
          c.rotate(angle);
          c.fillStyle = col2;
          c.fill(
            poly([
              [1, 0],
              [-8, -4],
              [-8, 4],
            ]),
          );
          c.restore();
          this.heads.push({ r: e.to, x: u, y: v });
        }
      for (const n of [...g.main, ...g.nodes.filter((x) => !x.main)]) {
        const [x, y] = this.pos(n.r),
          label = sym(n.r);
        c.font = `700 12px ${T.sans}`;
        const width = c.measureText(label).width + 9,
          box: [number, number, number, number] = [x - width / 2, y - 28, x + width / 2, y - 10];
        /* ラベルどうしが重なるなら、後の（主な経路から遠い）ラベルを省く */
        if (
          this.tags.some(
            ({ box: b }) => box[0] < b[2] + 3 && b[0] < box[2] + 3 && box[1] < b[3] + 3 && b[1] < box[3] + 3,
          )
        )
          continue;
        this.tags.push({ r: n.r, box });
        c.fillStyle = T.surface;
        c.beginPath();
        c.roundRect(x - width / 2, y - 28, width, 18, 4);
        c.fill();
        c.fillStyle = T.ink;
        c.fillText(label, x, y - 19);
      }
    }
    this.dirty = false;
  }

  private draw(): void {
    if (this.dirty) this.build();
    const { c, d, chart } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.drawImage(this.base, 0, 0);
    c.scale(d, d);
    for (const r of [chart.hov, chart.sel])
      if (r) {
        const f = this.faces.find((q) => q.r === r);
        if (!f) continue;
        c.strokeStyle = chart.T.surface;
        c.lineWidth = 5;
        c.stroke(f.top);
        c.strokeStyle = r === chart.sel ? chart.T.accent : chart.T.ink;
        c.lineWidth = 2.8;
        c.stroke(f.top);
      }
    this.o.over();
  }

  private hit(x: number, y: number): Nuclide | null {
    /* 手前に描いたラベルと矢印の先を、柱より先に見る */
    for (const { r, box } of this.tags) if (x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]) return r;
    let near: Nuclide | null = null,
      best = 11;
    for (const h of this.heads) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < best) {
        best = d;
        near = h.r;
      }
    }
    if (near) return near;
    const c = this.c;
    c.save();
    c.resetTransform();
    let r: Nuclide | null = null;
    for (let i = this.faces.length - 1; i >= 0; i--) {
      const q = this.faces[i];
      if (c.isPointInPath(q.face, x, y)) {
        r = q.r;
        break;
      }
    }
    c.restore();
    return r;
  }

  private bind(): void {
    const cv = this.cv,
      points = new Map<number, P2>(),
      local = (e: MouseEvent): P2 => {
        const b = cv.getBoundingClientRect();
        return [e.clientX - b.left, e.clientY - b.top];
      };
    const pair = (): [number, number, number] => {
      const [a, b] = points.values();
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))];
    };
    let travel = 0;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      points.set(e.pointerId, local(e));
      cv.setPointerCapture(e.pointerId);
      travel = points.size === 1 ? 0 : 99;
      this.chart.tip.hidden = true;
    });
    cv.addEventListener('pointermove', (e) => {
      const p = local(e),
        q = points.get(e.pointerId);
      if (!q) {
        if (e.pointerType === 'touch') return;
        this.chart.hov = this.hit(...p);
        this.chart.showTip(this.chart.hov, p);
        this.paint();
        return;
      }
      this.chart.hov = null;
      if (points.size === 2) {
        const [x, y, d] = pair();
        points.set(e.pointerId, p);
        const [u, v, l] = pair();
        this.zoom(x, y, l / d);
        this.X += u - x;
        this.Y += v - y;
        return;
      }
      points.set(e.pointerId, p);
      const dx = p[0] - q[0],
        dy = p[1] - q[1];
      travel += Math.hypot(dx, dy);
      if (travel <= 4) return;
      if (this.pan || e.shiftKey || e.buttons === 2) {
        this.X += dx;
        this.Y += dy;
        this.invalidate();
      } else this.rotate(dx, dy);
    });
    cv.addEventListener('pointerup', (e) => {
      if (points.delete(e.pointerId) && travel <= 4 && e.button === 0) this.o.onSel(this.hit(...local(e)));
    });
    cv.addEventListener('pointercancel', (e) => points.delete(e.pointerId));
    cv.addEventListener('pointerleave', () => {
      this.chart.hov = null;
      this.chart.tip.hidden = true;
      this.paint();
    });
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.chart.tip.hidden = true;
        this.zoom(...local(e), Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? 0.01 : 0.002)));
      },
      { passive: false },
    );
    cv.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.chart.sel) {
        e.preventDefault();
        this.o.onSel(null);
      }
      if (e.key === '+' || e.key === '-') this.zoom(this.w / 2, this.height / 2, e.key === '+' ? 1.4 : 1 / 1.4);
    });
  }
}
