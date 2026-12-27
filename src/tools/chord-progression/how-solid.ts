/** しくみの図の立体の部品（SVG の文字列）。真上より少し手前から見て、上の面・手前の面・影で厚みを出す */
import { car, coaster } from './rail-art';

export type P = readonly [number, number];
const n1 = (v: number): string => String(Math.round(v * 100) / 100);
const poly = (cls: string, ps: readonly P[], attr = ''): string =>
  `<path class="${cls}"${attr} d="M${ps.map((p) => `${n1(p[0])} ${n1(p[1])}`).join('L')}z"/>`;

/** 厚み h のタイルの側面。下を向く辺だけが見える */
export function tileSide(ps: readonly P[], fn: string, h: number, attr = ''): string {
  const c: P = [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
  let out = '';
  ps.forEach((a, i) => {
    const b = ps[(i + 1) % ps.length],
      /* 外向きの法線が下を向く辺 */
      [nx, ny] = [b[1] - a[1], -(b[0] - a[0])],
      s = (a[0] - c[0]) * nx + (a[1] - c[1]) * ny > 0 ? 1 : -1;
    if (ny * s <= 1e-6) return;
    /* 右を向く側面は暗くする */
    const dark = nx * s > 1;
    out += poly(`cp-s-side cp-h${fn}${dark ? ' cp-s-dk' : ''}`, [a, b, [b[0], b[1] + h], [a[0], a[1] + h]], attr);
  });
  return out;
}
export const tileTop = (ps: readonly P[], fn: string, attr = ''): string => poly(`cp-s-top cp-h${fn}`, ps, attr);
/** タイルの下に落ちる影 */
export const tileShadow = (ps: readonly P[], h: number): string =>
  poly(
    'cp-s-sh',
    ps.map(([x, y]) => [x + 2, y + h + 2.2] as const),
  );

/** 箱: 手前の面の左上 (x, y) から幅 w・高さ h、奥行き d */
export function block(x: number, y: number, w: number, h: number, fn: string, d = 7): string {
  const e = d * 0.55;
  return (
    poly('cp-s-sh', [
      [x + w, y + h],
      [x + w + d + 5, y + h - e],
      [x + w + d, y + h - e - 1],
      [x + w, y + h - 6],
    ]) +
    poly(`cp-s-side cp-s-dk cp-h${fn}`, [
      [x + w, y],
      [x + w + d, y - e],
      [x + w + d, y + h - e],
      [x + w, y + h],
    ]) +
    poly(`cp-s-top cp-h${fn}`, [
      [x, y],
      [x + d, y - e],
      [x + w + d, y - e],
      [x + w, y],
    ]) +
    poly(`cp-s-front cp-h${fn}`, [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ])
  );
}

/** canvas の命令を SVG に書き取る（rail-art.ts の絵を同じ形で使う） */
function record(): { ctx: CanvasRenderingContext2D; svg: () => string } {
  let d = '',
    out = '';
  const st = { fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt' };
  const ctx = Object.assign(st, {
    beginPath: () => {
      d = '';
    },
    moveTo: (x: number, y: number) => {
      d += `M${n1(x)} ${n1(y)}`;
    },
    lineTo: (x: number, y: number) => {
      d += `${d ? 'L' : 'M'}${n1(x)} ${n1(y)}`;
    },
    arc: (x: number, y: number, r: number, a: number, b: number) => {
      const p = (t: number) => `${n1(x + r * Math.cos(t))} ${n1(y + r * Math.sin(t))}`;
      d +=
        b - a >= 6.28
          ? `M${p(0)}A${r} ${r} 0 1 1 ${p(Math.PI)}A${r} ${r} 0 1 1 ${p(0)}`
          : `M${p(a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}`;
    },
    fill: () => {
      out += `<path d="${d}z" style="fill:${st.fillStyle}"/>`;
    },
    stroke: () => {
      out += `<path d="${d}" style="fill:none;stroke:${st.strokeStyle};stroke-width:${st.lineWidth};stroke-linecap:${st.lineCap}"/>`;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, svg: () => out };
}
const w = (n: string): string => `var(--cp-w-${n})`;
/** 木のコースター。y は x ごとのレールの高さ */
export function railSvg(y: (x: number) => number, x0: number, x1: number, beats: number[], ground: number): string {
  const r = record();
  coaster(
    r.ctx,
    {
      x0,
      y: Float32Array.from({ length: x1 - x0 + 1 }, (_, i) => y(x0 + i)),
      beats,
      tops: beats.map(y),
      odd: beats.map((_, i) => i % 2 > 0),
      ground,
    },
    { front: w('front'), back: w('back'), brace: w('brace'), tie: w('tie'), steel: w('steel') },
  );
  return r.svg();
}
export function carSvg(): string {
  const r = record(),
    lv = 'var(--cp-lv)',
    m = (c: string, k: number) => `color-mix(in srgb,${lv} ${k}%,${c})`;
  car(r.ctx, 0, 0, 0, {
    front: lv,
    rim: m('#fff', 55),
    side: m('#000', 62),
    inside: m('#000', 34),
    wheel: w('wheel'),
    hub: w('steel'),
  });
  return r.svg();
}
