/** ping と traceroute: 斜め上から見た経路の図の中をパケットが進む */
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { type Layout, NARROW, WIDE } from './art';
import { hint, LAST, lines, run, SCENES, type Scene, SEA_KM, type Tool } from './core';
import { COL, mapSvg, packets } from './figure';
import { Player, plan, type Show } from './player';
import { nameOf, story } from './story';
import { Term } from './term';

initToolPage();
const fig = $('#pg-fig'),
  box = $('#pg-svg'),
  card = $('#pg-card');
/** 図が縦長の形に替わる幅 [px]。style.css の @container の境目に左右の余白を足した幅 */
const NARROW_W = 670;
/** 乱数のシード。どの場面でも、消えるパケットと届くパケットの両方が見える値にする */
const SEED = 7;
let tool: Tool = 'ping',
  scene: Scene = 'normal',
  L: Layout | undefined;

const term = new Term($('#pg-term'), (k) => player.replay(k));
const player = new Player(draw);

function layout(): void {
  const next = fig.clientWidth < NARROW_W ? NARROW : WIDE;
  if (next === L) return;
  L = next;
  box.innerHTML = mapSvg(L, '#pg-svg');
  player.clock.paint();
}

function draw(): void {
  if (!L) return;
  const { t, shows, progress: pr } = player,
    live = shows.filter((s) => t >= s.t0 && t < s.tr),
    { svg, hot } = packets(L, tool, live, t);
  setHtml('#pg-pk', svg);
  /* 応答の来た相手だけ、アドレスを出す */
  const known = new Set([0, LAST, ...shows.slice(0, pr.done).flatMap((s) => (s.p.rtt === null ? [] : [s.p.at]))]);
  const mark = (sel: string, cls: string, on: ReadonlySet<number>): void => {
    for (const g of $$<SVGGElement>(sel, box)) g.classList.toggle(cls, on.has(Number(g.dataset.n)));
  };
  mark('.pg-tag', 'pg-known', known);
  mark('.pg-rt', 'pg-hot', hot);
  term.draw(
    pr,
    live.map((s) => s.k),
  );
  tell(live[0] ?? shows[Math.max(0, pr.sent - 1)], t);
}

function tell(s: Show, t: number): void {
  const { m, ttl, from, to, say, ms, arrived } = story(tool, s, t);
  card.style.setProperty('--c', COL[m]);
  card.classList.toggle('pg-zero', ttl === 0);
  card.classList.toggle('pg-back', m !== 'req');
  setText('#pg-c-nm', nameOf(tool, m));
  setText('#pg-c-ttl', String(ttl));
  setText('#pg-c-ms', ms === null ? '' : `${arrived ? '往復' : '経過'} ${ms.toFixed(1)} ms`);
  setText('#pg-c-from', from);
  setText('#pg-c-to', to);
  setText('#pg-c-say', say);
}

function start(): void {
  const ps = run(tool, { scene, km: SEA_KM }, SEED);
  term.load(lines(tool, ps));
  setText('#pg-hint', hint(tool, scene));
  player.load(plan(tool, ps), !RM.matches);
}
new Choice<Tool>($('#pg-tool'), (v) => {
  tool = v;
  start();
});
const menu = new PickMenu<Scene>($('#pg-if'), (v) => {
  scene = v;
  menu.set(v, v !== 'normal');
  menu.btn.textContent = v === 'normal' ? 'もしも' : (SCENES.find((s) => s.v === v)?.name ?? '');
  start();
});
start();
new ResizeObserver(layout).observe(fig);
layout();
