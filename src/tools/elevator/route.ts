/** 箱が次に止まる階と、列のうち次に乗る人の選び方 */

/** 位置 pos・向き dir の箱が次に止まる階と、そこで扉を開ける向き。moving なら今いる階は通り過ぎたものとする */
export function nextFloor(
  pos: number,
  dir: -1 | 0 | 1,
  rid: readonly number[],
  ups: ReadonlySet<number>,
  downs: ReadonlySet<number>,
  moving: boolean,
): { floor: number; dir: -1 | 0 | 1 } | null {
  if (!rid.length && !ups.size && !downs.size) return null;
  if (dir === 0) {
    /* 止まっている箱は、近い呼び出しへ */
    let best: number | null = null;
    for (const f of [...ups, ...downs, ...rid]) if (best === null || Math.abs(f - pos) < Math.abs(best - pos)) best = f;
    if (best === null) return null;
    if (best === pos) return { floor: pos, dir: ups.has(pos) ? 1 : -1 };
    dir = best > pos ? 1 : -1;
  }
  for (const d of [dir, -dir, dir] as (1 | -1)[]) {
    const same = d > 0 ? ups : downs,
      other = d > 0 ? downs : ups,
      ok = (f: number): boolean => (moving ? (f - pos) * d > 1e-9 : (f - pos) * d >= -1e-9),
      ahead = [...rid.filter((f) => (f - pos) * d > 1e-9 || (f === pos && !moving)), ...[...same].filter(ok)];
    let next: number | null = null;
    for (const f of ahead) if (next === null || (f - next) * d < 0) next = f;
    const far = [...other].filter(ok);
    if (next !== null) {
      const more =
        ahead.some((f) => (f - (next as number)) * d > 0) ||
        far.some((f) => (f - (next as number)) * d > 0) ||
        same.has(next);
      return { floor: next, dir: more ? d : other.has(next) ? (-d as 1 | -1) : d };
    }
    let end: number | null = null;
    for (const f of far) if (end === null || (f - end) * d > 0) end = f;
    if (end !== null) return { floor: end, dir: -d as 1 | -1 };
    moving = false;
  }
  return null;
}

/** 列のうち次に乗る人。行き先が乗っている人と同じ人を先にし、いなければ先頭 */
export function pickFor(line: readonly { to: number }[], aboard: readonly { to: number }[]): number {
  if (!aboard.length || line.length < 2) return 0;
  return Math.max(
    0,
    line.findIndex((p) => aboard.some((r) => r.to === p.to)),
  );
}
