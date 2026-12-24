/** DNS: 円柱のキャッシュサーバが、3 段に並んだサーバへ上の段から順に問い合わせる。聞くたびに中身がたまる */
import { ease, mod, P, r1 } from '../draw';

/** 1 か所への往復の時間と、答えが着いてからの間 [s] */
const TURN = 1.5,
  REST = 1.1;
export const loop = TURN * 3 + REST;
/** 止まっている絵の時刻。上の段に聞き終え、2 段目へ向かう途中 */
const T0 = TURN + 0.42;
/** サーバの左端と、立っている段の高さ。上の段から */
const AT = [
  [101, 19],
  [76, 28],
  [51, 37],
] as const;
/** 封筒の通り道。初めは同じで、終わりと曲がりの点が段ごとに違う */
const X0 = 16,
  Y0 = 15.5,
  WAY = [
    [98, 9, 52, 0],
    [73, 17, 40, 3],
    [47.5, 26, 33, 7],
  ] as const;

const rack = (x: number, y: number, c: string): string =>
  P('fs', `M${x} ${y}v-15h14v15Z`) +
  P('c', `M${x} ${y - 5}h14M${x} ${y - 10}h14`) +
  P(c, `M${x + 3.5} ${y - 2.5}h3M${x + 3.5} ${y - 7.5}h3M${x + 3.5} ${y - 12.5}h3`);
const mail = (c: string, x: number, y: number): string => {
  const X = r1(x - 5),
    Y = r1(y - 3.6),
    b = `M${X} ${Y}h10v7.2h-10Z`;
  return P('hd', b) + P(c, `${b}M${X} ${Y}l5 4.1l5 -4.1`);
};
const STEPS = P('fb', 'M45 46V37H70V28H95V19H119V46Z', ' opacity=".2"') + P('c', 'M45 37H70V28H95V19H119');
const CAN = 'M4 25v14a12 4 0 0 0 24 0v-14',
  LID = 'M4 25a12 4 0 1 0 24 0a12 4 0 1 0 -24 0Z';

export function art(t: number): string {
  const u = Math.round(mod(t + T0, loop) * 1000) / 1000,
    i = Math.min(3, Math.floor(u / TURN)),
    v = (u - i * TURN) / TURN,
    /* 中身の量。答えが着くたびに 3 分の 1 ずつ増え、周の終わりに空になる */
    full = i === 3 ? 1 - ease((v * TURN - REST + 0.4) / 0.4) : (i + ease((v - 0.92) / 0.08)) / 3,
    y = r1(39 - 14 * full);
  let s = STEPS + AT.map(([x, h], k) => rack(x, h, k <= i && full + (i < 3 ? 1 : 0) > 0.5 ? 'b' : 'c')).join('');
  s +=
    P('fs', `${CAN}Z`) +
    (full > 0.02 ? P('fb', `M4 ${y}V39a12 4 0 0 0 24 0V${y}a12 4 0 0 1 -24 0Z`, ' opacity=".45"') : '') +
    P('fs', LID) +
    P('b', CAN + LID);
  if (i < 3) {
    const [x, h, cx, cy] = WAY[i],
      go = v < 0.5,
      f = ease(go ? v * 2 : 2 - v * 2),
      g = 1 - f,
      q = (a: number, b: number, c: number): number => g * g * a + 2 * g * f * b + f * f * c;
    s +=
      P('c d', `M${X0} ${Y0}Q${cx} ${cy} ${x} ${h}`) +
      mail(go ? 's4' : i === 2 ? 's3' : 's5', q(X0, cx, x), q(Y0, cy, h));
  }
  return s;
}
