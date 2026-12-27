/** 立体図に重ねる、振動のマーク・割合・名前・つまみ */
import { CASES, isScene, pct, SCENES, type State } from './cases';
import { disc, font, type G, INK, knob, vib, vibOf, word } from './glyph';
import { type E, isLinear, power, swing } from './jones';
import { type Beams, FLOOR, labels } from './scenery';
import { placeOf } from './solids';
import { axisOf, lenOf, type Seg, X0, X1 } from './train';
import { add, D2R, type P3, SIDE, TAU, upOf } from './vec';
import { SPLIT } from './waves';

type XY = [number, number];
export interface Scene {
  s: State;
  segs: readonly Seg[];
  beams: Beams | null;
  /** 立体の点 → 図の点 */
  px: (p: P3) => XY;
  small: boolean;
  /** 時刻 [s] */
  t: number;
  /** i 番目の板のつまみの場所 */
  knobAt: (i: number, far?: boolean) => XY;
}
const YELLOW = '#ffd65c';
const css = (c: P3): string => `rgb(${c.map((v) => Math.round(255 * v)).join(' ')})`;

/** 板の上で、入ってきた振動（破線）から透過軸の向きの分（実線）だけが残る様子 */
function split(g: G, px: Scene['px'], at: { c: P3; d: P3 }, e: E, a: number): void {
  const v = upOf(at.d);
  const P = (x: number, y: number): XY => px(add(add(at.c, SIDE, x * 0.95), v, y * 0.95));
  const [x, y] = swing(e);
  const part = x * Math.cos(a) + y * Math.sin(a);
  const [u, w] = [Math.cos(a) * part, Math.sin(a) * part];
  const both = (p: number, q: number, col: string, lw: number, dash: number[]): void => {
    const A = P(p, q);
    const B = P(-p, -q);
    if (Math.hypot(A[0] - B[0], A[1] - B[1]) < 5) return;
    g.setLineDash(dash);
    g.lineCap = 'round';
    for (const [w1, c1] of [
      [lw + 2.6, 'rgba(8,11,15,.7)'],
      [lw, col],
    ] as const) {
      g.lineWidth = w1;
      g.strokeStyle = c1;
      g.beginPath();
      g.moveTo(...A);
      g.lineTo(...B);
      for (const [from, to] of [
        [A, B],
        [B, A],
      ]) {
        const b = Math.atan2(to[1] - from[1], to[0] - from[0]);
        for (const z of [0.5, -0.5]) {
          g.moveTo(...from);
          g.lineTo(from[0] + 9 * Math.cos(b + z), from[1] + 9 * Math.sin(b + z));
        }
      }
      g.stroke();
    }
    g.setLineDash([]);
  };
  both(x, y, 'rgba(255,214,92,.9)', 1.8, [5, 5]);
  both(u, w, YELLOW, 3.6, []);
  /* 入ってきた振動の先から、透過軸へ下ろした線 */
  g.strokeStyle = 'rgba(255,255,255,.5)';
  g.lineWidth = 1.2;
  g.beginPath();
  for (const k of [1, -1]) {
    g.moveTo(...P(x * k, y * k));
    g.lineTo(...P(u * k, w * k));
  }
  g.stroke();
}
/** 光を受ける側から見た振動の跡。横と縦の時刻がずれると、だ円や円になる */
function trail(g: G, x: number, y: number, r: number, es: readonly E[], t: number): void {
  if (es.length === 1 && isLinear(es[0])) {
    const [a, b] = swing(es[0]);
    vib(g, x, y, r, { psi: Math.atan2(b, a), p: 1, a: Math.min(1, Math.sqrt(power(es[0]) * 2)) }, t);
    return;
  }
  const k = r * Math.SQRT2;
  for (const [i, e] of es.entries()) {
    const col = es.length === 1 ? YELLOW : css(SPLIT[i]);
    const at = (w: number): XY => [
      x + k * (e[0] * Math.cos(w) + e[1] * Math.sin(w)),
      y - k * (e[2] * Math.cos(w) + e[3] * Math.sin(w)),
    ];
    g.strokeStyle = col;
    g.lineWidth = 1.9;
    g.beginPath();
    for (let j = 0; j <= 48; j++) g.lineTo(...at((j / 48) * TAU));
    g.stroke();
    disc(g, ...at(-t * 2.4), 2.8, col);
  }
}

