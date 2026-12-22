import { hn, mod, P, pl, r1 } from '../draw';

export const loop = 4;

/* 雑音の混じった JJY の信号が左からデジタル時計へ流れ込む。1 秒を 14 に縮め、4 秒（マーカ・0・1・0）でくり返す。
   時計の数字は、乱れた線の点灯から左の桁の順に定まる（12 コマ/秒） */
const HI = [0.2, 0.8, 0.5, 0.8],
  S = 14;
const wave = (t: number): string => {
  const p: [number, number][] = [];
  for (let i = 0; i <= 50; i++) {
    /* 信号に張り付いた点。右へ流れて時計に入る */
    const n = i + Math.ceil((-t * S) / 0.98),
      x = 4 + n * 0.98 + t * S;
    if (x < 3.9 || x > 51) continue;
    const j = mod(-n, Math.round((4 * S) / 0.98)),
      u = mod(j * 0.98, 4 * S) / S,
      k = Math.floor(u),
      amp = u - k < HI[k] ? 13.5 : 1.6;
    p.push([x, 24 + (j % 2 ? 1 : -1) * amp + 5 * (hn(j * 7 + 3) - 0.5)]);
  }
  return pl(p);
};
const SEG = ['M0 0H7', 'M7 0V7.5', 'M7 7.5V15', 'M0 15H7', 'M0 7.5V15', 'M0 0V7.5', 'M0 7.5H7'],
  ON: Record<string, string> = { 0: '012345', 1: '12', 2: '01346', 8: '0123456' },
  XS = [64, 76, 91.5, 103.5];
export function art(t: number): string {
  const u = mod(t, loop),
    f = Math.floor(u * 12 + 1e-9);
  let on = '',
    off = '';
  [...'1028'].forEach((n, d) => {
    const noisy = u >= 0.5 && u < 1.6 + d * 0.5;
    for (let i = 0; i < 7; i++) {
      const lit = noisy ? hn(f * 31 + d * 7 + i) < 0.5 : ON[n].includes(String(i));
      const m = (SEG[i].match(/[\d.]+/g) ?? []).map(Number),
        h = SEG[i].includes('H'),
        s = h ? `M${r1(XS[d] + m[0])} ${16 + m[1]}h${m[2] - m[0]}` : `M${r1(XS[d] + m[0])} ${16 + m[1]}v${m[2] - m[1]}`;
      if (lit) on += s;
      else off += s;
    }
  });
  return (
    P('b', wave(mod(t, loop))) +
    P('fs', 'M61 6.5H112Q116 6.5 116 10.5V37Q116 41 112 41H61Q57 41 57 37V10.5Q57 6.5 61 6.5Z') +
    P('c', 'M66 41L64 44.5M107 41L109 44.5') +
    P('c t', off, ' opacity=".25"') +
    P('a', on) +
    '<circle class="fa" cx="87.3" cy="20.5" r="1.3"/><circle class="fa" cx="87.3" cy="27" r="1.3"/>'
  );
}
