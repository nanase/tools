/**
 * 整調の欄の色と、欄の上の文。その値だけを動かしたときに打鍵がうまくいくかを、値の並びの全部について調べて塗る。
 * ほかの値が標準のときの答えは表（judge-table.ts）に持ち、値を変えたら Worker で調べ直す。
 * 連打できるかどうかの境目の近くでは、Math 関数の末尾の桁の差（ブラウザや CPU で違う）で答えが変わる。
 * 図の動きと食い違わないように、選んでいる値だけは表にあっても調べ直す
 * 調べ終わるまで、その値の色は前のままにして薄く出す
 */
import { $, setText } from '@lib/ui/dom';
import type { ParamGroup } from '@lib/ui/param';
import { paintBand } from '@lib/ui/param-band';
import { posOf } from '@lib/ui/param-core';
import { levelOf, type Verdict, verdictText } from './judge';
import { TABLE } from './judge-table';
import type { JudgeIn, JudgeOut } from './judge-worker';
import type { Reg } from './model';
import { REGS, type RegKey } from './params';

type Vals = Record<RegKey, number>;
const KEYS = REGS.map((d) => d.k as RegKey);
const keyOf = (v: Vals) => KEYS.map((k) => Number(v[k].toPrecision(6))).join(',');
const COLOR = ['var(--pa-s0)', 'var(--pa-s1)', 'var(--pa-s2)'] as const,
  WAIT = 'var(--pa-wait)';
/** つまみを動かしている間は調べず、止まってから始める [ms] */
const PAUSE = 200;

export class RegBands {
  /** 調べ終わった組 */
  private readonly seen = new Map<string, Verdict>();
  /** 表から写しただけで、このブラウザではまだ調べていない組（標準の整調は境目から遠いので入れない） */
  private readonly unsure = new Set<string>();
  private readonly shown: Partial<Record<RegKey, string[]>> = {};
  private todo: JudgeIn[] = [];
  private readonly idle: Worker[] = [];
  private pool: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly group: ParamGroup<RegKey>,
    private readonly toReg: (v: Vals) => Reg,
  ) {
    const v0 = Object.fromEntries(REGS.map((d) => [d.k, d.v])) as Vals;
    for (const k of KEYS)
      for (const [x, v] of TABLE[k]) {
        const key = keyOf({ ...v0, [k]: x });
        this.seen.set(key, v);
        if (x !== v0[k]) this.unsure.add(key);
      }
    this.update();
  }

  /** 値が変わったら呼ぶ */
  update(): void {
    this.todo = [];
    this.paint();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.start(), PAUSE);
  }

  /** まだ調べていない組を、今の値に近い順に Worker へ渡す */
  private start(): void {
    const cur = this.group.values(),
      want = new Map<string, { v: Vals; far: number }>();
    const put = (v: Vals, far: number) => {
      const key = keyOf(v);
      if (!this.seen.has(key) && !want.has(key)) want.set(key, { v, far });
    };
    if (this.unsure.has(keyOf(cur))) want.set(keyOf(cur), { v: cur, far: -1 });
    put(cur, -1);
    for (const k of KEYS) {
      const L = this.group.list(k),
        at = L.findIndex((x) => x >= cur[k]);
      for (const [i, x] of L.entries()) put({ ...cur, [k]: x }, Math.abs(i - at));
    }
    this.todo = [...want].sort((a, b) => a[1].far - b[1].far).map(([key, { v }]) => ({ key, reg: this.toReg(v) }));
    if (!this.todo.length) return;
    this.open();
    for (const w of this.idle.splice(0)) this.feed(w);
  }
  private feed(w: Worker): void {
    const j = this.todo.shift();
    if (j) w.postMessage(j);
    else this.idle.push(w);
  }
  private open(): void {
    if (this.pool !== null) return;
    this.pool = 0;
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./judge-worker.ts', import.meta.url), { type: 'module' });
        w.addEventListener('message', (e: MessageEvent<JudgeOut>) => {
          this.seen.set(e.data.key, e.data.v);
          this.unsure.delete(e.data.key);
          this.feed(w);
          this.paint();
        });
        this.idle.push(w);
        this.pool++;
      }
    } catch {
      /* Worker を使えない環境では、表にある組の色だけを出す */
    }
  }

  private paint(): void {
    const cur = this.group.values();
    for (const k of KEYS) {
      const L = this.group.list(k),
        sc = $(`#p-${k} .sc`),
        old = this.shown[k];
      let wait = false;
      const cols = L.map((x, i) => {
        const v = this.seen.get(keyOf({ ...cur, [k]: x }));
        if (v) return COLOR[levelOf(v)];
        wait = true;
        return old?.[i] ?? WAIT;
      });
      this.shown[k] = cols;
      sc.classList.toggle('pa-calc', wait);
      paintBand(
        sc,
        cols,
        L.map((x) => posOf(L, (y) => y, x)),
      );
    }
    const v = this.seen.get(keyOf(cur)),
      st = $('#rg-st');
    st.dataset.s = v ? String(levelOf(v)) : '';
    setText(st, v ? verdictText(v) : this.pool === 0 ? '' : '計算中…');
  }
}
