/** 本物の音の図: 波形と、ブロックごとの 1 つの値あたりのビット数・予測と符号の選び方 */
import { COL, clearedSurface } from '@lib/gfx/wave-canvas';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Engine, type Res, residualTrack, toF } from './engine';
import { alphaOf } from './ink';
import { box, type G, halo, mono, sans, text } from './kit';
import type { Frame, Sub } from './codec';

const plain = (s: Sub) => s.kind === 'verbatim' || s.kind === 'constant';
export const how = (s: Sub): string => (plain(s) ? 'なし（そのまま書く）' : s.order === 0 ? '0 と予測' : s.kind === 'fixed' ? ['', '前の値と同じ', '前の 2 個の直線', '前の 3 個の曲線', '前の 4 個の曲線'][s.order] : `前の ${s.order} 個から`);
export const group = (s: Sub): string => {
  if (plain(s)) return '—';
  const k = s.rice.k.filter((v) => v >= 0);
  if (!k.length) return '—';
  const [a, b] = [Math.min(...k), Math.max(...k)];
  return a === b ? `${2 ** a} 個` : `${2 ** a}〜${2 ** b} 個`;
};
export type Env = { lo: Float32Array; hi: Float32Array };
export function envelope(x: ArrayLike<number>, n: number): Env {
  const lo = new Float32Array(n),
    hi = new Float32Array(n),
    st = x.length / n;
  for (let p = 0; p < n; p++)
    for (let i = Math.floor(p * st); i < (p + 1) * st && i < x.length; i++) {
      if (x[i] < lo[p]) lo[p] = x[i];
      if (x[i] > hi[p]) hi[p] = x[i];
    }
  return { lo, hi };
}
export function wave(g: G, e: Env, x: number, w: number, cy: number, half: number, peak: number, color: string, a = 0, b = 1, zoom = 1): void {
  const n = e.lo.length;
  g.fillStyle = color;
  g.beginPath();
  for (let p = Math.floor(a * w); p < b * w; p++) {
    const i = Math.min(n - 1, Math.floor((p / w) * n)),
      h = Math.max(-half, Math.min(half, (e.hi[i] / peak) * half * zoom)),
      l = Math.max(-half, Math.min(half, (e.lo[i] / peak) * half * zoom));
    g.rect(x + p, cy - h, 1, Math.max(1, h - l));
  }
  g.fill();
}
export interface View {
  g: G;
  W: number;
  H: number;
  r: Res;
  /** 再生の位置（0〜1） */
  u: number;
  sel: number;
  /** ブロックごとの 1 つの値あたりのビット数（なめらかに動かした値） */
  bits: number[];
  ex: Env;
  er: Env;
  peak: number;
  dt: number;
}
export class Real {
  readonly en: Engine;
  readonly cv = $<HTMLCanvasElement>('#fr-cv');
  res: Res | null = null;
  u = 0.1;
  dirty = true;
  private bits: number[] = [];
  private goal: number[] = [];
  private ex: Env = { lo: new Float32Array(1), hi: new Float32Array(1) };
  private er = this.ex;
  private peak = 1;
  onRes?: (r: Res) => void;
  /** @param paint 図の中身。true を返す間は描き続ける */
  constructor(private paint: (v: View) => boolean | void, private pad: { l: number; r: number }, tracks?: (r: Res) => ReturnType<typeof toF>[][]) {
    this.en = new Engine({
      root: $('#fl'),
      sel: 0,
      tracks: tracks ?? ((r) => [r.ch.map(toF), residualTrack(r), r.dec.map(toF)]),
      onRes: (r) => this.got(r),
      color: (s) => (s === 1 ? COL.ch1 : COL.ch2),
      onRate: (src, r) => {
        if (r === null) return;
        const p = `${(100 * r).toFixed(0)} %`,
          m = document.querySelector(`#fl-src [data-v="${src}"] small`),
          b = document.querySelector<HTMLElement>(`#fl-cmp [data-v="${src}"]`);
        if (m) m.textContent = `元の大きさの ${p}`;
        if (!b) return;
        (b.querySelector('b') as HTMLElement).textContent = p;
        (b.querySelector('i i') as HTMLElement).style.width = `${Math.min(100, 100 * r)}%`;
      },
    });
    const pick = (e: PointerEvent) => {
      const q = this.cv.getBoundingClientRect();
      this.seek((e.clientX - q.left - this.pad.l) / (q.width - this.pad.l - this.pad.r));
    };
    this.cv.addEventListener('pointerdown', pick);
    this.cv.addEventListener('pointermove', (e) => {
      if (e.buttons) pick(e);
    });
    new ResizeObserver(() => {
      this.dirty = true;
    }).observe(this.cv);
    frameLoop((dt) => this.tick(dt), { maxDt: 0.1 }).start();
  }
  seek(u: number): void {
    this.u = Math.max(0, Math.min(0.9999, u));
    this.en.deck.seek(this.u * this.en.deck.dur);
    this.dirty = true;
    this.onSeek?.();
  }
  onSeek?: () => void;
  get sel(): number {
    const r = this.res;
    return r ? Math.min(r.enc.frames.length - 1, Math.floor((this.u * r.ch[0].length) / r.enc.frames[0].n)) : 0;
  }
  get frame(): Frame | null {
    return this.res?.enc.frames[this.sel] ?? null;
  }
  private got(r: Res): void {
    this.res = r;
    document.querySelectorAll<HTMLElement>('#fl-cmp [data-v]').forEach((b) => b.toggleAttribute('data-on', b.dataset.v === r.src));
    this.ex = envelope(r.ch[0], 1400);
    /* 残差は、図に出す左の音（差のときは差ではないほう）から */
    const rs = residualTrack(r);
    this.er = envelope(rs[r.enc.frames[0].pairing === 'sr' ? rs.length - 1 : 0].map((v) => v * 32768), 1400);
    this.peak = r.ch[0].reduce((q, v) => Math.max(q, Math.abs(v)), 1);
    this.goal = r.enc.frames.map((f) => (8 * f.bytes) / f.n / r.ch.length);
    if (this.bits.length !== this.goal.length) this.bits = this.goal.map((_, i) => (this.bits.length ? this.bits[Math.floor((i * this.bits.length) / this.goal.length)] : 16));
    this.dirty = true;
    this.onRes?.(r);
  }
  private tick(dt: number): void {
    const { en, res: r } = this;
    if (!r) return;
    const pl = en.deck.playing;
    if (en.panel.dirty || pl) {
      en.panel.dirty = false;
      en.panel.paint();
    }
    if (pl) {
      this.u = Math.min(0.9999, en.deck.pos() / en.deck.dur);
      this.onSeek?.();
    }
    let mv = 0;
    for (let i = 0; i < this.goal.length; i++) {
      const d = this.goal[i] - this.bits[i];
      this.bits[i] = RM.matches || Math.abs(d) < 0.02 ? this.goal[i] : this.bits[i] + d * Math.min(1, dt * 5);
      mv += Math.abs(d);
    }
    if (!this.dirty && !pl && mv < 0.02) return;
    const a = clearedSurface(this.cv);
    if (!a) return;
    a.g.fillStyle = COL.screen;
    a.g.fillRect(0, 0, a.w, a.h);
    this.dirty = !!this.paint({ g: a.g, W: a.w, H: a.h, r, u: this.u, sel: this.sel, bits: this.bits, ex: this.ex, er: this.er, peak: this.peak, dt });
  }
}

