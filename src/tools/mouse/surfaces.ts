/** 作った面の模様を覚えておく。画面を止めないよう Worker で作り、Worker を使えないときはその場で作る */
import { MATS, type Mat, makeSurface, type Surface } from './surface';

export class Surfaces {
  private readonly made = new Map<Mat, Surface>();
  private readonly waits = new Map<Mat, ((s: Surface) => void)[]>();
  private worker: Worker | null = null;

  constructor(spawn: () => Worker) {
    try {
      const w = spawn();
      this.worker = w;
      w.onmessage = (e: MessageEvent<Surface>) => this.put(e.data);
      w.onerror = (e) => {
        e.preventDefault();
        w.terminate();
        this.worker = null;
        for (const m of [...this.waits.keys()]) this.put(makeSurface(m));
      };
    } catch {
      this.worker = null;
    }
  }

  private put(s: Surface): void {
    if (!this.made.has(s.mat)) this.made.set(s.mat, s);
    const got = this.made.get(s.mat) ?? s,
      list = this.waits.get(s.mat) ?? [];
    this.waits.delete(s.mat);
    for (const f of list) f(got);
    /* 全部できたら Worker は要らない */
    if (this.made.size === MATS.length) {
      this.worker?.terminate();
      this.worker = null;
    }
  }

  get(m: Mat): Promise<Surface> {
    const s = this.made.get(m);
    if (s) return Promise.resolve(s);
    return new Promise((done) => {
      const list = this.waits.get(m);
      if (list) {
        list.push(done);
        return;
      }
      this.waits.set(m, [done]);
      if (this.worker) this.worker.postMessage(m);
      else this.put(makeSurface(m));
    });
  }

  /** 残りの面を先に作っておく。選んだときに待たせないため。Worker がなければ、選ばれるまで作らない */
  warm(): void {
    if (this.worker) for (const m of MATS) void this.get(m);
  }
}
