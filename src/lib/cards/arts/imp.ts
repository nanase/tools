import { ease, P, pl, r1 } from '../draw';

export const loop = 4.2;

const CX = 60,
  GY = 29,
  RM = 23,
  /* 掘削が続く時間 [s] と重力 */
  TE = 1.15,
  G = 27;
const cl = (v: number): number => Math.max(0, Math.min(1, v));
/** 衝突から q 秒後のクレーターの半径 */
const rad = (q: number): number => RM * cl(q / TE) ** 0.45;
/** 衝突から q 秒後に縁を出て、仰角 a で飛ぶ岩の、s 秒後の位置（右側）。先に出た岩ほど速い */
const fly = (q: number, s: number, a: number): [number, number] => {
  const v = 47 - 29 * (q / TE) ** 0.6,
    d = s - q;
  return [rad(q) + v * Math.cos(a) * d, GY - v * Math.sin(a) * d + (G / 2) * d * d];
};

/* 天体衝突: 地面の断面。噴出物は縁から斜め 40〜57° に出て、開いた幕の形で広がり、外側に積もる。
   衝突からの時刻 s。止まっている絵は掘削の終わりごろ */
export function art(t: number): string {
  const s = ((t + 2.07) % loop) - 0.9,
    /* 終わりの 0.5 秒で、できたクレーターを薄くして初めの平らな地面へ替える */
    old = s < 0 ? 0 : 1 - ease((s - 2.75) / 0.5),
    R = Math.max(0.1, rad(s)),
    /* 掘削の後、底が浅くなる */
    dep = 13.5 * cl(s / TE) ** 0.5 - 4 * ease((s - TE) / 0.8),
    rim = 3.2 * cl(s / TE),
    gy = (x: number): number => {
      const a = Math.abs(x - CX);
      return GY + (a < R ? dep * (1 - (a / R) ** 2) - rim * (a / R) ** 6 : -rim * Math.exp(-(a - R) / 7));
    };
  const g: [number, number][] = [];
  for (let i = 0; i <= 56; i++) g.push([4 + 2 * i, gy(4 + 2 * i)]);
  let o = P('fc', `${pl(g)}V45H4Z`, ' style="opacity:.28"');
  const flat = P('fc', `M4 ${GY}H116V45H4Z`, ' style="opacity:.28"') + P('c', `M4 ${GY}H116`);
  /* 地下へ広がる衝撃波 */
  for (const d of [0, 0.22]) {
    const w = 62 * (s - d) + 4,
      a = 1 - (s - d) / 0.9;
    if (s < d || a <= 0.05 || w > 48) continue;
    const p: [number, number][] = [];
    for (let i = 0; i <= 24; i++) {
      const b = (i / 24) * Math.PI,
        x = CX + w * Math.cos(b),
        y = GY + w * Math.sin(b);
      if (x > 4 && x < 116 && y < 45 && y > gy(x) + 1) p.push([x, y]);
      else if (p.length > 1) {
        o += P('b', pl(p), ` opacity="${r1(a)}"`);
        p.length = 0;
      }
    }
    if (p.length > 1) o += P('b', pl(p), ` opacity="${r1(a)}"`);
  }
  if (s > 0) {
    /* 底にたまった溶けた岩 */
    const hot = 1 - cl((s - 1.2) / 1.6);
    if (hot > 0.05) {
      const q = R * 0.5,
        p: [number, number][] = [];
      for (let i = 0; i <= 10; i++) p.push([CX - q + (q * i) / 5, gy(CX - q + (q * i) / 5)]);
      o += P('ka', `${pl(p)}Z`, ` opacity="${r1(0.8 * hot)}"`);
    }
    /* 噴出物の幕と、大きな岩 */
    for (const m of [1, -1]) {
      const inn: [number, number][] = [],
        out: [number, number][] = [];
      for (let i = 0; i <= 16; i++) {
        const q = Math.min(s, TE) * (0.02 + (0.98 * i) / 16),
          a = fly(q, s, 1.0),
          b = fly(q, s, 0.7);
        if (a[1] < GY && a[1] > 3 && a[0] < 55) inn.push([CX + m * a[0], a[1]]);
        if (b[1] < GY && b[1] > 3 && b[0] < 55) out.push([CX + m * b[0], b[1]]);
      }
      if (inn.length > 1 && out.length > 1) {
        o += P('fa', `${pl([...inn, ...out.reverse()])}Z`, ' opacity=".4"');
        o += P('a', pl(inn));
      }
      /* 大きな岩: 先に出たものほど遠くに落ち、落ちた所に残る */
      for (let i = 0; i < 6; i++) {
        const q = 0.08 + i * 0.16;
        if (s < q) continue;
        const e = 0.72 + 0.09 * ((i * 3) % 4),
          far = 51 - 4 * i - rad(q),
          v = Math.sqrt((far * G) / Math.sin(2 * e)),
          d = Math.min(s - q, (2 * v * Math.sin(e)) / G),
          x = CX + m * (rad(q) + v * Math.cos(e) * d),
          r = 1.3 + 0.3 * (i % 3),
          y = Math.min(GY - v * Math.sin(e) * d + (G / 2) * d * d, gy(x) - r);
        o += `<circle class="fa" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>`;
      }
    }
  }
  o += P('c', pl(g));
  if (s >= 0 && old < 1) o = `<g opacity="${r1(1 - old)}">${flat}</g><g opacity="${r1(old)}">${o}</g>`;
  if (s < 0.08) {
    const u = (s + 0.9) / 0.9,
      x = CX + 46 * (1 - u),
      y = GY - 1 - 21 * (1 - u),
      /* 現れる所は薄くから */
      fade = u < 0.2 ? ` opacity="${r1(u * 5)}"` : '';
    if (s < 0)
      o +=
        P('a', `M${r1(x + 6)} ${r1(y - 2.7)}L${r1(x + 6 + 8 * u)} ${r1(y - 2.7 - 3.7 * u)}`, fade) +
        `<circle class="fa" cx="${r1(x)}" cy="${r1(y)}" r="4"${fade}/>`;
  }
  /* 当たった瞬間の閃光 */
  if (s >= 0 && s < 0.3) {
    let f = '';
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI * ((i + 0.5) / 9),
        l = 8 + 34 * s;
      f += `M${r1(CX + (l - 5) * Math.cos(a))} ${r1(GY + (l - 5) * Math.sin(a))}L${r1(CX + (l + 5) * Math.cos(a))} ${r1(GY + (l + 5) * Math.sin(a))}`;
    }
    o += P('kr', f);
  }
  return o;
}
