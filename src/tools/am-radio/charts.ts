/**
 * 「受信した電波と音」の 3 つの図: 電波のスペクトル・検波した音のスペクトル・受ける電波の強さ（直近 40 秒）。
 * スペクトルは表示用の断片から求め、少しずつならす。強さは再生と同じ揺らぎの式（strength.ts）で求める
 */
import { clamp } from '@lib/num/clamp';
import { type Ctx, fitCanvas } from '@lib/radio/canvas';
import { audioSpectrum, rfSpectrum } from '@lib/radio/spectrum';
import { ifMag } from './filters';
import type { Snap } from './link';
import { font, type Palette, rgba } from './palette';
import { cFreq, type Setup, type Solved } from './setup';
import { type FdRange, fdOff, fdRange, fdTicks, strengthOut } from './strength';
import { signed } from './text';
import { UP } from './tx';

/** ならしの速さ（新しい値を混ぜる割合）。電波・検波した音・送った音 */
const MIX_RF = 0.35,
  MIX_AF = 0.3,
  MIX_SRC = 0.3;
/** 電波のスペクトルの横の幅 [Hz]（同調から ±） */
const RF_SPAN = 24000;
/** 検波した音の横の上端 [Hz] */
const AF_TOP = 10000;
/** 強さの図の長さ [s] と点の数 */
const FD_SPAN = 40,
  FD_POINTS = 160;

const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-9));

interface Frame {
  q: Ctx;
  L: number;
  T: number;
  pw: number;
  ph: number;
  Y: (v: number) => number;
}

export interface ChartCanvases {
  rf: HTMLCanvasElement;
  af: HTMLCanvasElement;
  fd: HTMLCanvasElement;
}

export class Charts {
  private rfAvg: Float32Array | null = null;
  private afAvg: Float32Array | null = null;
  private srcAvg: Float32Array | null = null;
  /** 断片の音の標本化周波数 [Hz]（電波はこの UP 倍） */
  private fs = 48000;
  private range: FdRange | null = null;

  constructor(private readonly cv: ChartCanvases) {}

  /** 断片を混ぜる。reset なら、ならさずに置き換える（止めている間の断片） */
  feed(s: Snap, fs: number, reset: boolean): void {
    const mixIn = (avg: Float32Array | null, v: Float32Array, k: number) => {
      if (!avg || reset || avg.length !== v.length || fs !== this.fs) return Float32Array.from(v);
      for (let i = 0; i < v.length; i++) avg[i] += (v[i] - avg[i]) * k;
      return avg;
    };
    this.rfAvg = mixIn(this.rfAvg, rfSpectrum(s.rfI, s.rfQ), MIX_RF);
    this.afAvg = mixIn(this.afAvg, audioSpectrum(s.out), MIX_AF);
    this.srcAvg = mixIn(this.srcAvg, audioSpectrum(s.src), MIX_SRC);
    this.fs = fs;
  }

  /** 条件が変わったら、強さの図の縦の範囲を決め直す */
  dropRange(): void {
    this.range = null;
  }

  private frame(
    c: HTMLCanvasElement,
    pal: Palette,
    lo: number,
    hi: number,
    xs: (v: number) => number,
    xlab: readonly (readonly [number, string])[],
    ylab: readonly number[],
  ): Frame {
    const { q, w, h } = fitCanvas(c),
      L = 30,
      R = 6,
      T = 8,
      B = 18,
      pw = w - L - R,
      ph = h - T - B;
    q.clearRect(0, 0, w, h);
    q.strokeStyle = pal.grid;
    q.lineWidth = 1;
    q.font = font(pal.mono, 10, 500);
    q.fillStyle = pal.screenInk;
    for (const v of ylab) {
      const y = T + ph * (1 - (v - lo) / (hi - lo));
      q.beginPath();
      q.moveTo(L, Math.round(y) + 0.5);
      q.lineTo(L + pw, Math.round(y) + 0.5);
      q.stroke();
      q.textAlign = 'right';
      q.textBaseline = 'middle';
      q.fillText(signed(v), L - 4, y);
    }
    for (const [v, t] of xlab) {
      const x = L + pw * xs(v);
      q.beginPath();
      q.moveTo(Math.round(x) + 0.5, T);
      q.lineTo(Math.round(x) + 0.5, T + ph);
      q.stroke();
      q.textAlign = 'center';
      q.textBaseline = 'alphabetic';
      q.fillText(t, x, h - 4);
    }
    return { q, L, T, pw, ph, Y: (v) => T + ph * (1 - (clamp(v, lo, hi) - lo) / (hi - lo)) };
  }

