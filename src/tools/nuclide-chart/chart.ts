/**
 * 平面の核図表（canvas 2D）。横軸 N・縦軸 Z のマスを色分けし、魔法数の線・β 安定線・崩壊系列の矢印を重ねる。
 * ホイール・ボタン・2 本指で拡大縮小し、ドラッグで動かす。マスを押すと onSel を呼ぶ（何もない所では null）
 */
import { perfNow } from '@lib/num/clock';
import { CM, css, deep, fg, type Mode, type RGB, rgb } from './colors';
import { BETA_LINE, grp, MAGIC, type Nuclide, type Table } from './data';
import type { Graph } from './decay';
import { elab, hl, hlS, mname, mshort, name } from './format';
import { EL } from './names';

/** 図の表示の範囲: 左上を (x, y) とする N・Z の座標と、1 マスの px（s） */
export interface View {
  x: number;
  y: number;
  s: number;
}
interface Pad {
  l: number;
  r: number;
  t: number;
  b: number;
}
/** 図に使う CSS の値（配色が変わると読み直す） */
export interface Theme {
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  line2: string;
  surface: string;
  accent: string;
  sans: string;
  dark: boolean;
}

export interface ChartHooks {
  /** マスを押した（何もない所なら null） */
  onSel(r: Nuclide | null): void;
  /** 矢印キーで隣の核種へ移る */
  onKey?(r: Nuclide): void;
  /** 描いた後（原子の粒を前面に描く） */
  over?(): void;
  /** 吹き出しに足す行（HTML） */
  tipMore?(r: Nuclide): string;
  /** 表示の範囲が変わった */
  onView?(): void;
}

const ease = (t: number): number => 1 - (1 - t) ** 3;
/** 全体の範囲（N・Z） */
const ALL: readonly [number, number, number, number] = [-2.5, -1.5, 179.5, 119.5];
const MAX_S = 130;

export class Chart {
  mode: Mode = 'decay';
  readonly lines = { magic: true, beta: true };
  v: View = { x: 0, y: 0, s: 6 };
  w = 0;
  h = 0;
  d = 1;
  sel: Nuclide | null = null;
  hov: Nuclide | null = null;
  g: Graph | null = null;
  /** 全体表示から拡大・移動した */
  free = false;
  flying = false;
  T!: Theme;
  col: { c: RGB; s: string; f: string }[] = [];
  reduced = false;
  private readonly c: CanvasRenderingContext2D;
  private readonly pad: Pad = { l: 36, r: 14, t: 12, b: 36 };
  private raf = 0;
  private flyRaf = 0;
  private tipAt: [Nuclide, [number, number]] | null = null;

  constructor(
    private readonly t: Table,
    readonly host: HTMLElement,
    readonly cv: HTMLCanvasElement,
    readonly tip: HTMLElement,
    private readonly o: ChartHooks,
    theme: Theme,
  ) {
    const c = cv.getContext('2d');
    if (!c) throw new Error('canvas 2d');
    this.c = c;
    this.T = theme;
    this.resize(true);
    this.recolor(theme);
    this.bind();
  }

  recolor(theme: Theme): void {
    this.T = theme;
    this.col = this.t.list.map((r) => {
      const c = rgb(r, this.mode, theme.dark);
      return { c, s: css(c), f: fg(c) };
    });
    this.paint();
  }

  setMode(m: Mode): void {
    this.mode = m;
    this.recolor(this.T);
  }

  resize(first = false): void {
    const b = this.host.getBoundingClientRect(),
      d = Math.min(2, devicePixelRatio || 1),
      ow = this.w,
      oh = this.h,
      wasFit = first || !this.free;
    this.w = b.width;
    this.h = b.height;
    if (!this.w || !this.h) return;
    this.cv.width = Math.round(this.w * d);
    this.cv.height = Math.round(this.h * d);
    this.d = d;
    if (wasFit) this.v = this.fitView();
    else if (ow) {
      this.v.x -= (this.w - ow) / 2 / this.v.s;
      this.v.y -= (this.h - oh) / 2 / this.v.s;
    }
    this.paint();
  }

