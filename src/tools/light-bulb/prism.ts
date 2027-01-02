/** 「光のスペクトル」の図。電球の光をプリズムで分け、3 本の温度計で温度の上がり方を比べる */
import { fitContext } from '@lib/gfx/canvas';
import { text } from '@lib/gfx/figure-marks';
import { clamp } from '@lib/num/clamp';
import type { FigureNotes, Pt, Spot } from '@lib/ui/figure-notes';
import {
  type Bench,
  beamOf,
  drawLight,
  drawOptics,
  drawRanges,
  drawThermos,
  layout,
  type Thermo,
  uOf,
  xOf,
} from './bench';
import { Camera, reach } from './camera';
import { LAMPS } from './lamp';
import { shapeOf } from './shape';
import { CELLS_WIDE, placeOf, reading } from './spectrum';
import type { State } from './state';
import type { BulbView, Look } from './view';
import { gasNote } from './words';
import type { Paper } from './zoom';

/** 温度計を初めに置く波長 [nm]。青・赤・赤外線 */
const START = [460, 630, 1050] as const;
/** 温度計の温度が近づく速さの目安 [s] */
const LAG = 0.7;
/** 温度計をつかめる横の幅と、数値の側へ広げる高さ [px] */
const GRAB = 34;
const ABOVE = 46;
/** 赤外線の目印を置く位置と、温度計の目印との間に空ける横の距離 [px] */
const IR_AT = 0.8;
const APART = 26;
const LOOK: Look = { expo: 4, amb: 0.45, light: 0.06, bloom: 0.75, glass: 1 };

/** 温度計の目印の横の位置。赤外線の目印（ir）と重なるときは、外側へずらす */
export const clearOf = (x: number, ir: number): number =>
  Math.abs(x - ir) < APART ? ir + (x < ir ? -APART : APART) : x;

export class Prism {
  readonly thermos: Thermo[];
  /** 選んでいる温度計と、つかんでいる温度計の番号 */
  picked = 2;
  private held = -1;
  /** つかんだ位置と温度計の中心との差 [px] */
  private off = 0;
  private ir = false;
  private b: Bench = layout({ x: 0, y: 0, w: 1, h: 1 });
  private readonly cam = new Camera();
  /** 最後に描いた光の条件 */
  private drawn = '';
  private readonly row: CanvasRenderingContext2D | null;

  constructor(
    private readonly st: State,
    /** WebGL を使えなければ null */
    private readonly view: () => BulbView | null,
    private readonly lit: HTMLCanvasElement,
  ) {
    this.thermos = START.map((nm) => {
      const u = placeOf(nm);
      return { u, t: reading(u, st.F.mid) };
    });
    const cv = document.createElement('canvas');
    cv.width = CELLS_WIDE;
    cv.height = 1;
    this.row = cv.getContext('2d');
  }

  infrared(on: boolean): void {
    this.ir = on;
  }
  /** 温度計の温度を dt 秒だけ進める。still なら途中を省く。まだ変わっている間は true */
  advance(dt: number, still: boolean): boolean {
    let moving = false;
    for (const q of this.thermos) {
      const to = reading(q.u, this.st.F.mid);
      if (still || Math.abs(to - q.t) < 0.005) q.t = to;
      else {
        q.t += (to - q.t) * (1 - Math.exp(-dt / LAG));
        moving = true;
      }
    }
    return moving;
  }

