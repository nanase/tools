/** 線路の図。警報開始点から踏切までの、列車の位置を上から見た横長の図で示す */
import { setHtml } from '@lib/ui/dom';
import { END, LEN, START } from './dims';
import type { Sim } from './sim';

/** 図に入れる範囲 [m] */
const REACH = START + 170;
/** 上の線路と下の線路の高さ [px] */
const ROW = { 1: 27, [-1]: 41 } as Readonly<Record<1 | -1, number>>;

/** w は図の幅 [px] */
export function lineMap(svg: SVGSVGElement, sim: Sim, w: number): void {
  const mid = w / 2,
    thin = w < 600,
    at = (x: number): number => mid + (x / REACH) * (mid - 8),
    f = (v: number): string => v.toFixed(1);
  let s = '';
  for (const d of [1, -1] as const) {
    const y = ROW[d],
      q = sim.trains.filter((t) => t.d === d),
      on = q.some((t) => t.s > -START && t.s - LEN < END),
      over = q.some((t) => t.s > -START && t.s - LEN < -START);
    s += `<path class="lxg-rl" d="M4 ${y}H${f(w - 4)}"/><path class="lxg-zn${on ? ' on' : ''}" d="M${f(at(-START * d))} ${y}H${f(at(END * d))}"/>`;
    s += `<circle class="lxg-pt${over ? ' on' : ''}" cx="${f(at(-START * d))}" cy="${y}" r="4.5"/>`;
    for (const t of q) {
      const a = at(t.s * d),
        b = at((t.s - LEN) * d),
        l = Math.max(18, Math.abs(a - b));
      if (Math.max(a, b) > 2 && Math.min(a, b) < w - 2)
        s += `<path class="lxg-cars" d="M${f(a)} ${y}l${-d * 7} -6.5h${f(-d * (l - 7))}v13h${f(d * (l - 7))}Z"/>`;
    }
  }
  const from = at(START),
    text = (x: number, y: number, t: string, o = ''): string => `<text x="${f(x)}" y="${y}" ${o}>${t}</text>`,
    c = 'text-anchor="middle"',
    dx = thin ? 18 : 0;
  s += `<path class="lxg-gt${sim.alarm >= 0 ? ' on' : ''}" d="M${f(mid - 6)} 22v24M${f(mid + 6)} 22v24"/>`;
  s += text(mid, 14, '踏切', c) + text(from - dx, 59, '警報開始点', c) + text(at(-START) + dx, 14, '警報開始点', c);
  s += text(mid + 14, 59, `約 ${Math.round(START / 10) * 10} m`);
  s += `<path class="lxg-dm" d="M${f(mid)} 50v8M${f(from - (thin ? 52 : 36))} 55H${f(mid + 74)}M${f(mid + 3)} 55h8"/>`;
  setHtml(svg, s);
}
