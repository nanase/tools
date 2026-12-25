/**
 * 視点と面の表示の移り変わり。「画面の視点 → 光源の位置 → 深度の記録 → 記録と比べて決めた影」を順に見せる。
 * 時間だけで決まり、画面には触れない
 */
export type Place = 'cam' | 'light';
/** 面の表示: 通常・光が届く面・深度 */
export type Show = '0' | '1' | '2';
interface Step {
  at: Place;
  show: Show;
  /** 着いてから次へ進むまで [秒] */
  hold: number;
  /** 画素の粗さが見えない細かいシャドウマップで描くか */
  fine?: true;
}
export const STEPS: readonly Step[] = [
  { at: 'cam', show: '0', hold: 1.4, fine: true },
  { at: 'light', show: '0', hold: 2.2, fine: true },
  { at: 'light', show: '2', hold: 2.4 },
  { at: 'cam', show: '2', hold: 3.2 },
  { at: 'cam', show: '0', hold: 0 },
];
/** 光源の位置へ動く時間・戻る時間・表示を溶かす時間 [秒] */
const GO = 2.6,
  BACK = 2.2,
  FADE = 0.7;
const near = (v: number, to: number, d: number): number => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));

export class Tour {
  at: Place = 'cam';
  show: Show = '0';
  /** 視点の進み。0 が画面の視点、1 が光源の位置 */
  t = 0;
  /** 「光が届く面」「深度」の濃さ */
  fade: [number, number] = [0, 0];
  private i = -1;
  private wait = 0;

  /** 順に見せている途中か */
  get on(): boolean {
    return this.i >= 0;
  }
  /** 細かいシャドウマップで描くか。物に隠れた面だけが影になる所を先に見せ、粗さは深度の記録から見せる */
  get fine(): boolean {
    return this.on && STEPS[this.i].fine === true;
  }
  /** 視点が動いているか */
  get moving(): boolean {
    return this.t !== this.goal;
  }
  private get goal(): number {
    return this.at === 'light' ? 1 : 0;
  }
  /** 初めから順に見せる */
  play(): void {
    this.enter(0);
  }
  stop(): void {
    this.i = -1;
  }
  private enter(i: number): void {
    const s = STEPS[i];
    this.i = i;
    this.at = s.at;
    this.show = s.show;
    this.wait = s.hold;
  }
  /** 途中を飛ばして、行き先へ着いた状態にする */
  jump(): void {
    this.t = this.goal;
    this.fade = [this.show === '1' ? 1 : 0, this.show === '2' ? 1 : 0];
  }
  /** dt 秒だけ進める。まだ動くものがあれば true */
  step(dt: number): boolean {
    this.t = near(this.t, this.goal, dt / (this.goal ? GO : BACK));
    const to = [this.show === '1' ? 1 : 0, this.show === '2' ? 1 : 0];
    this.fade = [near(this.fade[0], to[0], dt / FADE), near(this.fade[1], to[1], dt / FADE)];
    const still = !this.moving && this.fade[0] === to[0] && this.fade[1] === to[1];
    if (this.on && still) {
      this.wait -= dt;
      if (this.wait <= 0) {
        if (this.i + 1 < STEPS.length) this.enter(this.i + 1);
        else this.stop();
      }
    }
    return this.on || !still;
  }
  /** 今の状態を 1 句で説明する */
  get caption(): string {
    if (this.moving) return this.goal ? '光源の位置へ移動中' : '画面の視点へ移動中';
    if (this.goal) return this.show === '2' ? '光源からの深度を記録' : '隠れた面が影になる';
    return this.show === '2' ? '記録した深度より奥の面が影' : '';
  }
}
