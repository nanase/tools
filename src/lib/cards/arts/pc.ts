import { gbDot, mod, P, pl, r1, TAU } from '../draw';

export const loop = 3;

type Pt = [number, number];
const CX = 60,
  CY = 25,
  K = 0.34,
  TN = 2;
/** 斜めから見た渦巻き。q は外の端からの回転数。上から見て反時計回りに内へ向かう（手前は左から右へ） */
const coil = (q: number): Pt => {
  const r = 35 - 7.5 * q,
    a = Math.PI * 0.75 - TAU * q;
  return [CX + r * Math.cos(a), CY + r * K * Math.sin(a)];
};
/** 奥の半分と手前の半分に分ける */
const [BACK, FRONT] = (() => {
  const o = ['', ''];
  let run: Pt[] = [],
    was = -1;
  for (let i = 0; i <= TN * 40; i++) {
    const p = coil(i / 40),
      f = p[1] >= CY ? 1 : 0;
    if (was >= 0 && f !== was) {
      run.push(p);
      o[was] += pl(run);
      run = [];
    }
    run.push(p);
    was = f;
  }
  o[was] += pl(run);
  return o;
})();
/** 銅線の束を囲む磁力線: [中心の x のずれ, 横の半径, 縦の半径] */
const LOOPS = [
  [28.5, 14.5, 12],
  [30, 25.5, 20.5],
];
const at = (g: number, [c, rx, ry]: number[], a: number): Pt => [
  CX + g * (c + rx * Math.cos(a)),
  24 + ry * Math.sin(a),
];
const FIELD = LOOPS.map((l) =>
  [1, -1].map((g) => `${pl(Array.from({ length: 40 }, (_, i) => at(g, l, (TAU * i) / 40)))}Z`).join(''),
).join('');
const head = ([x, y]: Pt, a: number): string => {
  const c = Math.cos(a),
    s = Math.sin(a),
    q = (u: number, v: number): Pt => [x + u * c - v * s, y + u * s + v * c];
  return `${pl([q(3.4, 0), q(-2.2, 3), q(-2.2, -3)])}Z`;
};

/* PCB コイル: 渦巻きを斜め上から見て、軸を含む面の磁力線を重ねる。電流が上から見て反時計回りなので、
   磁力線は中央を上へ抜け、外側を下へ回る。磁力線は奥の銅箔の手前、手前の銅箔の奥にある */
export function art(t: number): string {
  let h = head([CX, 4 + mod(-t * 13 + 12, 39)], -Math.PI / 2);
  LOOPS.forEach((l, i) => {
    for (let k = 0; k <= i; k++) {
      const a = (TAU * (mod(t, loop) / loop + k)) / (i + 1) + (i ? 1.1 : 3.3);
      for (const g of [1, -1]) {
        const [x, y] = at(g, l, a),
          [x1, y1] = at(g, l, a + 0.01);
        h += head([x, y], Math.atan2(y1 - y, x1 - x));
      }
    }
  });
  let d = '';
  for (let i = 0; i < 10; i++) {
    const [x, y] = coil((TN * (i + mod(t, 1))) / 10);
    d += `M${r1(x - 0.8)} ${r1(y)}a.8 .8 0 1 0 1.6 0a.8 .8 0 1 0 -1.6 0Z`;
  }
  const [x0, y0] = coil(0);
  const lead = `M${r1(x0)} ${r1(y0)}L${r1(x0 - 7)} 44`;
  return (
    P('a', BACK) +
    P('b', `${FIELD}M${CX} 3.5V45`) +
    P('fb', h) +
    P('hl', FRONT + lead) +
    P('a', FRONT + lead) +
    P('hd', d) +
    gbDot('ka', ...coil(TN), 2.2)
  );
}
