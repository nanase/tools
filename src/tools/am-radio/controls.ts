/** 条件の操作。数値の欄・選ぶボタン・切り替え・場面と大地の選択欄を、今の条件（Setup）につなぐ */

import { same } from '@lib/num/eseries';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import { BIND, DEFS, type Key } from './params';
import { isOmni, type Setup } from './setup';

/** 前・選択欄・次。‹ › は端で反対側へ回る */
export class Picker {
  private readonly sel: HTMLSelectElement;

  /** from は ‹ › の起点 */
  constructor(id: string, n: number, from: () => number, go: (i: number) => void) {
    const root = $(`#am-n-${id}`),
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

export interface ControlsOptions {
  /** 今の条件 */
  st: () => Setup;
  /** 欄の既定値にする条件（今の場面、動かしたあとは動かす前の場面） */
  base: () => Setup;
  /** 条件を変える直前 */
  before: () => void;
  /** 条件を変えた */
  touched: () => void;
}

export class Controls {
  private readonly group: ParamGroup<Key>;
  /** 条件に合わせて、選んでいるものを出し直す */
  private readonly syncs: (() => void)[] = [];
  private baseOf: Setup | null = null;
  private omni: boolean | null = null;

  constructor(private readonly o: ControlsOptions) {
    this.group = new ParamGroup<Key>(
      DEFS,
      (v, k) => {
        if (!k) return;
        o.before();
        BIND[k].set(o.st(), v[k]);
        o.touched();
      },
      null,
      { save: false },
    );
    this.seg(
      'ant',
      (s) => s.ant,
      (s, v) => {
        s.ant = v as Setup['ant'];
      },
    );
    /* 外に張ったワイヤは建物の外の線なので、場所を選べない */
    this.seg(
      'wall',
      (s) => s.wall,
      (s, v) => {
        s.wall = v as Setup['wall'];
      },
      (s) => s.ant === 'wire',
    );
    this.seg(
      'det',
      (s) => s.det,
      (s, v) => {
        s.det = v as Setup['det'];
      },
    );
    this.seg(
      'agc',
      (s) => String(s.agc),
      (s, v) => {
        s.agc = Number(v);
      },
    );
    this.seg(
      'sb',
      (s) => s.sb,
      (s, v) => {
        s.sb = v as Setup['sb'];
      },
      (s) => s.det !== 'sync',
    );
    this.seg(
      'month',
      (s) => String(s.month),
      (s, v) => {
        s.month = Number(v);
      },
    );
    this.seg(
      'area',
      (s) => s.area,
      (s, v) => {
        s.area = v as Setup['area'];
      },
    );
    this.seg(
      'ctg',
      (s) => String(s.compTarget),
      (s, v) => {
        s.compTarget = Number(v);
      },
      (s) => !s.comp,
    );
    this.toggle(
      'b',
      (s) => s.b.on,
      (s, on) => {
        s.b.on = on;
      },
    );
    this.toggle(
      'c',
      (s) => s.c.on,
      (s, on) => {
        s.c.on = on;
      },
    );
    this.toggle(
      'storm',
      (s) => s.storm,
      (s, on) => {
        s.storm = on;
      },
    );
    this.toggle(
      'buzz',
      (s) => s.buzz,
      (s, on) => {
        s.buzz = on;
      },
    );
    this.toggle(
      'comp',
      (s) => s.comp,
      (s, on) => {
        s.comp = on;
      },
    );
    this.toggle(
      'limit',
      (s) => s.limit,
      (s, on) => {
        s.limit = on;
      },
    );
  }

  private seg(
    id: string,
    get: (s: Setup) => string,
    set: (s: Setup, v: string) => void,
    off?: (s: Setup) => boolean,
  ): void {
    const c = new Choice($(`#am-${id}`), (v) => {
      this.o.before();
      set(this.o.st(), v);
      this.o.touched();
    });
    this.syncs.push(() => {
      const s = this.o.st(),
        v = get(s);
      if (v !== c.value) c.set(v);
      if (off && off(s) !== c.root.classList.contains('off')) c.setOff(off(s));
    });
  }
  private toggle(id: string, get: (s: Setup) => boolean, set: (s: Setup, on: boolean) => void): void {
    const t = new Toggle($(`#am-${id}`), {
      onChange: (on) => {
        this.o.before();
        set(this.o.st(), on);
        this.o.touched();
      },
    });
    this.syncs.push(() => {
      const on = get(this.o.st());
      if (on !== t.on) t.set(on);
    });
  }

  sync(): void {
    const { group } = this,
      s = this.o.st(),
      base = this.o.base();
    /* 欄の既定値は、今の場面（動かしたあとは、動かす前の場面）の値にする */
    if (this.baseOf !== base) {
      this.baseOf = base;
      for (const { k } of DEFS) group.update(k, { v: BIND[k].get(base) });
    }
    for (const { k } of DEFS) {
      const v = BIND[k].get(s);
      if (!same(v, group.get(k))) group.set(k, v, { silent: true });
    }
    const omni = isOmni(s);
    if (omni !== this.omni) {
      this.omni = omni;
      group.setOff('antDeg', omni, '指向性なし');
    }
    for (const f of this.syncs) f();
  }
}
