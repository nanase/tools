import { gbDot, P, pl, r1, TAU } from '../draw';

export const loop = 5;

const D = Math.PI / 180,
  /** 22° の内暈の半径。1° が 0.8 */
  K = 0.8;
/** 太陽の高さ e [rad] での幻日の離角 [°]。傾いた光線には屈折率が大きく影響する（Bravais） */
const dog = (e: number): number => {
  const n = Math.sqrt(1.31 ** 2 - Math.sin(e) ** 2) / Math.cos(e),
    w = 2 * Math.asin(n / 2) - Math.PI / 3;
  return (2 * Math.asin(Math.cos(e) * Math.sin(w / 2))) / D;
};
const LAND = 'M4 41Q16 36 30 39.5T58 40.5T88 38.5T116 40';

/* 内暈と幻日: 内暈は内側が赤く外側が青い。幻日も太陽の側が赤く、外へ尾を引く。薄い青の弧は 46° の外暈。人と木は地平の影絵 */
export function art(t: number): string {
  const e = 22 + 12 * Math.sin((TAU * t) / loop),
    sy = 41 - e * K,
    x0 = 58,
    arc = (r: number): string => {
      /* 上に出た分だけ切る */
      const p: [number, number][] = [];
      let d = '';
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * TAU + 1.2,
          x = x0 + r * Math.cos(a),
          y = sy + r * Math.sin(a);
        if (y > -3 && y < 40) p.push([x, y]);
        else if (p.length) d += pl(p.splice(0));
      }
      return p.length ? d + pl(p) : d;
    };
  const px = dog(e * D) * K;
  let s =
    P('c t g', `M19 ${r1(sy)}H${r1(x0 - px - 12)}M${r1(x0 + px + 12)} ${r1(sy)}H102`) +
    P('s0', arc(16.4)) +
    P('s2', arc(17.7)) +
    P('s4', arc(19));
  s += P('b g', arc(46 * K));
  s += gbDot('fa', x0, sy, 4.6);
  let ray = '';
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12;
    ray += `M${r1(x0 + 6.6 * Math.cos(a))} ${r1(sy + 6.6 * Math.sin(a))}L${r1(x0 + (i % 2 ? 8.6 : 10) * Math.cos(a))} ${r1(sy + (i % 2 ? 8.6 : 10) * Math.sin(a))}`;
  }
  s += P('a t', ray);
  for (const g of [-1, 1]) {
    const x = x0 + g * px;
    s +=
      P(
        'fa',
        `M${r1(x)} ${r1(sy - 3)}Q${r1(x + g * 9)} ${r1(sy - 2.4)} ${r1(x + g * 15)} ${r1(sy)}Q${r1(x + g * 9)} ${r1(sy + 2.4)} ${r1(x)} ${r1(sy + 3)}Z`,
        ' opacity=".4"',
      ) +
      gbDot('hd', x, sy, 4) +
      gbDot('fr', x - g * 0.8, sy, 3.2) +
      gbDot('fa', x + g * 0.8, sy, 3.2);
  }
  s += P('hd', `${LAND}V48H4Z`) + P('fc', `${LAND}V45H4Z`, ' style="opacity:.3"') + P('c', LAND);
  /* 木 2 本と、見上げる人 */
  s += P(
    'fc',
    'M11 21L16 30H13.6L18 38H4L8.4 30H6ZM10 38h2v3h-2ZM24 28L28 35H26L29 40H19L22 35H20Z',
    ' style="opacity:1"',
  );
  s +=
    gbDot('fc', 109, 28.2, 2.3).replace('/>', ' style="opacity:1"/>') +
    P(
      'fc',
      'M106.4 32Q109 30.6 111.4 32L112 37H110.8L110.4 43H109.4L109 38.6L108.6 43H107.6L107.2 37H106Z',
      ' style="opacity:1"',
    );
  return s;
}
