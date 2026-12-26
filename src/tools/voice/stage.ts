/** 口の図の 2 枚のキャンバス（空気の色と横顔）。色は目で追えるように時間をならす */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { watchGL } from '@lib/gfx/context-loss';
import { $, setText } from '@lib/ui/dom';
import { AirGL } from './air-gl';
import { isDark } from './dark';
import { BOX, drawFig, NOSE_DIR, NOSTRIL, palOf } from './figure';
import { Flow } from './flow';
import { type Head, toPx, type View } from './head';
import { PORT } from './solve';
import { N } from './tract';

export interface Look {
  h: Head;
  /** 鼻への道の開き（0〜1） */
  nose: number;
  /** 声帯のすき間（0〜1）と様子 */
  gap: number;
  say: string;
  /** 場所ごとの空気の揺れと、唇・鼻から出る音の強さ（ならす前）。null なら前のまま */
  air: { in: ArrayLike<number>; lip: number; nose: number } | null;
  /** 子音の息を描くか */
  breath: boolean;
}
/** 色が濃くなる速さと薄くなる速さ [秒]。1 秒に何度も明滅しないように、薄くなる側をゆっくりにする */
const UP = 0.15,
  DOWN = 0.6;

export class Stage {
  readonly flow = new Flow();
  private readonly el = $('#vo-stage');
  private readonly cvA = $<HTMLCanvasElement>('#vo-air');
  private readonly cvH = $<HTMLCanvasElement>('#vo-head');
  private gl: AirGL | null = null;
  private view: View = { k: 1, x: 0, y: 0 };
  private dpr = 1;
  private readonly lv = new Float32Array(N + 1);
  private lip = 0;
  private nose = 0;
  private set = false;

  constructor() {
    const say = (s: string): void => setText('#vo-gl', s),
      watch = watchGL(
        this.cvA,
        { lost: () => say('図の空気の色を表示できません。ページを読み込み直してください。'), text: say },
        {
          kept: () => false,
          stop: () => {
            this.gl = null;
          },
        },
      );
    try {
      this.gl = new AirGL(this.cvA);
    } catch (e) {
      watch.fail(e, 'このブラウザでは、図の空気の色を表示できません。');
    }
  }
  get root(): HTMLElement {
    return this.el;
  }
  fit(): void {
    const w = this.el.clientWidth,
      h = this.el.clientHeight,
      d = pixelRatio(2),
      /* 小さい画面では、凡例を図の下に置く */
      room = h - (w < 520 ? 30 : 0),
      k = Math.min(w / (BOX.right - BOX.left), room / (BOX.top - BOX.bottom));
    this.dpr = d;
    for (const c of [this.cvA, this.cvH]) resizeCanvas(c, w, h, d, 1);
    this.view = {
      k: k * d,
      x: (w / 2 - ((BOX.left + BOX.right) / 2) * k) * d,
      y: (room / 2 + ((BOX.top + BOX.bottom) / 2) * k) * d,
    };
  }
  /** 目標の強さへ近づける。まだ動いていれば true */
  private calm(a: NonNullable<Look['air']>, dt: number): boolean {
    let most = 0;
    const go = (x: number, to: number): number => {
      const y = x + (to - x) * (this.set ? 1 - Math.exp(-dt / (to > x ? UP : DOWN)) : 1);
      most = Math.max(most, Math.abs(to - y));
      return y;
    };
    for (let i = 0; i <= N; i++) this.lv[i] = go(this.lv[i], a.in[i]);
    this.lip = go(this.lip, a.lip);
    this.nose = go(this.nose, a.nose);
    this.set = true;
    return most > 2e-3;
  }
  /** 描く。色がまだ変わっている途中なら true */
  draw(o: Look, dt: number): boolean {
    const { view: v, gl, lv } = this,
      { h } = o,
      dark = isDark(),
      busy = o.air ? this.calm(o.air, dt) : false,
      g = this.cvH.getContext('2d');
    if (g) {
      g.clearRect(0, 0, this.cvH.width, this.cvH.height);
      drawFig(g, { h, v, nose: o.nose, np: lv[PORT], gap: o.gap, dark, px: 13 * this.dpr, say: o.say });
      if (o.breath) {
        g.save();
        g.translate(v.x, v.y);
        g.scale(v.k, -v.k);
        g.lineCap = 'round';
        this.flow.draw(g, h, dark ? '#5fe0d2' : '#07776f', dark ? 'rgb(0 0 0 / .6)' : 'rgb(255 255 255 / .85)');
        g.restore();
      }
    }
    if (gl) {
      gl.clear();
      gl.outside(
        toPx(v, [(h.out[N][0] + h.inn[N][0]) / 2, (h.out[N][1] + h.inn[N][1]) / 2]),
        v.k,
        1.1 * this.lip,
        [1, 0],
      );
      if (this.nose > 0.03) gl.outside(toPx(v, NOSTRIL), v.k, 0.8 * this.nose, NOSE_DIR);
      gl.inside(
        h.out.map((p) => toPx(v, p)),
        h.inn.map((p) => toPx(v, p)),
        lv,
        palOf(dark).hole,
      );
    }
    return busy;
  }
}