/** 景色のある例の、光と物の名前 */
function sceneNames(g: G, sc: Scene, f: string): void {
  const { s, beams, small, px, t } = sc;
  if (!isScene(s.id) || !beams) return;
  const c = SCENES[s.id];
  const r = small ? 10 : 12;
  for (const l of labels(s.id, beams, s.pitch, c.one, s.pass[1] === null ? '' : c.two, small)) {
    const [x, y] = px(l.p);
    g.font = f;
    if (!l.seg) {
      /* 狭い図では左の端で切れるので、内側へ寄せる */
      word(g, Math.max(x, g.measureText(l.text).width / 2 + 6), y, l.text, INK[l.tone], f);
      continue;
    }
    const left = x - (g.measureText(l.text).width + 2 * r + 8) / 2;
    disc(g, left + r, y, r + 4, INK.shade);
    const { un, at } = l.seg;
    const e = at?.(0)[0];
    const v = un ? vibOf(un) : { psi: e ? Math.atan2(e[2], e[0]) : 0, p: 1, a: 1 };
    vib(g, left + r, y, r, v, t, l.tone === 'one' ? '255,211,107' : '159,224,178', 1.8);
    word(g, left + 2 * r + 8, y, l.text, INK[l.tone], f, 'left');
  }
}
/** 偏光板を並べた例の、区間ごとの振動と明るさ */
function readings(g: G, { s, segs, px, small, t }: Scene): void {
  const r = small ? 13 : 19;
  const f = font(small ? 14 : 17, true);
  const free = segs.filter((q) => q.pow !== null);
  for (const q of free) {
    /* めがねの例は初めの区間が短いので、光源の側へ寄せる */
    const mid = add(q.p, q.d, q.len * (s.id === 'glass' && q === free[0] ? 0.32 : 0.5));
    const [x1, y] = px(add(mid, [0, small ? 2.4 : 1.52, 0]));
    const x = x1 - (small ? 4 : 34);
    disc(g, x, y, r + 5, INK.shade);
    if (q.un) vib(g, x, y, r, vibOf(q.un), t);
    else trail(g, x, y, r, q.at?.(0) ?? [], t);
    word(g, x + r + 9, y, pct(q.pow ?? 0), '#fff', f, 'left');
  }
}
/** 台に置いた物の名前と、動かない板の透過軸 */
function names(g: G, { s, segs, px, small }: Scene, f: string): void {
  const { els, turn } = CASES[s.id];
  const foot = (x: number): XY => px([x, FLOOR, 0.5]);
  const put = ([x, y]: XY, text: string, col = '#e6e8e4'): void => word(g, x, y + 14, text, col, f);
  for (const [i, e] of els.entries()) {
    const on = turn.includes(i);
    const at = foot(e.x + lenOf(e, s.layers) / 2);
    /* 狭い幅では、めがねの 2 つの名前が重なるので離す */
    if (small && s.id === 'glass' && i > 1) {
      at[0] += i === 3 ? 26 : -14;
      at[1] += i === 3 ? 16 : 0;
    }
    put(at, e.name, on ? INK.axis : undefined);
    if (e.k !== 'pol') continue;
    if (!on && s.id !== 'glass')
      put([at[0], at[1] + (small ? 16 : 19)], `透過軸 ${Math.round(axisOf(s, i) / D2R)}°`, '#aab3b8');
    const before = segs.filter((q) => q.p[0] < e.x - 0.01).at(-1);
    const now = before?.at?.(before.len);
    if (i && now?.length === 1 && isLinear(now[0])) split(g, px, placeOf(s, i), now[0], axisOf(s, i));
  }
  put(foot(X0 - 0.5), '光源');
  put(foot(X1), s.id === 'glass' ? '目に届く光' : 'スクリーン');
}

export function drawMarks(g: G, sc: Scene): void {
  const { s, small } = sc;
  const f = font(small ? 12 : 13.5);
  const { turn } = CASES[s.id];
  if (isScene(s.id)) {
    const { c } = placeOf(s, 0);
    const [x, y] = sc.px([c[0] + (s.id === 'pond' ? 0.55 : 0), FLOOR, 0.5]);
    word(g, x, y + 14, '偏光板', INK.axis, f);
    sceneNames(g, sc, f);
  } else {
    readings(g, sc);
    names(g, sc, f);
  }
  /* 透過軸は 180° で元に戻るので、反対側にも目印を置く */
  if (s.id !== 'glass') knob(g, ...sc.knobAt(turn[0], true), 5, false);
  knob(g, ...sc.knobAt(turn[0]), 10);
}
