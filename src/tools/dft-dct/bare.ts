/**
 * 図だけの表示。動画の画面と同じで、マウスを動かすか画面を押すと操作が出て、しばらく触らなければ消える。
 * 全画面の開け閉めは lib/ui/fullscreen.ts に任せる
 */

/** 触るのをやめてから、操作を消すまでの時間（ミリ秒） */
const REST = 2600;
/** 指がこれより動いたら、押したのではなくなぞったとみなす（CSS の画素） */
const SLIP = 10;

export class Bare {
  /** 図だけを出している */
  on = false;
  /** 操作を出している */
  awake = false;
  private timer = 0;
  private last = '';
  /** 指を置いた所。操作が出ているときに動かさず離したら消す */
  private tap: { x: number; y: number } | null = null;
  /** 操作を出すために押した。指の下に出てきたボタンまで押したことにしない */
  private waking = false;

  constructor(
    private readonly root: HTMLElement,
    /** 押しても操作を消さない所 */
    private readonly keep: (at: Node) => boolean,
    private readonly onChange: () => void,
  ) {
    root.addEventListener('pointermove', (e) => {
      /* 操作が消えると、マウスが止まっていても同じ位置のイベントが来る */
      const at = `${e.clientX},${e.clientY}`;
      if (!this.on || at === this.last) return;
      this.last = at;
      if (this.tap && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) > SLIP) this.tap = null;
      if (e.pointerType === 'mouse' || !this.tap) this.wake();
    });
    root.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      this.waking = !this.awake;
      this.tap =
        e.pointerType !== 'mouse' && this.awake && !this.keep(e.target as Node) ? { x: e.clientX, y: e.clientY } : null;
      this.wake();
    });
    root.addEventListener('pointerup', () => {
      if (this.on && this.tap) this.sleep();
      this.tap = null;
    });
    root.addEventListener(
      'click',
      (e) => {
        if (!this.on || !this.waking) return;
        this.waking = false;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
    root.addEventListener('keydown', () => {
      this.waking = false;
      if (this.on) this.wake();
    });
  }

  enter(): void {
    this.on = true;
    this.root.classList.add('dct-bare');
    this.wake();
  }
  leave(): void {
    if (!this.on) return;
    this.on = false;
    clearTimeout(this.timer);
    this.awake = false;
    this.root.classList.remove('dct-bare', 'dct-awake');
    this.onChange();
  }
  private wake(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.sleep(), REST);
    this.show(true);
  }
  private sleep(): void {
    clearTimeout(this.timer);
    this.show(false);
  }
  private show(v: boolean): void {
    if (this.awake === v) return;
    this.awake = v;
    this.root.classList.toggle('dct-awake', v);
    this.onChange();
  }
}
