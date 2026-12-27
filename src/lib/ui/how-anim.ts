/**
 * 「しくみ」パネル（components/HowSteps.astro）の canvas の図を、押した図だけ動かす。押す操作と再生の切り替えは lib/ui/how-steps.ts で、
 * ここは段に届く HOW_PLAY のメッセージを受けて描く。
 * 止まっているときは完成した絵（k = 1）を出し、再生中は k = 0 から順に進め、終わりで少し止まってから初めへ戻る。
 * 止めると完成した絵へ戻す。動きを減らす設定では動かさない。
 * コマ送り（1 秒に 12 回）で描き、カードの図柄と動きの手触りをそろえる。
 * 工程を時間で順に再生する動きは lib/ui/how-player.ts で、これとは別のもの
 */

import { pixelRatio } from '../gfx/canvas';
import { perfNow } from '../num/clock';
import { HOW_PLAY } from './how-steps';
import { RM } from './motion';
import { onThemeChange } from './theme';

/** k は 0〜1 の進み。1 が完成した絵 */
export type HowDraw = (c: CanvasRenderingContext2D, k: number) => void;
export interface HowFig {
  draw: HowDraw;
  /** 0 から 1 まで進む秒数 */
  dur: number;
}
export interface HowAnimOpts {
  /** 図の大きさ（CSS の画素） */
  w: number;
  h: number;
  /** 画面に出すときに広げる倍率。広げてもぼけないよう、その分だけ細かく描く。省くと 1 */
  zoom?: number;
  /** 描く前に色などを読み直す（初めとテーマが変わったとき） */
  prepare?: () => void;
}

/** 終わりで止まる秒数 */
const HOLD = 1.2;
const FPS = 12;

export function mountHowAnim(host: HTMLElement, figs: readonly HowFig[], o: HowAnimOpts): void {
  const dpr = pixelRatio(2) * (o.zoom ?? 1);
  const cards = [...host.querySelectorAll<HTMLElement>('.how-s')].flatMap((el, i) => {
    const cv = el.querySelector('canvas'),
      fig = figs[i],
      c = cv?.getContext('2d');
    if (!cv || !fig || !c) return [];
    cv.width = o.w * dpr;
    cv.height = o.h * dpr;
    return [{ el, c, fig, t0: -1, k: 1 }];
  });
  type Card = (typeof cards)[number];
  const paint = (s: Card, k: number): void => {
    s.k = k;
    s.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    s.c.clearRect(0, 0, o.w, o.h);
    s.fig.draw(s.c, k);
  };
  let raf = 0;
  const tick = (ms: number): void => {
    raf = 0;
    let busy = false;
    for (const s of cards) {
      if (s.t0 < 0) continue;
      const per = s.fig.dur + HOLD;
      const t = Math.floor((((ms - s.t0) / 1000) % per) * FPS) / FPS;
      /* rAF の時刻は start の時刻より前のことがあるので、0 より下へ出さない */
      const k = Math.max(0, Math.min(1, t / s.fig.dur));
      if (k !== s.k) paint(s, k);
      busy = true;
    }
    if (busy) raf = requestAnimationFrame(tick);
  };
  const start = (s: Card): void => {
    if (RM.matches || s.t0 >= 0) return;
    s.t0 = perfNow();
    paint(s, 0);
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const stop = (s: Card): void => {
    if (s.t0 < 0) return;
    s.t0 = -1;
    paint(s, 1);
  };
  host.addEventListener(HOW_PLAY, (e) => {
    const on = (e as CustomEvent<HTMLElement | null>).detail;
    for (const s of cards) {
      if (s.el === on) start(s);
      else stop(s);
    }
  });
  /* ここより先に図が押されていれば（メッセージを受ける前に押された）、色を読んでからその図を動かす */
  const pressed = cards.find((s) => s.el.hasAttribute('data-on'));
  if (pressed) {
    o.prepare?.();
    start(pressed);
  }
  /* 見えてから描く（画素ごとの計算が重い図があるため） */
  let shown = false;
  const all = (): void => {
    o.prepare?.();
    for (const s of cards) paint(s, s.k);
  };
  new IntersectionObserver((e) => {
    if (shown || !e[e.length - 1].isIntersecting) return;
    shown = true;
    all();
  }).observe(host);
  onThemeChange(() => shown && all());
}
