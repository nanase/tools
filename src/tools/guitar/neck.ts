/**
 * 指板と弦の図（ギターを横に倒した向き。左がヘッド、右が駒、1 弦が上）。弦を押さえる指と、弦の振動を描き、
 * 押して弾く・キーボードで弾く操作と、押したまま動かす操作（胴の上で弦をなでて弾く・押さえた弦を動かすビブラート・
 * 弾く位置のマークをつかんで動かす）を受ける。振動は弦のモードの和で描き、振幅は強調できる。
 * 弦の間隔は見やすいように実際より広げて描く（横は弦長に比例）。動かない部分の絵は neck-art.ts
 */

import { coefAt, type Pluck, shapeOf } from '@lib/acoustics/guitar/model';
import { fretX } from '@lib/acoustics/guitar/strings';
import { svgEl } from '@lib/ui/dom';
import { svgPt } from '@lib/ui/svg-point';
import { type ArtGeo, boardEnd, H, LED_R, LED_X, neckArt, SB, SN, strY, W, X0, XB, xOf, YC } from './neck-art';

/** 弦の間隔の 1 mm を何単位で描くか（ナットの弦の間隔 8.6 mm が SN） */
const PX_MM = SN / 8.6;
/** 振動を描く点の数・残像を作る位相の数・足すモードの数 */
const PTS = 72,
  PHASES = 10,
  MODES = 48;

export type NeckGeo = ArtGeo;

/** 鳴っている弦 */
export interface Sounding {
  pl: Pluck;
  /** 弾いた時刻・指を離した時刻 [s]（離していなければ Infinity） */
  t0: number;
  damp: number;
  /** 押さえているフレット（0 は開放） */
  fret: number;
  /** 弾く向き [rad] */
  dir: number;
  /** 弾いた位置（駒からの距離） [m] */
  xb: number;
}

/** 弾いた点に出して消す丸の時間 [s] と、最大の半径（図の単位） */
const RIP_S = 0.35,
  RIP_R = 9;
/** 弾く位置のマーク: 端の弦から延ばす長さと、三角の幅の半分・高さ */
const POS_EXT = 16,
  TRI_W = 8,
  TRI_H = 13;
/** ナットの左の、開放（○）と鳴らさない弦（×）の記号の x */
const MARK_X = X0 - 13;

export interface NeckOpt {
  /**
   * 弦 si をフレット fret で弾く（null は今押さえているフレットのまま、右手で弾く）。
   * gain は弾く強さの倍率（弦をなでた速さから。押しただけなら 1）
   */
  onPluck(si: number, fret: number | null, gain: number): void;
  /**
   * 押さえた弦 si（フレット fret）を左手で動かす: 横へ押し上げる量 delta と、弦の向きにナット側へ引く量 u [m]。
   * 音の高さの変化 [セント] を返す（どちらも 0 で元に戻す）
   */
  onBend(si: number, fret: number, delta: number, u: number): number;
  /** 弾く位置（3 弦と 4 弦の間、駒から） [mm] を変える */
  onPos(mm: number): void;
  /** 今の時刻 [s]（Sounding.t0 と同じ時計） */
  now(): number;
}

/** なでた速さの基準 [m/s]（この速さで強さの倍率 1）と、倍率の範囲 */
const V_REF = 0.3,
  GAIN_MIN = 0.4,
  GAIN_MAX = 2.5;
/** 押し上げる量と、弦の向きに引く量の上限 [m] */
const BEND_MAX = 0.02,
  LONG_MAX = 1.5e-3;
/** 弦の向きの動き: 指先が転がるぶん、弦は手の動き（図の横の縮尺）のこの割合だけ動くとする */
const LONG_K = 0.1;

/** 押したまま動かす操作: 弾く位置を動かす・弦をなでて弾く・押さえた弦を動かす */
type Drag =
  | { k: 'pos'; x0: number; ref: number }
  | { k: 'strum'; x: number; y: number; armed: boolean[]; hist: { t: number; y: number }[] }
  | { k: 'bend'; si: number; fret: number; x0: number; y0: number };

