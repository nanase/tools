import { mod, P, pl, r1 } from '../draw';

export const loop = 3.6;

type P2 = [number, number];
/** 地球の半径と中心 */
const R = 13,
  X = 60,
  Y = 37;
/** 道筋の点の数と刻み。時間が等しいので、点の番号をそのまま時刻に使える */
const N = 90,
  STEP = 0.07,
  FINE = 40;

const ball = (c: string, x: number, y: number, r: number, ex = ''): string =>
  `<circle class="${c}" cx="${r1(x)}" cy="${r1(y)}" r="${r}"${ex}/>`;

/** 地球の上端から速度 (u, v) で打ち出した弾の道筋（中心が原点、地球の半径と GM が 1） */
const path = (u: number, v: number): P2[] => {
  const out: P2[] = [[0, 1]],
    h = STEP / FINE;
  let x = 0,
    y = 1;
  const kick = (): void => {
    const k = h / 2 / Math.hypot(x, y) ** 3;
    u -= k * x;
    v -= k * y;
  };
  for (let i = 0; i < N && Math.hypot(x, y) <= 9; i++) {
    for (let j = 0; j < FINE; j++) {
      kick();
      x += h * u;
      y += h * v;
      kick();
    }
    out.push([x, y]);
  }
  return out;
};

/** 同じ速さで 9 方向へ。横の速さを少し足して、片側だけが脱出できるようにする（向きで行き先が変わることを表す） */
const SHOTS = Array.from({ length: 9 }, (_, i) => {
  const a = ((i + 0.5) / 9) * Math.PI,
    u = 1.372 * Math.cos(a) + 0.06,
    v = 1.372 * Math.sin(a);
  return { away: u * u + v * v > 2, p: path(u, v).map(([x, y]): P2 => [X - x * R, Y - y * R]) };
});
const LAND = 'M-9 -13q5 -4 11 -1q4 4 0 9q-5 1 -6 7q-6 -4 -5 -15zM6 0q7 -2 10 3q-3 8 -9 8q-4 -5 -1 -11z';
const LINES = SHOTS.map(({ away, p }) => P(away ? 'b' : 'a', pl(p))).join('');
const EARTH =
  ball('hd', X, Y, R + 1) +
  ball('fb', X, Y, R, ' opacity=".35"') +
  P('fb', LAND, ` transform="translate(${X} ${Y}) scale(.68)" opacity=".6"`) +
  ball('b', X, Y, R);

/** 宇宙速度: 地球から同じ速さで全方向へ打ち出した弾。落ちるものと脱出するものに分かれる */
export const art = (t: number): string => {
  const k = t === 0 ? 0.24 : mod(t / loop, 1);
  let dots = '';
  for (const { away, p } of SHOTS) {
    const [x, y] = p[Math.min(p.length - 1, Math.round(k * N))];
    if (x > -40 && x < 160 && y > -3 && y < 51) dots += ball('hd', x, y, 2.7) + ball(away ? 'fb' : 'fa', x, y, 1.9);
  }
  return LINES + EARTH + dots;
};
