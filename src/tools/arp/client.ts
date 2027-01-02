/** ARP: 家の機器からデータを送り、MAC アドレスを調べてから届くまでを段階ごとに見る */
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { bindStepTransport, StepClock } from '@lib/ui/step-player';
import { HOSTS, type Id, jp, type Plan, SCENES, type Scene, World } from './core';
import { ARRIVE, moving } from './figure';
import { houseSvg, type Layout, NARROW, WIDE } from './house';
import { arpTable, frameRows, NAME, swTable } from './panels';

initToolPage();
/** 狭い図に替わる幅 [px]。style.css の @container の 642px に左右の余白を足した幅 */
const NARROW_W = 670;
/** 前後の段へ移したときに見せる、動きの途中の位置 */
const PEEK = 0.6;
const w = new World(),
  fig = $('#arq-fig'),
  box = $('#arq-svg'),
  card = $('#arq-card'),
  more = $('#arq-more'),
  rows = $('#arq-cf'),
  dests = $$<HTMLButtonElement>('#arq-dst button'),
  bar = $$<HTMLButtonElement>('.tp button', fig);
let L: Layout | undefined,
  src: Id = 'pc',
  view = 'arp',
  plan: Plan | undefined,
  /** 段の番号と、段の中で過ぎた時間 [s] */
  n = 0,
  t = 0,
  all = false;

const last = (): number => (plan ? plan.steps.length - 1 : 0);
/** 送信の途中か（一時停止を含む） */
const busy = (): boolean => n < last();

const clock = new StepClock({
  frame(dt) {
    if (!plan || !busy()) return;
    t += dt;
    if (t >= plan.steps[n].dur) {
      n++;
      t = 0;
      if (!busy()) clock.set(false);
    }
    clock.dirty = true;
  },
  draw,
  maxDt: 0.05,
});
const tp = bindStepTransport(clock, {
  total: last,
  pos: () => n,
  /* 段の長さがそろっていないので、経過時間は出さない */
  rate: () => 1,
  minTime: Infinity,
  seek(v) {
    n = Math.max(0, Math.min(last(), Math.round(v)));
    t = plan ? plan.steps[n].dur * ARRIVE * PEEK : 0;
    clock.paint();
  },
  beforePlay() {
    if (!busy()) n = 0;
    t = 0;
  },
});
/* 送信の合間は、残り時間が実際の速さで減る */
setInterval(() => {
  if (busy() || document.hidden) return;
  w.now++;
  tables();
}, 1000);

function send(to: Id): void {
  if (to === src || to === 'rt') return;
  plan = w.send(src, to);
  n = RM.matches ? last() : 0;
  t = 0;
  clock.set(!RM.matches);
  clock.paint();
}
/** 開いた直後の表示に戻す。テーブルは変えない */
function reset(): void {
  plan = undefined;
  n = 0;
  t = 0;
  clock.set(false);
  clock.paint();
}

function draw(): void {
  if (!L) return;
  const s = plan?.steps[n],
    f = s?.frame,
    done = !!plan?.ok && !busy();
  setHtml('#arq-pk', moving(L, plan, n, t));
  for (const e of $$<SVGGElement>('.arq-d', box)) {
    const id = e.dataset.d as Id;
    e.classList.toggle('arq-me', id === src);
    e.classList.toggle('arq-off', !w.on(id));
    e.classList.toggle('arq-hit', done && id === plan?.to);
    if (id !== 'rt') {
      e.setAttribute('aria-disabled', String(id === src));
      e.setAttribute('tabindex', id === src ? '-1' : '0');
    }
  }
  for (const e of $$<SVGGElement>('.arq-tag', box)) e.classList.toggle('arq-off', !w.on(e.dataset.n as Id));
  for (const b of dests) {
    b.hidden = b.dataset.d === src;
    b.setAttribute('aria-pressed', String(b.dataset.d === plan?.to));
  }
  card.className = `arq-card ${f ? `arq-c-${f.tone}` : 'arq-idle'}${all ? ' arq-all' : ''}`;
  setText('#arq-cn', f ? NAME[f.tone] : plan ? `${HOSTS[plan.from].name} → ${HOSTS[plan.to].name}` : '送信先の選択');
  setHtml(rows, frameRows(f, w, all));
  more.setAttribute('aria-pressed', String(all));
  /* フレームがない段では、場所だけを残して隠す */
  more.inert = !f;
  rows.inert = !f;
  setText('#arq-say', s?.say ?? jp`送信先を選ぶと、${HOSTS[src].name}からデータを送信します。`);
  tables();
  tp.sync();
  for (const b of bar) b.disabled = !plan;
}
/** 送信の途中は、その段が終わったときの中身を出す */
function tables(): void {
  const s = plan && busy() ? plan.steps[n] : undefined,
    arp = view === 'arp';
  setText('#arq-tn', arp ? jp`${HOSTS[src].name}の ARP テーブル` : 'MAC アドレステーブル');
  setHtml('#arq-tb', arp ? arpTable(s?.arp ?? w.live(src), w.now, s?.fresh) : swTable(s?.sw ?? w.sw));
}
function layout(): void {
  const next = fig.clientWidth < NARROW_W ? NARROW : WIDE;
  if (next === L) return;
  L = next;
  box.innerHTML = houseSvg(L, '#arq-svg');
  clock.paint();
}

const target = (e: Event): Id | undefined =>
  (e.target as Element).closest<HTMLElement | SVGElement>('[data-d]')?.dataset.d as Id | undefined;
box.addEventListener('click', (e) => {
  const d = target(e);
  if (d) send(d);
});
box.addEventListener('keydown', (e) => {
  const d = target(e);
  if (!d || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  send(d);
});
$('#arq-dst').addEventListener('click', (e) => {
  const d = target(e);
  if (d) send(d);
});
const from = new Choice<Id>($('#arq-src'), (v) => {
  src = v;
  reset();
});
new Choice($('#arq-tv'), (v) => {
  view = v;
  tables();
});
more.addEventListener('click', () => {
  all = !all;
  clock.paint();
});
$('#arq-30').addEventListener('click', () => {
  w.now += 30;
  reset();
});
$('#arq-clr').addEventListener('click', () => {
  w.clear();
  reset();
});
const menu = new PickMenu<Scene>($('#arq-if'), (v) => {
  menu.set(v, v !== 'normal');
  menu.btn.textContent = v === 'normal' ? 'もしも' : (SCENES.find((s) => s.v === v)?.name ?? '');
  w.setScene(v);
  /* 交換前の MAC アドレスが残っているのはパソコンだけ */
  if (v === 'swap') {
    src = 'pc';
    from.set(src);
  }
  reset();
});
new ResizeObserver(layout).observe(fig);
layout();
