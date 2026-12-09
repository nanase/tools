import { mod, P } from '../draw';

export const loop = 4;

/* リレー回路: リレー 1 個の 2 つの回路。左の回路のスイッチでコイルに電流が流れ、少し遅れて右の回路の a 接点が閉じて
     ランプが点く。コイルと接点のあいだの破線は機械のつながり。電流の線とランプは ch1（4 コマ/s、16 コマで 1 周） */
export function art(t: number): string {
  const f = mod(Math.floor(t * 4 + 1e-9), 16),
    sw = f >= 2 && f < 10,
    ct = f >= 3 && f < 11;
  const dot = (x: number) => P('fc', `M${x - 1.6} 10a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z`);
  /* 接点（左の端子 x、長さ 16）。閉じていれば横、開いていれば跳ね上がる */
  const blade = (x: number, c: boolean) => P(c ? 'a' : 'c', c ? `M${x} 10H${x + 16}` : `M${x} 10L${x + 15} 3`);
  return (
    P(sw ? 'a' : 'c t', 'M6 10H14M30 10H45V16M45 34V42H6V10') +
    dot(14) +
    dot(30) +
    blade(14, sw) +
    (sw ? '<rect class="fa" x="40" y="16" width="10" height="18"/>' : P('c', 'M40 16h10v18h-10Z')) +
    P('c d', 'M50 25H72') +
    P(ct ? 'a' : 'c t', 'M66 10H72M88 10H114V42H66V10') +
    dot(72) +
    dot(88) +
    blade(72, ct) +
    P(ct ? 'fa' : 'c', 'M98 26a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z') +
    P(ct ? 'c' : 'c t', 'M100.2 21.8l7.6 8.4M107.8 21.8l-7.6 8.4')
  );
}
