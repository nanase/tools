/** 図の置き場所と描画。画面・波形・拡大・光点の色を 1 枚にまとめる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { BURST, SPL } from './ntsc';
import { BACK, CHR, drawPlots, drawWheel, INK, LUM, type Mode, type Rect, type Rows, SUB, SYN } from './plots';
import { type Line, RW } from './receiver';
import type { ScreenGL } from './screen-gl';
import { type Tv, VIEW } from './tv';

const VW = VIEW.x1 - VIEW.x0;
const VH = VIEW.r1 - VIEW.r0;
/** 拡大の窓に入れる走査線の数 */
const ZOOM_ROWS = 32;
/** 走査線を選ぶ案内を置ける上の端。これより上は「もしも」の説明の場所 */
const HINT_TOP = 170;

interface Place {
  /** 走査線 1 本を描く左端と幅 */
  x0: number;
  w: number;
  screen: Rect;
  zoom: Rect;
  wheel: Rect;
  rows: Rows;
}
function place(W: number, mode: Mode): Place {
  const small = mode === 'small';
  const x0 = small ? 8 : 84;
  const w = small ? W - 16 : Math.min(690, W * 0.6);
  const sw = VW * w;
  const screen = { x: x0 + VIEW.x0 * w, y: small ? 62 : 14, w: sw, h: sw * 0.75 };
  const b = screen.y + screen.h + (small ? 26 : 24);
  const row = (y: number, h: number): { y: number; h: number } => ({ y: b + y, h });
  if (small) {
    const q = b + 222;
    const half = (W - 26) / 2;
    return {
      x0,
      w,
      screen,
      zoom: { x: 8, y: q, w: half, h: 150 },
      wheel: { x: 18 + half, y: q - 4, w: half, h: 156 },
      rows: { sig: row(0, 68), syn: row(80, 14), lum: row(104, 34), col: row(144, 34), out: row(186, 9) },
    };
  }
  const x = x0 + w + 26;
  const zw = W - x - 14;
  const wide = mode === 'wide';
  const zh = wide ? 190 : zw * 0.9;
  return {
    x0,
    w,
    screen,
    zoom: { x, y: 40, w: zw, h: zh },
    wheel: wide ? { x, y: 246, w: zw, h: 152 } : { x, y: 76 + zh, w: zw, h: b + 164 - 76 - zh },
    rows: { sig: row(0, 66), syn: row(74, 11), lum: row(92, 26), col: row(123, 26), out: row(155, 9) },
  };
}

export interface Look {
  /** 光点を出すか。出さないときは選んだ走査線を見せる */
  spot: boolean;
  /** 1 つ前のフィールドの明るさ */
  prev: number;
  /** 波形で見る位相（光点を出さないとき） */
  x: number;
}

export class Figure {
  private readonly sans = getComputedStyle(document.body).fontFamily;
  constructor(
    private readonly stage: HTMLElement,
    private readonly gl: ScreenGL,
    private readonly ov: HTMLCanvasElement,
    private readonly hit: HTMLElement,
  ) {}

  draw(tv: Tv, look: Look): void {
    const { stage, ov, hit, sans } = this;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    const mode = getComputedStyle(stage).getPropertyValue('--tv-m').trim() as Mode;
    const small = mode === 'small';
    const p = place(W, mode);
    const { screen: scr, zoom, wheel, rows } = p;
    const b = look.spot ? tv.beam : { row: tv.sel, x: look.x };
    const l: Line = look.spot ? tv.cur : (tv.held ?? tv.cur);
    Object.assign(hit.style, {
      left: `${scr.x}px`,
      top: `${scr.y}px`,
      width: `${scr.w}px`,
      height: `${scr.h}px`,
    });
    const n = Math.max(1, Math.min(VH, b.row - VIEW.r0 + 1));
    hit.setAttribute('aria-valuenow', String(n));
    hit.setAttribute('aria-valuetext', `上から ${n} 本目`);

    const zp = (VW * zoom.w * ZOOM_ROWS * 0.75) / (VH * zoom.h);
    const zx = Math.max(VIEW.x0, Math.min(VIEW.x1 - zp, b.x - zp * 0.6));
    const zy = Math.max(VIEW.r0, Math.min(VIEW.r1 - ZOOM_ROWS, b.row - ZOOM_ROWS * 0.55));
    const d = pixelRatio(2);
    this.gl.draw(tv, W, H, d, look.prev, look.spot ? 1 : 0, [
      { ...scr, win: [VIEW.x0, VIEW.r0, VIEW.x1, VIEW.r1], sig: 0.62, curve: 1 },
      { ...zoom, win: [zx, zy, zx + zp, zy + ZOOM_ROWS], sig: 0.34, curve: 0 },
    ]);

    const g = fitContext(ov, W, H, d);
    if (!g) return;
    g.clearRect(0, 0, W, H);
    const X = (q: number): number => p.x0 + q * p.w;
    const Y = (r: number): number => scr.y + ((r - VIEW.r0) / VH) * scr.h;
    /* 画面と拡大の縁 */
    g.strokeStyle = '#3a434c';
    g.lineWidth = small ? 4 : 6;
    g.beginPath();
    g.roundRect(scr.x - 3, scr.y - 3, scr.w + 6, scr.h + 6, scr.h * 0.08);
    g.stroke();
    g.strokeStyle = '#4b5761';
    g.lineWidth = 1;
    g.strokeRect(zoom.x - 0.5, zoom.y - 0.5, zoom.w + 1, zoom.h + 1);
    drawPlots(g, l, p.x0, p.w, rows, look.spot ? b.x : 1);

    const y = Y(b.row);
    const on = y >= scr.y && y <= scr.y + scr.h;
    if (on) this.marker(g, p, y, small, look.spot);
    /* 光点から波形へ下ろす線 */
    if (b.x > 0.002 && b.x < 0.999) {
      const from = on && b.x > VIEW.x0 && b.x < VIEW.x1 ? y + 6 : scr.y + scr.h + 8;
      g.strokeStyle = 'rgba(255,255,255,.55)';
      g.setLineDash([3, 4]);
      g.beginPath();
      g.moveTo(X(b.x), from);
      g.lineTo(X(b.x), rows.out.y + rows.out.h + 3);
      g.stroke();
      g.setLineDash([]);
    }
    /* 拡大している所 */
    if (on) {
      g.strokeStyle = 'rgba(255,255,255,.8)';
      g.strokeRect(X(zx), Y(zy), zp * p.w, (ZOOM_ROWS / VH) * scr.h);
    }
    const at = look.spot ? '光点' : '選んだ位置';
    this.names(g, p, small, !tv.c.hh && tv.c.level !== null, at);
    const q = Math.max(0, Math.min(RW - 1, Math.floor(b.x * RW)));
    drawWheel(g, wheel, mode, l.u[q], l.v[q], l.mono, `${at}の色`, sans);
  }

