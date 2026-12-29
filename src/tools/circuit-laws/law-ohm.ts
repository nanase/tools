/** オームの法則の図。電圧と電流のグラフで、抵抗が線の傾きを決める */
import { AMP, BOARD, ceil, dot, equals, equation, head, hue, path, shown, text, tsym, VOLT } from './draw';
import { amp, num } from './format';

export interface Point {
  /** 抵抗 [kΩ]・電圧 [V]・電流 [mA] */
  r: number;
  v: number;
  i: number;
}
/** was は抵抗を変える前の値。今の線と見比べるために点線で残す */
export function ohmFig(W: number, H: number, id: string, now: Point, was: Point | null): string {
  const low = H < 300,
    x0 = 62,
    x1 = W - 30,
    y0 = H - (low ? 62 : 84),
    y1 = low ? 74 : 78,
    vm = ceil(now.v, [9, 18, 36]),
    im = ceil(now.i, [3, 6, 12, 24, 48]);
  const X = (v: number) => x0 + ((x1 - x0) * v) / vm,
    Y = (i: number) => y0 - ((y0 - y1) * i) / im;
  let g = head(W, 'オームの法則', '電圧 ÷ 抵抗 = 電流');
  for (let q = 1; q <= 3; q++) {
    const [v, i] = [(vm * q) / 3, (im * q) / 3];
    g += path(`M${X(v)} ${y0}V${y1}M${x0} ${Y(i)}H${x1}`, 'gr');
    g += text(X(v), y0 + 17, num(v, 0), 't') + text(x0 - 8, Y(i) + 4, num(i, 0), 't', 'end');
  }
  g += path(`M${x0} ${y1 - 8}V${y0}H${x1 + 8}`, 'ax');
  g += text(x1 + 6, y0 - 8, '電圧 [V]', 'c', 'end') + text(x0 + 8, y1 - 8, '電流 [mA]', 'c', 'start');
  /** 抵抗 r の線がグラフの端に届く点 */
  const tip = (r: number): readonly [v: number, i: number] => (vm / r <= im ? [vm, vm / r] : [im * r, im]);
  const line = (r: number, c: string, stroke = '') => path(`M${x0} ${y0}L${X(tip(r)[0])} ${Y(tip(r)[1])}`, c, stroke);
  let old = '';
  if (was && Math.abs(was.r - now.r) > 1e-3) {
    g += line(was.r, 'wa');
    if (was.v <= vm && was.i <= im) g += dot(X(was.v), Y(was.i), 6, 'none', '#c3d0dc', 2);
    /* 今の線と反対の側で、今の電圧の縦線と重ならない所に書く。狭くて重なるときは、縦線の上に縁取りをして書く */
    const under = was.r > now.r,
      [v, i] = tip(was.r),
      from = (at: number): number => X(v * at) + (under ? 8 : -66),
      clear = (at: number): boolean => from(at) > X(now.v) + 6 || from(at) + 58 < X(now.v) - 6,
      at = (under ? [0.62, 0.74, 0.46] : [0.74, 0.86, 0.6]).find(clear) ?? 0.62;
    old = text(
      X(v * at) + (under ? 8 : -8),
      Y(i * at) + (under ? 16 : -4),
      `前 ${was.r} kΩ`,
      'p',
      under ? 'start' : 'end',
    );
  }
  g += line(now.r, 'ry', hue(id));
  const [v, i] = tip(now.r),
    /* 右に書く幅がなければ、線の先の上に書く */
    over = X(v) + 110 > W;
  g += text(
    X(v) + (over ? 0 : 10),
    Y(i) + (over ? -8 : 14),
    `${tsym(id)} ${now.r} kΩ`,
    'n',
    over ? 'end' : 'start',
    hue(id),
  );
  g += path(`M${X(now.v)} ${y0}V${Y(now.i)}`, 'gv') + path(`M${X(now.v)} ${Y(now.i)}H${x0}`, 'gi');
  g += old + dot(X(now.v), Y(now.i), 8, '#fff', BOARD, 3);
  return (
    g +
    equation(W, H - (low ? 14 : 22), [
      [`${num(now.v)} V`, VOLT],
      ['÷'],
      [`${now.r} kΩ`, hue(id)],
      [equals(shown(now.v), shown(now.i) * now.r)],
      [amp(now.i), AMP],
    ])
  );
}