  /** b の範囲（N0, Z0, N1, Z1）が収まる表示。max は 1 マスの px の上限 */
  fitView(b: readonly number[] = ALL, max = 1e9, pad: Pad = this.pad): View {
    const w = this.w - pad.l - pad.r,
      h = this.h - pad.t - pad.b,
      s = Math.min(max, w / (b[2] - b[0]), h / (b[3] - b[1]));
    return { s, x: (b[0] + b[2]) / 2 - (pad.l + w / 2) / s, y: (b[1] + b[3]) / 2 - (pad.b + h / 2) / s };
  }

  /** 表示を変えたあとに描く。全体表示から 1 % 以上ずれていれば free */
  paintV(): void {
    this.free = Math.abs(this.fitView().s - this.v.s) > this.v.s * 0.01;
    this.paint();
  }

  sx(n: number): number {
    return (n - this.v.x) * this.v.s;
  }
  sy(z: number): number {
    return this.h - (z - this.v.y) * this.v.s;
  }
  /** 核種のマスの中心の画面の位置 */
  pos(r: Nuclide): [number, number] {
    return [this.sx(r.n), this.sy(r.z)];
  }
  pick(px: number, py: number): Nuclide | undefined {
    return this.t.at(Math.round(this.v.y + (this.h - py) / this.v.s), Math.round(this.v.x + px / this.v.s));
  }

  private clampV(v: View): View {
    const f = this.fitView();
    v.s = Math.max(f.s, Math.min(MAX_S, v.s));
    if (v.s <= f.s * 1.001) return f;
    const mx = this.w / v.s,
      my = this.h / v.s;
    v.x = Math.max(-6 - mx * 0.35, Math.min(182 - mx * 0.65, v.x));
    v.y = Math.max(-6 - my * 0.35, Math.min(122 - my * 0.65, v.y));
    return v;
  }

  stop(): void {
    cancelAnimationFrame(this.flyRaf);
    this.flying = false;
  }

  zoomAt(px: number, py: number, k: number): void {
    this.stop();
    const v = { ...this.v },
      wx = v.x + px / v.s,
      wy = v.y + (this.h - py) / v.s,
      f = this.fitView();
    v.s = Math.max(f.s, Math.min(MAX_S, v.s * k));
    v.x = wx - px / v.s;
    v.y = wy - (this.h - py) / v.s;
    this.v = this.clampV(v);
    this.paintV();
    this.o.onView?.();
  }

  /** to の表示へ寄る（動きを減らす設定では一度に） */
  fly(to: View, ms = 700): void {
    this.tip.hidden = true;
    this.hov = null;
    cancelAnimationFrame(this.flyRaf);
    this.flying = true;
    const a = { ...this.v },
      W = this.w,
      H = this.h,
      t0 = perfNow();
    if (this.reduced) ms = 0;
    const ca = [a.x + W / 2 / a.s, a.y + H / 2 / a.s],
      cb = [to.x + W / 2 / to.s, to.y + H / 2 / to.s];
    const f = (): void => {
      const t = ms ? Math.min(1, (perfNow() - t0) / ms) : 1,
        e = ease(t),
        s = a.s * (to.s / a.s) ** e,
        u = Math.abs(1 / to.s - 1 / a.s) < 1e-6 ? e : (1 / s - 1 / a.s) / (1 / to.s - 1 / a.s);
      this.v = { s, x: ca[0] + (cb[0] - ca[0]) * u - W / 2 / s, y: ca[1] + (cb[1] - ca[1]) * u - H / 2 / s };
      this.paintV();
      this.o.onView?.();
      if (t < 1) this.flyRaf = requestAnimationFrame(f);
      else this.flying = false;
    };
    f();
  }

