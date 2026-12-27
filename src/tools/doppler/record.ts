/** 聞こえた音の高さの記録。右端が今で、線の太さが音の大きさ、点線が元の高さ */
import { clamp } from '@lib/num/clamp';
import { clearFit, dot, font, text } from './canvas-text';
import type { Heard } from './heard';
import { CONE, EDGE, GRID, INK, INK2, PANEL, pitchCss } from './palette';
import { num } from './state';

/** 残す時間 [s] */
const SPAN = 12;

interface Sound {
  f: number;
  level: number;
  /** 周波数の比と、元の音より高い・同じ・低い */
  ratio: number;
  sign: -1 | 0 | 1;
}
interface Entry {
  t: number;
  /** 音源が左へ戻った直後。前の記録とつながない */
  cut: boolean;
  sounds: Sound[];
}
export interface RecordScene {
  t: number;
  mach: number;
  /** 聞き手の速さと音速の比 */
  ear: number;
  /** 元の周波数 [Hz]（低い順） */
  tones: number[];
  /** 線を最も太くする音圧レベル [dB]（すれ違うときの大きさ） */
  loudest: number;
  /** 音の高さが段で変わる音源か（サイレン） */
  stepped: boolean;
  narrow: boolean;
}

/** これより長く記録が空いたら、線をつながない [s]（タブを離れて戻ったとき） */
const GAP = 0.25;

/** 縦の範囲 [Hz]。上は近づくときの音、下は遠ざかるときの音まで。音速の近くでは限りなく高くなるので切る */
export function pitchRange(tones: readonly number[], mach: number, ear: number): [low: number, high: number] {
  const rise = mach < 0.95 ? 1 / (1 - Math.min(mach, 0.85)) : 3,
    u = Math.abs(ear);
  return [(Math.min(...tones) * (1 - u)) / (1 + mach), Math.max(...tones) * rise * (1 + u)];
}

type Step = { t: number; cut: boolean; sounds: readonly unknown[] };
/** 前の記録と線でつなげるか */
export const joins = (a: Step, b: Step): boolean => !b.cut && b.t - a.t < GAP && a.sounds.length === b.sounds.length;
/** マッハコーンが届いた所か（無音から音のある所へ変わった） */
export const arrives = (a: Step, b: Step, mach: number): boolean =>
  mach > 1 && !b.cut && b.t - a.t < GAP && !a.sounds.length && b.sounds.length > 0;

export class HeardRecord {
  private log: Entry[] = [];
  private cutNext = false;
  private sig = '';

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** 次の記録を前とつながない */
  cut(): void {
    this.cutNext = true;
  }

  /** 1 コマ分を足す。sig（音源と速さ）が変わったら、縦の範囲が変わるので始めから残し直す */
  add(t: number, hs: readonly Heard[], sig: string): void {
    if (sig !== this.sig) {
      this.log = [];
      this.sig = sig;
    }
    const sounds = hs.flatMap((h) =>
      h.freqs.map((f) => ({ f, level: h.level, ratio: Math.abs(h.e.ratio), sign: h.sign })),
    );
    this.log.push({ t, cut: this.cutNext, sounds });
    this.cutNext = false;
    let old = 0;
    while (this.log[old].t < t - SPAN) old++;
    if (old) this.log.splice(0, old);
  }

