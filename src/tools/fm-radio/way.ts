/** 「送信から受信までの波形」の図。送った信号と受けた信号を、6 つの段に重ねて描く。波は wave-strip.ts が取り出す */
import { clamp } from '@lib/num/clamp';
import { type Ctx, fitCanvas, trace } from '@lib/radio/canvas';
import { $$, setText } from '@lib/ui/dom';
import { TAU } from './dsp';
import type { Snap } from './measure';
import { lerp } from './mix';
import type { Palette } from './palette';
import type { Reading } from './reception';
import type { Setup } from './scenes';
import { AUDIO_SPAN, MPX_SPAN, type Strip, StripReader } from './wave-strip';

/** 段のアイコン（24×24）。始めの段には付けない */
const ICONS = [
  null,
  ['M12 6v12M6 12h12'],
  ['M4 12c2.7-8 5.3-8 8 0s5.3 8 8 0'],
  ['M12 11v10M8.5 21l3.5-10 3.5 10', 'M8 11.5a5.5 5.5 0 0 1 0-7M16 4.5a5.5 5.5 0 0 1 0 7M12 8h.01'],
  ['M12 21v-9M5 4l7 8 7-8M12 12V4'],
  ['M5 9.5h3.5L13 6v12l-4.5-3.5H5zM16.5 9a4.5 4.5 0 0 1 0 6'],
].map((l) => l?.map((d) => new Path2D(d)) ?? null);

/** 電波の段で、1 サンプルの間に進める搬送波の向き（回転数）。実際の 80 MHz を、見える細かさまで遅くする */
const SLOW = 0.18;
/** 1 サンプルを何点で描くか */
const FINE = 4;
/** 点線が進む速さ [px/コマ] */
const FLOW = 2.6;

interface Cell {
  a: number;
  b: number;
  y: number;
}
export interface WayState {
  s: Setup;
  o: Reading;
  snap: Snap | null;
  raw: boolean;
  /** 再生中で、動かしてよい */
  live: boolean;
  /** 断片の標本化周波数 [Hz] */
  fs: number;
}

export class Way {
  private readonly items: HTMLElement[];
  private readonly spans: (Element | null)[];
  private readonly reader = new StripReader();
  private flow = 0;
  private folded: boolean | null = null;

