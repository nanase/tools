/** 歌口の断面の拡大（recorder.astro の #rc-zoom）。その場で計算した息の流れを、笛の断面に重ねる */
import { $, setText } from '@lib/ui/dom';
import { BODY } from './body';
import { BOX, Fluid } from './fluid';
import { speedOf } from './flute';
import { WINDOW } from './shape';
import { RecorderView } from './solid';
import type { Tone } from './tone';

const WIDE = BOX.x1 - BOX.x0;
/** 1 秒に流れを進める段の数と、描画が間に合わない端末で減らすときの下限、1 フレームで進める上限 */
const RATE = 360,
  SLOWEST = 120,
  MOST = 9;
/** 1 フレームがこれより長い [s] と、間に合っていないとみなす。その長さのフレームが続いたら段の数を減らす */
const LATE = 0.03,
  LATES = 20;

export class Zoom {
  private readonly el = $('#rc-zoom');
  private readonly wood: RecorderView;
  private readonly flow: Fluid;
  /** 管の中の空気の行き来の位相・大きさ・ならした息 [Pa] */
  private phase = 0;
  private amp = 0;
  private p = 0;
  private seen = true;
  private wide = 0;
  /** 進め残した段の数 */
  private rest = 0;
  private rate = RATE;
  private late = 0;

  /** wake は、図が画面に入ったとき */
  constructor(wake: () => void) {
    this.wood = new RecorderView(
      $<HTMLCanvasElement>('#rc-wood'),
      {
        cx: (BOX.x0 + BOX.x1) / 2,
        cy: (BOX.y0 + BOX.y1) / 2,
        s: 1,
        el: 0,
        cut: [-Math.PI / 2, Math.PI / 2],
      },
      false,
    );
    this.flow = new Fluid($<HTMLCanvasElement>('#rc-flow'), innerWidth < 620 ? 10 : 12);
    new IntersectionObserver((e) => {
      this.seen = e[e.length - 1].isIntersecting;
      if (this.seen) wake();
    }).observe(this.el);
  }
  async init(): Promise<void> {
    await Promise.all([this.wood.init(), this.flow.init()]);
  }
  /** 描くのをやめる */
  stop(): void {
    this.wood.stop();
    this.flow.stop();
  }
  get canvases(): HTMLCanvasElement[] {
    return [this.wood.cv, this.flow.cv];
  }
  /** 図の大きさに合わせて、縮尺と文字の位置を決める */
  private place(): void {
    const w = this.el.clientWidth,
      s = w / WIDE;
    if (w === this.wide) return;
    this.wide = w;
    this.wood.view = { ...this.wood.view, s };
    for (const e of this.el.querySelectorAll<HTMLElement>('.rc-t')) {
      e.style.left = `${((Number(e.dataset.x) - BOX.x0) / WIDE) * 100}%`;
      e.style.top = `${(BOX.y1 - Number(e.dataset.y)) * s}px`;
    }
    /* 引き出し線の長さ */
    const edge = $('.rc-edge', this.el),
      way = $('.rc-way', this.el);
    edge.style.setProperty(
      '--rc-l',
      `${Math.max(0, (Number(edge.dataset.x) - WINDOW - 0.5) * s - edge.clientWidth / 2 - 5)}px`,
    );
    way.style.setProperty('--rc-l', `${Math.max(0, (Number(way.dataset.y) - 7.6) * s - way.clientHeight / 2 - 2)}px`);
  }
  /** 1 フレーム描く。f は鳴っている高さ、a は窓の空気の速さの振れ幅 [m/s]、p は息 [Pa]（0 なら止まっていく） */
  draw(t: Tone, f: number, a: number, p: number, dt: number): void {
    if (!this.seen) return;
    this.place();
    this.p += (p - this.p) * 0.15;
    const u = speedOf(this.p),
      /* 格子の上の噴流の速さ。速すぎると計算が粗くなるので、実際の速さの差を縮める */
      jet = p > 0 || this.p > 2 ? 2.6 + 1.5 * Math.min(1, u / 32) : 0,
      swing = f ? Math.min(0.42, (a / Math.max(u, 1)) * 0.62) : 0,
      /* 息が窓を渡る時間と空気の行き来の周期の比（ストローハル数）を、実際の笛とそろえる */
      strouhal = f && u ? (f * (WINDOW / 1000)) / u : 0,
      turn = (2 * Math.PI * strouhal * jet) / (WINDOW * (this.flow.nx / WIDE));
    this.amp += (swing - this.amp) * 0.1;
    this.late = dt > LATE ? this.late + 1 : Math.max(0, this.late - 1);
    if (this.late > LATES) {
      this.late = 0;
      this.rate = Math.max(SLOWEST, this.rate / 1.5);
    }
    this.rest = Math.min(MOST, this.rest + dt * this.rate);
    for (; this.rest >= 1; this.rest--) {
      this.phase += turn;
      this.flow.step(jet, (this.amp * jet * Math.sin(this.phase) * WINDOW) / 14, (jet * 0.5) / 14);
    }
    this.flow.show();
    this.wood.draw(BODY.b, t.open, null, dt);
    const slow = turn ? Math.round((f * 2 * Math.PI) / (turn * this.rate) / 10) * 10 : 0;
    setText('#rc-slow', slow ? `実際の 1/${slow} の速さ` : '');
  }
}
