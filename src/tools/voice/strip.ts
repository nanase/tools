/** 文の時間の図: 上に拍ごとのかなと声の高さ、下に音の成分（スペクトログラム） */
import { fft, plan as fftPlan } from '@lib/dsp/fft';
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { $ } from '@lib/ui/dom';
import { cssVars } from '@lib/ui/theme';
import { isDark } from './dark';
import { ipaOf } from './ipa';
import type { Plan } from './plan';

/** かなと高さの線の高さ・すき間・スペクトログラムの高さ [px]。合計は style.css の .vo-inn の高さと同じ */
const HI = 78,
  GAP = 6,
  SP = 72,
  /** スペクトログラムの上の端 [Hz] */
  FTOP = 8000,
  /** 1 拍の幅の下限 [px]。指で押せる大きさにする */
  STEP = 44,
  /** 発音記号の行の高さ [px] */
  IPA = 22;
const css = cssVars();
/** CSS の色を、赤・緑・青の値にする */
const rgb = (s: string): number[] => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!c) return [0, 0, 0];
  c.fillStyle = s;
  c.fillRect(0, 0, 1, 1);
  return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
};

export class Strip {
  readonly box = $('#vo-strip');
  private readonly inn = $('#vo-inn');
  private readonly cv = $<HTMLCanvasElement>('#vo-sp');
  private readonly head = $('#vo-ph');
  private readonly keys = $('#vo-kana');
  private readonly off = document.createElement('canvas');
  private readonly p = fftPlan(1024);
  private p0: Plan | null = null;
  private y: Float32Array | null = null;
  private have = 0;
  private fs = 48000;
  private w = 0;
  private col = 0;
  private lut = new Uint8ClampedArray(0);
  /** 位置の線がある拍と時刻 [秒] */
  private on = -1;
  private t = 0;
  /** 高低を切り替えたとき（拍の番号） */
  onFlip: ((i: number) => void) | null = null;
  /** 時間の図を押したとき [秒] */
  onSeek: ((t: number) => void) | null = null;
  /** 発音記号の行を出すか */
  ipa = true;
  private get top(): number {
    return HI + (this.ipa ? IPA : 0) + GAP;
  }
  constructor() {
    const go = (e: PointerEvent): void =>
      this.onSeek?.(
        Math.min(this.end, Math.max(0, ((e.clientX - this.cv.getBoundingClientRect().left) / this.w) * this.end)),
      );
    let down = false;
    this.cv.addEventListener('pointerdown', (e) => {
      down = true;
      if (e.pointerType === 'mouse') this.cv.setPointerCapture(e.pointerId);
      go(e);
    });
    this.cv.addEventListener('pointermove', (e) => down && go(e));
    for (const n of ['pointerup', 'pointercancel'] as const) this.cv.addEventListener(n, () => (down = false));
    this.box.addEventListener('keydown', (e) => {
      if (e.target !== this.box || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      this.onSeek?.(Math.min(this.end, Math.max(0, this.t + (e.key === 'ArrowLeft' ? -0.03 : 0.03))));
    });
    /* 横に送ったら、左端の目盛りの名前を消す */
    this.box.addEventListener(
      'scroll',
      () => this.box.parentElement?.classList.toggle('vo-slid', this.box.scrollLeft > 24),
      { passive: true },
    );
    this.keys.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-i]');
      if (b) this.onFlip?.(Number(b.dataset.i));
    });
  }
  /** 音を終わりまで描いたか */
  get full(): boolean {
    return !!this.y && this.have === this.y.length;
  }
  private get end(): number {
    return this.p0?.end ?? 1;
  }
  /** 新しい文 */
  set(p: Plan): void {
    this.p0 = p;
    this.y = null;
    this.have = 0;
    this.lay();
  }
  /** 並べ直して、できている音まで描く（文・幅・配色が変わったとき） */
  lay(): void {
    const { p0 } = this;
    if (!p0 || !this.box.clientWidth) return;
    const n = p0.list.length;
    this.w = Math.max(this.box.clientWidth, Math.round((n + 2) * STEP));
    this.inn.style.width = this.cv.style.width = `${this.w}px`;
    this.cv.style.height = this.inn.style.height = `${this.top + SP}px`;
    /* ボタンを作り直しても、キーボードの位置を保つ */
    const el = document.activeElement,
      focus = el instanceof HTMLElement && this.keys.contains(el) ? el.dataset.i : undefined;
    this.keys.replaceChildren(
      ...p0.list.flatMap((m, i) => {
        if (m.v === '-') return [];
        const b = document.createElement('button'),
          x0 = this.x(p0.at[i]),
          x1 = this.x(p0.at[i + 1]);
        b.type = 'button';
        b.dataset.i = String(i);
        b.textContent = m.kana;
        const s = document.createElement('span');
        s.className = 'vo-ipa';
        s.textContent = ipaOf(p0.list, i);
        b.append(s);
        b.className = m.hi ? 'vo-hi' : '';
        b.style.left = `${x0}px`;
        b.style.width = `${x1 - x0}px`;
        b.setAttribute('aria-pressed', String(m.hi));
        b.setAttribute('aria-label', `${m.kana} を高く`);
        return [b];
      }),
    );
    if (focus) this.keys.querySelector<HTMLElement>(`[data-i="${focus}"]`)?.focus({ preventScroll: true });
    this.on = -1;
    this.off.width = this.w;
    this.off.height = SP;
    this.col = 0;
    this.ramp();
    this.paint();
    this.draw();
  }
  private x(t: number): number {
    return (t / this.end) * this.w;
  }
  private ramp(): void {
    const d = isDark(),
      s = [rgb(css('--screen')), d ? [58, 116, 190] : [122, 170, 218], d ? [255, 226, 180] : [16, 40, 78]];
    this.lut = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const u = (i / 255) * 2,
        k = Math.min(1, Math.floor(u)),
        f = u - k;
      for (let c = 0; c < 3; c++) this.lut[3 * i + c] = s[k][c] + (s[k + 1][c] - s[k][c]) * f;
    }
  }
  /** 音が to 番のサンプルまでできたとき */
  data(y: Float32Array, to: number, fs: number): void {
    this.y = y;
    this.fs = fs;
    if (to < this.have) this.col = 0;
    this.have = to;
    this.paint();
    this.draw();
  }
  /** できた所まで、1 列ずつ塗る */
  private paint(): void {
    const { y, p, w, off, fs, lut } = this,
      g = off.getContext('2d') as CanvasRenderingContext2D;
    if (!this.col) {
      g.fillStyle = css('--screen');
      g.fillRect(0, 0, w, SP);
    }
    if (!y || this.have < 1024) return;
    const L = 420,
      lim = this.have === y.length ? w : Math.floor(((this.have - L) / fs / this.end) * w),
      im = g.createImageData(1, SP);
    for (; this.col < lim; this.col++) {
      const c = Math.round(((this.col + 0.5) / w) * this.end * fs) - L / 2;
      for (let i = 0; i < 1024; i++) {
        const k = c + i;
        /* 高い成分が見えるように、変化の速さを見る */
        p.re[i] =
          i < L && k > 0 && k < y.length ? (y[k] - 0.93 * y[k - 1]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / L)) : 0;
        p.im[i] = 0;
      }
      fft(p);
      for (let r = 0; r < SP; r++) {
        const f = ((SP - 0.5 - r) / SP) * FTOP,
          b = (f / fs) * 1024,
          j = Math.floor(b),
          q = b - j,
          e = (p.re[j] ** 2 + p.im[j] ** 2) * (1 - q) + (p.re[j + 1] ** 2 + p.im[j + 1] ** 2) * q,
          v = Math.round(255 * Math.min(1, Math.max(0, (10 * Math.log10(e + 1e-9) + 14) / 46)));
        im.data.set([lut[3 * v], lut[3 * v + 1], lut[3 * v + 2], 255], 4 * r);
      }
      g.putImageData(im, this.col, 0);
    }
  }
  private draw(): void {
    const { p0, w } = this,
      g = fitContext(this.cv, w, this.top + SP, pixelRatio(2));
    if (!g || !p0) return;
    const { top } = this;
    g.clearRect(0, 0, w, top + SP);
    g.drawImage(this.off, 0, top);
    g.strokeStyle = css('--grid');
    g.lineWidth = 1;
    p0.list.forEach((m, i) => {
      for (const t of m.v === '-' ? [] : [p0.at[i], p0.at[i + 1]]) {
        const x = Math.round(this.x(t)) + 0.5;
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, top + SP);
        g.stroke();
      }
    });
    /* 声の高さの線。声が出ている所だけ */
    g.beginPath();
    let up = false;
    const { f0 } = p0.o;
    for (let x = 0; x < w; x += 2) {
      const s = p0.pose((x / w) * p0.end);
      /* ささやき声では声帯が震えないので、高さの線は引かない */
      if (s.amp < 0.4 || p0.o.whisper) {
        up = false;
        continue;
      }
      const y = 40 - Math.log2(s.f0 / f0) * 38;
      if (up) g.lineTo(x, Math.min(HI - 2, Math.max(2, y)));
      else g.moveTo(x, Math.min(HI - 2, Math.max(2, y)));
      up = true;
    }
    g.strokeStyle = css('--ch2');
    g.lineWidth = 2;
    g.stroke();
  }
  /** 位置の線 */
  at(t: number, follow: boolean): void {
    this.t = t;
    const x = this.x(Math.max(0, t)),
      { p0, box } = this;
    this.head.style.transform = `translateX(${x}px)`;
    this.head.hidden = t < 0;
    if (!p0) return;
    let i = -1;
    if (t >= 0)
      for (let k = 0; k < p0.list.length; k++) if (t >= p0.at[k] && t < p0.at[k + 1] && p0.list[k].v !== '-') i = k;
    if (i !== this.on) {
      for (const b of this.keys.querySelectorAll<HTMLElement>('[data-i]'))
        b.classList.toggle('vo-cur', Number(b.dataset.i) === i);
      this.on = i;
    }
    if (follow && this.w > box.clientWidth) box.scrollLeft = x - box.clientWidth * 0.4;
  }
}
