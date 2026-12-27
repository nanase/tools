/** 円筒を開いた図でピンを打つ画面。縦が歯、横が円筒の回る向き */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { kana } from './tooth';
import { beside, COUNT, type Pin, snap, type Work } from './work';

const TAU = Math.PI * 2;
/** 左の歯の名前の幅と、上の小節の番号の高さ */
const GW = 46,
  HD = 20;
export interface RollHost {
  work: () => Work;
  dead: () => ReadonlySet<Pin>;
  /** 今の位置 [周]（0〜1）と、演奏中か */
  now: () => number;
  playing: () => boolean;
  lit: (k: number) => number;
  /** 編集。fn で曲を変える */
  edit: (fn: (w: Work) => void) => void;
  /** 歯を選んだ・鳴らす */
  touch: (k: number, sound: boolean) => void;
}
export class Roll {
  /** 見えている左端 [周] と、1 周の幅 [px] */
  x0 = 0;
  z = 0;
  div = 2;
  sel = 11;
  private w = 0;
  private h = 0;
  private hover: [k: number, u: number] | null = null;
  private drag: {
    id: number;
    x: number;
    y: number;
    x0: number;
    pin: Pin | null;
    far: boolean;
    k: number;
    to: [number, number] | null;
  } | null = null;
  private hold = 0;
  /** 演奏の位置に合わせて送るか。手で送ったらやめ、演奏の位置が見えたらまた始める */
  private follow = true;
  /** キーボードで動かすカーソル */
  private key: { k: number; u: number } | null = null;

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly o: RollHost,
  ) {
    this.bind();
  }
  private rh(): number {
    return (this.h - HD) / COUNT;
  }
  private X(u: number): number {
    return GW + (u - this.x0) * this.z;
  }
  private Y(k: number): number {
    return HD + (COUNT - 0.5 - k) * this.rh();
  }
  /** 見えている範囲の幅 [周] */
  span(): number {
    return this.z ? (this.w - GW) / this.z : 1;
  }
  private limit(): void {
    this.z = clamp(this.z, this.w - GW, (this.w - GW) * 16);
    this.x0 = clamp(this.x0, 0, Math.max(0, 1 - this.span()));
  }
  /** 曲を替えたとき: 1 拍が押しやすい幅になるように広げ、先頭を表示する */
  frame(): void {
    this.measure();
    const n = this.o.work().grid.length;
    this.z = Math.max(this.w - GW, n * this.o.work().div * (this.w < 620 ? 14 : 15));
    this.home();
    this.limit();
  }
  /** 先頭を表示し、演奏の位置に合わせてスクロールする */
  home(): void {
    this.x0 = 0;
    this.follow = true;
    this.hold = 0;
  }
  private away(): void {
    this.follow = false;
    this.hold = perfNow();
  }
  private measure(): void {
    this.w = this.cv.clientWidth;
    this.h = this.cv.clientHeight;
  }
  zoom(f: number, at = (this.w - GW) / 2): void {
    const u = this.x0 + at / this.z;
    this.z *= f;
    this.z = clamp(this.z, this.w - GW, (this.w - GW) * 16);
    this.x0 = u - at / this.z;
    this.limit();
    this.away();
  }
  /** u [周] が真ん中に来るように送る */
  center(u: number): void {
    this.x0 = u - this.span() / 2;
    this.limit();
  }
  /** u [周] が見えるように送る */
  show(u: number): void {
    if (u < this.x0 || u > this.x0 + this.span()) this.x0 = u - this.span() * 0.1;
    this.limit();
  }
  /** 図を出したとき: u [周] が見える所から始める */
  reveal(u: number): void {
    if (!this.w || !this.z) this.frame();
    this.show(u);
  }
  draw(): void {
    const { cv, o } = this;
    if (cv.clientWidth !== this.w || cv.clientHeight !== this.h) {
      const first = !this.w;
      this.measure();
      if (!this.w) return;
      if (first || !this.z) this.frame();
      this.limit();
    }
    const { w, h } = this,
      g = fitContext(cv, w, h, pixelRatio(2));
    if (!g || !w) return;
    const work = o.work(),
      bad = o.dead(),
      now = o.now(),
      rh = this.rh(),
      font = getComputedStyle(cv).fontFamily;
    const seen = now >= this.x0 && now <= this.x0 + this.span() * 0.9;
    if (seen) this.follow = true;
    if (o.playing() && this.follow && !seen && !this.drag && perfNow() - this.hold > 2500) {
      this.x0 = now - this.span() * 0.08;
      this.limit();
    }
    /* 円筒の面 */
    const b = g.createLinearGradient(0, HD, 0, h);
    b.addColorStop(0, '#d2a557');
    b.addColorStop(0.3, '#e6c37d');
    b.addColorStop(0.7, '#cfa253');
    b.addColorStop(1, '#a87a35');
    g.fillStyle = b;
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < COUNT; k++) {
      const y = this.Y(k);
      if (kana(work.teeth[k]).length > 1 && kana(work.teeth[k]).endsWith('♯')) {
        g.fillStyle = 'rgb(60 36 6/.1)';
        g.fillRect(GW, y - rh / 2, w, rh);
      }
      if (k === this.sel) {
        g.fillStyle = 'rgb(255 250 225/.3)';
        g.fillRect(GW, y - rh / 2, w, rh);
      }
      g.fillStyle = 'rgb(60 36 6/.2)';
      g.fillRect(GW, y + rh / 2 - 0.5, w, 1);
    }
    /* 拍の線と小節の番号 */
    g.font = `600 11px ${font}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = 'rgb(48 28 6/.85)';
    g.fillRect(0, 0, w, HD);
    let shown = -99;
    work.grid.forEach((l, i) => {
      const x = this.X(l.u),
        next = work.grid[i + 1];
      if (x > w) return;
      if (next && this.div > 1) {
        const step = ((next.u - l.u) * this.z) / this.div;
        if (step >= 9) {
          g.fillStyle = 'rgb(60 36 6/.13)';
          for (let j = 1; j < this.div; j++) if (x + j * step > GW) g.fillRect(x + j * step - 0.5, HD, 1, h);
        }
      }
      if (x < GW) return;
      g.fillStyle = l.bar ? 'rgb(60 36 6/.7)' : 'rgb(60 36 6/.3)';
      g.fillRect(x - 0.5, HD, l.bar ? 1.6 : 1, h);
      if (l.bar && x - shown > 26) {
        g.fillStyle = '#f6e7c4';
        g.fillText(String(l.bar), x + 3, HD / 2 + 0.5);
        shown = x;
      }
    });
    /* ピン */
    const r = Math.min(6.5, rh * 0.36),
      moving = this.drag?.far ? this.drag.pin : null,
      dot = (x: number, y: number, c: string, rr: number): void => {
        g.fillStyle = 'rgb(50 28 4/.5)';
        g.beginPath();
        g.arc(x + 1, y + 1.6, rr, 0, TAU);
        g.fill();
        g.fillStyle = c;
        g.beginPath();
        g.arc(x, y, rr, 0, TAU);
        g.fill();
      };
    g.save();
    g.beginPath();
    g.rect(GW, HD, w, h);
    g.clip();
    for (const p of work.pins) {
      if (p === moving) continue;
      const x = this.X(p.u);
      if (x < GW - 10 || x > w + 10) continue;
      const y = this.Y(p.k),
        hot = p.u <= now && now - p.u < 0.03 && o.lit(p.k) > 0.1;
      dot(x, y, bad.has(p) ? '#c22a3c' : hot ? '#fff3b8' : '#f4f6f8', hot ? r + 1.4 : r);
      if (bad.has(p)) {
        g.strokeStyle = '#fff';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x - r * 0.45, y - r * 0.45);
        g.lineTo(x + r * 0.45, y + r * 0.45);
        g.moveTo(x + r * 0.45, y - r * 0.45);
        g.lineTo(x - r * 0.45, y + r * 0.45);
        g.stroke();
      }
    }
    const ghost = this.drag?.far ? this.drag.to : this.drag ? null : this.hover;
    if (ghost) {
      g.globalAlpha = moving ? 1 : 0.55;
      dot(this.X(ghost[1]), this.Y(ghost[0]), '#fff', r);
      g.globalAlpha = 1;
    }
    if (this.key && document.activeElement === cv) {
      g.strokeStyle = '#1d4f9c';
      g.lineWidth = 2;
      g.strokeRect(this.X(this.key.u) - r - 3, this.Y(this.key.k) - r - 3, r * 2 + 6, r * 2 + 6);
    }
    g.fillStyle = '#1d1206';
    g.fillRect(this.X(now) - 1, HD, 2, h);
    g.restore();
    if (!work.pins.length) {
      const t = '図を押すとピンを打てます';
      g.font = `600 14px ${font}`;
      g.textAlign = 'center';
      const tw = g.measureText(t).width + 28,
        cx = GW + (w - GW) / 2,
        cy = HD + (h - HD) * 0.42;
      g.fillStyle = 'rgb(40 24 6/.82)';
      g.beginPath();
      g.roundRect(cx - tw / 2, cy - 18, tw, 36, 8);
      g.fill();
      g.fillStyle = '#fbeccb';
      g.fillText(t, cx, cy + 0.5);
      g.textAlign = 'left';
    }
    /* 歯の名前 */
    for (let k = 0; k < COUNT; k++) {
      const y = this.Y(k),
        on = o.lit(k) > 0.12;
      g.fillStyle = on ? '#ffd071' : k === this.sel ? '#fff' : k % 2 ? '#c3cad0' : '#cfd5da';
      g.fillRect(0, y - rh / 2, GW - 2, rh - 1);
      g.fillStyle = '#1b2025';
      g.font = `${k === this.sel ? 700 : 600} ${Math.min(12, rh * 0.74)}px ${font}`;
      g.fillText(kana(work.teeth[k]), 7, y + 0.5);
    }
    g.fillStyle = '#1b1206';
    g.fillRect(GW - 2, 0, 2, h);
  }

  /* ---------- 操作 ---------- */
  private cell(x: number, y: number): [k: number, u: number] {
    const k = clamp(COUNT - 1 - Math.floor((y - HD) / this.rh()), 0, COUNT - 1);
    return [k, snap(this.o.work().grid, this.x0 + (x - GW) / this.z, this.div)];
  }
  private pinAt(x: number, y: number, touch: boolean): Pin | null {
    if (x < GW || y < HD) return null;
    const [k] = this.cell(x, y);
    let best: Pin | null = null,
      d = touch ? 13 : 8;
    for (const p of this.o.work().pins) {
      const e = Math.abs(this.X(p.u) - x);
      if (p.k === k && e < d) {
        best = p;
        d = e;
      }
    }
    return best;
  }
  /** 空いていれば打ち、あれば抜く */
  toggle(k: number, u: number, pin: Pin | null): void {
    this.hold = perfNow();
    this.o.edit((w) => {
      const near = pin ?? w.pins.find((p) => p.k === k && Math.abs(p.u - u) < 1e-4);
      if (near) w.pins = w.pins.filter((p) => p !== near);
      else w.pins.push({ k, u });
    });
    this.sel = k;
    this.o.touch(k, !pin);
  }
  private bind(): void {
    const { cv } = this,
      at = (e: PointerEvent | Touch): [number, number] => {
        const r = cv.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
    /* 指でピンをつかんだときはスクロールしない */
    cv.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1 && this.pinAt(...at(e.touches[0]), true)) e.preventDefault();
      },
      { passive: false },
    );
    cv.addEventListener('pointerdown', (e) => {
      if (e.button || !e.isPrimary) return;
      const [x, y] = at(e);
      cv.setPointerCapture(e.pointerId);
      this.key = null;
      this.drag = {
        id: e.pointerId,
        x,
        y,
        x0: this.x0,
        pin: this.pinAt(x, y, e.pointerType === 'touch'),
        far: false,
        k: this.cell(x, y)[0],
        to: null,
      };
    });
    cv.addEventListener('pointermove', (e) => {
      const [x, y] = at(e),
        d = this.drag;
      if (d && d.id !== e.pointerId) return;
      if (!d) {
        const over = x >= GW && y >= HD && e.pointerType === 'mouse',
          p = over ? this.pinAt(x, y, false) : null;
        this.hover = over && !p ? this.cell(x, y) : null;
        cv.style.cursor = x < GW ? 'pointer' : p ? 'grab' : 'crosshair';
        return;
      }
      if (Math.hypot(x - d.x, y - d.y) > 5) d.far = true;
      if (!d.far || d.x < GW) return;
      if (d.pin) this.hold = perfNow();
      else this.away();
      if (d.pin) {
        d.to = this.cell(Math.max(GW, x), y);
        cv.style.cursor = 'grabbing';
      } else {
        this.x0 = d.x0 - (x - d.x) / this.z;
        this.limit();
      }
    });
    cv.addEventListener('pointerup', (e) => {
      const d = this.drag;
      if (d && d.id !== e.pointerId) return;
      this.drag = null;
      this.hover = null;
      if (!d) return;
      const [x, y] = at(e);
      if (d.x < GW) {
        this.sel = d.k;
        this.o.touch(d.k, true);
      } else if (!d.far) {
        if (d.y < HD) return;
        if (d.pin) this.toggle(d.pin.k, d.pin.u, d.pin);
        else this.toggle(...this.cell(x, y), null);
      } else if (d.pin && d.to) {
        const [k, u] = d.to,
          p = d.pin;
        if (p.k === k && Math.abs(p.u - u) < 1e-6) return;
        this.o.edit((w) => {
          w.pins = w.pins.filter((q) => q === p || q.k !== k || Math.abs(q.u - u) > 1e-4);
          p.k = k;
          p.u = u;
        });
        this.sel = k;
        this.o.touch(k, true);
      }
    });
    cv.addEventListener('pointercancel', (e) => {
      if (this.drag?.id === e.pointerId) this.drag = null;
    });
    cv.addEventListener('pointerleave', () => (this.hover = null));
    cv.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey) {
          e.preventDefault();
          this.zoom(Math.exp(-e.deltaY * 0.006), at(e as unknown as PointerEvent)[0] - GW);
        } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
          e.preventDefault();
          this.x0 += (e.deltaX || e.deltaY) / this.z;
          this.limit();
          this.away();
        }
      },
      { passive: false },
    );
    cv.addEventListener('keydown', (e) => {
      const g = this.o.work().grid;
      this.key ??= { k: this.sel, u: snap(g, this.o.now(), this.div) };
      if (e.key === 'ArrowUp') this.key.k = Math.min(COUNT - 1, this.key.k + 1);
      else if (e.key === 'ArrowDown') this.key.k = Math.max(0, this.key.k - 1);
      else if (e.key === 'ArrowRight') this.key.u = beside(g, this.key.u, this.div, 1);
      else if (e.key === 'ArrowLeft') this.key.u = beside(g, this.key.u, this.div, -1);
      else if (e.key === 'Enter' || e.key === ' ') {
        if (!e.repeat) this.toggle(this.key.k, this.key.u, null);
      } else return;
      e.preventDefault();
      this.sel = this.key.k;
      this.show(this.key.u);
      this.o.touch(this.sel, false);
    });
  }
}
