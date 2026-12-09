import { P, r1 } from '../draw';
import { FIXED as PM_FIXED } from '../shared/proper-motion-fixed';

/**
 * 固有運動の図柄のコマ: 北斗七星の 7 星を今から 10 万年後まで 36 等分した年に置き、今の星座の中心の接平面へ写して
 * 図柄の上の枠（x 12〜108、y 4〜31）に収める。並びはアルカイドからドゥーベ・メラク・フェクダを回ってメグレズへ戻る折れ線
 */
const PM_DIP = ['アルカイド', 'ミザール', 'アリオト', 'メグレズ', 'ドゥーベ', 'メラク', 'フェクダ', 'メグレズ'];

let PM_FR: [number, number][][] | null = null;

function pmFrames(): [number, number][][] {
  if (PM_FR) return PM_FR;
  const star = (nm: string) => PM_FIXED.find((x) => x[0] === nm) as (typeof PM_FIXED)[number];
  const dir = (nm: string, k: number): [number, number, number] => {
    const s = star(nm),
      t = (26 + (100000 * k) / 36) / 1000,
      p = [0, 1, 2].map((j) => (s[1][j] as number) + (s[2][j] as number) * t),
      l = Math.hypot(p[0] as number, p[1] as number, p[2] as number);
    return [(p[0] as number) / l, (p[1] as number) / l, (p[2] as number) / l];
  };
  const sum = PM_DIP.slice(0, 7).reduce((a, nm) => a.map((x, j) => x + (dir(nm, 0)[j] as number)), [0, 0, 0]),
    sl = Math.hypot(sum[0] as number, sum[1] as number, sum[2] as number),
    c = sum.map((x) => x / sl) as [number, number, number],
    el = Math.hypot(c[1], c[0]),
    e = [-c[1] / el, c[0] / el, 0],
    n = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]],
    dot = (a: number[], b: number[]) =>
      (a[0] as number) * (b[0] as number) + (a[1] as number) * (b[1] as number) + (a[2] as number) * (b[2] as number);
  const raw = Array.from({ length: 37 }, (_, k) =>
    PM_DIP.map((nm): [number, number] => {
      const v = dir(nm, k),
        z = dot(v, c);
      return [-dot(v, e) / z, dot(v, n) / z];
    }),
  );
  const all = raw.flat(),
    xs = all.map((p) => p[0]),
    ys = all.map((p) => p[1]),
    x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys),
    k = Math.min(96 / (x1 - x0), 27 / (y1 - y0)),
    ox = 60 - ((x0 + x1) / 2) * k,
    oy = 17.5 + ((y0 + y1) / 2) * k;
  PM_FR = raw.map((f) => f.map(([x, y]): [number, number] => [r1(ox + x * k), r1(oy - y * k)]));
  return PM_FR;
}

export const loop = 4;

/*
 * 固有運動（案 C）: 下の年のバーのつまみが今（中央）から右へ 36 コマで進み、北斗七星が 10 万年後の形へゆがむ。
 * 今の形は点線で残す。終わりで 12 コマ止めて初めへ戻る。止まっているときは今の形
 */
export function art(t: number): string {
  const fr = pmFrames(),
    k = Math.min(36, Math.floor(t * 12 + 1e-9) % 48),
    f = fr[k] as [number, number][],
    line = (ps: [number, number][]) => ps.map((p, j) => `${j ? 'L' : 'M'}${p[0]} ${p[1]}`).join(''),
    xk = r1(60 + (48 * k) / 36);
  let s = (k ? P('c t d', line(fr[0] as [number, number][])) : '') + P('c', line(f));
  for (const p of f.slice(0, 7)) s += `<circle class="fc" cx="${p[0]}" cy="${p[1]}" r="1.9"/>`;
  return `${s}${P('c t', 'M12 41H108M60 38V44')}${k ? P('a', `M60 41H${xk}`) : ''}<circle class="fa" cx="${xk}" cy="41" r="3"/>`;
}