  /** 電波のスペクトル。横軸は同調した周波数からの差で、電波の並び（A 局の搬送波が 0）は −tune だけずらして描く */
  drawRf(st: Setup, pal: Palette): void {
    const span = RF_SPAN,
      f = this.frame(
        this.cv.rf,
        pal,
        -100,
        10,
        (v) => (v + span) / (2 * span),
        [
          [-18000, '−18'],
          [-9000, '−9'],
          [0, '0'],
          [9000, '+9'],
          [18000, '+18'],
        ],
        [0, -40, -80],
      ),
      { q, L, T, pw, ph, Y } = f,
      tune = st.tune,
      xs = (hz: number) => L + (pw * (hz + span)) / (2 * span);
    /* 受信する帯域（IF の −6 dB の幅）と、IF の形 */
    q.fillStyle = rgba(pal.ch1, 0.1);
    q.fillRect(xs(-st.ifbw / 2), T, xs(st.ifbw / 2) - xs(-st.ifbw / 2), ph);
    q.strokeStyle = rgba(pal.ch1, 0.6);
    q.setLineDash([3, 3]);
    q.lineWidth = 1;
    q.beginPath();
    for (let i = 0; i <= 120; i++) {
      const hz = -span + (2 * span * i) / 120,
        v = db(ifMag(st.ifbw, hz));
      if (i) q.lineTo(xs(hz), Y(v));
      else q.moveTo(xs(hz), Y(v));
    }
    q.stroke();
    q.setLineDash([]);
    q.font = font(pal.sans, 10, 600);
    q.fillStyle = pal.screenInk;
    q.textAlign = 'center';
    q.textBaseline = 'top';
    q.fillText('受信する帯域', xs(0), T + 2);
    const avg = this.rfAvg;
    if (!avg) return;
    const n = avg.length,
      rate = this.fs * UP,
      bin = rate / n;
    q.beginPath();
    for (let px = 0; px <= pw; px++) {
      const hz0 = -span + (2 * span * px) / pw + tune,
        hz1 = -span + (2 * span * (px + 1)) / pw + tune;
      let m = -200;
      for (let k = Math.floor((hz0 + rate / 2) / bin); k <= Math.floor((hz1 + rate / 2) / bin); k++)
        if (k >= 0 && k < n) m = Math.max(m, avg[k]);
      if (px) q.lineTo(L + px, Y(m));
      else q.moveTo(L + px, Y(m));
    }
    q.strokeStyle = pal.ch1;
    q.lineWidth = 1.2;
    q.stroke();
    q.lineTo(L + pw, T + ph);
    q.lineTo(L, T + ph);
    q.closePath();
    q.fillStyle = rgba(pal.ch1, 0.14);
    q.fill();
    q.font = font(pal.sans, 10, 700);
    q.textBaseline = 'bottom';
    const xa = xs(-tune);
    if (st.c.on) {
      q.fillStyle = pal.accent;
      q.fillText('C 局', xs((cFreq(st) - st.f) * 1000 - tune), T + ph - 2);
    }
    if (st.b.on) {
      q.fillStyle = pal.accent;
      q.fillText('B 局', xa - 18, T + ph - 2);
    }
    q.fillStyle = pal.ch2;
    q.fillText('A 局', xa + (st.b.on ? 14 : 0), T + ph - 2);
  }

  /** 検波した音のスペクトル。細い青の線は放送局で送った音 */
  drawAf(pal: Palette): void {
    const top = AF_TOP,
      f = this.frame(
        this.cv.af,
        pal,
        -100,
        -10,
        (v) => v / top,
        [
          [0, '0'],
          [2000, '2'],
          [4000, '4'],
          [6000, '6'],
          [8000, '8'],
          [10000, '10'],
        ],
        [-20, -50, -80],
      );
    const af = this.afAvg,
      src = this.srcAvg;
    if (!af || !src) return;
    const { q, L, pw, Y } = f,
      bin = this.fs / 2 / af.length,
      line = (arr: Float32Array, col: string, lw: number) => {
        q.beginPath();
        for (let px = 0; px <= pw; px++) {
          const k0 = Math.floor(((px / pw) * top) / bin),
            k1 = Math.max(k0, Math.floor((((px + 1) / pw) * top) / bin));
          let m = -200;
          for (let k = k0; k <= k1 && k < arr.length; k++) m = Math.max(m, arr[k]);
          if (px) q.lineTo(L + px, Y(m));
          else q.moveTo(L + px, Y(m));
        }
        q.strokeStyle = col;
        q.lineWidth = lw;
        q.stroke();
      };
    line(src, rgba(pal.ch2, 0.75), 1);
    line(af, pal.ch1, 1.3);
  }

