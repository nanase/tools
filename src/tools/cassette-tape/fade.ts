/** 前の図を、新しい図の上へ重ねて消していく。位置や変化が飛ぶときに、流さずに替えるため */
const TIME = 0.7;

export class Fade {
  private readonly shots: { cv: HTMLCanvasElement; old: HTMLCanvasElement }[];
  private k = 0;
  constructor(cvs: readonly HTMLCanvasElement[]) {
    this.shots = cvs.map((cv) => ({ cv, old: document.createElement('canvas') }));
  }
  /** 今の図をコピーする。新しい図を描く前に呼ぶ。消える途中なら、重なった見た目のままコピーする */
  start(): void {
    for (const { cv, old } of this.shots) {
      old.width = cv.width;
      old.height = cv.height;
      old.getContext('2d')?.drawImage(cv, 0, 0);
    }
    this.k = 1;
  }
  get on(): boolean {
    return this.k > 0;
  }
  step(dt: number): void {
    this.k = Math.max(0, this.k - dt / TIME);
  }
  /** 新しい図を描いた後に、写した図を重ねる */
  lay(): void {
    if (!this.on) return;
    for (const { cv, old } of this.shots) {
      const g = cv.getContext('2d');
      if (!g) continue;
      g.save();
      g.resetTransform();
      g.globalAlpha = this.k * this.k * (3 - 2 * this.k);
      g.drawImage(old, 0, 0, cv.width, cv.height);
      g.restore();
    }
  }
}