  private bind(): void {
    const cv = this.cv,
      P = new Map<number, [number, number]>();
    let mv = 0,
      pin = 0;
    const at = (e: PointerEvent | WheelEvent | MouseEvent): [number, number] => {
      const b = cv.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    cv.addEventListener('pointerdown', (e) => {
      P.set(e.pointerId, at(e));
      cv.setPointerCapture(e.pointerId);
      mv = 0;
      this.stop();
      if (P.size === 2) {
        const [a, b] = [...P.values()];
        pin = Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const p = at(e),
        q = P.get(e.pointerId);
      if (!q) {
        if (e.pointerType === 'touch') return;
        const r = this.pick(...p) ?? null;
        if (r !== this.hov) {
          this.hov = r;
          this.paint();
        }
        this.showTip(r, p);
        return;
      }
      if (P.size === 2) {
        P.set(e.pointerId, p);
        const [a, b] = [...P.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        this.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(1, d) / Math.max(1, pin));
        pin = d;
        mv = 99;
        return;
      }
      mv += Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (mv > 5) {
        this.hov = null;
        this.tip.hidden = true;
        this.v = this.clampV({
          ...this.v,
          x: this.v.x - (p[0] - q[0]) / this.v.s,
          y: this.v.y + (p[1] - q[1]) / this.v.s,
        });
        cv.classList.add('nc-grab');
        this.paintV();
        this.o.onView?.();
      }
      P.set(e.pointerId, p);
    });
    const up = (e: PointerEvent): void => {
      const p = at(e);
      if (P.delete(e.pointerId) && e.button === 0 && mv <= 5 && e.type === 'pointerup') this.o.onSel(this.near(...p));
      cv.classList.remove('nc-grab');
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', () => {
      this.hov = null;
      this.tip.hidden = true;
      this.paint();
    });
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = at(e);
        this.zoomAt(p[0], p[1], Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? 0.01 : 0.0022)));
        const r = this.pick(...p) ?? null;
        this.hov = r;
        this.showTip(r, p);
      },
      { passive: false },
    );
    cv.addEventListener('dblclick', (e) => {
      const p = at(e);
      this.zoomAt(p[0], p[1], 2);
    });
    cv.addEventListener('keydown', (e) => {
      const d = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] } as const)[
        e.key as 'ArrowLeft'
      ];
      if (d) {
        e.preventDefault();
        const r = this.sel ?? this.t.at(26, 30);
        if (!r) return;
        for (let i = 1; i < 12; i++) {
          const q = this.t.at(r.z + d[0] * i, r.n + d[1] * i);
          if (q) {
            this.o.onKey?.(q);
            break;
          }
        }
      } else if (e.key === '+' || e.key === ';') this.zoomAt(this.w / 2, this.h / 2, 1.4);
      else if (e.key === '-') this.zoomAt(this.w / 2, this.h / 2, 1 / 1.4);
      else if (e.key === 'Escape' && this.sel) {
        e.preventDefault();
        this.o.onSel(null);
      }
    });
  }

  /** マスが小さいときは、クリックした位置から 12 px 以内の近い核種を拾う */
  near(x: number, y: number): Nuclide | null {
    const r = this.pick(x, y);
    if (r || this.v.s > 16) return r ?? null;
    let b: Nuclide | null = null,
      bd = 12;
    for (const q of this.t.list) {
      const [a, c] = this.pos(q),
        d = Math.hypot(a - x, c - y);
      if (d < bd) {
        bd = d;
        b = q;
      }
    }
    return b;
  }

  /** 出ている吹き出しを、同じ核種・同じ位置で書き直す（時間を動かして原子の割合が変わったとき） */
  refreshTip(): void {
    if (!this.tip.hidden && this.tipAt) this.showTip(...this.tipAt);
  }

  showTip(r: Nuclide | null, p: [number, number]): void {
    const tip = this.tip;
    if (!r) {
      tip.hidden = true;
      this.tipAt = null;
      return;
    }
    tip.hidden = false;
    const b = r.br[0];
    this.tipAt = [r, p];
    tip.innerHTML = `<b></b><span></span>${b ? `<span>${mname(b.m)}${b.g ? '（仮定）' : ''}</span>` : ''}${this.o.tipMore?.(r) ?? ''}`;
    const [bn, sp] = tip.children;
    bn.textContent = name(r);
    sp.textContent = hl(r);
    const w = tip.offsetWidth,
      h = tip.offsetHeight;
    let x = p[0] + 16,
      y = p[1] + 16;
    if (x + w > this.w - 6) x = p[0] - w - 12;
    if (y + h > this.h - 6) y = p[1] - h - 12;
    tip.style.transform = `translate(${Math.max(4, x)}px,${Math.max(4, y)}px)`;
  }

  paint(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  private draw(): void {
    const { c, d, w, h, v, T } = this,
      s = v.s;
    if (!w || this.cv.hidden) return;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);
    const hg = this.g,
      gap = s < 5 ? 0.35 : s < 14 ? 0.7 : s < 40 ? 1.2 : 2,
      rad = s > 18 ? Math.min(5, s * 0.08) : 0;
    const n0 = v.x - 1,
      n1 = v.x + w / s + 1,
      z0 = v.y - 1,
      z1 = v.y + h / s + 1,
      vis: [Nuclide, number][] = [];
    for (const r of this.t.list) {
      if (r.n < n0 || r.n > n1 || r.z < z0 || r.z > z1) continue;
      const q = this.col[r.i],
        x = this.sx(r.n - 0.5) + gap / 2,
        y = this.sy(r.z + 0.5) + gap / 2,
        e = s - gap,
        al = hg && !hg.by.has(r) ? 0.22 : 1;
      c.globalAlpha = al;
      c.fillStyle = q.s;
      if (rad) {
        c.beginPath();
        c.roundRect(x, y, e, e, rad);
        c.fill();
      } else c.fillRect(x, y, e, e);
      if (s >= 9 && this.mode === 'decay' && r.br[1] && r.br[1].p >= 0.02) {
        const g2 = grp(r.br[1].m);
        if (g2 !== r.g && g2 !== 'S') {
          c.fillStyle = CM[g2];
          const k = e * (r.br[1].p > 0.2 ? 0.5 : 0.32);
          c.beginPath();
          c.moveTo(x + e, y + e - k);
          c.lineTo(x + e, y + e - rad);
          c.arcTo(x + e, y + e, x + e - rad, y + e, rad);
          c.lineTo(x + e - k, y + e);
          c.fill();
        }
      }
      if (s >= 14 && (r.k === 'E' || r.k === 'L' || r.k === 'N' || r.k === 'P')) {
        c.strokeStyle = 'rgb(21 25 28/.45)';
        c.lineWidth = 1;
        c.setLineDash([2.5, 2]);
        c.strokeRect(x + 1.5, y + 1.5, e - 3, e - 3);
        c.setLineDash([]);
      }
      vis.push([r, al]);
    }
    c.globalAlpha = 1;
    this.guides();
    if (s >= 24 || (hg && s >= 18)) for (const [r, al] of vis) if (s >= 24 || hg?.by.has(r)) this.label(r, al, s);
    /* 狭い画面で系列に寄せてもマスが小さいときは、系列の核種だけ元素記号を描く */
    if (hg && s >= 10 && s < 18) {
      c.font = `700 ${Math.min(10, s * 0.62)}px ${T.sans}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (const [r] of vis)
        if (hg.by.has(r)) {
          const [x, y] = this.pos(r);
          c.fillStyle = this.col[r.i].f;
          c.fillText(r.z ? r.sy : 'n', x, y + 0.5);
        }
    }
    c.globalAlpha = 1;
    if (hg) this.drawGraph(hg);
    this.axes();
    const box = (r: Nuclide, col: string, lw: number): void => {
      const x = this.sx(r.n - 0.5),
        y = this.sy(r.z + 0.5),
        o = Math.max(0, (9 - s) / 2);
      c.strokeStyle = T.surface;
      c.lineWidth = lw + 2.5;
      c.beginPath();
      c.roundRect(x - o, y - o, s + 2 * o, s + 2 * o, 3);
      c.stroke();
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.stroke();
    };
    if (this.hov && this.hov !== this.sel) box(this.hov, T.ink, 1.5);
    if (this.sel) box(this.sel, T.accent, 2.5);
    this.o.over?.();
  }

  private label(r: Nuclide, al: number, s: number): void {
    const { c, T } = this,
      [x, y] = this.pos(r),
      F = (px: number, wt = 600): void => {
        c.font = `${wt} ${px}px ${T.sans}`;
      };
    c.fillStyle = this.col[r.i].f;
    c.globalAlpha = al;
    c.textBaseline = 'alphabetic';
    if (s < 44) {
      const p = Math.min(15, s * 0.36),
        q = p * 0.66;
      F(q);
      const a = String(r.a),
        wa = c.measureText(a).width;
      F(p, 700);
      const wb = c.measureText(r.sy).width,
        k = Math.min(1, (s - 3) / (wa + wb)),
        x0 = x - ((wa + wb) * k) / 2;
      c.textAlign = 'left';
      F(q * k);
      c.fillText(a, x0, y + p * 0.05);
      F(p * k, 700);
      c.fillText(r.sy, x0 + wa * k, y + p * 0.36);
      return;
    }
    const big = Math.min(30, s * 0.32);
    c.textAlign = 'left';
    F(Math.min(14, s * 0.17));
    c.fillText(String(r.a), x - s * 0.41, y - s * 0.27);
    if (s >= 84 && r.br[0]) {
      const avail = s * 0.81 - c.measureText(String(r.a)).width - 5,
        mode = mshort(r.br[0].m);
      F(Math.min(14, s * 0.17) * Math.min(1, avail / c.measureText(mode).width));
      c.textAlign = 'right';
      c.fillText(mode, x + s * 0.4, y - s * 0.27, avail);
    }
    c.textAlign = 'center';
    F(big, 700);
    c.fillText(r.sy, x, y + s * 0.09);
    const t = hlS(r);
    let fs = Math.min(13, s * 0.17);
    F(fs);
    const tw = c.measureText(t).width;
    if (tw > s * 0.86) {
      fs *= (s * 0.86) / tw;
      F(fs);
    }
    c.fillText(t, x, y + s * 0.33);
  }

  /** 魔法数の線と β 安定線 */
  private guides(): void {
    const { c, T, v } = this,
      s = v.s,
      L = this.lines;
    c.save();
    const halo = (f: () => void, lw: number, col: string, dash: number[] = []): void => {
      c.setLineDash([]);
      c.beginPath();
      f();
      c.strokeStyle = T.surface;
      c.globalAlpha = 0.75;
      c.lineWidth = lw + 2;
      c.stroke();
      c.globalAlpha = 1;
      c.setLineDash(dash);
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.stroke();
      c.setLineDash([]);
    };
    /* 魔法数の数字は、前の数字と近すぎる（マスが小さい）ときは省く。線は残す */
    let lastN = -99,
      lastZ = -99;
    if (L.magic)
      for (const m of MAGIC) {
        const a = this.t.rangeN[m],
          b = this.t.rangeZ[m],
          lw = s < 14 ? 1 : 1.5;
        if (a)
          halo(
            () => {
              for (const o of [-0.5, 0.5]) {
                c.moveTo(this.sx(m + o), this.sy(a[0] - 2));
                c.lineTo(this.sx(m + o), this.sy(a[1] + 2));
              }
            },
            lw,
            T.ink,
          );
        if (b)
          halo(
            () => {
              for (const o of [-0.5, 0.5]) {
                c.moveTo(this.sx(b[0] - 2), this.sy(m + o));
                c.lineTo(this.sx(b[1] + 2), this.sy(m + o));
              }
            },
            lw,
            T.ink,
          );
        c.font = `700 ${s < 14 ? 10.5 : 12}px ${T.sans}`;
        c.fillStyle = T.ink;
        c.textAlign = 'center';
        c.textBaseline = 'top';
        const tx = (t: string, x: number, y: number): void => {
          c.strokeStyle = T.surface;
          c.lineWidth = 3;
          c.strokeText(t, x, y);
          c.fillText(t, x, y);
        };
        if (a && (m - lastN) * s >= 18) {
          tx(String(m), this.sx(m), this.sy(a[0] - 2) + 2);
          lastN = m;
        }
        if (b && (m - lastZ) * s >= 14) {
          c.textAlign = 'right';
          c.textBaseline = 'middle';
          tx(String(m), this.sx(b[0] - 2) - 4, this.sy(m));
          lastZ = m;
        }
      }
    if (L.beta) {
      halo(
        () =>
          BETA_LINE.forEach(([n, z], i) => {
            if (i) c.lineTo(this.sx(n), this.sy(z));
            else c.moveTo(this.sx(n), this.sy(z));
          }),
        1.6,
        T.ink,
        [6, 4],
      );
      const [n, z] = BETA_LINE[BETA_LINE.length - 1];
      c.font = `600 11px ${T.sans}`;
      c.textBaseline = 'middle';
      c.fillStyle = T.ink2;
      c.textAlign = 'right';
      c.fillText('β 安定線', this.sx(n) + 2, this.sy(z) + 22);
    }
    c.restore();
  }

  /** 下と左の目盛り。1 マスが 30 px 以上なら左は元素記号 */
  private axes(): void {
    const { c, T, v, w, h } = this,
      s = v.s,
      st = [1, 2, 5, 10, 20].find((k) => k * s >= 30) ?? 20,
      B = 20,
      Lw = 28;
    c.save();
    c.globalAlpha = 0.9;
    c.fillStyle = T.surface;
    c.fillRect(0, h - B, w, B);
    c.fillRect(0, 0, Lw, h);
    c.globalAlpha = 1;
    c.font = `500 10.5px ${T.sans}`;
    c.fillStyle = T.ink3;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let n = Math.ceil(Math.max(0, v.x) / st) * st; n <= 180 && this.sx(n) < w - 48; n += st)
      if (this.sx(n) > Lw + 6) c.fillText(String(n), this.sx(n), h - B / 2);
    for (let z = Math.ceil(Math.max(0, v.y) / st) * st; z <= 118 && this.sy(z) > 22; z += st)
      if (this.sy(z) < h - B - 4) c.fillText(st === 1 && z ? EL[z] : String(z), Lw / 2, this.sy(z));
    c.font = `700 11px ${T.sans}`;
    c.fillStyle = T.ink2;
    c.textAlign = 'right';
    c.fillText('N →', w - 6, h - B / 2);
    c.textAlign = 'center';
    c.fillText('Z ↑', Lw / 2, 11);
    c.restore();
  }

  /** 崩壊の経路の矢印とラベル。割合の小さい分岐から描き、大きい分岐を上に重ねる */
  private drawGraph(g: Graph): void {
    const { c, T, v } = this,
      s = v.s;
    c.save();
    c.lineCap = 'round';
    const tags: [number, number, number][] = [],
      es = g.nodes.flatMap((n) => n.out.map((e) => [n, e] as const)).sort((a, b) => a[1].q - b[1].q);
    for (const [n, e] of es) {
      const [x0, y0] = this.pos(n.r),
        [x1, y1] = this.pos(e.to),
        L = Math.hypot(x1 - x0, y1 - y0),
        ux = (x1 - x0) / L,
        uy = (y1 - y0) / L,
        adj = L < s * 1.6,
        r0 = s >= 18 ? s * (adj ? 0.54 : 0.52) : Math.min(2, s * 0.2),
        r1 = s >= 18 ? s * (adj ? 0.5 : 0.52) : Math.min(2, s * 0.2);
      const ax = x0 + ux * r0,
        ay = y0 + uy * r0,
        bx = x1 - ux * r1,
        by = y1 - uy * r1,
        lw = Math.max(1.3, Math.min(s >= 24 ? 4.5 : 3, (0.9 + 3 * e.q ** 0.5) * Math.min(1.2, 0.6 + s / 60))),
        hd = Math.min(10, Math.max(4, lw * 2.4));
      c.globalAlpha = e.q < 0.02 ? 0.75 : 1;
      const col = deep(grp(e.m), T.dark);
      for (const [cl, ex] of [
        [T.surface, 3],
        [col, 0],
      ] as const) {
        c.strokeStyle = cl;
        c.fillStyle = cl;
        c.lineWidth = lw + ex;
        c.setLineDash(ex || !e.g ? [] : [4, 4]);
        c.beginPath();
        c.moveTo(ax, ay);
        c.lineTo(bx - ux * hd * 0.7, by - uy * hd * 0.7);
        c.stroke();
        c.setLineDash([]);
        c.beginPath();
        c.moveTo(bx + ux * ex * 0.5, by + uy * ex * 0.5);
        c.lineTo(bx - ux * hd - uy * (hd * 0.55 + ex / 2), by - uy * hd + ux * (hd * 0.55 + ex / 2));
        c.lineTo(bx - ux * hd + uy * (hd * 0.55 + ex / 2), by - uy * hd - ux * (hd * 0.55 + ex / 2));
        c.fill();
      }
      if (s >= 34 && !adj && e.q >= 0.001) {
        const mx = (ax + bx) / 2,
          my = (ay + by) / 2,
          t = e.g ? `${mshort(e.m)} 仮定` : elab(e);
        c.font = `700 11px ${T.sans}`;
        const tw = c.measureText(t).width + 8;
        if (tags.some(([a, b, k]) => Math.abs(a - mx) < (tw + k) / 2 && Math.abs(b - my) < 17)) continue;
        tags.push([mx, my, tw]);
        c.fillStyle = T.surface;
        c.strokeStyle = col;
        c.lineWidth = 1;
        c.beginPath();
        c.roundRect(mx - tw / 2, my - 8, tw, 16, 8);
        c.fill();
        c.stroke();
        c.fillStyle = col;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(t, mx, my + 0.5);
      }
    }
    c.restore();
  }
}
