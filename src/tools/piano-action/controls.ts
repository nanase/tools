/** 図の下の操作: 視点・分解・1 鍵だけ・色分け・接触と力と、図に重ねる凡例・案内・接触の吹き出し */
import { $, $$, esc } from '@lib/ui/dom';
import type { FigureNotes } from '@lib/ui/figure-notes';
import { Toggle } from '@lib/ui/toggle';
import type { Preset } from './camera';
import { CONTACT_NAME } from './notes';
import type { Mode } from './params';
import { GROUPS } from './scene';
import type { View } from './view';

/** 色分けの凡例。数は GROUPS の位置 */
const LEGEND = [
  [1, '鍵'],
  [2, 'ウィッペン'],
  [3, 'ジャック'],
  [4, 'レペティションレバー'],
  [5, 'ハンマー'],
  [6, 'ダンパー'],
] as const;
/** この幅より狭い図で解説を開くと、「斜め」から「拡大」へ移る [px] */
const SMALL = 620;
/** 接触の吹き出しを出す、印からの距離 [px] */
const REACH = 14;

export class Controls {
  private mode: Mode = 'keys';
  /** 接触の印を出すか。弾くときは消しておき、段階で見るときに出す */
  private readonly marks: Record<Mode, boolean> = { keys: false, steps: true };
  /** 分解を始めたときに「1 鍵だけ」を入れたか（自分で入れたものは外さない） */
  private autoOne = false;
  private readonly one: Toggle;
  private readonly fn: Toggle;
  private readonly apart = $<HTMLInputElement>('#apart');
  private readonly tip = $('#a-tip');

  constructor(
    private readonly view: View,
    notes: FigureNotes,
    /** 色分けを切り替えた（段階の小さな絵も描き直す） */
    private readonly tinted: () => void,
  ) {
    $('#p-view').addEventListener('click', (e) => {
      const v = (e.target as Element).closest<HTMLElement>('button')?.dataset.v;
      if (v) view.go(v as Preset);
    });
    for (const b of $$('.pa-zoom button')) b.addEventListener('click', () => view.zoom(Number(b.dataset.z)));
    this.apart.addEventListener('input', () => this.setBoom(Number(this.apart.value)));
    this.one = new Toggle($('#t-one'), {
      onChange: (on) => {
        this.autoOne = false;
        view.setOne(on);
        if (view.cam.preset === 'all') view.go('all');
      },
    });
    new Toggle($('#t-col'), {
      onChange: (on) => {
        view.tint = on;
        this.legend();
        this.tinted();
      },
    });
    this.fn = new Toggle($('#t-fn'), {
      onChange: (on) => {
        this.marks[this.mode] = on;
        this.setMode(this.mode);
      },
    });
    /* 狭い図では、解説を開くと部品が見える大きさまで近づく */
    $('#notes').addEventListener('click', () => {
      if (notes.on && view.cam.w < SMALL && view.cam.preset === 'ob' && view.cam.boom < 0.05) view.go('near');
    });
  }
  private setBoom(b: number): void {
    const { view } = this;
    this.apart.style.setProperty('--p', String(b));
    if (b > 0 && !view.cam.one) {
      this.one.set(true);
      view.setOne(true);
      this.autoOne = true;
    }
    if (b === 0 && this.autoOne) {
      this.one.set(false);
      view.setOne(false);
      this.autoOne = false;
    }
    if (view.cam.preset !== 'ob' && view.cam.preset !== 'side') view.go('ob', true);
    view.setBoom(b);
    this.legend();
  }
  /** 動かし方に合わせて、接触の印を切り替える */
  setMode(m: Mode): void {
    this.mode = m;
    this.view.marks = this.marks[m];
    this.fn.set(this.marks[m]);
    this.legend();
  }
  private legend(): void {
    const groups = this.view.tint
        ? LEGEND.map(([i, t]) => `<span><i style="background:${GROUPS[i]}"></i>${t}</span>`).join('')
        : '',
      dot =
        this.view.marks && this.view.cam.boom < 0.05 ? '<span><i class="pa-o"></i>接触（大きいほど強い）</span>' : '';
    $('#lg').innerHTML = groups + dot;
  }
  /** 選んでいる視点と、操作の案内 */
  syncView(): void {
    const { preset } = this.view.cam;
    for (const b of $$('#p-view button')) b.setAttribute('aria-pressed', String(b.dataset.v === preset));
    $('#hint').classList.toggle('cb-off', !preset);
  }
  /** 図の点 (x, y) に近い接触の、名前と力を出す */
  showTip(x: number, y: number): void {
    const { tip, view } = this,
      c = view.contactAt(x, y, REACH);
    tip.hidden = !c;
    if (!c) return;
    tip.innerHTML = `<b>${esc(CONTACT_NAME[c.n])}</b><span class="f">${c.f < 10 ? c.f.toFixed(2) : c.f.toFixed(1)} N</span>`;
    tip.style.left = `${Math.min(view.cam.w - tip.offsetWidth - 4, c.x + REACH)}px`;
    tip.style.top = `${Math.min(view.cam.h - tip.offsetHeight - 4, c.y + REACH)}px`;
  }
}