/** 16 ビットの面に、ブロックごとの FLAC のビット数を重ねる */
export function blocks(v: View, x: number, w: number, y0: number, y1: number, o = 1): void {
  const { g, r, bits, sel } = v,
    n = r.ch[0].length,
    k = (y1 - y0) / 16;
  g.fillStyle = alphaOf(COL.ink3, 0.2);
  g.fillRect(x, y0, w, y1 - y0);
  const gap = w / bits.length > 6 ? 1.5 : 0;
  r.enc.frames.forEach((f, i) => {
    const a = x + (f.start / n) * w,
      b = x + ((f.start + f.n) / n) * w,
      h = Math.min(16.6, bits[i]) * k;
    g.fillStyle = alphaOf(COL.ch1, (i === sel ? 1 : 0.62) * o);
    g.fillRect(a, y1 - h, Math.max(0.8, b - a - gap), h);
  });
}
/** ブロックごとに選んだ予測と符号の段、選んだブロックの中身（書いた音の形も）を、y1 から H までに描く */
export function detail(v: View, x: number, w: number, y0: number, y1: number, H: number): void {
  const { g, r, sel } = v,
    n = r.ch[0].length,
    wide = w >= 680,
    F = r.enc.frames,
    main = (f: Frame) => (f.pairing === 'sr' ? f.subs[1] : f.subs[0]),
    f = F[sel],
    s = main(f),
    bx = (i: number): [number, number] => [x + (F[i].start / n) * w, x + ((F[i].start + F[i].n) / n) * w],
    [a, b] = bx(sel);
  /* 上の段: 予測に使った値の数。多いほど濃い。下の段: 符号の 1 組の大きさ（高さは 2 の何乗か） */
  const cell = w / F.length,
    ly = y1 + 21,
    lb = y1 + 57;
  F.forEach((q, i) => {
    const m = main(q),
      [p0, p1] = bx(i),
      c = plain(m) ? 0 : m.order;
    g.fillStyle = plain(m) ? alphaOf(COL.ink3, 0.14) : alphaOf(COL.ch2, 0.12 + 0.032 * Math.min(12, c));
    g.fillRect(p0, ly, Math.max(0.8, p1 - p0 - (cell > 6 ? 1.5 : 0)), 16);
    if (p1 - p0 > 17) text(g, plain(m) ? '−' : String(c), (p0 + p1) / 2, ly + 8.5, mono(11, i === sel ? 700 : 500), COL.ink, 'center');
    const cw2 = Math.max(0.8, p1 - p0 - (cell > 6 ? 1.5 : 0)),
      ks = plain(m) ? [] : m.rice.k.filter((z) => z >= 0),
      hk = ks.length ? 2 + (16 * Math.max(...ks)) / 14 : 0;
    g.fillStyle = alphaOf(COL.ink3, 0.14);
    g.fillRect(p0, lb, cw2, 18);
    g.fillStyle = alphaOf(COL.ch1, i === sel ? 1 : 0.62);
    g.fillRect(p0, lb + 18 - hk, cw2, hk);
  });
  g.fillStyle = alphaOf(COL.accent, 0.14);
  g.fillRect(a, y0, Math.max(2, b - a), lb + 18 - y0);
  halo(g, '予測に使う値の数', x, ly - 9, sans(12, 700), COL.ink2);
  halo(g, '符号の 1 組の大きさ', x, lb - 9, sans(12, 700), COL.ink2);
  const ty = lb + 30;
  g.fillStyle = alphaOf(COL.accent, 0.14);
  g.beginPath();
  g.moveTo(a, lb + 18);
  g.lineTo(Math.max(a + 2, b), lb + 18);
  g.lineTo(x + w, ty);
  g.lineTo(x, ty);
  g.fill();
  box(g, x, ty, w, H - ty - 3, 7, COL.screen, COL.accent, 1.5);
  const list: [string, string][] = [
      ['このブロックの予測', how(s)],
      ['符号の 1 組', group(s)],
      ['1 つの値', v.bits[sel] > 15.95 ? '16 ビット' : `16 → ${v.bits[sel].toFixed(1)} ビット`],
    ],
    /* 書いた音の形 */
    names = { mono: ['音'], lr: ['左', '右'], ls: ['左', '左 − 右'], sr: ['左 − 右', '右'], ms: ['左右の平均', '左 − 右'] }[f.pairing],
    tw = wide ? 168 : (w - 34) / 2,
    cw = wide ? (w - 2 * tw - 40) / 3 : (w - 24) / 2;
  list.forEach(([p, q], i) => {
    const xx = x + 12 + (wide ? i : i % 2) * cw,
      yy = ty + 9 + (wide ? 6 : Math.floor(i / 2) * 42);
    text(g, p, xx, yy + 8, sans(12), COL.ink2);
    text(g, q, xx, yy + 27, sans(wide ? 15 : 13, 700), COL.ink);
  });
  f.subs.forEach((q, i) => {
    const xx = wide ? x + w - (f.subs.length - i) * (tw + 8) : x + 12 + i * (tw + 10),
      yy = wide ? ty + 8 : ty + 98,
      e = envelope(q.x, Math.round(tw));
    text(g, `${f.subs.length > 1 ? '書いた' : ''}${names[i]}`, xx, yy + 8, sans(12), COL.ink2);
    box(g, xx, yy + 18, tw, 34, 4, alphaOf(COL.ink3, 0.08));
    wave(g, e, xx, tw, yy + 35, 16, v.peak, names[i] === '左 − 右' ? COL.ch1 : COL.ch2);
  });
}