const el = <K extends keyof SVGElementTagNameMap>(tag: K, cls: string, parent: Element): SVGElementTagNameMap[K] => {
  return svgEl(tag, { class: cls }, parent);
};

export class Neck {
  private geo: NeckGeo | null = null;
  private exag = 3;
  private mode: 'blur' | 'slow' = 'blur';
  private slow = 200;
  /** 弦ごとの弾く位置（駒から） [m] */
  private pos = [0.13, 0.13, 0.13, 0.13, 0.13, 0.13];
  /** 弾いた点に出す丸 */
  private rips: { x: number; y: number; t0: number }[] = [];
  /** 丸を出し終えた撥弦（同じ撥弦で 2 度出さない） */
  private readonly ripped: (Pluck | null)[] = [null, null, null, null, null, null];
  private readonly gRip: SVGGElement;
  private readonly snd: (Sounding | null)[] = [null, null, null, null, null, null];
  /** これから鳴らす弦（演奏の予定。時刻の順） */
  private readonly pend: Sounding[][] = [[], [], [], [], [], []];
  private readonly gStatic: SVGGElement;
  /** 弦: 影・巻弦の芯・本体・つや（どれも同じ形） */
  private readonly shade: SVGPathElement[] = [];
  private readonly core: SVGPathElement[] = [];
  private readonly lines: SVGPathElement[] = [];
  private readonly gloss: SVGPathElement[] = [];
  /** 振動と、木の上でも見えるように下に敷く濃い縁 */
  private readonly edge: SVGPathElement[] = [];
  private readonly vib: SVGPathElement[] = [];
  private readonly dots: SVGCircleElement[] = [];
  /** 弦の番号のランプ（鳴っている間だけ点く） */
  private readonly leds: SVGCircleElement[] = [];
  private readonly hover: SVGRectElement;
  private readonly cursor: SVGRectElement;
  private readonly posMk: SVGGElement;
  private raf = 0;
  /** キーボードの位置（弦・フレット） */
  private cur = { si: 0, fret: 0 };
  /** 弾く位置のマークのつかめる部分: 1 弦の上と 6 弦の下へ延ばした線（端と弦の上の点）と、下の三角の中心 */
  private hnd: { top: number[]; p0: number[]; p5: number[]; bot: number[]; tri: number[] } | null = null;
  /** 押したまま動かしている操作（ポインタごと） */
  private readonly drag = new Map<number, Drag>();
  /** 左手で動かしている弦の、図の上の指のずれと音の高さの変化 [セント] */
  private readonly bendV: ({ dx: number; dy: number; c: number } | null)[] = [null, null, null, null, null, null];
  private readonly bendLb: SVGTextElement[] = [];
  /** 押さえているコードの形（弦ごとのフレット。0 は開放、−1 は鳴らさない）と、セーハするか */
  private hold: { f: readonly number[]; barre: boolean } | null = null;
  private readonly gHold: SVGGElement;

  constructor(
    readonly svg: SVGSVGElement,
    private readonly opt: NeckOpt,
  ) {
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.gStatic = el('g', 'nk-st', svg);
    this.posMk = el('g', 'nk-pos', svg);
    this.gRip = el('g', 'nk-rips', svg);
    const gs = el('g', 'nk-strs', svg);
    for (let i = 0; i < 6; i++) this.shade.push(el('path', 'nk-ssh', gs));
    for (let i = 0; i < 6; i++) {
      this.core.push(el('path', 'nk-sco', gs));
      this.lines.push(el('path', 'nk-s', gs));
      this.gloss.push(el('path', 'nk-shi', gs));
      this.edge.push(el('path', 'nk-ve', gs));
      this.vib.push(el('path', 'nk-v', gs));
    }
    const gl = el('g', 'nk-leds', svg);
    for (let i = 0; i < 6; i++) {
      const c = el('circle', 'nk-led', gl);
      const y = strY(i, X0);
      c.setAttribute('cx', String(LED_X));
      c.setAttribute('cy', y.toFixed(1));
      c.setAttribute('r', String(LED_R));
      this.leds.push(c);
      const t = el('text', 'nk-sn', gl);
      t.setAttribute('x', String(LED_X));
      t.setAttribute('y', (y + 4.2).toFixed(1));
      t.setAttribute('text-anchor', 'middle');
      t.textContent = String(i + 1);
    }
    this.gHold = el('g', 'nk-hold', svg);
    const gd = el('g', 'nk-dots', svg);
    for (let i = 0; i < 6; i++) {
      const c = el('circle', 'nk-f', gd);
      c.setAttribute('r', '8');
      c.style.display = 'none';
      this.dots.push(c);
      const t = el('text', 'nk-bd', gd);
      t.setAttribute('text-anchor', 'middle');
      t.style.display = 'none';
      this.bendLb.push(t);
    }
    this.hover = el('rect', 'nk-hv', svg);
    this.cursor = el('rect', 'nk-cur', svg);
    this.hover.style.display = this.cursor.style.display = 'none';
    this.bind();
  }

