/** 車線の図。入る車から見た並び（左が歩道側）で、車線ごとに進める向きの矢印を描く */
import { laneMoves } from './ground';
import type { Move, Road } from './road';

const W = 34;
const H = 58;

function glyph(moves: readonly Move[]): string {
  const s = moves.includes('S'),
    paths: string[] = [];
  if (s) paths.push('M17 46V14', 'M11.5 20L17 13l5.5 7');
  if (moves.includes('L'))
    paths.push(`M17 46V${s ? 36 : 30}Q17 ${s ? 29 : 22} 8 ${s ? 29 : 22}`, `M13 ${s ? 24 : 17}L7 ${s ? 29 : 22}l6 5`);
  if (moves.includes('R'))
    paths.push(
      `M17 46V${s ? 36 : 30}Q17 ${s ? 29 : 22} 26 ${s ? 29 : 22}`,
      `M21 ${s ? 24 : 17}L27 ${s ? 29 : 22}l-6 5`,
    );
  return paths.map((d) => `<path d="${d}"/>`).join('');
}
const NAME: Readonly<Record<string, string>> = { L: '左折', S: '直進', R: '右折' };

/** 続けて同じ車線は、まとめて数を付ける */
function names(list: readonly string[]): string {
  const runs: { name: string; n: number }[] = [];
  for (const name of list) {
    const last = runs.at(-1);
    if (last?.name === name) last.n++;
    else runs.push({ name, n: 1 });
  }
  return runs.map(({ name, n }) => (n > 1 ? `${name} ×${n}` : name)).join('、');
}

/** 腕 arm の車線の図と、車線の名前の並び */
export function lanesSvg(road: Road, arm: number): { svg: string; label: string } {
  const lanes = laneMoves(road, arm).reverse(),
    w = lanes.length * W;
  return {
    label: names(
      lanes.map((l) => (l.moves.length > 1 ? l.moves.map((m) => NAME[m]).join('と') : `${NAME[l.moves[0]]}専用`)),
    ),
    svg: `<svg viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" aria-hidden="true"><rect class="sig-l-r" width="${w}" height="${H}" rx="3"/>${lanes
      .map(
        ({ moves }, i) =>
          `<g transform="translate(${i * W} 0)" class="sig-l-a">${glyph(moves)}</g>${i ? `<path class="sig-l-d" d="M${i * W} 0V${H - 6}"/>` : ''}`,
      )
      .join('')}<path class="sig-l-s" d="M2 3.5H${w - 2}"/></svg>`,
  };
}
