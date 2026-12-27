/** 立体図の上に重ねる駅名と、列車のラベル。図の上のボタンと、先に置いたラベルには重ねない */
import { clamp } from '@lib/num/clamp';
import { type Box, boxesOf, dodge } from '@lib/street/overlay';
import { $, $$, setText } from '@lib/ui/dom';
import { LENGTH, STOPS, TRAIN } from './line';
import type { Model } from './model';
import { pathAt } from './path';
import { LATE, type State, stateAt } from './sim';
import type { View } from './view';

/** 図の縁との間 [px] */
const EDGE = 6;
/** ラベルを置く高さの候補。ラベルの高さを 1 として、列車から上へ数える */
const TRIES = [-0.45, 2, -1.8, 3.2] as const;
/** 駅の中心から駅名までの距離（図の座標） */
const STATION_GAP = 6;

const hit = (a: Box, b: Box): boolean =>
  b.w > 0 && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

interface Tag {
  el: HTMLElement;
  key: string;
  w: number;
  h: number;
}

export class Labels {
  private readonly names: readonly HTMLElement[];
  private readonly tags: Tag[];

  constructor(
    private readonly view: View,
    private readonly fig: HTMLElement,
  ) {
    this.names = $$('.trs-st', fig);
    this.tags = $$('.trs-tag', fig).map((el) => ({ el, key: '', w: 0, h: 0 }));
  }

  /** 列車が混んでラベルが足りないときに追加する */
  private add(): Tag {
    const [{ el }] = this.tags,
      tag = { el: el.cloneNode(true) as HTMLElement, key: '', w: 0, h: 0 };
    this.tags[this.tags.length - 1].el.after(tag.el);
    this.tags.push(tag);
    return tag;
  }
  /** p を基準に、高さ below の所へ置いたときの位置 */
  private place(p: { x: number; y: number }, w: number, h: number, below: number, near: readonly Box[]): Box {
    const { width, height } = this.view;
    return dodge(
      {
        x: clamp(p.x - w / 2, EDGE, Math.max(EDGE, width - w - EDGE)),
        y: clamp(p.y - h * below, EDGE, Math.max(EDGE, height - h - EDGE)),
        w,
        h,
      },
      near,
      width,
      height,
    );
  }

  /** controls は、図の上に出ているボタンなど。wait は、列車 k が次の駅で遅らせる秒数 */
  update(m: Model, controls: readonly HTMLElement[], wait: (k: number) => number): void {
    const { view, fig } = this,
      near = boxesOf(fig, controls),
      move = (el: HTMLElement, b: Box): void => {
        el.style.transform = `translate(${Math.round(b.x)}px,${Math.round(b.y)}px)`;
        near.push(b);
      };
    this.names.forEach((el, i) => {
      const c = pathAt(STOPS[i] - TRAIN / 2),
        /* 駅の両側のうち、画面で上になる側に置く */
        sides = [STATION_GAP, -STATION_GAP].map((d) => view.project(c.x + c.hy * d, c.y - c.hx * d, 3)),
        p = sides.reduce((a, b) => (a && b && b.y < a.y ? b : (a ?? b)));
      el.hidden = !p;
      if (p) move(el, this.place(p, el.offsetWidth, el.offsetHeight, 1, near));
    });

    /* 文字を先に書き、大きさはまとめて測る */
    const shown: { tag: Tag; s: State; fresh: boolean }[] = [];
    m.run.tracks.forEach((_, k) => {
      const s = stateAt(m.run, k, m.t),
        n = shown.length;
      if (!s || Math.min(s.head, s.tail) < 0 || Math.max(s.head, s.tail) > LENGTH) return;
      const text = tagText(m, k, s, wait(k));
      if (!text) return;
      const tag = this.tags[n] ?? this.add();
      shown.push({ tag, s, fresh: this.write(tag, text) });
    });
    this.tags.forEach((q, i) => {
      q.el.hidden = i >= shown.length;
    });
    for (const { tag, fresh } of shown)
      if (fresh) {
        tag.w = tag.el.offsetWidth;
        tag.h = tag.el.offsetHeight;
      }
    for (const { tag, s } of shown) {
      const p = view.spot(s, 0);
      if (!p) {
        tag.el.hidden = true;
        continue;
      }
      const tries = TRIES.map((below) => this.place(p, tag.w, tag.h, below, near));
      move(tag.el, tries.find((b) => !near.some((o) => hit(b, o))) ?? tries[0]);
    }
  }

  /** ラベルの文字を書く。変わったら true */
  private write(tag: Tag, { fast, kind, speed, note }: TagText): boolean {
    const key = `${fast},${kind},${speed},${note}`,
      { el } = tag;
    if (tag.key === key && !el.hidden) return false;
    tag.key = key;
    el.hidden = false;
    el.classList.toggle('trs-late', kind === 'late');
    el.classList.toggle('trs-wait', kind === 'wait');
    el.classList.toggle('trs-exp', fast);
    setText($('i', el), fast ? '急行 ' : '');
    setText($('b', el), speed);
    setText($('span', el), note);
    return true;
  }
}

interface TagText {
  fast: boolean;
  /** late は遅れている列車、wait はこれから発車を遅らせる列車 */
  kind: '' | 'late' | 'wait';
  speed: string;
  note: string;
}
/** 列車 k のラベル。予定どおりに駅で止まっている列車には付けない */
export function tagText(m: Model, k: number, s: State, wait: number): TagText | null {
  const d = m.lateAt(k, m.t),
    held = s.held ? m.scene.held : '',
    kind = wait ? 'wait' : d > LATE ? 'late' : '',
    why = wait ? `発車を ${wait} 秒遅延` : kind ? `${Math.round(d)} 秒遅れ` : '';
  if (!s.v && !held && !why) return null;
  return {
    fast: !!m.run.services[k].fast,
    kind,
    speed: held ? '' : String(Math.round(s.v * 3.6)),
    note: `${held || ' km/h'}${why && `　${why}`}`,
  };
}
