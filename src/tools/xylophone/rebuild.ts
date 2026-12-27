/** 重い準備を小分けに進める。進めている間に頼み直されたら、終わってからもう一度だけ始める */

/** 続けて進める時間 [ms]。これを超えたら、図と音の処理に譲る */
const SLICE = 6;
export class Rebuild {
  private going = false;
  private again = false;
  /** job は準備の手順、note は進行中かどうかを伝える関数 */
  constructor(
    private readonly job: () => Generator<void, void>,
    private readonly note: (on: boolean) => void,
  ) {}
  request(): void {
    if (this.going) {
      this.again = true;
      return;
    }
    this.going = true;
    this.note(true);
    this.step(this.job());
  }
  private step(g: Generator<void, void>): void {
    const until = performance.now() + SLICE;
    while (performance.now() < until)
      if (g.next().done) {
        this.going = false;
        if (this.again) {
          this.again = false;
          this.request();
        } else this.note(false);
        return;
      }
    setTimeout(() => this.step(g), 0);
  }
}
