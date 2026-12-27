/**
 * 「しくみ」パネル（#how-cv）: 工程のカードと大きな図を HowPlayer で順に動かす。図の描き方はページが決める。
 * 工程のカードと再生バーの要素（#how-*）は、ページが手書きして id を合わせる（lib/ui/how-player.ts の HowPlayer）。毎フレーム draw() を呼ぶ。固定の id を使うので、1 ページに 1 本だけ置く
 */
import { $ } from './dom';
import { HowPlayer } from './how-player';
import { RM } from './motion';

export interface StoryHowOpts {
  /** 工程の名前と一言の説明 */
  steps: readonly (readonly [string, string])[];
  /** 1 工程の長さと、最後に止まっている長さ [s] */
  dura: number;
  hold: number;
  captions: readonly string[];
  /** 大きな図を描く。st は工程の番号、u は工程の中の進み（0〜1） */
  drawStory: (c: HTMLCanvasElement, st: number, u: number) => void;
  /** 工程のカードの小さな図を描く。tm は時刻 [s] */
  drawThumb: (c: HTMLCanvasElement, i: number, tm: number) => void;
}

export class StoryHow {
  readonly how: HowPlayer;
  private readonly cv = $<HTMLCanvasElement>('#how-cv');
  private readonly thumbs: HTMLCanvasElement[];

  constructor(private readonly o: StoryHowOpts) {
    this.how = new HowPlayer({
      names: o.steps.map((s) => s[0]),
      dura: o.dura,
      hold: o.hold,
      captions: o.captions,
      watch: this.cv,
    });
    this.thumbs = this.how.cards.map((b) => $<HTMLCanvasElement>('canvas', b));
  }

  /** 毎フレーム。now は時刻 [ms]、dt は前のフレームからの経過 [s] */
  draw(now: number, dt: number): void {
    const { how } = this;
    if (!how.seen) return;
    how.advance(dt);
    this.o.drawStory(this.cv, how.i, how.u);
    const tm = RM.matches ? 2.4 : now / 1000;
    this.thumbs.forEach((c, i) => {
      this.o.drawThumb(c, i, tm);
    });
    how.paintBar();
  }
}
