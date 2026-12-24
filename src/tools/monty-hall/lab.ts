/** ページで 1 つだけの条件と、その条件での数え上げ。舞台・勝率・地図が同じものを使う */
import { choice } from '@lib/ui/choice';
import { ParamGroup } from '@lib/ui/param';
import { type Outcome, Tally } from './game';
import { KEYS, type Key, PARAMS, PRESETS, type Preset, presetAt, REST_MAX, toRule, type Values } from './params';
import { maxOpen, type Odds, odds, type Rule } from './rule';

export class Lab {
  rule!: Rule;
  odds!: Odds;
  /** 今の条件に名前があれば、その条件 */
  preset: Preset | undefined;
  tally = new Tally();
  private readonly P: ParamGroup<Key>;
  /** 値をまとめて入れている間は、行ごとの知らせを受けない */
  private busy = true;
  private readonly renewed: (() => void)[] = [];
  private readonly counted: (() => void)[] = [];
  private readonly lose = choice<'0' | '1'>('lose', () => this.sync());
  private readonly pre = choice<string>('pre', (id) => {
    const p = PRESETS.find((q) => q.id === id);
    /* 保存した選択を戻したときは、条件の行も同じ値に戻っている */
    if (!p || p === this.preset) return;
    this.lose.choose('0');
    this.put(p.v);
  });

  constructor() {
    this.P = new ParamGroup<Key>(PARAMS, () => this.sync());
    this.busy = false;
    this.sync();
  }
  get(k: Key): number {
    return this.P.get(k);
  }
  /** 条件をまとめて変える。行の上限はほかの行の値で決まるので、広げてから入れる */
  put(v: Partial<Values>): void {
    this.busy = true;
    this.P.update('k', { max: REST_MAX });
    this.P.update('m', { max: REST_MAX });
    for (const k of KEYS) {
      const x = v[k];
      if (x !== undefined) this.P.set(k, x, { silent: true });
    }
    this.busy = false;
    this.sync();
  }
  /** 結果を 1 つ数える。画面へは show で知らせる */
  add(x: Outcome): void {
    this.tally.add(x, this.rule.lose);
  }
  /** 数え直す */
  clear(): void {
    this.tally = new Tally();
    for (const f of this.renewed) f();
    this.show();
  }
  show(): void {
    for (const f of this.counted) f();
  }
  /** 条件が変わったか、数え直したとき */
  onRenew(f: () => void): void {
    this.renewed.push(f);
  }
  /** 数が増えたとき */
  onCount(f: () => void): void {
    this.counted.push(f);
  }

  /** 行の値を互いに合う範囲へ収め、条件を作り直す */
  private sync(): void {
    if (this.busy) return;
    const { P } = this,
      cap = (k: Key, max: number): void => {
        if (P.get(k) > max) P.set(k, max, { silent: true });
        P.update(k, { max });
      };
    cap('k', P.get('n') - 2);
    cap('m', maxOpen(P.get('n'), P.get('k')));
    const v = P.values();
    this.preset = presetAt(v);
    this.pre.choose(this.preset?.id ?? '');
    this.rule = toRule(v, this.lose.value === '1');
    this.odds = odds(this.rule);
    this.clear();
  }
}
