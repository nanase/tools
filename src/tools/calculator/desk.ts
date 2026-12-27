/** 実際の速さで動く電卓。キーを押すたびに計算を終わらせ、直前の計算を初めから見直せるように、押す前の状態を記録する */
import type { Ev, Key, Snap } from './machine';
import { Machine } from './machine';
import { seconds } from './time';

export interface Press {
  key: Key;
  evs: Ev[];
  /** 押す前のレジスタ */
  prev: Snap;
  /** 計算にかかる時間 [s] */
  secs: number;
}
/** 見直す計算。from は最初のキーを押す前の電卓 */
export interface Take {
  from: Machine;
  keys: Key[];
}
/** 「=」を押さずに続けたときに、さかのぼれるキーの数 */
export const LONGEST = 24;

export class Desk {
  private m = new Machine();
  private log: { key: Key; before: Machine }[] = [];
  get error(): boolean {
    return this.m.error;
  }
  get regs(): Snap {
    return this.m.snap();
  }
  get text(): string {
    return this.m.text();
  }
  /** 直前の計算。まだ何も押していなければ null */
  get take(): Take | null {
    const [first] = this.log;
    return first ? { from: first.before.clone(), keys: this.log.map((q) => q.key) } : null;
  }
  /** 答えが出ているか */
  get done(): boolean {
    return this.log.at(-1)?.key === '=';
  }
  /** エラーで止まっていて C のほかを押したときは null */
  press(key: Key): Press | null {
    if (this.m.error && key !== 'C') return null;
    const before = this.m.clone(),
      evs = this.m.press(key);
    if (key === 'C') this.log = [];
    else {
      /* 答えが出た後のキーから、次の計算とみなす */
      if (this.done) this.log = [];
      this.log.push({ key, before });
      if (this.log.length > LONGEST) this.log.shift();
    }
    return { key, evs, prev: before.snap(), secs: seconds(key, evs) };
  }
}