  draw({ w, h, dpr, A, over }: Paper, notes: FigureNotes, font: { sans: string; mono: string }): void {
    const { st } = this;
    const b = layout(A);
    this.b = b;
    this.drawLamp(b, w, h, dpr, A.h);
    over.clearRect(0, 0, w, h);
    drawOptics(over, b);
    drawRanges(over, b, font.sans);
    drawThermos(over, b, this.thermos, this.picked, { w, font: font.mono });
    if (!st.usual) {
      const slim = w < 560;
      text(over, gasNote(st.gas), A.x + (slim ? 98 : 112), slim ? 30 : 19, 13, 'left');
    }
    notes.place(this.spots(b, A.x + A.w));
    notes.paint(over);
  }
  private drawLamp(b: Bench, w: number, h: number, dpr: number, high: number): void {
    const { st } = this;
    const s = shapeOf(st.kind);
    const size = (b.slim ? 0.27 : 0.52) * (st.kind === 'mini' ? 0.68 : 1);
    const pose = { to: s.focus, dist: reach(1, ((s.h / size) * h) / high, w / h), yaw: 0.35, pitch: 0.05 };
    this.cam.aim(pose, w, h, [(b.bulb[0] / w) * 2 - 1, 1 - (b.bulb[1] / h) * 2], s.h * 4);
    this.view()?.draw(st.kind, this.cam, (u) => st.F.at(u), dpr, LOOK);

    /* 分けた光は、温度計を動かすだけのときは変わらないので描き直さない */
    const T = st.F.mid;
    const beam = beamOf(st.F.budget().lm / LAMPS[st.kind].usual.lm);
    const now = [T, beam, w, h, dpr, b.bulb, b.x1, this.ir].join();
    if (now === this.drawn) return;
    this.drawn = now;
    const g = fitContext(this.lit, w, h, dpr);
    if (g && this.row) drawLight(g, b, { w, h, dpr, T, beam, ir: this.ir }, this.row);
  }
  private spots(b: Bench, right: number): Spot[] {
    const [, by] = b.bulb;
    const x = xOf(b, this.thermos[this.picked].u);
    /* 幅 360 未満では、目印のボタンどうしが重ならないように離す */
    const tight = right < 360;
    const ir: Pt = [xOf(b, IR_AT) + (tight ? 9 : 0), b.y];
    return [
      {
        id: 'slit',
        at: b.slim ? [b.slit + 62, by - b.tall - 12] : [b.slit, by - b.tall - 16],
        to: [b.slit, by - 5],
        dot: [b.slit, by - b.tall * 0.5],
      },
      {
        id: 'prism',
        /* 幅 360 未満では、温度の数値に重ならないよう少し上げる */
        at: [b.prism + (b.slim ? 74 : 84), by - b.side * (b.slim ? 0.2 : 0.62) - (tight ? 9 : 0)],
        to: [b.prism + b.side * 0.12, by - b.side * 0.12],
        dot: [b.prism + b.side * 0.06 + (tight ? 4 : 0), by - b.side * 0.1],
      },
      { id: 'ir', at: ir, dot: ir, plain: true },
      {
        id: 'thermo',
        at: [Math.min(right - 40, x + 66), b.y - b.tube * 0.62],
        to: [x + 8, b.y - b.tube * 0.5],
        dot: [clearOf(x, ir[0]), b.y + (b.slim ? 21 : 24)],
      },
    ];
  }

  /** 点 p に最も近い、幅 d 以内の温度計の番号。なければ -1 */
  private nearest([x, y]: Pt, d: number): number {
    if (y <= this.b.y - this.b.tube - ABOVE) return -1;
    const far = this.thermos.map((q) => Math.abs(x - xOf(this.b, q.u)));
    const near = Math.min(...far);
    return near < d ? far.indexOf(near) : -1;
  }
  /** 温度計をつかむ。スクリーンの上なら、選んでいる温度計をそこへ動かしてつかむ */
  grab(p: Pt): void {
    const { b, thermos } = this;
    let i = this.nearest(p, GRAB);
    if (i < 0 && Math.abs(p[1] - b.y) < b.deep) {
      i = this.picked;
      thermos[i].u = uOf(b, p[0]);
    }
    this.held = i;
    if (i < 0) return;
    this.picked = i;
    this.off = xOf(b, thermos[i].u) - p[0];
  }
  drag(p: Pt): void {
    if (this.held >= 0) this.thermos[this.held].u = uOf(this.b, p[0] + this.off);
  }
  release(): void {
    this.held = -1;
  }
  /** つかめる温度計の上か */
  over(p: Pt): boolean {
    return p[1] < this.b.y + this.b.deep && this.nearest(p, 24) >= 0;
  }
  /** キーの操作。使わないキーなら false */
  key(k: string): boolean {
    if (/^[123]$/.test(k)) {
      this.picked = Number(k) - 1;
      return true;
    }
    const d = { ArrowLeft: -0.01, ArrowRight: 0.01 }[k];
    if (!d) return false;
    const q = this.thermos[this.picked];
    q.u = clamp(q.u + d, 0, 1);
    return true;
  }
}