  /* ---------- 座標 ---------- */
  /** ナットからの距離 [m] → x */
  private X(xm: number): number {
    return xOf(this.geo?.L ?? 0.65, xm);
  }
  /** 弦の行（0 が上）の、x での y */
  private rowY(r: number, x: number): number {
    return strY(r, x);
  }
  /** 弦の行（ヘッドを左にして、1 弦が上） */
  private row(si: number): number {
    return si;
  }
  /** 指板の終わり（最後のフレットの少し先） [m] */
  private boardEnd(): number {
    return this.geo ? boardEnd(this.geo) : 0.45;
  }

  /* ---------- 設定 ---------- */
  setGeo(g: NeckGeo): void {
    this.geo = g;
    this.drawStatic();
    this.drawIdle();
  }
  /** 弦ごとの弾く位置（駒からの距離 [m]、1 弦から） */
  setPos(m: readonly number[]): void {
    this.pos = m.slice();
    this.drawPos();
  }
  setExag(k: number): void {
    this.exag = k;
    this.kick();
  }
  setMode(m: 'blur' | 'slow'): void {
    this.mode = m;
    this.kick();
  }
  /** 押さえているコードの形を描く（null で消す） */
  setHold(h: { f: readonly number[]; barre: boolean } | null): void {
    this.hold = h ? { f: h.f.slice(), barre: h.barre } : null;
    this.drawHold();
  }
  setSlow(n: number): void {
    this.slow = n;
    this.kick();
  }
  /** 弦の振動を始める・止める（null で消す）。t0 が先なら、その時刻に始める */
  set(si: number, s: Sounding | null): void {
    if (s && s.t0 > this.opt.now() + 0.005) {
      this.pend[si].push(s);
      this.pend[si].sort((a, b) => a.t0 - b.t0);
    } else this.snd[si] = s;
    this.kick();
  }
  /** 予定をすべて消す */
  clearPending(): void {
    for (const p of this.pend) p.length = 0;
  }
  get(si: number): Sounding | null {
    return this.snd[si];
  }

  /* ---------- 描画 ---------- */
  private drawStatic(): void {
    const g = this.geo;
    if (!g) return;
    this.gStatic.innerHTML = neckArt(g);
    for (let si = 0; si < 6; si++) {
      /* 線の太さ: 細い弦はおよそ外径に比例、太い弦はさらに太く（0.5 mm を超えた分を強める） */
      const dm = g.d[si] * 1000,
        w = 1.1 * Math.max(1, 2.2 * dm * (1 + 0.7 * Math.max(0, dm - 0.5))),
        wv = Math.max(1.2, 0.9 * w),
        width = (e: SVGElement, v: number) => {
          e.style.strokeWidth = v.toFixed(2);
        };
      for (const e of [this.shade[si], this.core[si], this.lines[si]]) width(e, w);
      width(this.gloss[si], 0.28 * w);
      /* 振動している弦も同じくらいの太さで描く */
      width(this.vib[si], wv);
      width(this.edge[si], wv + 2.2);
      this.core[si].style.display = g.wound[si] ? '' : 'none';
      this.lines[si].classList.toggle('wd', g.wound[si]);
      this.lines[si].classList.toggle('ny', g.nylon);
    }
    this.drawPos();
    this.drawHold();
  }

