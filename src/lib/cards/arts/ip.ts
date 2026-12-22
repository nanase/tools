import { gbDot, mod, P, pl, r1, TAU } from '../draw';

export const loop = 6;

const DT = 0.002,
  N = Math.round(loop / DT),
  /** 台車の目標の位置（旗の手前。中央から、棒の長さが 1） */
  G = 0.78;
/** [棒の角度 rad, 台車の位置]。旗は 1 周の半分ごとに左右へ替わる。前の周の続きから始めて、周の継ぎ目をそろえる */
const SIM: [number, number][] = [];
{
  let th = 0,
    w = 0,
    x = -G,
    v = 0;
  for (let i = 0; i < 3 * N; i++) {
    if (i >= 2 * N) SIM.push([th, x]);
    const g = i % N < N / 2 ? G : -G,
      a = 60 * th + 16.6 * w + 7.4 * (x - g) + 7.2 * v;
    w += (12 * Math.sin(th) - a * Math.cos(th)) * DT;
    v += a * DT;
    th += w * DT;
    x += v * DT;
  }
}
/** 右へ走り出して棒が最も傾く時刻を、止まった絵にする */
const T0 = SIM.reduce((m, s, i) => (s[0] > SIM[m][0] ? i : m), 0) * DT;

/* 倒立振子: 台車は先に逆へ動いて棒を進む側へ傾け、傾いた棒の下へ入るように走り、旗の手前で立て直して止まる */
export function art(t: number): string {
  const u = mod(t + T0, loop),
    [th, xs] = SIM[Math.floor(u / DT + 1e-6) % N],
    x = 60 + xs * 34,
    flag = u < loop / 2 ? 1 : -1,
    /* 旗は 0.25 秒で消えて、反対側に現れる */
    f = Math.min(1, mod(u, loop / 2) / 0.25),
    pole = (g: number, op: number): string =>
      op > 0
        ? `<g opacity="${op.toFixed(2)}">${P('b', `M${60 + g * 51} 45V12`)}${P('fb', `M${60 + g * 51} 12l${-g * 10} 4l${g * 10} 4Z`)}</g>`
        : '',
    px = x + 27 * Math.sin(th),
    py = 33 - 27 * Math.cos(th);
  let s =
    P('c', 'M4 45H116M4 45V40M116 45V40') +
    pole(flag, f) +
    pole(-flag, 1 - f) +
    P('c d t', `M${r1(x)} 31V4`) +
    P(
      'a',
      pl([
        [x, 32],
        [px, py],
      ]),
      ' style="stroke-width:3.5"',
    ) +
    gbDot('fa', px, py, 4.4);
  s += P('fs', `M${r1(x - 18)} 32H${r1(x + 18)}V40H${r1(x - 18)}Z`) + gbDot('hd', x, 32, 3.4) + gbDot('c', x, 32, 2.6);
  for (const k of [-11, 11]) {
    const cx = x + k,
      a = (x - 60) / 4.2;
    s += gbDot('fs', cx, 40.6, 4.2);
    for (let i = 0; i < 3; i++) {
      const c = 4.2 * Math.cos(a + (i * TAU) / 6),
        d = 4.2 * Math.sin(a + (i * TAU) / 6);
      s += P('c t', `M${r1(cx - c)} ${r1(40.6 - d)}L${r1(cx + c)} ${r1(40.6 + d)}`);
    }
  }
  return s;
}
