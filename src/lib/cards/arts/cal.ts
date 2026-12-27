import { mod, P } from '../draw';

export const loop = 4.8;

/** 7 本のセグメントの並び。左上を (x, y)、幅 9・高さ 16 とする */
const SEG: Record<string, string> = {
  a: 'M1 0H8',
  b: 'M9 1V7',
  c: 'M9 9V15',
  d: 'M1 16H8',
  e: 'M0 9V15',
  f: 'M0 1V7',
  g: 'M1 8H8',
};
const LIT: Record<string, string> = { '0': 'abcdef', '1': 'bc', '9': 'abcdfg' };
const digit = (ch: string, x: number): string =>
  Object.entries(SEG)
    .map(
      ([k, d]) =>
        `<g transform="translate(${x} 7)">${(LIT[ch] ?? '').includes(k) ? P('a w', d) : P('c t', d, ' opacity=".28"')}</g>`,
    )
    .join('');
/* 電卓: 999 に 1 を足すキーを押し、右の桁から順に 0 へ替わって 1000 になる。止まった絵は 1000 */
export function art(t: number): string {
  const f = mod(t + 3, loop),
    s =
      f < 0.5
        ? '   1'
        : f < 1
          ? ' 999'
          : f < 2.2
            ? '   1'
            : f < 2.5
              ? '   0'
              : f < 2.8
                ? '  00'
                : f < 3
                  ? ' 000'
                  : '1000',
    show = f < 1 ? ' 999' : s,
    plus = f > 1 && f < 1.35,
    one = f > 1.45 && f < 1.75,
    eq = f > 1.85 && f < 2.2;
  const key = (c: number, y: number, h: number, on: boolean, cls: string, mark = ''): string => {
    const o = on ? 1 : 0,
      x = 69.5 + c * 11.9,
      at = `x="${x}" y="${y + o}" width="9.4" height="${h}" rx="2"`;
    return `<rect class="hd" ${at}/>${cls || on ? `<rect class="${on ? 'fa' : cls}" ${at} opacity="${on ? 0.8 : 0.35}"/>` : ''}<rect class="c" ${at}/>${P('c', mark)}`;
  };
  let k = '';
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) k += key(c, 6 + r * 12.8, 10.2, one && r === 2 && c === 0, '');
  k +=
    key(3, 6, 10.2, plus, 'fb', 'M107.7 11.1H112.1M109.9 8.9V13.3') +
    key(3, 18.8, 23, eq, 'fa', 'M107.7 28.7H112.1M107.7 32H112.1');
  /* 下の IC の四角は、いま足しているけたの 4 ビット */
  const v = f < 1 ? 9 : f < 2.2 ? 1 : f < 2.8 ? 10 : 1;
  return (
    '<rect class="hd" x="1.5" y="1.5" width="117" height="45" rx="5"/><rect class="c" x="1.5" y="1.5" width="117" height="45" rx="5"/>' +
    '<rect class="fc" x="6" y="4.2" width="58" height="21.6" rx="2" style="opacity:.12"/><rect class="c" x="6" y="4.2" width="58" height="21.6" rx="2"/>' +
    [...show].map((ch, i) => digit(ch, 9.5 + i * 14)).join('') +
    P('c', 'M18.5 29.6V44M27.5 29.6V44M42.5 29.6V44M51.5 29.6V44') +
    '<rect class="hd" x="13" y="31.5" width="44" height="10.6" rx="1.5"/><rect class="c" x="13" y="31.5" width="44" height="10.6" rx="1.5"/>' +
    [8, 4, 2, 1]
      .map((w, i) => `<rect class="${v & w ? 'fb' : 'b t'}" x="${18 + i * 9.4}" y="34" width="5.6" height="5.6"/>`)
      .join('') +
    k
  );
}
