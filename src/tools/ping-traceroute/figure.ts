/** 経路の図の組み立てと、その上を進むパケット。動かない絵は art.ts */
import { f1, type Pt } from '@lib/gfx/iso';
import { type Layout, router, sceneCss, sceneSvg } from './art';
import { backMsg, LAST, type Msg, NODES, SEA, SEA_KM, type Step, type Tool } from './core';
import { GONE, type Show, spanAt } from './player';
import { nameOf } from './story';

export const COL: Record<Msg, string> = {
  req: 'var(--pg-req)',
  exc: 'var(--pg-exc)',
  echo: 'var(--pg-ok)',
  port: 'var(--pg-ok)',
};
/** パケットを描く高さ [m] */
const Z = 0.42;

/** 動かない絵・ルータ・名前。root は包む要素のセレクタ */
export function mapSvg(L: Layout, root: string): string {
  const { W, H, I, at, tag, narrow } = L;
  const tags = NODES.map((n, i) => {
    /* 狭い図では PC の名前を出す場所がない */
    if (!i && narrow) return '';
    const [x, y] = I.pt(...at[i]),
      [dx, dy, an] = tag[i];
    return `<g class="pg-tag" data-n="${i}" text-anchor="${an}" transform="translate(${f1(x + dx)} ${f1(y + dy)})"><text class="pg-nm">${i && i < LAST ? `<tspan class="pg-no">${i}</tspan> ` : ''}${n.short}</text><text class="pg-ad" y="${narrow ? 13 : 15}">${n.addr}</text></g>`;
  }).join('');
  const [sx, sy] = I.pt(at[SEA][0], (at[SEA][1] + at[SEA + 1][1]) / 2),
    [ox, oy, an] = narrow ? [-22, 26, 'end'] : [26, -52, 'start'];
  return (
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" role="img" aria-label="自分の PC からサーバまで、7 台のルータを通る経路の図"><style>${sceneCss(root)}</style>${sceneSvg(L)}` +
    at.map((p, i) => (i && i < LAST ? router(I, p, i) : '')).join('') +
    `<text class="pg-sea" text-anchor="${an}" x="${f1(sx + ox)}" y="${f1(sy + oy)}">海底ケーブル 約 ${SEA_KM.toLocaleString('en-US')} km</text>${tags}<g id="pg-pk"></g></svg>`
  );
}

/** 区間を見せ始めてからの割合 f の位置。途中で消える区間では、消える所までの割合になる。行きと帰りが重ならないよう、進む向きの横へ少しずらす */
function where({ I, at }: Layout, s: Step, f: number): Pt {
  const a = at[s.a],
    b = at[s.b],
    g = f * (s.cut ?? 1),
    k = 0.75 * g + 0.25 * g * g * (3 - 2 * g),
    dx = b[0] - a[0],
    dy = b[1] - a[1],
    side = 0.16 / Math.hypot(dx, dy);
  return I.pt(a[0] + dx * k - dy * side, a[1] + dy * k + dx * side, Z);
}
const pill = (w: number, color: string, label: string): string =>
  `<rect x="${f1(-w / 2)}" y="-11" width="${f1(w)}" height="21" rx="10.5" fill="${color}"/><text class="pg-lb" text-anchor="middle" y="4.5">${label}</text>`;
/** 封筒の形のパケット。label は上に出す名前（なければ出さない） */
function packet(L: Layout, [x, y]: Pt, m: Msg, label: string): string {
  const w = L.narrow ? 9 : 11,
    h = w * 0.72,
    c = COL[m],
    lw = label.length * (/^[A-Z0-9 ]+$/.test(label) ? 8.2 : 12.4) + 16;
  return `<g transform="translate(${f1(x)} ${f1(y)})"><ellipse cy="13" rx="${w * 0.9}" ry="3.6" fill="#000" opacity=".2"/><rect x="${-w}" y="${f1(-h)}" width="${2 * w}" height="${f1(2 * h)}" rx="2.5" fill="${c}" stroke="#fff" stroke-width="1.8"/><path d="M${-w + 1.5} ${f1(-h + 1.5)}L0 1.5L${w - 1.5} ${f1(-h + 1.5)}" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>${
    label &&
    `<g transform="translate(0 ${f1(-h - 17)})"><path d="M-5 9L0 15L5 9z" fill="${c}"/>${pill(lw, c, label)}</g>`
  }</g>`;
}
/** TTL が 0 になって捨てられる所の光 */
function burst([x, y]: Pt, f: number, label: boolean): string {
  const r = 8 + 24 * Math.min(1, f * 1.4);
  let d = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.2,
      p = (k: number, ky: number): string => `${f1(x + Math.cos(a) * r * k)} ${f1(y - 6 + Math.sin(a) * r * ky)}`;
    d += `M${p(0.55, 0.4)}L${p(1, 0.72)}`;
  }
  return (
    `<path d="${d}" stroke="var(--pg-exc)" stroke-width="3" stroke-linecap="round" opacity="${(1 - f).toFixed(2)}"/>` +
    (label
      ? `<g opacity="${Math.min(1, (1 - f) / 0.15).toFixed(2)}" transform="translate(${f1(x)} ${f1(y - 27)})">${pill(66, 'var(--pg-exc)', 'TTL 0')}</g>`
      : '')
  );
}
/** パケットが途中で消えた位置の × */
const cross = ([x, y]: Pt, f: number): string => {
  const d = 'M-9 -9L9 9M9 -9L-9 9';
  return `<g opacity="${(1 - f * f).toFixed(2)}" transform="translate(${f1(x)} ${f1(y - 4)})"><path d="${d}" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="${d}" stroke="var(--warn)" stroke-width="3.6" stroke-linecap="round"/></g>`;
};

/** 時刻 t のパケットの絵と、いま扱っているルータの番号。live は動いているパケットで、名前は先頭にだけ付ける */
export function packets(L: Layout, tool: Tool, live: readonly Show[], t: number): { svg: string; hot: Set<number> } {
  const { I, at } = L,
    hot = new Set<number>(),
    node = (n: number): Pt => I.pt(at[n][0], at[n][1], Z);
  let svg = '';
  /* 先頭のパケットをいちばん手前に描く */
  for (const s of [...live].reverse()) {
    const { p } = s,
      g = spanAt(s, t),
      first = s === live[0],
      f = g ? (t - g.t0) / (g.t1 - g.t0) : Math.min(1, (t - s.t1) / GONE);
    if (g?.step) {
      const { step } = g;
      svg += packet(
        L,
        where(L, step, f),
        step.m,
        first ? (step.m === 'req' ? `TTL ${step.ttl}` : nameOf(tool, step.m)) : '',
      );
      if (t - g.t0 < 0.16 && step.a) hot.add(step.a);
    } else if (g) {
      const m = backMsg(p) as Msg,
        [x, y] = node(p.hub);
      hot.add(p.hub);
      if (m === 'exc') svg += burst([x, y], f, first);
      else svg += packet(L, [x, y - 6], f < 0.5 ? 'req' : m, first && f >= 0.5 ? nameOf(tool, m) : '');
    } else if (t >= s.t1 && p.rtt === null && f < 1) {
      if (p.end === 'silent') svg += burst(node(p.at), f, first);
      else svg += cross(p.end === 'lost' ? where(L, p.steps[p.steps.length - 1], 1) : node(p.at), f);
    }
  }
  return { svg, hot };
}
