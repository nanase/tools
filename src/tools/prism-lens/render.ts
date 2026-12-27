/**
 * プリズムとレンズのページの描画。光線は浮動小数の画像（lib/optics/light-buffer.ts）に足し込んで黒地に出す。
 * 部品と選択中の表示はその上に Canvas 2D で描く
 */
import { LightBuffer } from '@lib/optics/light-buffer';
import { cssOf, enc } from '@lib/optics/spectral-color';
import { type Edge, geom, isSource, knob, type Part, radius, toWorld } from './optics';

/** 図の座標（0.1 mm）と画面の対応 */
export interface View {
  /** 図の 1 単位が CSS の何 px か */
  S: number;
  cssW: number;
  cssH: number;
  dpr: number;
}
export const KNOB_GAP = 18;
/** 選択中の表示・つまみの色（黒地に合わせた橙） */
const ACC = '#ff8a4c';
const NB = 90;

export class Light extends LightBuffer {
  /** 足し込んだ回数（1 回は光源ごとに N 本） */
  passes = 0;
  rays = 0;
  /** スクリーンに当たった光（部品の id ごとに 90 区間 × RGB） */
  bins = new Map<number, Float32Array>();

  override clear(): void {
    super.clear();
    this.bins.clear();
    this.passes = 0;
    this.rays = 0;
  }
  /** スクリーンに当たった光を足す */
  screen(e: Edge, s: number, w: readonly number[], I: number): void {
    let b = this.bins.get(e.obj.id);
    if (!b) {
      b = new Float32Array(NB * 3);
      this.bins.set(e.obj.id, b);
    }
    const f = s * (NB - 1),
      i0 = Math.floor(f),
      fr = f - i0;
    for (const [i, t] of [
      [i0, 1 - fr],
      [i0 + 1, fr],
    ])
      if (i >= 0 && i < NB) for (let k = 0; k < 3; k++) b[i * 3 + k] += w[k] * I * t;
  }
}

/** 部品・スクリーンに映った色・選択中の表示を描く */
export function drawParts(
  ctx: CanvasRenderingContext2D,
  v: View,
  parts: readonly Part[],
  sel: Part | null,
  light: Light,
  rotating: boolean,
  ev: number,
): void {
  ctx.setTransform(v.dpr * v.S, 0, 0, v.dpr * v.S, (v.dpr * v.cssW) / 2, (v.dpr * v.cssH) / 2);
  const px = 1 / v.S;
  for (const o of parts) {
    ctx.save();
    if (isSource(o.t)) {
      ctx.translate(o.x, o.y);
      ctx.rotate((o.ang * Math.PI) / 180);
      const col = o.white ? '#f4f4f4' : cssOf(o.lam);
      ctx.lineWidth = 1.2 * px;
      if (o.t === 'lamp') {
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, 7);
        ctx.fillStyle = '#2a2f36';
        ctx.fill();
        ctx.strokeStyle = '#8d96a0';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, 7);
        ctx.fillStyle = col;
        ctx.fill();
      } else {
        const hh = o.t === 'beam' ? o.w / 2 + 3 : 7,
          x0 = o.t === 'beam' ? (o.w > 60 ? 6 : -16) : -26;
        ctx.fillStyle = '#2a2f36';
        ctx.strokeStyle = '#8d96a0';
        ctx.beginPath();
        ctx.rect(x0, -hh, 20 - x0, 2 * hh);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5 * px;
        ctx.beginPath();
        ctx.moveTo(20, -hh + 2);
        ctx.lineTo(20, hh - 2);
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }
    const g = geom(o),
      W = g.P.map(([x, y]) => toWorld(o, x, y));
    ctx.beginPath();
    for (const [i, [x, y]] of W.entries()) {
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    if (g.closed) {
      ctx.closePath();
      ctx.fillStyle = o.mat === 'water' ? 'rgba(110,160,255,.10)' : 'rgba(150,185,230,.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(195,212,235,.55)';
      ctx.lineWidth = px;
      ctx.stroke();
      /* ガラスの中の鏡の面（ペンタプリズム） */
      if (g.kinds) {
        ctx.strokeStyle = '#c3ccd6';
        ctx.lineWidth = 3 * px;
        ctx.beginPath();
        g.kinds.forEach((k, i) => {
          if (k !== 'mirror') return;
          const p0 = W[i],
            p1 = W[(i + 1) % W.length];
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
        });
        ctx.stroke();
      }
    } else if (o.t === 'screen') {
      ctx.strokeStyle = '#4a5059';
      ctx.lineWidth = 7 * px;
      ctx.lineCap = 'butt';
      ctx.stroke();
      screenBand(ctx, o, W, light, ev, px);
    } else if (o.t === 'half') {
      ctx.setLineDash([6 * px, 4 * px]);
      ctx.strokeStyle = 'rgba(205,214,224,.85)';
      ctx.lineWidth = 2 * px;
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#c3ccd6';
      ctx.lineWidth = 3 * px;
      ctx.stroke();
    }
    ctx.restore();
  }
  if (sel) drawSel(ctx, sel, px, rotating);
}

/** スクリーンに映った色の並び（いちばん明るい所に合わせて明るさを決める） */
function screenBand(
  ctx: CanvasRenderingContext2D,
  o: Part,
  W: [number, number][],
  light: Light,
  ev: number,
  px: number,
): void {
  const b = light.bins.get(o.id);
  if (!b) return;
  let mx = 1e-9;
  for (let i = 0; i < b.length; i++) mx = Math.max(mx, b[i]);
  const sc = (2.2 * 2 ** ev) / mx,
    a = W[0],
    c = W[W.length - 1];
  ctx.lineWidth = 5 * px;
  for (let i = 0; i < NB; i++) {
    const col = [0, 1, 2].map((k) => Math.round(enc(1 - Math.exp(-b[i * 3 + k] * sc)) * 255));
    if (col[0] + col[1] + col[2] < 6) continue;
    const s0 = i / NB,
      s1 = (i + 1) / NB;
    ctx.strokeStyle = `rgb(${col.join(',')})`;
    ctx.beginPath();
    ctx.moveTo(a[0] + (c[0] - a[0]) * s0, a[1] + (c[1] - a[1]) * s0);
    ctx.lineTo(a[0] + (c[0] - a[0]) * s1, a[1] + (c[1] - a[1]) * s1);
    ctx.stroke();
  }
}

/** 選んだ部品の輪と回すつまみ。回している間は角度を出す */
function drawSel(ctx: CanvasRenderingContext2D, o: Part, px: number, rotating: boolean): void {
  const r = radius(o) + KNOB_GAP,
    [kx, ky] = knob(o, KNOB_GAP);
  ctx.save();
  ctx.strokeStyle = ACC;
  ctx.fillStyle = ACC;
  ctx.lineWidth = 1.2 * px;
  ctx.setLineDash([4 * px, 4 * px]);
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.arc(o.x, o.y, r, 0, 7);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(o.x, o.y);
  ctx.lineTo(kx, ky);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(kx, ky, 7 * px, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(o.x, o.y, 3 * px, 0, 7);
  ctx.fill();
  if (rotating) {
    const t = `${Math.round(o.ang)}°`;
    ctx.font = `600 ${15 * px}px system-ui,sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 4 * px;
    ctx.strokeStyle = '#000';
    ctx.strokeText(t, kx, ky - 11 * px);
    ctx.fillStyle = '#fff';
    ctx.fillText(t, kx, ky - 11 * px);
  }
  ctx.restore();
}