  /** 見ている走査線の印 */
  private marker(g: CanvasRenderingContext2D, { screen: s }: Place, y: number, small: boolean, spot: boolean): void {
    g.fillStyle = INK;
    for (const k of [-1, 1]) {
      const x = k < 0 ? s.x - 7 : s.x + s.w + 7;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + k * 8, y - 5);
      g.lineTo(x + k * 8, y + 5);
      g.fill();
    }
    if (!small) {
      g.font = `500 11.5px ${this.sans}`;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillStyle = SUB;
      /* 上の「もしも」の説明と、下の波形の名前に重ねない */
      const at = Math.max(HINT_TOP, Math.min(s.y + s.h - 18, y));
      g.fillText('上下にドラッグ', s.x - 22, at - 8);
      g.fillText('走査線を選択', s.x - 22, at + 9);
    }
    g.lineWidth = 1;
    if (spot) return;
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.beginPath();
    g.moveTo(s.x, y);
    g.lineTo(s.x + s.w, y);
    g.stroke();
  }

  /** 段と窓の名前 */
  private names(g: CanvasRenderingContext2D, p: Place, small: boolean, steady: boolean, at: string): void {
    const { sig, syn, lum, col, out } = p.rows;
    const { zoom, wheel } = p;
    const X = (q: number): number => p.x0 + q * p.w;
    const tx = (t: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left'): void => {
      g.textAlign = align;
      /* 狭い画面では名前が波形の上に来るので、背景の色で縁取る */
      if (small) {
        g.strokeStyle = BACK;
        g.lineWidth = 4;
        g.lineJoin = 'round';
        g.strokeText(t, x, y);
      }
      g.fillStyle = color;
      g.fillText(t, x, y);
    };
    g.textBaseline = 'alphabetic';
    g.font = `600 ${small ? 11 : 12.5}px ${this.sans}`;
    if (small) {
      tx('映像信号', 8, sig.y - 7, INK);
      tx('同期信号', X(0.1), syn.y - 3, SYN);
      tx('明るさ', 9, lum.y + 22, LUM);
      tx('色', 9, col.y + 12, CHR);
      tx('画面の色', 9, out.y + 9, SUB);
      tx(`${at}の周辺の拡大`, zoom.x, zoom.y - 7, INK);
      tx(`${at}の色`, wheel.x, zoom.y - 7, INK);
      return;
    }
    const e = p.x0 - 12;
    tx('映像信号', e, sig.y + 38, INK, 'right');
    tx('同期信号', e, syn.y + 10, SYN, 'right');
    tx('明るさ', e, lum.y + 18, LUM, 'right');
    tx('色', e, col.y + 18, CHR, 'right');
    tx('画面の色', e, out.y + 9, SUB, 'right');
    tx(`${at}の周辺の拡大`, zoom.x, zoom.y - 10, INK);
    if (!steady) return;
    g.font = `500 11px ${this.sans}`;
    tx('同期信号', X(0.004), sig.y - 7, SYN);
    const next = X(0.004) + g.measureText('同期信号').width + 8;
    tx('カラーバースト', Math.max(next, X(BURST / SPL + 0.012)), sig.y - 7, CHR);
  }
}
