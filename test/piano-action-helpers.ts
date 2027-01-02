import { Q_FIG } from '../src/lib/cards/shared/piano-action-geom';
import { type Build, PARTS } from '../src/tools/piano-action/build';
import { REG0, type Reg, rigOf } from '../src/tools/piano-action/model';
import type { Inst, Scene } from '../src/tools/piano-action/scene';
import { STRIDE } from '../src/tools/piano-action/shape';
import { KEYS88, type Placing, World } from '../src/tools/piano-action/world';

interface Solid {
  body: string;
  d: number[];
  at: readonly Inst[];
}
/** scene.ts の Scene の代わり。GPU へ送らず、形と置いた所を覚える */
export class FakeScene {
  readonly items = new Map<string, Solid>();
  mesh(id: string, b: Build, at: readonly Inst[] = []): void {
    this.items.set(id, { body: b.body, d: [...b.s.d], at });
  }
  place(id: string, at: readonly Inst[]): void {
    const s = this.items.get(id);
    if (s) s.at = at;
  }
  has(id: string): boolean {
    return this.items.has(id);
  }
  drop(id: string): void {
    this.items.delete(id);
  }
  /** 図に出ている部品の id */
  parts(): Set<string> {
    const o = new Set<string>();
    for (const s of this.items.values())
      if (s.at.length) for (let i = 6; i < s.d.length; i += STRIDE) o.add(PARTS[s.d[i]].id);
    return o;
  }
  /** 鍵の番号の付いた部品が出ている鍵（全体に通る部品は数えない） */
  keys(): Set<number> {
    return new Set([...this.items.values()].flatMap((s) => s.at.map((i) => i.n)).filter((n) => n >= 0));
  }
}
/** 整調 reg の 88 鍵の図。形は作ってあり、置いていない */
export function world(reg: Reg = REG0): { w: World; sc: FakeScene } {
  const sc = new FakeScene(),
    w = new World(sc as unknown as Scene);
  w.setRig(rigOf(reg, Q_FIG), Q_FIG, rigOf(REG0, Q_FIG));
  return { w, sc };
}
/** 鍵 n だけか、全部の鍵（one が null）を置く */
export const placing = (one: number | null, o: Partial<Placing> = {}): Placing => ({
  span: one === null ? { from: 0, to: KEYS88 - 1, hi0: 999, hi1: 999 } : { from: one, to: one, hi0: one, hi1: one },
  move: new Map(),
  lift: () => 0,
  one,
  ped: { up: 0, rod: 0, side: 0 },
  ...o,
});