  draw(s: RecordScene): void {
    const fit = clearFit(this.canvas);
    if (!fit) return;
    const { g, w, h } = fit,
      { log } = this,
      { mach, tones, narrow } = s,
      top = 34,
      bottom = h - 26,
      /** 右端の「今」の線 */
      right = w - (narrow ? 58 : 74),
      /* 縦は周波数の対数 */
      [lo, hi] = pitchRange(tones, mach, s.ear).map(Math.log),
      pad = Math.max(0.012, (hi - lo) * 0.1),
      X = (t: number): number => right * (1 - (s.t - t) / SPAN),
      Y = (f: number): number => top + (bottom - top) * (1 - (Math.log(f) - lo + pad) / (hi - lo + 2 * pad)),
      vline = (x: number, y0: number, y1: number, color: string, width = 1): void => {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x, y0);
        g.lineTo(x, y1);
        g.stroke();
      };
    g.fillStyle = PANEL;
    g.fillRect(0, 0, w, h);
    g.fillStyle = EDGE;
    g.fillRect(0, 0, w, 1);
    text(g, '聞こえた音の高さ', 16, 21, INK, { font: font(13, 700) });
    text(g, narrow ? '太いほど大きい音' : '太いほど大きい音・点線は元の高さ', w - 14, 21, INK2, { align: 'right' });
    for (let t = Math.ceil(s.t - SPAN); t < s.t; t++) vline(X(t), top, bottom, GRID);
    for (const k of [10, 5]) text(g, `${k} 秒前`, X(s.t - k), h - 9, INK2, { align: 'center' });
    text(g, '今', right, h - 9, INK, { align: 'center', font: font(12, 700) });
    /* 元の高さ。2 本が近いときは字を上下へ離す */
    const close = tones.length > 1 && Math.abs(Y(tones[0]) - Y(tones[1])) < 22;
    tones.forEach((f, i) => {
      g.setLineDash([4, 4]);
      g.lineWidth = 1;
      g.strokeStyle = '#7c8894';
      g.beginPath();
      g.moveTo(0, Y(f));
      g.lineTo(right, Y(f));
      g.stroke();
      g.setLineDash([]);
      const dy = close ? (i ? -9 : 9) : 0;
      text(g, `${num(f)} Hz`, 16, Y(f) + 4 + dy, INK2, { font: font(11), halo: PANEL });
    });

    g.save();
    g.beginPath();
    g.rect(0, top - 6, right, bottom - top + 12);
    g.clip();
    const width = (l: number): number => clamp(13 * 10 ** ((l - s.loudest) / 42), 1.4, 13),
      /** 色を最も濃くする高さの差 */
      full = Math.max(0.001, Math.log(1 + mach));
    for (let i = 1; i < log.length; i++) {
      const a = log[i - 1],
        b = log[i];
      if (arrives(a, b, mach)) {
        const x = X(b.t);
        vline(x, top - 6, bottom + 6, CONE, 2);
        text(g, 'マッハコーンが届いた', x - 8, top + 12, CONE, { align: 'right', font: font(12, 600), halo: PANEL });
      }
      if (!joins(a, b)) continue;
      b.sounds.forEach((v, j) => {
        const o = a.sounds[j],
          y = Y(v.f),
          jump = s.stepped && Math.abs(Math.log(o.f / v.f)) > 0.06,
          y0 = jump ? y : Y(o.f),
          k = width(v.level),
          x0 = X(a.t) - 0.4,
          x1 = X(b.t) + 0.4,
          tone = (v.ratio > 1 ? 1 : -1) * Math.min(1, Math.abs(Math.log(v.ratio)) / full);
        g.fillStyle = pitchCss(tone, 0.45 + 0.55 * Math.min(1, k / 7));
        g.beginPath();
        g.moveTo(x0, y0 - k / 2);
        g.lineTo(x1, y - k / 2);
        g.lineTo(x1, y + k / 2);
        g.lineTo(x0, y0 + k / 2);
        g.fill();
      });
    }
    g.restore();

    g.fillStyle = EDGE;
    g.fillRect(right, top - 4, 1, bottom - top + 8);
    for (const v of log[log.length - 1]?.sounds.slice(0, 2) ?? []) {
      const y = clamp(Y(v.f), top, bottom);
      dot(g, right, y, 4.5, pitchCss(v.sign), PANEL);
      text(g, num(v.f), right + 10, y + 5, INK, { font: font(13, 700) });
    }
  }
}
