/** 選んだノードかエッジの情報の HTML */
import type { Live, LogEntry } from './live';
import type { Net } from './net';
import { ALL, type Cond } from './sim';
import type { Item } from './view';

const LOG_ROWS = 4;

function logText(o: LogEntry): string {
  switch (o.a) {
    case 'near':
      return `宛先 ${o.d} は範囲内 → 宛先に近い隣接ノード ${o.v} へ`;
    case 'far':
      return `宛先 ${o.d} は範囲外 → ランダムに ${o.v} へ`;
    case 'detour':
      return `宛先に近いノードが故障 → 別のノード ${o.v} へ`;
    case 'none':
      return `宛先 ${o.d} → 送れる隣接ノードなし`;
    case 'recv':
      return `送信元 ${o.s} のパケットを受領`;
    case 'ttl':
      return `宛先 ${o.d} は TTL 切れで破棄`;
  }
}

const head = (name: string, up: boolean): string =>
  `<div class="nt-ih"><h3>${name}</h3><em${up ? '' : ' class="nt-dn"'}>${up ? '稼働中' : '故障中'}</em><button type="button" class="nt-x" data-a="close" aria-label="閉じる" title="閉じる"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg></button></div>`;
const counts = (l: readonly (readonly [string, number])[]): string =>
  `<dl>${l.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const nodeBtn = (i: number, up: boolean): string =>
  `<button type="button" class="nt-nb${up ? '' : ' nt-dn'}" data-n="${i}" aria-label="ノード ${i}${up ? '' : '（故障中）'}">${i}</button>`;
const failBtn = (up: boolean): string =>
  `<button type="button" class="nt-tb2" data-a="fail">${up ? '故障の発生' : '復旧'}</button>`;

export function inspectHtml(net: Net, live: Live, c: Cond, s: Item): string {
  if (s.k === 'e') {
    const { e } = s,
      up = live.upE(e),
      [ab, ba] = live.links.get(e)?.count ?? [0, 0];
    return `${head(`エッジ ${e.a} – ${e.b}`, up)}${counts([
      [`${e.a} → ${e.b}`, ab],
      [`${e.b} → ${e.a}`, ba],
      ['通行中', live.packets.filter((p) => p.e === e).length],
    ])}<h4>両端のノード</h4><div class="nt-nbs">${[e.a, e.b].map((i) => nodeBtn(i, live.upN(i))).join('')}</div><div class="nt-act">${failBtn(up)}<button type="button" class="nt-tb2" data-a="cut">切断</button></div>`;
  }
  const { i } = s,
    n = live.nodes[i],
    up = live.upN(i),
    range = c.k === ALL ? '全体' : c.k ? `${c.k} ホップ先まで` : 'なし';
  const known = Array.from(net.dist[i], (d, v) => {
    const cls = v === i ? 'nt-me' : d > 0 && d <= c.k ? `nt-h${Math.min(3, d)}` : '';
    return `<i${cls ? ` class="${cls}"` : ''}>${v}</i>`;
  });
  return `${head(`ノード ${i}`, up)}${counts([
    ['送信', n.gen],
    ['受領', n.recv],
    ['中継', n.relay],
    ['破棄', n.lost],
  ])}<h4>隣接ノード ${net.adj[i].length} 個</h4><div class="nt-nbs" data-y>${net.adj[i].map(([v, e]) => nodeBtn(v, live.upN(v) && live.upE(e))).join('') || 'なし'}</div><h4>知っている範囲（${range}）</h4><div class="nt-kn" data-y>${known.join('')}</div><h4>処理の記録</h4><ul class="nt-log">${n.log
    .slice(0, LOG_ROWS)
    .map((o) => `<li class="nt-l-${o.a}"><time>${o.t.toFixed(1)}</time>${logText(o)}</li>`)
    .join('')}</ul><div class="nt-act">${failBtn(up)}</div>`;
}

let pressing = false;
/** 押している間は差し替えない。差し替えると、押したボタンの click が来なくなる */
export function watchPress(): void {
  addEventListener('pointerdown', () => (pressing = true), true);
  for (const t of ['pointerup', 'pointercancel'] as const)
    addEventListener(t, () => setTimeout(() => (pressing = false)), true);
}

const shown = new WeakMap<HTMLElement, string>();
/** el の中身を差し替える。フォーカスとスクロールの位置は保つ */
export function swap(el: HTMLElement, html: string, force: boolean): void {
  if (shown.get(el) === html || (pressing && !force)) return;
  const btns = (): HTMLButtonElement[] => [...el.querySelectorAll('button')],
    lists = (): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('[data-y]')],
    focus = btns().indexOf(document.activeElement as HTMLButtonElement),
    tops = lists().map((x) => x.scrollTop);
  el.innerHTML = html;
  shown.set(el, html);
  lists().forEach((x, i) => {
    x.scrollTop = tops[i] ?? 0;
  });
  if (focus >= 0) btns()[focus]?.focus({ preventScroll: true });
}