  /**
   * 受ける電波の強さの直近 40 秒。tn は今の揺らぎの時刻 [s]。dot は断片の実際の値（再生中だけ）。
   * 合わせた強さ（太い線）を先に描き、地上波の破線と空間波の細い線を上に重ねる（地上波が合わせた強さとほぼ同じでも破線が見える）
   */
  drawFd(r: Solved, tn: number, pal: Palette, dot: Snap | null): void {
    this.range ??= fdRange(r, tn);
    const rg = this.range,
      { lo, hi } = rg,
      span = FD_SPAN,
      n = FD_POINTS,
      f = this.frame(
        this.cv.fd,
        pal,
        lo,
        hi,
        (v) => (v + span) / span,
        [
          [-40, '−40'],
          [-30, '−30'],
          [-20, '−20'],
          [-10, '−10'],
          [0, '0'],
        ],
        fdTicks(rg),
      ),
      { q, L, pw, Y, T, ph } = f,
      inR = (v: number) => v > lo + 1 && v <= hi,
      pts = Array.from({ length: n + 1 }, (_, i) => strengthOut(r, tn - span + (span * i) / n)),
      /* 範囲の外の値は描かない（端に貼りつけない） */
      line = (get: (s: (typeof pts)[number]) => number | null, col: string, lw: number, dash: number[] = []) => {
        q.strokeStyle = col;
        q.lineWidth = lw;
        q.setLineDash(dash);
        q.beginPath();
        let on = false;
        pts.forEach((s, i) => {
          const v = get(s);
          if (v === null || !inR(v)) {
            on = false;
            return;
          }
          const x = L + (pw * i) / n;
          if (on) q.lineTo(x, Y(v));
          else q.moveTo(x, Y(v));
          on = true;
        });
        q.stroke();
        q.setLineDash([]);
      };
    if (inR(rg.nz)) {
      q.strokeStyle = pal.ink3;
      q.setLineDash([2, 3]);
      q.lineWidth = 1.2;
      q.beginPath();
      q.moveTo(L, Y(rg.nz));
      q.lineTo(L + pw, Y(rg.nz));
      q.stroke();
      q.setLineDash([]);
    }
    const p = r.params;
    line((s) => s.tot, pal.ch1, 1.8);
    if (p.paths.length > 1)
      p.paths.forEach((c, k) => {
        if (c.a < 1e-3) return;
        line((s) => s.each[k], rgba(pal.ch2, 0.85), k ? 1 : 1.3, k ? [] : [6, 3.5]);
      });
    p.intf.forEach((c, k) => {
      if (c.a > 0) line((s) => s.it[k], pal.accent, 1.2);
    });
    /* 「雑音」の名前は、線から離れた側（上か下）に地の色の縁を付けて置く */
    if (inR(rg.nz)) {
      const yn = Y(rg.nz),
        i0 = Math.round(n * 0.02),
        i1 = Math.round(n * 0.2);
      let above = 0,
        below = 0;
      for (let i = i0; i <= i1; i++) {
        const v = pts[i].tot;
        if (v > rg.nz && v - rg.nz < 12) above++;
        if (v <= rg.nz && rg.nz - v < 12) below++;
      }
      const up = yn - 14 > T && (above <= below || yn + 14 > T + ph);
      q.font = font(pal.mono, 9.5, 500);
      const tw = q.measureText('雑音').width,
        ty = up ? yn - 3 : yn + 12;
      q.fillStyle = rgba(pal.screen, 0.85);
      q.fillRect(L + 2, ty - 10, tw + 4, 12);
      q.fillStyle = pal.ink3;
      q.textAlign = 'left';
      q.textBaseline = 'alphabetic';
      q.fillText('雑音', L + 4, ty);
    }
    if (dot) {
      const v = p.e0 + dot.rx + fdOff(r),
        x = L + pw * clamp((dot.t - (tn - span)) / span, 0, 1);
      q.fillStyle = pal.ch1;
      q.strokeStyle = pal.screen;
      q.lineWidth = 2;
      q.beginPath();
      q.arc(x, Y(v), 3.5, 0, 6.3);
      q.fill();
      q.stroke();
    }
  }
}
