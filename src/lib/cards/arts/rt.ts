import { P, r1, TAU } from '../draw';

export const loop = 4;

/* レイトレーシング: 市松の床に置いた鏡の球と、その周りを回る黄色い球。鏡に映る床と球の位置は、
   目へ向かう光と物から来る光の真ん中に面の向きが来る、という反射の決まりから解く */
type V = [number, number, number];
const EYE: V = [0, 1.6, -9],
  F = 153,
  HZ = 10.5,
  CEN: V = [0, 1, 0],
  R2 = 0.5,
  TILE = 1.5;
const norm = ([x, y, z]: V): V => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const scr = ([x, y, z]: V): [number, number] => [60 + (F * x) / (z - EYE[2]), HZ + (F * (EYE[1] - y)) / (z - EYE[2])];
/** 点 q が鏡の球に映る場所。見えない側なら null */
function mirror(q: V, steps = 24, k = 0.5): V | null {
  let n: V = norm([q[0] - CEN[0], q[1] - CEN[1], q[2] - CEN[2] - 1]),
    p: V = CEN,
    v: V = n,
    h: V = n;
  for (let i = 0; i < steps; i++) {
    p = [CEN[0] + n[0], CEN[1] + n[1], CEN[2] + n[2]];
    const l = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
    v = norm([EYE[0] - p[0], EYE[1] - p[1], EYE[2] - p[2]]);
    h = norm([l[0] + v[0], l[1] + v[1], l[2] + v[2]]);
    n = norm([n[0] + k * (h[0] - n[0]), n[1] + k * (h[1] - n[1]), n[2] + k * (h[2] - n[2])]);
  }
  /* 真後ろに近い点は縁に隠れて解がないので、向きが合わなければ捨てる */
  if (Math.hypot(n[0] - h[0], n[1] - h[1], n[2] - h[2]) > 0.02) return null;
  return n[0] * v[0] + n[1] * v[1] + n[2] * v[2] > 0 ? p : null;
}
const poly = (a: [number, number][]): string => `M${a.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`;
const area = (a: [number, number][]): number =>
  Math.abs(a.reduce((s, [x, y], i) => s + x * a[(i + 1) % a.length][1] - y * a[(i + 1) % a.length][0], 0)) / 2;
/** 1 マスの縁。鏡では曲がるので辺を 2 つに分ける */
const edge = (i: number, j: number, n: number): V[] =>
  [
    [0, 0, 1, 0],
    [1, 0, 0, 1],
    [1, 1, -1, 0],
    [0, 1, 0, -1],
  ].flatMap(([a, b, da, db]) =>
    Array.from({ length: n }, (_, k): V => [(i + a + (da * k) / n - 0.5) * TILE, 0, (j + b + (db * k) / n) * TILE]),
  );
const [FLOOR, REFL] = (() => {
  let f = '',
    m = '';
  for (let j = -4; j < 6; j++)
    for (let i = -7; i <= 7; i++) {
      if ((i + j) % 2) continue;
      const s = edge(i, j, 1).map(scr);
      if (s.some(([x]) => x > 4 && x < 116) && s.some(([, y]) => y < 45)) f += poly(s);
      if (Math.abs(i) > 6 || j > 3) continue;
      const q = edge(i, j, 2).map((p) => mirror(p, 250, 0.1));
      if (q.every((p) => p)) {
        const a = q.map((p) => scr(p as V));
        if (area(a) > 0.9) m += poly(a);
      }
    }
  return [f, m];
})();
const [BX, BY] = scr(CEN),
  BR = F / 9;
/** 空が映る範囲。下の縁は地平線の像で、両端は目の高さで球の縁に着く。上は球の縁まで */
const SKY = (() => {
  const h = Array.from({ length: 41 }, (_, i): V => {
    /* 球の真後ろに近い地平線は球の縁で細かく曲がるので、そこを密に取る */
    const u = (i - 20) / 20,
      a = Math.PI * (1 - Math.sign(u) * (1 - (1 - Math.abs(u)) ** 3));
    return [900 * Math.sin(a), 0, 900 * Math.cos(a)];
  })
    .map((p) => mirror(p))
    .filter((p): p is V => !!p)
    .map(scr)
    .sort((p, q) => q[0] - p[0]);
  const y = scr([0, EYE[1], 0])[1],
    x = Math.sqrt(BR * BR - (y - BY) ** 2);
  return `M${r1(BX + x)} ${r1(y)}L${h.map(([a, b]) => `${r1(a)} ${r1(b)}`).join('L')}L${r1(BX - x)} ${r1(y)}A${BR} ${BR} 0 0 1 ${r1(BX + x)} ${r1(y)}Z`;
})();
const shadow = (x: number, z: number, r: number): string =>
  P(
    'pd',
    poly(
      Array.from({ length: 14 }, (_, i) =>
        scr([x + r * 0.5 + r * 1.15 * Math.cos((i / 14) * TAU), 0, z + r * 0.2 + r * Math.sin((i / 14) * TAU)]),
      ),
    ),
    ' fill-opacity=".6"',
  );
const glint = (x: number, y: number, r: number): string =>
  `<circle class="w2" cx="${r1(x - r * 0.42)}" cy="${r1(y - r * 0.48)}" r="${r1(r * 0.17)}"/>`;
const BALL = `<circle class="hd" cx="${BX}" cy="${r1(BY)}" r="${BR}"/>${P('fb', SKY, ' fill-opacity=".55"')}${P('fc', REFL)}`;

export function art(t: number): string {
  const a = (TAU * t) / loop - 0.62,
    q: V = [2.5 * Math.cos(a), R2, 1.6 * Math.sin(a)],
    [x, y] = scr(q),
    r = (F * R2) / (q[2] - EYE[2]);
  const ball = `<circle class="fa" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>${glint(x, y, r)}`;
  /* 鏡の球から見た黄色い球の輪郭を映す。縁では映る点だけをつなぐ */
  const w = norm([q[0], q[1] - CEN[1], q[2]]),
    e = norm([w[2], 0, -w[0]]),
    u: V = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]],
    im = Array.from({ length: 12 }, (_, i): V => {
      const c = R2 * Math.cos((i / 12) * TAU),
        s = R2 * Math.sin((i / 12) * TAU);
      return [q[0] + c * e[0] + s * u[0], q[1] + c * e[1] + s * u[1], q[2] + c * e[2] + s * u[2]];
    })
      .map((p) => mirror(p))
      .filter((p): p is V => !!p)
      .map(scr);
  const mir =
    BALL +
    (im.length > 2 ? P('fa', poly(im)) : '') +
    glint(BX, BY, BR) +
    `<circle class="c" cx="${BX}" cy="${r1(BY)}" r="${BR}"/>`;
  return (
    `<svg x="4" y="3" width="112" height="42" viewBox="4 3 112 42">${P('fc', FLOOR, ' fill-opacity=".7"')}` +
    shadow(0, 0, 1) +
    shadow(q[0], q[2], R2) +
    (q[2] > 0 ? ball + mir : mir + ball) +
    '</svg>'
  );
}
