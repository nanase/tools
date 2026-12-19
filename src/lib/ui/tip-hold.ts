/**
 * 指で押し続けてアイコンのボタンの名前を出す操作の決まり（bubble.ts の initTips が使う。DOM に触れない）。
 * 押して TIP_PRESS だけ動かずにいたら名前を出す。名前を出した押し方では、指を離したあとの click を 1 回だけ止める
 * （名前を読むために押しただけで、ボタンの操作は走らせない）。8 px より動かしたら出さない（スクロールやドラッグ）
 */

/** 動かしたとみなす距離 [px] */
const MOVE = 8;
/** 名前を出したあとの click を止める間 [ms]。これを過ぎた click は止めない（ブラウザが click を出さなかったとき） */
const CLICK_WINDOW = 800;

export class TipHold {
  private x = 0;
  private y = 0;
  /** 押している間 */
  private down = false;
  /** この押し方で名前を出した */
  private shown = false;
  /** 止める click の期限（時刻 [ms]）。0 なら止めない */
  private eat = 0;

  /** 指で押した */
  press(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.down = true;
    this.shown = false;
  }

  /** 指が動いた。動かしたとみなしたら true（名前を出すのをやめる） */
  move(x: number, y: number): boolean {
    if (!this.down || this.shown) return false;
    if (Math.hypot(x - this.x, y - this.y) <= MOVE) return false;
    this.down = false;
    return true;
  }

  /** 押し続けた時間が来た。名前を出すなら true */
  due(): boolean {
    if (!this.down) return false;
    this.shown = true;
    return true;
  }

  /** 指を離した（now は時刻 [ms]）。名前を出していたら true（吹き出しを少し残す） */
  lift(now: number): boolean {
    const shown = this.down && this.shown;
    this.down = false;
    this.shown = false;
    this.eat = shown ? now + CLICK_WINDOW : 0;
    return shown;
  }

  /** 取り消された（スクロールが始まったなど）。click は来ないので止めない */
  cancel(): boolean {
    const shown = this.down && this.shown;
    this.down = false;
    this.shown = false;
    this.eat = 0;
    return shown;
  }

  /** click が来た（now は時刻 [ms]）。止めるなら true。止めるのは 1 回だけ */
  click(now: number): boolean {
    const eat = this.eat > 0 && now <= this.eat;
    this.eat = 0;
    return eat;
  }
}
