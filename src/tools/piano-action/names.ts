/** 部品の名前を置く所を決める。大事な部品から順に、ほかの名前・部品・ボタンと重ならない所を探す */
import type { Area, FigureNotes, Spot } from '@lib/ui/figure-notes';
import { MAIN } from './notes';

type Pt = [number, number];
/** [左, 上, 右, 下] */
export type Box = readonly [number, number, number, number];
/** 名前を置くときに見るもの。点はどれも画面の位置 */
export interface NameScene {
  w: number;
  h: number;
  area: Area;
  /** 分解の度合い */
  boom: number;
  /** 1 mm が何 px か */
  mm: number;
  /** 今の姿勢と静止の姿勢での、部品の点 */
  now: ReadonlyMap<string, Pt>;
  rest: ReadonlyMap<string, Pt>;
  /** 部品が占める所の点（分解したときに避ける） */
  bulk: () => Pt[];
  /** 寸法線の文字の四角 */
  dim: Box | null;
  /** これが変わったら置き直す */
  key: string;
}
/** 名前の高さの半分 [px] */
const H = 15;
/** これより悪い所しかなければ、その名前は出さない */
const WORST = 190;
const meet = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const has = (b: Box, [x, y]: Pt) => x > b[0] && x < b[2] && y > b[1] && y < b[3];
/** 線分が四角を通るか（8 等分した点で調べる） */
function crosses(b: Box, [x0, y0]: Pt, [x1, y1]: Pt): boolean {
  for (let i = 1; i < 8; i++) if (has(b, [x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8])) return true;
  return false;
}
/** 名前を置けない所: 「解説」のボタン・案内・拡大と縮小のボタン・段階の名前 */
function obstacles({ w, h, dim }: NameScene): Box[] {
  const o: Box[] = [
    [0, 0, 130, 62],
    [w - 190, 0, w, 32],
    [w - 190, h - 46, w, h],
  ];
  if (w < 860) o.push([w - 112, 28, w, 84], [0, 62, 124, 108]);
  if (dim) o.push(dim);
  return o;
}

export class Names {
  /** 部品の点から名前までのずれ */
  private off: Map<string, Pt> | null = null;
  private laid = '';
  constructor(private readonly notes: FigureNotes) {}

  /** 次に描くときに置き直す */
  clear(): void {
    this.off = null;
  }
  /** 名前を置く。null なら、どの名前も出さない */
  place(s: NameScene | null): void {
    const { notes } = this;
    if (!s) {
      notes.place([]);
      return;
    }
    const key = `${notes.now}|${s.key}`;
    if (this.laid !== key) this.off = null;
    this.laid = key;
    this.off ??= this.lay(s);
    const list: Spot[] = [];
    for (const [id, o] of this.off) {
      const p = s.now.get(id),
        r = s.rest.get(id);
      if (p && r && this.inside(s, p)) list.push({ id, at: [r[0] + o[0], r[1] + o[1]], to: p });
    }
    notes.place(list);
  }
  private inside({ area: a }: NameScene, p: Pt, m = 0): boolean {
    return has([a.x + m, a.y + m, a.x + a.w - m, a.y + a.h - m], p);
  }
  /** 名前は部品が動いても止めておくので、静止の姿勢で決める */
  private lay(s: NameScene): Map<string, Pt> {
    const { now } = this.notes,
      apart = s.boom > 0.5,
      wide = s.area.w > 620,
      near = wide ? (s.mm < 2 ? 9 : 15) : 5,
      max = apart ? (wide ? 18 : 8) : near,
      off = new Map<string, Pt>(),
      boxes = obstacles(s),
      lines: [Pt, Pt][] = [],
      solid = (apart ? s.bulk() : MAIN.map((i) => s.rest.get(i))).filter((p): p is Pt => !!p && this.inside(s, p));
    for (const id of [now, ...MAIN.filter((i) => i !== now)]) {
      if (off.size >= max) break;
      const p = s.rest.get(id);
      if (!p || !this.inside(s, p, 6)) continue;
      const w = this.notes.width(id) / 2 + 4,
        best = this.seek(s, p, w, apart, boxes, lines, solid);
      if (!best || (best.cost >= WORST && id !== now)) continue;
      const [x, y] = best.at;
      off.set(id, [x - p[0], y - p[1]]);
      lines.push([p, [x, y]]);
      boxes.push([x - w, y - H, x + w, y + H]);
    }
    return off;
  }
  /** 点 p のまわりで、いちばんよい所。w は名前の幅の半分 */
  private seek(
    s: NameScene,
    p: Pt,
    w: number,
    apart: boolean,
    boxes: readonly Box[],
    lines: readonly (readonly [Pt, Pt])[],
    solid: readonly Pt[],
  ): { cost: number; at: Pt } | null {
    const { area: a } = s;
    let best: { cost: number; at: Pt } | null = null;
    for (let r = 30; r < (apart ? 150 : 110); r += 12)
      for (let k = 0; k < 16; k++) {
        const t = (k * Math.PI) / 8 - Math.PI / 2,
          at: Pt = [p[0] + Math.cos(t) * (r + w * 0.75 * Math.abs(Math.cos(t))), p[1] + Math.sin(t) * r],
          b: Box = [at[0] - w, at[1] - H, at[0] + w, at[1] + H];
        if (b[0] < a.x + 4 || b[2] > a.x + a.w - 4 || b[1] < a.y + 4 || b[3] > a.y + a.h - 4) continue;
        if (boxes.some((z) => meet(b, z))) continue;
        /* 近いほどよく、部品を隠す所・ほかの名前や線と交わる所は避ける。下より上を選ぶ */
        let cost = r + (Math.sin(t) > 0.3 ? 12 : 0);
        for (const u of solid) if (u !== p && has(b, u)) cost += apart ? 14 : 30;
        for (const z of boxes) if (crosses(z, p, at)) cost += 70;
        for (const [u, v] of lines) if (crosses(b, u, v)) cost += 70;
        if (!best || cost < best.cost) best = { cost, at };
      }
    return best;
  }
}
