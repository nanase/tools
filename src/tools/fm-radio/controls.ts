/** 条件の操作。数値の欄・選ぶボタン・切り替え・場面と地形の選択欄を、今の条件（Sim）につなぐ */

import { clamp } from '@lib/num/clamp';
import { same } from '@lib/num/eseries';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import { BIND, DEFS, type Key } from './params';
import { ANTENNAS, type AntennaKey } from './propagation';
import { SCENES, type Setup, setupOf } from './scenes';
import type { Sim } from './sim';

/** 前・選択欄・次。‹ › は端で反対側へ回る */
export class Picker {
  private readonly sel: HTMLSelectElement;

  /** from は ‹ › の起点 */
  constructor(id: string, n: number, from: () => number, go: (i: number) => void) {
    const root = $(`#fr-n-${id}`),
      [prev, next] = $$<HTMLButtonElement>(':scope > button', root);
    this.sel = $<HTMLSelectElement>('select', root);
    this.sel.addEventListener('change', () => go(Number(this.sel.value)));
    prev.addEventListener('click', () => go((from() + n - 1) % n));
    next.addEventListener('click', () => go((from() + 1) % n));
  }
  set(i: number): void {
    this.sel.value = String(i);
  }
}

/** 時定数。欄の値は µs、条件は秒 */
const tau = (v: string) => Number(v) / 1e6;
const usOf = (s: number) => String(Math.round(s * 1e6));

export class Controls {
  private readonly group: ParamGroup<Key>;
  /** 条件に合わせて、選んでいるものを出し直す */
  private readonly syncs: (() => void)[] = [];
  /** 欄の既定値にしている場面 */
  private base = -1;

  constructor(
    private readonly sim: Sim,
    /** 条件を変える直前 */
    private readonly before: () => void,
    /** 条件を変えた */
    private readonly onTouched: () => void,
  ) {
    this.group = new ParamGroup<Key>(
      DEFS,
      (v, k) => {
        if (!k) return;
        before();
        BIND[k].set(sim.s, v[k]);
        onTouched();
      },
      null,
      { save: false },
    );
    this.seg(
      'stereo',
      (s) => String(s.stereo),
      (s, v) => {
        s.stereo = v === 'true';
      },
    );
    this.seg(
      'ant',
      (s) => s.rx.ant,
      (s, v) => {
        s.rx.ant = v as AntennaKey;
      },
    );
    this.seg(
      'in',
      (s) => String(s.rx.indoor),
      (s, v) => {
        s.rx.indoor = v === 'true';
      },
    );
    this.seg(
      'mode',
      (s) => s.mode,
      (s, v) => {
        s.mode = v as Setup['mode'];
      },
    );
    this.seg(
      'pre',
      (s) => usOf(s.pre),
      (s, v) => {
        s.pre = tau(v);
      },
    );
    this.seg(
      'de',
      (s) => usOf(s.de),
      (s, v) => {
        s.de = tau(v);
      },
    );
    this.toggle(
      'lim',
      (s) => s.limiter,
      (on) => {
        sim.s.limiter = on;
      },
    );
    this.toggle(
      'tx2',
      (s) => s.tx2.on,
      (on) => {
        sim.s.tx2.on = on;
      },
    );
    this.toggle(
      'plane',
      (s) => s.plane.on,
      (on) => sim.setPlane(on),
    );
    for (const el of $$('.fr-f > .prow .c-val')) el.addEventListener('focusin', () => keepInside(el));
  }

  private seg(id: string, get: (s: Setup) => string, set: (s: Setup, v: string) => void): void {
    const c = new Choice($(`#fr-${id}`), (v) => {
      this.before();
      set(this.sim.s, v);
      this.onTouched();
    });
    this.syncs.push(() => {
      const v = get(this.sim.s);
      if (v !== c.value) c.set(v);
    });
  }
  private toggle(id: string, get: (s: Setup) => boolean, set: (on: boolean) => void): void {
    const t = new Toggle($(`#fr-${id}`), {
      onChange: (on) => {
        this.before();
        set(on);
        this.onTouched();
      },
    });
    this.syncs.push(() => {
      const on = get(this.sim.s);
      if (on !== t.on) t.set(on);
    });
  }

  sync(): void {
    const { sim, group } = this,
      { s } = sim;
    /* 欄の既定値は、今の場面（動かしたあとは、動かす前の場面）の値にする */
    if (this.base !== sim.lastScene) {
      this.base = sim.lastScene;
      const def = setupOf(SCENES[this.base], sim.terrain.def);
      for (const { k } of DEFS) group.update(k, { v: BIND[k].get(def) });
    }
    for (const { k } of DEFS) {
      const v = BIND[k].get(s);
      if (!same(v, group.get(k))) group.set(k, v, { silent: true });
    }
    const fixed = !ANTENNAS[s.rx.ant].directional;
    if (fixed !== this.fixed) {
      this.fixed = fixed;
      /* 幅 1280 px でも省かずに入る長さの理由 */
      group.setOff('dir', fixed, '指向性なし');
    }
    for (const f of this.syncs) f();
    $('#fr-bset').hidden = !s.tx2.on;
  }
  private fixed = false;
}

/** 入力の吹き出しが画面の端からはみ出さないように、横へずらす（style.css の --fr-sh） */
function keepInside(el: HTMLElement): void {
  const r = el.getBoundingClientRect(),
    w = $('.sc-pop', el).offsetWidth || 262,
    mid = r.left + r.width / 2,
    room = document.documentElement.clientWidth;
  el.style.setProperty(
    '--fr-sh',
    `${Math.round(clamp(mid, w / 2 + 10, Math.max(w / 2 + 10, room - w / 2 - 10)) - mid)}px`,
  );
}
