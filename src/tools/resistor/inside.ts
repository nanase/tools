/** 場面「中を見る」。上に抵抗器を切り取った回路、下に皮膜の中の原子と電子を拡大する */
import { frameOf } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import { chase } from '@lib/circuit/board/overlay';
import { snap } from '@lib/circuit/board/segments';
import { SWING } from '@lib/circuit/board/shapes';
import type { Frame, View } from '@lib/circuit/board/view';
import { C, type G } from '@lib/circuit/carrier';
import { rodDots } from './dots';
import { ampText, degText, ohmText, voltText, wattText } from './format';
import { Micro } from './micro';
import { type Film, heat, RATED, settled, spread, TA } from './model';
import { Parts } from './parts';
import { AMP, at3, type Built, br, type Chart, type Scene } from './scene';
import { COAT, OPEN, type Rod } from './shapes';

/** 温度の変化を見せるときの、時間の倍率 */
const FAST = 10;
/** 温度のグラフの長さ [s] */
const SPAN = 120;
/** 定格を超えた値の色 */
const HOT = '#ff8a70';
/** 皮膜のシート抵抗 [Ω]。溝の巻き数が見やすくなる値 */
export const SHEET = 15;
/** 電流計の端の電流 [A] */
const FULL = 0.07;
/** 電界の強さを比べるための、抵抗値 r のときの溝の巻き数。画面の幅によらない */
const turnsOf = (r: number): number => spread(50, 16, SHEET, r).g;
/** 皮膜の中の電界が最も強い設定: 10 V・150 Ω */
const STRONG = 10 / turnsOf(150);

