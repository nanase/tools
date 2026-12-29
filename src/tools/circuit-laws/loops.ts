/** 部品で囲まれた閉回路を探す。電圧則は、この閉回路を 1 周して見せる */
import { COLS, node, type Part, ROWS } from './net';

export interface Step {
  p: Part;
  from: number;
  to: number;
}
export interface Loop {
  /** 1 周の順。最初の電池を − から ＋ へ通る向きにする */
  steps: Step[];
  /** 囲まれたマス [列, 行]。左上の端子の列と行で表す */
  cells: (readonly [number, number])[];
}
const W = COLS - 1,
  H = ROWS - 1;
/** マスの隣。上・右・下・左の順で、edge・corners と番号をそろえる */
const SIDE = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
/** マスの角の端子。左上から右回り */
const corners = (c: number, r: number): number[] => [node(c, r), node(c + 1, r), node(c + 1, r + 1), node(c, r + 1)];
const key = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);
const inside = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < W && r < H;

/** 部品を壁とみなしてマスを塗り分け、外とつながらない範囲の縁を閉回路にする。より小さい閉回路に分かれる大きな 1 周は含めない */
export function loops(parts: readonly Part[]): Loop[] {
  const by = new Map(parts.map((p) => [key(p.a, p.b), p]));
  /** マス (c, r) の d 番目の辺にある部品 */
  const wall = (c: number, r: number, d: number): Part | undefined => {
    if (!inside(c, r)) return undefined;
    const q = corners(c, r);
    return by.get(key(q[d], q[(d + 1) % 4]));
  };
  /* 外側を 1 マス広げて塗る */
  const seen = new Set<string>();
  const fill = (c0: number, r0: number): (readonly [number, number])[] => {
    const q: (readonly [number, number])[] = [[c0, r0]];
    seen.add(`${c0},${r0}`);
    for (const [x, y] of q)
      for (const [d, [dx, dy]] of SIDE.entries()) {
        const [X, Y] = [x + dx, y + dy];
        if (X < -1 || Y < -1 || X > W || Y > H || seen.has(`${X},${Y}`)) continue;
        if (wall(x, y, d) || wall(X, Y, (d + 2) % 4)) continue;
        seen.add(`${X},${Y}`);
        q.push([X, Y]);
      }
    return q;
  };
  fill(-1, -1);
  const out: Loop[] = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (!seen.has(`${c},${r}`)) out.push(trace(fill(c, r), wall));
  return out;
}

/** 囲まれたマスの縁を 1 周する */
function trace(cells: Loop['cells'], wall: (c: number, r: number, d: number) => Part | undefined): Loop {
  /* 縁の部品を右回りに見て、始まりの端子から引けるようにする */
  const next = new Map<number, Step>();
  for (const [x, y] of cells) {
    const q = corners(x, y);
    for (const [d, [dx, dy]] of SIDE.entries()) {
      const p = wall(x, y, d);
      if (p && !cells.some(([a, b]) => a === x + dx && b === y + dy))
        next.set(q[d], { p, from: q[d], to: q[(d + 1) % 4] });
    }
  }
  const all = [...next.values()],
    first = all.find((s) => s.p.k === 'bat') ?? all[0],
    steps = [first];
  for (let s = next.get(first.to); s && s !== first; s = next.get(s.to)) steps.push(s);
  if (first.p.k !== 'bat' || first.from === first.p.a) return { steps, cells };
  /* 電池を ＋ から − へ通るときは、左回りにする。始まりは同じ電池のまま */
  const back = steps.map((s) => ({ p: s.p, from: s.to, to: s.from }));
  return { steps: [back[0], ...back.slice(1).reverse()], cells };
}
