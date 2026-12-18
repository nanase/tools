/**
 * 欄の中の粒子: 状態ごとの動き（固体は格子の揺れ、液体は波、超流動は波と縁を上る膜、気体と超臨界流体は飛び回る粒子、不明は斜線）。
 * 描画面の座標は欄の一辺を 58 とした単位。欄の中央を薄く、縁を濃くする覆い（style.css の mask）と重ねて使う
 */
import type { PhaseData } from './data';
import { type State, tMelt } from './phase';

/** 描く対象: 時刻 tt・揺れの幅 amp・動きの速さ spd と、文字の箱 ex（粒子を描かない所） */
export interface Mover {
  cx: CanvasRenderingContext2D;
  st: State;
  tt: number;
  spd: number;
  amp: number;
  ex?: readonly (readonly [number, number, number, number])[];
  /** ex から作った、粒子を消す覆い（ex が変わったら作り直す） */
  exMask?: { ex: Mover['ex']; cv: HTMLCanvasElement };
}

/**
 * 文字の箱から、粒子を消す覆いを作る。箱の中心ほど強く消し、縁から外へなめらかに弱める（ぼかした縁）。
 * 影のぼかしで作る: 図形は描画面の外に置き、影だけを箱の位置へずらして落とす
 */
function eraseMask(o: Mover): HTMLCanvasElement {
  const src = o.cx.canvas,
    cv = document.createElement('canvas');
  cv.width = src.width;
  cv.height = src.height;
  const c = cv.getContext('2d') as CanvasRenderingContext2D,
    k = src.width / 58,
    OFF = 4000;
  c.shadowColor = '#000';
  c.shadowBlur = 3.2 * k;
  c.shadowOffsetX = OFF;
  c.fillStyle = '#000';
  c.beginPath();
  for (const [x, y, w, h] of o.ex ?? [])
    c.roundRect((x + 1) * k - OFF, (y + 0.6) * k, (w - 2) * k, (h - 1.2) * k, 3 * k);
  c.fill();
  /* 2 回重ねて、箱の中を確実に消す（影 1 回では中心も少し残る） */
  c.fill();
  return cv;
}

/** 状態の粒子を 1 コマ描く。color は粒子の色 */
export function drawParticles(o: Mover, color: string): void {
  const c = o.cx;
  drawP(c, o.st, o.tt, o.amp, color);
  if (o.ex?.length) {
    /* 文字の後ろの粒子は、文字の中心ほど薄く消す */
    if (o.exMask?.ex !== o.ex || o.exMask.cv.width !== c.canvas.width) o.exMask = { ex: o.ex, cv: eraseMask(o) };
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = 1;
    c.drawImage(o.exMask.cv, 0, 0);
    c.restore();
  }
}

function drawP(c: CanvasRenderingContext2D, st: State, u: number, amp: number, color: string): void {
  c.clearRect(0, 0, 58, 58);
  c.fillStyle = c.strokeStyle = color;
  c.globalAlpha = 0.38;
  c.lineWidth = 1;
  if (st === 'unk') {
    c.globalAlpha = 0.14;
    c.beginPath();
    for (let x = -50; x < 60; x += 9) {
      c.moveTo(x, 0);
      c.lineTo(x + 52, 58);
    }
    c.stroke();
    return;
  }
  if (st === 'liq' || st === 'sf') {
    for (let j = 0; j < 4; j++) {
      c.beginPath();
      for (let x = 0; x <= 58; x += 2)
        c.lineTo(x, 15 + j * 11 + 3 * Math.sin(x * 0.14 - u * (st === 'sf' ? 5 : 2) + j));
      c.stroke();
      if (!j) {
        c.lineTo(58, 58);
        c.lineTo(0, 58);
        c.globalAlpha = 0.15;
        c.fill();
        c.globalAlpha = 0.48;
      }
    }
    if (st === 'sf') {
      /* 超流動: 縁を上る膜 */
      c.globalAlpha = 0.5;
      c.lineWidth = 1.6;
      c.setLineDash([3, 4]);
      c.lineDashOffset = -u * 14;
      c.beginPath();
      c.moveTo(1.5, 58);
      c.lineTo(1.5, 0);
      c.moveTo(56.5, 58);
      c.lineTo(56.5, 0);
      c.stroke();
      c.setLineDash([]);
    }
    return;
  }
  const solid = st === 'sol',
    n = solid ? 36 : st === 'sc' ? 24 : 9;
  c.beginPath();
  for (let j = 0; j < n; j++) {
    let x: number, y: number;
    if (solid) {
      x = 4 + (j % 6) * 10 + amp * Math.sin(5 * u + j * 3);
      y = 4 + Math.floor(j / 6) * 10 + amp * Math.cos(6 * u + j * 2);
    } else {
      x = Math.abs(((j * 31 + u * (13 + (j % 5) * 5)) % 116) - 58);
      y = Math.abs(((j * 17 + u * (25 + (j % 4) * 6)) % 116) - 58);
    }
    c.moveTo(x + 1.6, y);
    c.arc(x, y, solid ? 1.25 : 1.6, 0, Math.PI * 2);
  }
  c.fill();
}

/**
 * 動きの速さと揺れの幅: 固体は温度と融点の比で揺れ（融点から遠いとほぼ静止）、気体と超臨界流体は高温ほど速い。
 * ph が無い（凡例の見本）ときの固体は中くらいの揺れ
 */
export function motionOf(o: Pick<Mover, 'st' | 'spd' | 'amp'>, ph: PhaseData | null, T: number, P: number): void {
  const st = o.st;
  o.spd = 1;
  o.amp = 1.2;
  if (st === 'gas' || st === 'sc') o.spd = Math.min(2.6, Math.max(0.35, Math.sqrt(T / 300)));
  if (st === 'sol') {
    let Tm: number | null | undefined = null;
    if (ph) Tm = ph.kind === 'std' || ph.kind === 'he' ? tMelt(ph, P) : ph.tm;
    const r = Tm ? Math.min(1, T / Tm) : 0.5;
    o.amp = 0.02 + 1.6 * r ** 4;
  }
}

/** 欄の文字の位置（描画面の 58 の単位）。粒子をこの箱に描かない */
export function textBoxes(cv: HTMLCanvasElement, root: Element): [number, number, number, number][] {
  const R = cv.getBoundingClientRect(),
    ex: [number, number, number, number][] = [];
  if (!R.width) return ex;
  const k = 58 / R.width;
  for (const el of root.querySelectorAll<HTMLElement>('.pt-z,.pt-sy,.pt-nm>span,.pt-vl>span')) {
    const box = el.closest('.pt-z,.pt-sy,.pt-nm,.pt-vl');
    if (!box || getComputedStyle(box).display === 'none') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !el.textContent?.trim()) continue;
    ex.push([(r.left - R.left) * k - 1.5, (r.top - R.top) * k - 0.5, r.width * k + 3, r.height * k + 1]);
  }
  return ex;
}