  /** 弾く位置のマーク: 各弦の弾く点を結ぶ線（両端は少し延ばす）と、下の三角。延ばした線と三角をつかんで動かす */
  private drawPos(): void {
    const g = this.geo;
    if (!g) return;
    const pt = this.pos.map((p, si) => {
        const x = this.X(g.L - p);
        return [x, this.rowY(this.row(si), x)];
      }),
      ext = (a: number[], b: number[], k: number) => [a[0] + (a[0] - b[0]) * k, a[1] + (a[1] - b[1]) * k],
      top = ext(pt[0], pt[1], POS_EXT / Math.max(1, pt[1][1] - pt[0][1])),
      bot = ext(pt[5], pt[4], POS_EXT / Math.max(1, pt[5][1] - pt[4][1])),
      [bx, by] = bot;
    this.hnd = { top, p0: pt[0], p5: pt[5], bot, tri: [bx, by + 1 + TRI_H / 2] };
    this.posMk.innerHTML = `<path class="nk-pl" d="M${[top, ...pt, bot].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}"/><path class="nk-pm" d="M${(bx - TRI_W).toFixed(1)} ${(by + 1 + TRI_H).toFixed(1)}L${bx.toFixed(1)} ${(by + 1).toFixed(1)}L${(bx + TRI_W).toFixed(1)} ${(by + 1 + TRI_H).toFixed(1)}Z"/>`;
  }
  /** 図の座標 (x, y) が弾く位置のマークのつかめる部分か（弦の上は弾くので除く） */
  private onHandle(x: number, y: number): boolean {
    const h = this.hnd;
    if (!h) return false;
    const seg = (a: number[], b: number[]) => {
      const vx = b[0] - a[0],
        vy = b[1] - a[1],
        u = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)));
      return Math.hypot(x - a[0] - u * vx, y - a[1] - u * vy);
    };
    if (Math.hypot(x - h.tri[0], y - h.tri[1]) < 11) return true;
    return (seg(h.top, h.p0) < 7 && y < h.p0[1] - 6) || (seg(h.p5, h.bot) < 7 && y > h.p5[1] + 6);
  }
  /** 弦をなでて弾く範囲（指板の終わりより駒の側） */
  private inStrum(x: number): boolean {
    return x >= this.X(this.boardEnd()) && x <= XB;
  }

  /** 弾いた点の丸を描く。描くものが残っていれば true */
  private drawRips(now: number): boolean {
    this.rips = this.rips.filter((r) => now - r.t0 < RIP_S);
    let h = '';
    for (const r of this.rips) {
      const u = Math.max(0, now - r.t0) / RIP_S;
      h += `<circle class="nk-rip" cx="${r.x.toFixed(1)}" cy="${r.y.toFixed(1)}" r="${(3 + (RIP_R - 3) * u ** 0.5).toFixed(1)}" opacity="${(1 - u).toFixed(3)}"/>`;
    }
    if (this.gRip.innerHTML !== h) this.gRip.innerHTML = h;
    return this.rips.length > 0;
  }

  /**
   * コードの形: 押さえる点（輪）、セーハ（最も低いフレットを細い弦から太い側へ渡すバー）、
   * ナットの左に開放（○）と鳴らさない弦（×）。鳴らさない弦は薄くする
   */
  private drawHold(): void {
    const g = this.geo,
      h = this.hold;
    for (let si = 0; si < 6; si++)
      for (const e of [this.shade[si], this.core[si], this.lines[si], this.gloss[si]])
        e.classList.toggle('nk-mute', !!h && h.f[si] < 0);
    if (!g || !h) {
      this.gHold.innerHTML = '';
      return;
    }
    const fx = (f: number) => this.X(fretX(g.L, f - 1) + 0.68 * (fretX(g.L, f) - fretX(g.L, f - 1)));
    let s = '';
    const fs = h.f.filter((x) => x > 0),
      lo = fs.length ? Math.min(...fs) : 0;
    if (h.barre && lo > 0) {
      const reach = Math.max(...h.f.flatMap((x, si) => (x === lo ? [si] : []))),
        x = fx(lo);
      s += `<path class="nk-hb" d="M${x.toFixed(1)} ${this.rowY(this.row(0), x).toFixed(1)}V${this.rowY(this.row(reach), x).toFixed(1)}"/>`;
    }
    h.f.forEach((f, si) => {
      const r = this.row(si);
      if (f > 0) {
        const x = fx(f);
        s += `<circle class="nk-h" cx="${x.toFixed(1)}" cy="${this.rowY(r, x).toFixed(1)}" r="8"/>`;
      } else {
        const x = MARK_X,
          y = this.rowY(r, X0);
        s +=
          f < 0
            ? `<path class="nk-hx" d="M${x - 3.5} ${(y - 3.5).toFixed(1)}l7 7m0 -7l-7 7"/>`
            : `<circle class="nk-ho" cx="${x}" cy="${y.toFixed(1)}" r="3.6"/>`;
      }
    });
    this.gHold.innerHTML = s;
  }

  /** 弦の振動していない部分を描く（空なら消す） */
  private still(si: number, d: string): void {
    for (const e of [this.shade[si], this.core[si], this.lines[si], this.gloss[si]]) e.setAttribute('d', d);
  }
  private wave(si: number, d: string): void {
    this.edge[si].setAttribute('d', d);
    this.vib[si].setAttribute('d', d);
  }
  /** 弦をまっすぐに描く（鳴っていない弦） */
  private straight(si: number): void {
    const r = this.row(si);
    this.still(si, `M${X0} ${this.rowY(r, X0).toFixed(2)}L${XB} ${this.rowY(r, XB).toFixed(2)}`);
    this.wave(si, '');
    this.dots[si].style.display = this.bendLb[si].style.display = 'none';
  }
  private drawIdle(): void {
    for (let si = 0; si < 6; si++) if (!this.snd[si]) this.straight(si);
    this.kick();
  }

  private kick(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  /** 1 コマ描く。鳴っている弦がなくなったら止める */
  private frame(): void {
    this.raf = 0;
    const g = this.geo;
    if (!g) return;
    const now = this.opt.now();
    let any = false;
    for (let si = 0; si < 6; si++) {
      const p = this.pend[si];
      while (p.length && p[0].t0 <= now) this.snd[si] = p.shift() as Sounding;
      if (p.length) any = true;
      const s = this.snd[si];
      this.leds[si].classList.toggle('on', !!s);
      if (!s) continue;
      const t = now - s.t0;
      if (t >= 0 && this.ripped[si] !== s.pl) {
        this.ripped[si] = s.pl;
        const x = this.X(g.L - s.xb);
        this.rips.push({ x, y: this.rowY(this.row(si), x), t0: s.t0 });
      }
      if (this.drawString(si, s, t, now)) any = true;
      else {
        this.snd[si] = null;
        this.straight(si);
        this.leds[si].classList.remove('on');
      }
    }
    if (this.drawRips(now)) any = true;
    if (any) this.raf = requestAnimationFrame(() => this.frame());
  }

  /** 鳴っている弦を描く。消えたら false */
  private drawString(si: number, s: Sounding, t: number, now: number): boolean {
    const g = this.geo as NeckGeo,
      r = this.row(si),
      Lv = s.pl.modes.L,
      xf = this.X(g.L - Lv),
      k = this.exag * PX_MM * 1000,
      fade = now > s.damp ? Math.exp(-(now - s.damp) / 0.06) : 1,
      /* 左手で押し上げていれば、押さえた点で弦を横へずらす（駒で 0） */
      bv = s.fret > 0 && now < s.damp ? this.bendV[si] : null,
      dy = bv?.dy ?? 0;
    /* ナット側（押さえた点まで）はまっすぐ */
    this.still(
      si,
      s.fret > 0 ? `M${X0} ${this.rowY(r, X0).toFixed(2)}L${xf.toFixed(2)} ${(this.rowY(r, xf) + dy).toFixed(2)}` : '',
    );
    const xs: number[] = [],
      base: number[] = [];
    for (let j = 0; j <= PTS; j++) {
      const xb = Lv * (1 - j / PTS);
      xs.push(xb);
      base.push(this.rowY(r, this.X(g.L - xb)) + (dy * xb) / Lv);
    }
    const sx = (j: number) => this.X(g.L - xs[j]).toFixed(1);
    let d = '',
      peak = 0;
    if (this.mode === 'slow') {
      const c = coefAt(s.pl, t / this.slow, t, s.dir, MODES);
      for (let j = 0; j <= PTS; j++) {
        const y = shapeOf(c, Lv, xs[j]) * fade;
        peak = Math.max(peak, Math.abs(y));
        d += `${j ? 'L' : 'M'}${sx(j)} ${(base[j] - y * k).toFixed(2)}`;
      }
    } else {
      /* 残像: 1 周期の中のいくつかの瞬間の形の最大と最小 */
      const T1 = (2 * Math.PI) / s.pl.modes.w[0],
        hi = new Float64Array(PTS + 1).fill(-Infinity),
        lo = new Float64Array(PTS + 1).fill(Infinity);
      for (let p = 0; p < PHASES; p++) {
        const tt = t + (p / PHASES) * T1,
          c = coefAt(s.pl, tt, t, s.dir, MODES);
        for (let j = 0; j <= PTS; j++) {
          const y = shapeOf(c, Lv, xs[j]) * fade;
          if (y > hi[j]) hi[j] = y;
          if (y < lo[j]) lo[j] = y;
        }
      }
      for (let j = 0; j <= PTS; j++) {
        peak = Math.max(peak, hi[j], -lo[j]);
        d += `${j ? 'L' : 'M'}${sx(j)} ${(base[j] - hi[j] * k).toFixed(2)}`;
      }
      for (let j = PTS; j >= 0; j--) d += `L${sx(j)} ${(base[j] - lo[j] * k).toFixed(2)}`;
      d += 'Z';
    }
    this.wave(si, d);
    this.vib[si].classList.toggle('band', this.mode !== 'slow');
    /* 押さえている指 */
    const dot = this.dots[si],
      lb = this.bendLb[si];
    if (s.fret > 0 && now < s.damp) {
      const x = this.X(fretX(g.L, s.fret - 1) + 0.68 * (fretX(g.L, s.fret) - fretX(g.L, s.fret - 1))) + (bv?.dx ?? 0),
        y = this.rowY(r, x) + dy;
      dot.setAttribute('cx', x.toFixed(1));
      dot.setAttribute('cy', y.toFixed(1));
      dot.style.display = '';
      /* 音の高さの変化（左手で動かしている間） */
      if (bv && Math.abs(bv.c) >= 0.05) {
        const t = `${bv.c > 0 ? '+' : '−'}${Math.abs(bv.c).toFixed(1)} セント`;
        if (lb.textContent !== t) lb.textContent = t;
        lb.setAttribute('x', x.toFixed(1));
        lb.setAttribute('y', (dy > 0 ? y - 13 : y + 20).toFixed(1));
        lb.style.display = '';
      } else lb.style.display = 'none';
    } else dot.style.display = lb.style.display = 'none';
    /* 1 µm を下回ったら消す */
    return peak > 1e-6 || now < s.damp;
  }

  /* ---------- 操作 ---------- */
  /** 図の座標 → 弦とフレット（右の胴の上なら null：押さえているフレットのまま） */
  private hit(x: number, y: number): { si: number; fret: number | null } | null {
    const g = this.geo;
    if (!g || x < 0 || x > W) return null;
    const sp = SN + ((SB - SN) * (x - X0)) / (XB - X0),
      r = Math.round((y - YC) / sp + 2.5);
    if (r < 0 || r > 5 || Math.abs(y - this.rowY(r, x)) > sp * 0.75) return null;
    const si = r;
    if (x < X0) return { si, fret: 0 };
    const xm = ((x - X0) / (XB - X0)) * g.L;
    if (xm > fretX(g.L, g.frets)) return { si, fret: null };
    for (let n = 1; n <= g.frets; n++) if (xm <= fretX(g.L, n)) return { si, fret: n };
    return { si, fret: null };
  }

  /** 弦 si・フレット fret のます目 */
  private cell(si: number, fret: number): [number, number, number, number] {
    const g = this.geo as NeckGeo,
      x0 = fret ? this.X(fretX(g.L, fret - 1)) : 2,
      x1 = fret ? this.X(fretX(g.L, fret)) : X0 - 2,
      xm = (x0 + x1) / 2,
      sp = SN + ((SB - SN) * (xm - X0)) / (XB - X0),
      y = this.rowY(this.row(si), xm);
    return [x0 + 1, y - sp / 2, x1 - x0 - 2, sp];
  }
  private showRect(rc: SVGRectElement, c: [number, number, number, number] | null): void {
    if (!c) {
      rc.style.display = 'none';
      return;
    }
    rc.setAttribute('x', c[0].toFixed(1));
    rc.setAttribute('y', c[1].toFixed(1));
    rc.setAttribute('width', c[2].toFixed(1));
    rc.setAttribute('height', c[3].toFixed(1));
    rc.setAttribute('rx', '3');
    rc.style.display = '';
  }

  /** 押したまま (x, y) へ動いた（t は時刻 [ms]） */
  private move(d: Drag, x: number, y: number, t: number): void {
    const g = this.geo;
    if (!g) return;
    if (d.k === 'pos') {
      this.opt.onPos((d.ref + ((d.x0 - x) / (XB - X0)) * g.L) * 1000);
      return;
    }
    if (d.k === 'bend') {
      /* 縦の動きは押し上げ（図の弦の間隔と同じ縮尺）、横の動きは弦の向き（左がナット側） */
      const dy = Math.max(-BEND_MAX, Math.min(BEND_MAX, (y - d.y0) / PX_MM / 1000)) * PX_MM * 1000,
        uMax = (LONG_MAX / LONG_K / g.L) * (XB - X0),
        dx = Math.max(-uMax, Math.min(uMax, x - d.x0));
      this.bendTo(d.si, d.fret, dx, dy);
      return;
    }
    /* 弦をなでる: 前の点から今の点までに横切った弦を、横切った順に弾く */
    d.hist.push({ t, y });
    while (d.hist.length > 2 && t - d.hist[0].t > 40) d.hist.shift();
    const h0 = d.hist[0],
      dt = t - h0.t,
      /* 縦の速さ [m/s]（図の弦の間隔と同じ縮尺。図の単位 / ms → mm / ms） */
      v = dt > 0 ? Math.abs(y - h0.y) / PX_MM / dt : 0,
      gain = Math.max(GAIN_MIN, Math.min(GAIN_MAX, Math.sqrt(v / V_REF))),
      order = y >= d.y ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0];
    if (x >= X0 && x <= XB && d.x >= X0 && d.x <= XB)
      for (const si of order) {
        const r = this.row(si),
          a = d.y - this.rowY(r, d.x),
          b = y - this.rowY(r, x),
          sp = SN + ((SB - SN) * (x - X0)) / (XB - X0);
        if (d.armed[si] && ((a < 0 && b >= 0) || (a > 0 && b <= 0))) {
          d.armed[si] = false;
          this.opt.onPluck(si, null, gain);
        } else if (Math.abs(b) > 0.3 * sp) d.armed[si] = true;
      }
    d.x = x;
    d.y = y;
  }

  /** 押さえた弦 si を、図の上で指を (dx, dy) だけずらした形にして、音の高さを変える */
  private bendTo(si: number, fret: number, dx: number, dy: number): void {
    const g = this.geo;
    if (!g) return;
    const delta = Math.abs(dy) / PX_MM / 1000,
      u = (-dx / (XB - X0)) * g.L * LONG_K,
      c = this.opt.onBend(si, fret, delta, u);
    this.bendV[si] = dx || dy ? { dx, dy, c } : null;
    this.kick();
  }

  private bind(): void {
    const { svg } = this;
    const pt = (clientX: number, clientY: number) => svgPt(svg, { clientX, clientY });
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const p = pt(e.clientX, e.clientY);
      if (!p) return;
      const h = this.hit(p.x, p.y);
      let d: Drag | null = null;
      if (this.onHandle(p.x, p.y)) {
        const pos = this.pos;
        d = { k: 'pos', x0: p.x, ref: (pos[2] + pos[3]) / 2 };
        this.posMk.classList.add('hot');
      } else if (this.inStrum(p.x)) {
        /* 弦の上なら弾く。弦の外から始めてもよい */
        const armed = [true, true, true, true, true, true];
        if (h) {
          armed[h.si] = false;
          this.opt.onPluck(h.si, null, 1);
        }
        d = { k: 'strum', x: p.x, y: p.y, armed, hist: [{ t: e.timeStamp, y: p.y }] };
      } else if (h) {
        this.opt.onPluck(h.si, h.fret, 1);
        if (h.fret) d = { k: 'bend', si: h.si, fret: h.fret, x0: p.x, y0: p.y };
      }
      if (!d && !h) return;
      e.preventDefault();
      if (!d) return;
      this.drag.set(e.pointerId, d);
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        /* 合成したイベントなど、捕まえられないポインタ */
      }
    });
    /*
     * 弦をなでる範囲と弾く位置のマークで始めたタッチは、スクロールさせない。SVG の中の要素の touch-action は効かないブラウザが
     * あるので、touchstart を止める（指板の上で始めたタッチは、図を横にスクロールする）
     */
    svg.addEventListener(
      'touchstart',
      (e) => {
        const t = e.changedTouches[0],
          p = t ? pt(t.clientX, t.clientY) : null;
        if (p && (this.onHandle(p.x, p.y) || this.inStrum(p.x))) e.preventDefault();
      },
      { passive: false },
    );
    const end = (e: PointerEvent) => {
      const d = this.drag.get(e.pointerId);
      if (!d) return;
      this.drag.delete(e.pointerId);
      if (d.k === 'bend') this.bendTo(d.si, d.fret, 0, 0);
      else if (d.k === 'pos') this.posMk.classList.remove('hot');
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('pointermove', (e) => {
      const d = this.drag.get(e.pointerId);
      if (d) {
        const evs = e.getCoalescedEvents?.() ?? [];
        for (const c of evs.length ? evs : [e]) {
          const p = pt(c.clientX, c.clientY);
          if (p) this.move(d, p.x, p.y, c.timeStamp);
        }
        return;
      }
      if (e.pointerType !== 'mouse' || this.drag.size) return;
      const p = pt(e.clientX, e.clientY);
      if (!p) return;
      const h = this.hit(p.x, p.y),
        hd = this.onHandle(p.x, p.y);
      this.showRect(this.hover, !hd && h && h.fret !== null ? this.cell(h.si, h.fret) : null);
      this.posMk.classList.toggle('hot', hd);
      svg.style.cursor = hd ? 'ew-resize' : h ? 'pointer' : '';
    });
    svg.addEventListener('pointerleave', () => {
      this.showRect(this.hover, null);
      if (!this.drag.size) this.posMk.classList.remove('hot');
    });
    svg.addEventListener('focus', () => this.showRect(this.cursor, this.cell(this.cur.si, this.cur.fret)));
    svg.addEventListener('blur', () => this.showRect(this.cursor, null));
    svg.addEventListener('keydown', (e) => {
      const g = this.geo;
      if (!g) return;
      const c = this.cur,
        up = -1;
      if (e.key === 'ArrowUp') c.si = Math.max(0, Math.min(5, c.si + up));
      else if (e.key === 'ArrowDown') c.si = Math.max(0, Math.min(5, c.si - up));
      else if (e.key === 'ArrowLeft') c.fret = Math.max(0, c.fret - 1);
      else if (e.key === 'ArrowRight') c.fret = Math.min(g.frets, c.fret + 1);
      else if (e.key === 'Enter' || e.key === ' ') this.opt.onPluck(c.si, c.fret, 1);
      else return;
      e.preventDefault();
      this.showRect(this.cursor, this.cell(c.si, c.fret));
    });
  }
}
