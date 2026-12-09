import { fx, mod, P, r1, TAU } from '../draw';

/* ---------- ギター: 弦長 87 のフレット（12 平均律） ---------- */
const fret = (n: number): number => 14 + 87 * (1 - 2 ** (-n / 12));

export const loop = 3;

/* ギター: 横に倒したギター。5 フレットを押さえた 1 本を弾き、振れて減衰する */
export function art(t: number): string {
  let s = P(
    'c',
    'M60 24C60 13 64 9 72 9C79 9 81 12 86 12C91 12 93 4 102 4C112 4 116 13 116 24C116 35 112 44 102 44C93 44 91 36 86 36C81 36 79 39 72 39C64 39 60 35 60 24Z',
  );
  s += '<circle class="c" cx="78" cy="24" r="6.5"/><circle class="b t" cx="78" cy="24" r="8.2"/>';
  s += P('c', 'M14 19.5L5 18.2V29.8L14 28.5ZM14 19.5L70 17.5V30.5L14 28.5');
  let fr = '',
    st = '';
  for (let n = 1; n <= 14; n++) {
    const x = fret(n),
      h = 4.5 + ((x - 14) / 56) * 2;
    fr += `M${r1(x)} ${r1(24 - h)}V${r1(24 + h)}`;
  }
  for (let i = 0; i < 6; i++) if (i !== 3) st += `M14 ${r1(24 + (i - 2.5) * 1.6)}L101 ${r1(24 + (i - 2.5) * 2)}`;
  s += `${P('c t', fr)}<rect class="c" x="99.5" y="18" width="3.5" height="12"/>${P('c t', st)}`;
  /* 弾く弦: ナットで 24.8、駒で 25 */
  const x5 = fret(5),
    len = 101 - x5,
    y0 = (x: number): number => 24.8 + (0.2 * (x - 14)) / 87;
  s += P('c t', `M14 24.8L${r1(x5)} ${r1(y0(x5))}`);
  if (!t) {
    const env = (sg: number): string => fx((x) => y0(x) + sg * 3.2 * Math.sin((Math.PI * (x - x5)) / len), x5, 101, 24);
    return s + P('a', env(1)) + P('a', env(-1));
  }
  /* 駒から 0.35 の位置を弾いた弦のモードの和（基本の周期はゆっくり見せるため 0.6 s） */
  const u0 = 0.65,
    tt = mod(t, 3),
    A = 3.4 * Math.exp(-0.9 * tt);
  const disp = (u: number): number => {
    let v = 0;
    for (let n = 1; n <= 10; n++)
      v +=
        (2 / (n * n * Math.PI * Math.PI * u0 * (1 - u0))) *
        Math.sin(n * Math.PI * u0) *
        Math.sin(n * Math.PI * u) *
        Math.cos(n * TAU * 1.6 * tt);
    return v;
  };
  return (
    s +
    P(
      'a',
      fx((x) => y0(x) - A * disp((x - x5) / len), x5, 101, 60),
    )
  );
}
