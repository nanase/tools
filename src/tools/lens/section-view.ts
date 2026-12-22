/** 断面図の光を canvas に描く。光線を毎フレーム少しずつ足し込み、決めた本数で止める。図が変わったら足し込みをやり直す */
import { pixelRatio } from '@lib/gfx/canvas';
import { perfNow } from '@lib/num/clock';
import { LightBuffer } from '@lib/optics/light-buffer';
import { frameLoop } from '@lib/ui/frame-loop';
import { type SecLight, SectionTracer } from './section-light';

/** 1 回に足す光線の数・止める数（光束ごと） */
const N = 200,
  TOTAL = 200000;
/** 1 フレームで足し込みに使う時間 [ms] */
const BUDGET = 7;

export class SectionView {
  private readonly buf = new LightBuffer();
  private readonly ctx: CanvasRenderingContext2D | null;
  private tracer: SectionTracer | null = null;
  private dpr = 1;
  private visible = true;
  private readonly loop = frameLoop(() => this.frame(), { maxDt: Number.POSITIVE_INFINITY });

  /** onCount には、足し込んだ光線の数（光束の合計）を渡す */
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly onCount: (n: number) => void,
  ) {
    this.ctx = cv.getContext('2d');
    new ResizeObserver(() => this.restart()).observe(cv);
    new IntersectionObserver((es) => {
      this.visible = es[es.length - 1].isIntersecting;
      if (this.visible) this.loop.start();
    }).observe(cv);
  }

  set(L: SecLight): void {
    this.tracer = new SectionTracer(L);
    this.buf.clear();
    this.loop.start();
  }

  /** 大きさが変わったら、画素の数を合わせてやり直す */
  private restart(): void {
    if (this.tracer && this.cv.clientWidth && this.width() !== this.cv.width) this.set(this.tracer.L);
  }
  private width(): number {
    return Math.round(this.cv.clientWidth * pixelRatio(2));
  }

  private frame(): boolean {
    const { tracer, ctx, cv, buf } = this;
    if (!tracer || !ctx || !this.visible || !cv.clientWidth) return false;
    const { L } = tracer,
      W = this.width(),
      H = Math.round((W * L.h) / L.w);
    if (cv.width !== W || cv.height !== H || !buf.img) {
      cv.width = W;
      cv.height = H;
      this.dpr = W / cv.clientWidth;
      buf.resize(ctx, W, H);
    }
    const t0 = perfNow();
    do tracer.pass(buf, N, W / L.w, 0.6 * this.dpr);
    while (tracer.count < TOTAL && perfNow() - t0 < BUDGET);
    buf.present(ctx, tracer.scale);
    this.onCount(tracer.count * L.beams.length);
    return tracer.count < TOTAL;
  }
}
