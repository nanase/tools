/** 層の図に重ねる、光の振動の矢印・光の道すじ・層の名前の位置 */
import { hull } from '@lib/gfx/view3d';
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { type Bench, HALF, Z } from './bench';
import { LIGHT, swing } from './glyph';
import { AXES, type E4, pass, ray } from './light';

const R0 = ray(0, 0);
/** 2 色の図で矢印を置くセグメント（b・c・e・g）。隣り合うものだけに置き、混み合わないようにする */
const SHOWN = [1, 2, 4, 6];

/** 光の振動の矢印。後ろの偏光板の後・液晶の後・前の偏光板の後の 3 か所に置く */
export function arrows(g: CanvasRenderingContext2D, bench: Bench): void {
  const { st, look, mode } = bench;
  const [r0, r1] = AXES[mode].map((a) => pass(R0, a));
  const mono = look === 'mono';
  const r = mono ? 0.15 : 0.2;
  const all = bench.spots();
  const list = mono ? SHOWN.map((i) => all[i]) : all.map((q) => ({ ...q, y: 0.45 }));
  for (const q of list) swing(g, st, q.x, q.y, (Z.rear + Z.com) / 2, [r0[0], 0, r0[1], 0], r);
  for (const q of list) swing(g, st, q.x, q.y, Z.top + 0.16, bench.parts[q.k].out, r);
  for (const q of list) {
    const o = bench.parts[q.k].out;
    const m = Math.hypot(o[0] * r1[0] + o[2] * r1[1], o[1] * r1[0] + o[3] * r1[1]);
    const to: E4 = [r1[0] * m, 0, r1[1] * m, 0];
    const tint = mono ? undefined : ['#ff8d82', '#8af0a4', '#9dbcff'][q.k];
    swing(g, st, q.x, q.y, Z.front[look] + 0.12, to, r, tint);
  }
}

/**
 * 2 色の液晶に前から入った部屋の光の道すじ。電圧のない部分では反射板ではね返って戻り、電圧をかけた部分では後ろの偏光板で止まる。
 * [x, y] は板の上の座標
 */
export function roundTrip(g: CanvasRenderingContext2D, bench: Bench, [x, y]: Pt, stopped: boolean): void {
  const [a, b] = [Z.front.mono + 0.62, stopped ? Z.rear : Z.back].map((z) => bench.st.px([x, y, z]));
  const t = Math.atan2(a[1] - b[1], a[0] - b[0]);
  const lines: Pt[][] = [];
  if (stopped) {
    lines.push([
      [a[0], a[1]],
      [b[0], b[1]],
    ]);
    for (const s of [-5, 5])
      lines.push([
        [b[0] - 5, b[1] - s],
        [b[0] + 5, b[1] + s],
      ]);
  } else {
    /* 行きと帰りを、図の上で左右に 4.5 px ずつ離す */
    const [u, v] = [-Math.sin(t) * 4.5, Math.cos(t) * 4.5];
    const end: Pt = [a[0] - u, a[1] - v];
    lines.push([[a[0] + u, a[1] + v], [b[0] + u, b[1] + v], [b[0] - u, b[1] - v], end]);
    for (const k of [2.6, -2.6]) lines.push([end, [end[0] + 9 * Math.cos(t + k), end[1] + 9 * Math.sin(t + k)]]);
  }
  g.lineCap = g.lineJoin = 'round';
  for (const [w, c] of [
    [4.6, 'rgb(8 11 15/.7)'],
    [1.8, LIGHT],
  ] as const) {
    g.lineWidth = w;
    g.strokeStyle = c;
    g.beginPath();
    for (const l of lines) for (const [i, p] of l.entries()) g[i ? 'lineTo' : 'moveTo'](...p);
    g.stroke();
  }
}

/** 層の図の名前の位置と、板の輪郭。名前は、狭い図では立体の右の 1 列に、広い図では下の 2 段に並べる */
export function layers(bench: Bench, tall: boolean, A: Area, width: (id: string) => number): Spot[] {
  const { st, look } = bench;
  const [hx, hy] = HALF[look];
  const color = look === 'color';
  const on = (x: number, y: number, z: number): Pt => {
    const [a, b] = st.px([x, y, z]);
    return [a, b];
  };
  const plate = (z: number): Pt[] => [on(-hx, -hy, z), on(hx, -hy, z), on(hx, hy, z), on(-hx, hy, z)];
  /* 前から順に並べる。重なる所では前の板を選ぶ */
  const list = [
    { id: 'front', z: Z.front[look] },
    color ? { id: 'cf', z: Z.cf } : { id: 'top', z: Z.top },
    { id: 'mol', z: (Z.lo + Z.hi) / 2 },
    { id: 'com', z: Z.com },
    { id: 'rear', z: Z.rear },
    { id: 'back', z: Z.back },
  ].map((q) => ({ ...q, shape: q.id === 'mol' ? hull([...plate(Z.lo), ...plate(Z.hi)]) : plate(q.z) }));
  const s = bench.spots()[color ? 0 : 1];
  const arrow = on(s.x, color ? 0.45 : s.y, (Z.rear + Z.com) / 2);
  if (tall) {
    const to = list.map((q) => on(hx, -hy * 0.35, q.z));
    /* 上から順に、間が詰まらないようにずらす */
    const n = list.length;
    const gap = Math.min(44, (A.h - 66) / (n - 0.2));
    const ys = to.map((p) => p[1]);
    for (let i = 1; i < n; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
    ys[n - 1] = Math.min(ys[n - 1], A.h - 24);
    for (let i = n - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - gap);
    const names = list.map(
      (q, i): Spot => ({
        id: q.id,
        at: [A.x + A.w - 8 - width(q.id) / 2, ys[i]],
        to: to[i],
        shape: q.shape,
        always: true,
      }),
    );
    return [...names, { id: 'light', at: [Math.max(48, arrow[0] - 60), Math.min(arrow[1] + 40, A.h - 26)], to: arrow }];
  }
  /* 名前は、板のいちばん低い点より下に 2 段で並べる */
  const base = Math.max(...list.flatMap((q) => q.shape.map((p) => p[1])));
  const y0 = Math.min(base + 24, A.h - 70);
  const back = [...list].reverse();
  /* 線は、見る人の側にある下の角へ引く。前の板に隠れない */
  const edge = st.eye[0] < 0 ? -hx : hx;
  const to = back.map((q) => on(edge, q.id === 'mol' ? -hy * 0.9 : -hy, q.z));
  const ws = back.map((q) => width(q.id));
  const x = to.map((p) => p[0]);
  /* 段ごとに、隣と重ならないように左右へ広げる */
  for (let n = 0; n < 40; n++)
    for (let i = 0; i + 2 < x.length; i++) {
      const lack = (ws[i] + ws[i + 2]) / 2 + 8 - (x[i + 2] - x[i]);
      if (lack > 0) [x[i], x[i + 2]] = [x[i] - lack / 2, x[i + 2] + lack / 2];
    }
  const names = back.map(
    (q, i): Spot => ({ id: q.id, at: [x[i], y0 + (i % 2) * 42], to: to[i], shape: q.shape, always: true }),
  );
  const c = on(0, hy, (Z.rear + Z.com) / 2);
  return [...names.reverse(), { id: 'light', at: [c[0], Math.max(76, c[1] - 34)], to: arrow }];
}
