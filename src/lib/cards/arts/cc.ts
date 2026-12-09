import { P } from '../draw';

export const loop = 2;

/* 抵抗カラーコード: 色帯を 1 本ずつ読む */
export function art(t: number): string {
  const k = t ? Math.floor(t * 2.5) % 5 : -1;
  return (
    P('c', 'M4 24H30M90 24H116') +
    '<rect class="c" x="30" y="14" width="60" height="20" rx="8"/>' +
    [42, 52, 62, 78]
      .map((x, i) =>
        P(i === 3 ? 'b' : 'a', i === k ? `M${x} 11V37` : `M${x} 14V34`, i === k ? ' style="stroke-width:4"' : ''),
      )
      .join('')
  );
}
