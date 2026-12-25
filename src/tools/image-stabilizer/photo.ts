/** 1 枚の写真。露光の途中の時刻まで光を足し込む */
import { areaIn, type Darkroom, type Spot, type Sum } from './darkroom';
import { type Axis2, FRAME, image } from './shake';
import { type Shoot, share } from './shoot';
import type { Loaded, Slides } from './slides';
import { cropOf, frameOf, levelFor, loupeOf } from './subjects';

/** 足し込む回数の上限。拡大した写真は動きが大きく写るので多い */
const MOST = { whole: 700, loupe: 1500 };
/** 動いた道のりを測るときの分け方 */
const PARTS = 200;

export class Photo {
  private sum: Sum | null = null;
  /** 足し込みを終えた時刻 [s]。まだなら −1 */
  private done = -1;
  private key = '';
  /** 足し込む回数と、いちばん大きなずれ */
  private count = 1;
  private reach = 0;

  /** @param zoom 1 なら写真の全体、大きければ被写体の一部の拡大 */
  constructor(
    private readonly lab: Darkroom,
    private readonly slides: Slides,
    readonly canvas: HTMLCanvasElement,
    private readonly zoom = 1,
  ) {}

  /** 写す範囲の高さと幅の比を、写真の全体の比で割ったもの。拡大は正方形なので、写真の割合では縦が横の 3/2 倍になる */
  private get tall(): number {
    return this.zoom > 1 ? FRAME[0] / FRAME[1] : 1;
  }
  /** 時刻 q の像の位置。カメラが右を向くと、景色は写真の中で左へ動く */
  private spot(s: Shoot, q: number): Spot {
    const { zoom } = this,
      [x, y] = share(image(s.run, s.f, q, s.on)),
      [go] = share([s.flow(q), 0]),
      up = (y * zoom) / this.tall;
    return [x * zoom, up, (x - go) * zoom, up];
  }
  /** 露光の間の道のりから、足し込む回数を決める。像が 1 画素ほど動くごとに 1 回 */
  private plan(s: Shoot, w: number): void {
    const far = { still: 0, go: 0, reach: 0 };
    let p = this.spot(s, 0);
    const step = (a: Axis2, b: Axis2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (let i = 0; i <= PARTS; i++) {
      const c = this.spot(s, (s.te * i) / PARTS);
      far.still += step([c[0], c[1]], [p[0], p[1]]);
      far.go += step([c[2], c[3]], [p[2], p[3]]);
      far.reach = Math.max(far.reach, ...c.map(Math.abs));
      p = c;
    }
    const len = Math.max(far.still, s.subject.speed ? far.go : 0) * w;
    this.count = Math.max(1, Math.min(this.zoom > 1 ? MOST.loupe : MOST.whole, Math.ceil(len * 1.1)));
    this.reach = far.reach;
  }

  /** 時刻 t まで露光した写真を、w × h の画素で出す。t が戻るか条件が変われば撮り直す。返すのは、もとの写真の読み込みの状態 */
  draw(s: Shoot, t: number, w: number, h: number): Loaded {
    const { lab, zoom } = this;
    if (!lab.usable || w < 2 || h < 2) return 'ready';
    const key = [s.id, s.subject.id, s.f, s.te, s.on, w, h].join(),
      end = Math.max(0, Math.min(s.te, t));
    if (key !== this.key) {
      this.key = key;
      this.done = -1;
      this.plan(s, w);
    }
    if (end === this.done) return 'ready';
    const { subject } = s,
      { tall } = this,
      area = zoom > 1 ? loupeOf(subject, s.f, zoom) : frameOf(subject, s.f),
      level = levelFor(subject, area, tall, this.reach),
      slide = this.slides.get(subject, level);
    if (typeof slide === 'string') return slide;
    if (this.sum && (this.sum.w !== w || this.sum.h !== h)) {
      lab.free(this.sum);
      this.sum = null;
    }
    this.sum ??= lab.sheet(w, h);
    if (end < this.done || this.done < 0) {
      lab.clear(this.sum);
      this.done = -1;
    }
    const unit = s.te / this.count,
      spots: Spot[] = [];
    for (let k = this.done < 0 ? 0 : Math.floor(this.done / unit) + 1; k <= Math.floor(end / unit); k++)
      spots.push(this.spot(s, k * unit));
    if (spots.length)
      lab.expose(this.sum, { slide, area: areaIn(cropOf(subject, level), area, tall), glow: subject.glow ?? 0 }, spots);
    this.done = end;
    lab.print(this.sum, this.canvas);
    return 'ready';
  }
}