export class Inside implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 330, 184, -18);
  built: Built | null = null;
  readonly lit = {};
  readonly off: readonly string[] = [];
  readonly turn: Record<string, number> = {};
  readonly live = true;
  readonly gain = 1900;
  readonly rate = `温度の変化は実際の ${FAST} 倍の速さ`;
  /** 電源の電圧 [V]・抵抗値 [Ω] */
  e = 5;
  r = 220;
  /** 本体の温度 [℃] */
  T = TA;
  /** 通った電荷 [C] と、温度の時計 [s] */
  private q = 0;
  private t = 0;
  private hist: [number, number][] = [];
  private micro: Micro | null = null;
  private rod: Rod | null = null;
  private film: Film = spread(50, 14, SHEET, 220);

  get i(): number {
    return this.e / this.r;
  }
  get p(): number {
    return this.e * this.i;
  }
  /** 定格電力を超えたか。端数の誤差は超えたとみなさない */
  get hot(): boolean {
    return this.p > RATED * 1.0001;
  }
  /** 皮膜の中の電界の強さ。電圧 ÷ らせんの通り道の長さに比例し、最も強い設定を 1 とする */
  get drive(): number {
    return this.e / turnsOf(this.r) / STRONG;
  }
  place(w: number): void {
    const wide = w > 700,
      top = wide ? Math.round(Math.min(330, Math.max(290, w * 0.29))) : 300,
      low = wide ? 232 : 204,
      [foot, head, T, B] = wide ? [190, -34, 26, 138] : [214, -26, 26, 152],
      f = frameOf(wide, w, top, foot, head),
      b = new Parts(f),
      /* 電源・右の線・抵抗器・電流計の位置 */
      L = wide ? 50 : 32,
      xr = snap(L, wide ? 526 : 312),
      xc = wide ? 302 : 196,
      xm = wide ? 302 : 172,
      /* 抵抗器の長さの半分と半径、穴までの長さ */
      [H, R] = wide ? [88, 27] : [62, 21],
      pad = H + 16,
      m = (T + B) / 2,
      hh = wide ? 32 : 36,
      e = hh + TAIL,
      hue = this.hot ? HOT : '#ffffff';
    this.film = spread(H * 0.86, R - 2.6, SHEET, this.r);
    b.wire('vcc', `M${L} ${m + e}V${B}H${xc - pad}`).wire(
      'gnd',
      `M${xc + pad} ${B}H${xr}V${T}H${xm + 40}M${xm - 40} ${T}H${L}V${m - e}`,
    );
    b.supply('unit', 'v', L, m, hh, 1);
    b.t('s-v', L + 9, wide ? B - 9 : B + 20, '', 'start', 'src').hue('vcc');
    b.meter('needle', xm, T, 40);
    b.read(xm + (wide ? 76 : 62), T + 26, '電流', 'amp').tint(AMP);
    this.rod = b.rod(xc, B, H, R, pad, this.film, 'vcc', 'gnd', { c: COAT.c, val: this.r });
    b.read(xc - (wide ? 124 : 60), B - (wide ? 40 : 56), ohmText(this.r), 'pw').tint(hue);
    b.read(xc + (wide ? 124 : 64), B - (wide ? 40 : 56), '温度', 'deg').tint(hue);
    b.flow([
      br(
        'i',
        [
          [xc + pad, B],
          [xr, B],
          [xr, T],
          [xm + 40, T],
        ],
        [
          [xm - 40, T],
          [L, T],
          [L, B],
          [xc - pad, B],
        ],
      ),
    ]);
    this.top = top;
    this.h = top + low;
    this.frame = f;
    this.built = {
      kit: b,
      vmax: 10,
      volts: () => ({ vcc: this.e, gnd: 0 }),
      moved: () => ({ i: this.q }),
      texts: () => ({ src: voltText(this.e), amp: ampText(this.i), pw: wattText(this.p), deg: degText(this.T) }),
    };
    if (this.micro?.w !== w) this.micro = new Micro(w, low);
  }
  /** 温度をすぐに落ち着かせる */
  settle(): void {
    this.T = settled(this.p);
    /* 開いた直後は、前から同じ温度だったものとして描く */
    if (!this.t) this.hist = [[-SPAN, this.T]];
    this.log();
  }
  /** 今の温度を記録する。時間が進んでいなければ、前の記録を置き換える */
  private log(): void {
    const { hist, t } = this;
    if (hist.length > 1 && hist[hist.length - 2][0] === t) hist.pop();
    hist.push([t, this.T]);
  }
  step(dt: number): void {
    this.q += this.i * dt;
    this.t += dt * FAST;
    this.T = heat(this.T, this.p, dt * FAST);
    this.log();
    while (this.hist.length > 1 && this.hist[1][0] < this.t - SPAN) this.hist.shift();
    this.micro?.step(dt, this.drive);
  }
  pose(dt: number): void {
    this.turn.needle = chase(this.turn.needle, (Math.min(1.03, this.i / FULL) * 2 - 1) * SWING, dt, 18);
  }
  /** 抵抗器を囲む円から、拡大図の両端へ広げる線 */
  private guide(g: G, view: View, w: number, { o }: Rod): void {
    const { top, film } = this,
      [x, y] = at3(view, w, o[0], o[1] + film.R * 0.7, o[2] + film.R * 0.7),
      r = (15 * w * view.k) / (2 * view.f.hw),
      fade = g.createLinearGradient(0, y, 0, top);
    g.save();
    g.beginPath();
    g.rect(0, 0, w, top);
    g.clip();
    fade.addColorStop(0, `${C.guide}00`);
    fade.addColorStop(1, `${C.guide}1f`);
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(0, top);
    g.lineTo(w, top);
    g.lineTo(x + r, y);
    g.fill();
    g.strokeStyle = C.guide;
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(0, top);
    g.moveTo(x + r, y);
    g.lineTo(w, top);
    g.stroke();
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
    g.restore();
  }
  over(g: G, v: View, w: number): void {
    if (!this.rod) return;
    rodDots(g, v, w, this.rod, this.film, this.q * this.gain, OPEN);
    this.guide(g, v, w, this.rod);
    this.micro?.draw(g, this.top, this.T);
    g.fillStyle = C.guide;
    g.fillRect(0, this.top - 1, w, 2);
  }
  charts(): readonly Chart[] {
    return [
      {
        kind: 'wave',
        title: '抵抗器の温度',
        now: this.t,
        span: SPAN,
        tick: 20,
        tickText: '20 秒',
        range: [0, 160],
        unit: '℃',
        traces: [{ name: '', color: '--ch1', hist: this.hist }],
        rule: [settled(RATED), `定格 ${RATED} W での温度`],
      },
      {
        kind: 'xy',
        title: '電圧と電流',
        x: [0, 10],
        y: [0, 70],
        xu: 'V',
        yu: 'mA',
        pts: [
          [0, 0],
          [10, 10000 / this.r],
        ],
        dot: [this.e, this.i * 1000],
      },
    ];
  }
}