  /* 描いている間の値 */
  private q!: Ctx;
  private w = 0;
  private cells: Cell[] = [];
  private two = false;
  /** 段の高さの半分 [px] */
  private half = 48;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    list: HTMLElement,
    private c: Palette,
  ) {
    this.items = $$('li', list);
    this.spans = this.items.map((e) => e.querySelector('small'));
  }

  setPalette(c: Palette): void {
    this.c = c;
  }

  draw(o: WayState, advance: boolean): void {
    const { q, w, h } = fitCanvas(this.canvas);
    if (!w) return;
    this.q = q;
    this.w = w;
    if (advance) this.flow = (this.flow + FLOW) % 1100;
    q.clearRect(0, 0, w, h);
    q.lineJoin = q.lineCap = 'round';
    this.cells = this.items.map((e) => ({
      a: e.offsetLeft,
      b: e.offsetLeft + e.offsetWidth,
      y: e.offsetTop + (e.offsetHeight > 130 ? 82 : 64),
    }));
    /* 狭い画面では、3 段ずつ 2 行に折り返す */
    this.two = this.cells[3].y > this.cells[0].y + 9;
    this.half = this.two ? 36 : 48;
    this.labels();
    this.ground(o.raw);
    if (o.snap) this.waves(o, o.snap);
    this.icons(o.raw);
    if (o.raw) this.bypass();
  }

  /** 段に出す波の長さ。折り返す幅では電波の段が狭くなり、短くなる */
  private labels(): void {
    const { two } = this;
    if (this.folded === two) return;
    this.folded = two;
    ['4 ms', '1.5 ms', two ? '0.1 ms' : '0.2 ms', two ? '0.2 ms' : '0.3 ms', '1.5 ms', '4 ms'].forEach((t, i) => {
      setText(this.spans[i], t);
    });
  }

  /** 送信側で電波になる所の x */
  private get mastX(): number {
    return this.cells[2].b - (this.two ? 16 : 0);
  }
  /** 入力から出力への線を通すとき、途中の段は小さくして上へ寄せる */
  private static middle(i: number): boolean {
    return i > 0 && i < 5;
  }
  private center(i: number, raw: boolean): number {
    const shift = raw && Way.middle(i) && !(this.two && i > 2);
    return this.cells[i].y - (shift ? (this.two ? 10 : 18) : 0);
  }

  /** 罫線・送信機と受信機の中を表す囲み・流れる点線 */
  private ground(raw: boolean): void {
    const { q, c, w, half, cells, two, mastX } = this,
      rows = two ? [cells[0].y, cells[3].y] : [cells[0].y],
      antX = cells[3].b;
    q.lineWidth = 1;
    q.strokeStyle = c.grid;
    q.beginPath();
    for (const y of rows)
      for (const k of [-half, 0, half]) {
        q.moveTo(0, y + k + 0.5);
        q.lineTo(w, y + k + 0.5);
      }
    q.stroke();
    const box = (a: number, b: number, y: number, l: number, r: number) => {
      q.beginPath();
      q.roundRect(a, y - half - 5, b - a, 2 * half + 10, [l, r, r, l]);
      q.fillStyle = c.dark ? 'rgb(255 255 255 / .035)' : 'rgb(21 25 28 / .04)';
      q.fill();
      q.strokeStyle = c.grid2;
      q.stroke();
    };
    box(-20, mastX, cells[0].y, 0, 24);
    box(antX, w + 20, cells[4].y, 24, 0);
    /* アンテナから広がる波 */
    const radio = (x: number, y: number, to: number) => {
      for (let i = 1; i <= 3; i++) {
        q.globalAlpha = 0.85 - i * 0.2;
        q.beginPath();
        q.arc(x, y, 19 + i * 10, to - 0.72, to + 0.72);
        q.stroke();
      }
      q.globalAlpha = 1;
    };
    radio(mastX, cells[0].y, 0);
    radio(antX, cells[3].y, Math.PI);
    q.setLineDash([2, 9]);
    q.lineDashOffset = -this.flow;
    q.strokeStyle = c.grid2;
    q.lineWidth = 2;
    q.beginPath();
    rows.forEach((y, i) => {
      if (!raw) {
        q.moveTo(0, y);
        q.lineTo(w, y);
        return;
      }
      if (i === 0) {
        q.moveTo(0, y);
        q.lineTo(cells[1].a, y);
      }
      if (i === rows.length - 1) {
        q.moveTo(cells[5].a, y);
        q.lineTo(w, y);
      }
    });
    q.stroke();
    q.setLineDash([]);
  }

  /** 段 i の波の折れ線。両端は細くして 0 に近づける */
  private lane(i: number, n: number, f: (k: number) => number, scale: number, raw: boolean): number[] {
    const { cells, two } = this,
      left = i === 0 || (two && i === 3) ? 6 : two && i === 4 ? 15 : 13,
      right = i === 5 ? 6 : two && i === 2 ? 34 : 13,
      a = cells[i].a + left,
      w = cells[i].b - right - a,
      y = this.center(i, raw),
      h = this.half * (raw && Way.middle(i) ? (two ? 0.62 : 0.5) : 1),
      out: number[] = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n,
        e = clamp(Math.min(u, 1 - u) / (26 / w), 0, 1);
      out.push(a + u * w, y - clamp(f(k) * scale, -1.06, 1.06) * h * e * e * (3 - 2 * e));
    }
    return out;
  }
  private line(p: readonly number[], color: string, width: number, alpha = 1, glow = false): void {
    const { q, c } = this;
    trace(q, p);
    q.strokeStyle = color;
    if (glow && c.dark) {
      q.globalAlpha = alpha * 0.16;
      q.lineWidth = width + 3.5;
      q.stroke();
    }
    q.globalAlpha = alpha;
    q.lineWidth = width;
    q.stroke();
    q.globalAlpha = 1;
  }
  /** 送った波と受けた波の間を塗る */
  private gap(a: readonly number[], b: readonly number[], alpha: number): void {
    const { q, c } = this;
    trace(q, a);
    for (let i = b.length - 2; i >= 0; i -= 2) q.lineTo(b[i], b[i + 1]);
    q.fillStyle = c.warn;
    q.globalAlpha = alpha;
    q.fill();
    q.globalAlpha = 1;
  }

  private waves({ s, o, raw, live, fs }: WayState, snap: Snap): void {
    const { c, two } = this,
      d: Strip = this.reader.read(snap, {
        dev: s.dev,
        stereo: s.stereo,
        pre: s.pre,
        us: o.best.us,
        raw,
        live,
        fs,
      }),
      from = d.from * 10,
      first = Math.min(from, 2048 - 200 - d.shift),
      /* 原音のときは、途中の段を灰色にする */
      sent = raw ? c.ink3 : c.ch2,
      got = raw ? c.ink3 : o.own ? c.accent : c.ch1,
      alpha = raw ? 0.4 : 1,
      /* B 局を受けている間は、送った A 局の波を重ねない */
      pair = !o.own && !raw;
    this.line(
      this.lane(0, AUDIO_SPAN, (k) => d.sent[d.from + k], d.audioGain, raw),
      c.ch2,
      1.7,
      1,
      true,
    );
    this.line(
      this.lane(1, MPX_SPAN, (k) => d.mpx[from + k], d.mpxGain, raw),
      sent,
      1.2,
      alpha,
      !raw,
    );

    const wave = (I: Float32Array, Q: Float32Array, rot: number) => (k: number) => {
        const j = k / FINE,
          a = Math.floor(j),
          f = j - a,
          i = first + a,
          p = TAU * SLOW * j + rot;
        return lerp(I[i], I[i + 1], f) * Math.cos(p) - lerp(Q[i], Q[i + 1], f) * Math.sin(p);
      },
      scale = 0.66 / Math.max(1, d.rms / 1.4),
      n = two ? 330 : 560;
    this.line(this.lane(2, two ? 240 : 400, wave(d.I, d.Q, 0), 0.74, raw), sent, 1.4, alpha, !raw);
    const airSent = pair ? this.lane(3, n, wave(d.I, d.Q, d.rot), scale, raw) : null,
      air = this.lane(3, n, wave(d.gotI, d.gotQ, 0), scale, raw);
    this.pair(airSent, air, 0.3, got, 1.4, 0.75, alpha, !raw);

    const mpxSent = pair ? this.lane(4, MPX_SPAN, (k) => d.mpx[from + k] * d.dev, d.mpxGain, raw) : null,
      mpx = this.lane(4, MPX_SPAN, (k) => d.detected[from + k], d.mpxGain, raw);
    this.pair(mpxSent, mpx, 0.36, got, 1.3, 0.8, alpha, !raw);

    if (raw) {
      this.line(
        this.lane(5, AUDIO_SPAN, (k) => d.sent[d.from + k], d.audioGain, raw),
        c.ch2,
        1.8,
        1,
        true,
      );
      return;
    }
    const outSent = pair ? this.lane(5, AUDIO_SPAN, (k) => d.sent[d.from + k] * d.dev, d.audioGain, raw) : null,
      out = this.lane(5, AUDIO_SPAN, (k) => d.heard[d.from + k], d.audioGain, raw);
    this.pair(outSent, out, 0.36, got, 1.8, 0.8, 1, true);
  }
  /** 受けた波。送った波があれば下に重ね、ずれを塗る */
  private pair(
    sent: readonly number[] | null,
    got: readonly number[],
    fill: number,
    color: string,
    width: number,
    sentAlpha: number,
    alpha: number,
    glow: boolean,
  ): void {
    if (sent) {
      this.gap(sent, got, fill);
      this.line(sent, this.c.ch2, 1.1, sentAlpha);
    }
    this.line(got, color, width, alpha, glow);
  }

  private icons(raw: boolean): void {
    const { q, c, cells, two, mastX } = this;
    for (let i = 1; i < 6; i++) {
      const small = raw && i < 5,
        air = two && i === 3,
        x = air ? mastX : cells[i].a,
        y = air ? this.center(small ? 1 : 0, raw) : this.center(i, raw),
        r = small ? 10 : air ? 15 : i === 3 || i === 4 ? 16 : 12,
        k = (r / 12) * 0.74;
      q.beginPath();
      q.arc(x, y, r, 0, TAU);
      q.fillStyle = c.surface;
      q.fill();
      q.strokeStyle = c.line2;
      q.lineWidth = 1.2;
      q.stroke();
      q.save();
      q.translate(x - 12 * k, y - 12 * k);
      q.scale(k, k);
      q.strokeStyle = c.ink;
      q.globalAlpha = small ? 0.4 : 1;
      q.lineWidth = 1.6 / k;
      for (const p of ICONS[i] ?? []) q.stroke(p);
      q.restore();
    }
  }

  /** 原音のときの、入力から出力への線。折り返す幅では、段の間を通って上から出力へ入る */
  private bypass(): void {
    const { q, c, cells, two } = this,
      a = cells[1].a - 8,
      b = cells[5].a,
      top = cells[0].y,
      y = top + (two ? 45 : 38),
      r = 11,
      end = two ? { x: b, y: cells[5].y - 15 } : { x: b - 15, y: cells[5].y };
    q.save();
    q.beginPath();
    q.moveTo(a - 5, top);
    q.arcTo(a + 9, top, a + 9, y, r);
    q.arcTo(a + 9, y, b - 40, y, r);
    if (two) {
      q.arcTo(b, y, b, end.y, r);
      q.lineTo(b, end.y - 8);
    } else {
      q.arcTo(b - 34, y, b - 34, end.y, r);
      q.arcTo(b - 34, end.y, end.x, end.y, r);
      q.lineTo(end.x - 8, end.y);
    }
    q.strokeStyle = c.screen;
    q.lineWidth = 9;
    q.stroke();
    q.strokeStyle = c.ch2;
    q.lineWidth = 3;
    q.stroke();
    q.fillStyle = c.ch2;
    q.beginPath();
    q.arc(a - 5, top, 4.5, 0, TAU);
    q.fill();
    const head = (x: number, hy: number, turn: number, k: number) => {
      q.save();
      q.translate(x, hy);
      q.rotate(turn);
      q.beginPath();
      q.moveTo(0, 0);
      q.lineTo(-11 * k, -6.5 * k);
      q.lineTo(-11 * k, 6.5 * k);
      q.closePath();
      q.fill();
      q.restore();
    };
    head(end.x, end.y, two ? Math.PI / 2 : 0, 1.1);
    if (!two) for (const u of [0.25, 0.75]) head(lerp(a, b, u), y, 0, 0.85);
    const text = 'パススルー',
      mid = (a + b) / 2;
    q.font = `600 12px ${c.sans}`;
    const w = q.measureText(text).width + 18;
    q.beginPath();
    q.roundRect(mid - w / 2, y - 10, w, 20, 10);
    q.fillStyle = c.surface;
    q.fill();
    q.strokeStyle = c.ch2;
    q.lineWidth = 1.5;
    q.stroke();
    q.fillStyle = c.ink;
    q.textAlign = 'center';
    q.fillText(text, mid, y + 4.5);
    q.restore();
  }
}
