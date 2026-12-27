/** DNS: 家からサイトを開いて、名前の階層をたどる問い合わせとキャッシュの働きを見る */
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { StepClock } from '@lib/ui/step-player';
import { type Layout, mapSvg, NARROW, WIDE } from './art';
import {
  type Ask,
  enter,
  type Home,
  homeName,
  type Ks,
  ksName,
  ksOf,
  MOVER,
  SCENES,
  type Scene,
  type Srv,
  srvName,
  World,
} from './core';
import { crosses, packets, pills } from './figure';
import { CacheList, cacheState, drawRows, type Row, rowOf } from './panels';
import { ending, type Move, plan, Todos } from './story';

initToolPage();
/** 図が縦長の形に替わる幅 [px]。style.css の @container の境目に左右の余白を足した幅 */
const NARROW_W = 670;
/** 結果の一覧に残す数 */
const ROWS = 6;
/** 「時間を進める」を見せる長さ [s] */
const JUMP = 0.8;
const w = new World(),
  todos = new Todos(),
  fig = $('#dn-fig'),
  box = $('#dn-svg'),
  ask = $('#dn-ask'),
  rows: Row[] = [];
let L: Layout | undefined,
  home: Home = 0,
  name = MOVER,
  scene: Scene = 'normal',
  /** 進行中の問い合わせと、その動き */
  cur: Ask | undefined,
  moves: Move[] = [],
  t = 0,
  end = 0,
  /** まだ進めていない時間 [s] */
  jump = 0,
  /** 進める速さ [s/s] */
  speed = 0,
  last = '';

const clock = new StepClock({
  frame(dt) {
    t += dt;
    const sec = Math.floor(w.now),
      busy = !!cur || jump > 0;
    if (jump > 0) {
      const d = Math.min(jump, speed * dt);
      w.now += d;
      jump -= d;
    } else if (!cur) w.now += dt;
    while (moves.length && t >= moves[0].t1) put(moves.shift());
    if (cur && t >= end) finish();
    /* 問い合わせのない間は、残り時間が変わる 1 秒ごとにだけ描く */
    if (busy || Math.floor(w.now) !== sec) clock.dirty = true;
  },
  draw,
  maxDt: 0.05,
});
function put(m: Move | undefined): void {
  if (!m?.put) return;
  const { at, rec } = m.put;
  (typeof at === 'string' ? w.ks[at] : w.homes[at]).set(rec.key, rec);
}
/** 進行中の問い合わせを最後まで済ませる */
function finish(): void {
  if (!cur) return;
  for (const m of moves) put(m);
  moves = [];
  todos.did(cur);
  hint();
  rows.unshift(rowOf(w, cur));
  rows.length = Math.min(rows.length, ROWS);
  drawRows(rows);
  last = ending(w, cur);
  cur = undefined;
}
/** 進めている途中の時間と、進行中の問い合わせを片付ける */
function settle(): void {
  w.now += jump;
  jump = 0;
  finish();
}
function hint(): void {
  const { lead, next, end: done } = todos.text(w.ttl);
  setHtml('#dn-try', done ?? `${lead ? `<span>${lead}</span>` : ''}<b>次に試すこと</b>${next}`);
}
/** 選んだ家から、選んだサイトを開く */
function open(): void {
  settle();
  cur = w.ask(home, name);
  ({ moves, end } = plan(w, cur));
  t = 0;
  if (RM.matches) finish();
  clock.paint();
}

const list = (sel: string, who: () => string, cache: () => Map<string, unknown>): CacheList =>
  new CacheList($(sel), (k) => {
    settle();
    cache().delete(k);
    last = `${who()}のキャッシュから ${k} を削除しました。`;
    clock.paint();
  });
const mine = list(
    '#dn-m0',
    () => `${homeName(home)} `,
    () => w.homes[home],
  ),
  shared = list(
    '#dn-m1',
    () => `${ksName(ksOf(home))} `,
    () => w.ks[ksOf(home)],
  );

function draw(): void {
  if (!L) return;
  const m = moves.find((x) => t >= x.t0 && t < x.t1),
    a = cur ?? rows[0]?.a,
    /* 聞いた順の番号は、次に開くまで残す */
    asked = cur ? cur.steps.length - moves.filter((x) => x.tone === 'q' && !(x.to in w.ks)).length : 9;
  setHtml('#dn-pk', packets(L, a, m, t, asked));
  setHtml('#dn-pill', pills(L, w, name));
  setHtml('#dn-x', crosses(L, w));
  for (const g of $$<SVGElement>('.dn-s', box)) {
    const id = g.dataset.s as Srv | Ks | undefined;
    if (id) {
      const off = w.down.has(id);
      g.classList.toggle('dn-hot', m?.from === id || m?.to === id);
      g.classList.toggle('dn-off', off);
      g.setAttribute('aria-pressed', String(off));
    } else g.classList.toggle('dn-sel', Number(g.dataset.h) === home);
  }
  box.classList.toggle('dn-mv', w.moved);
  setText('#dn-say', m?.say ?? last);
  setText('#dn-m0h', `${homeName(home)} のキャッシュ`);
  setText('#dn-m1h', `${ksName(ksOf(home))} のキャッシュ`);
  mine.draw(w, w.homes[home], `${homeName(home)} `);
  shared.draw(w, w.ks[ksOf(home)], 'キャッシュサーバ');
  for (const b of $$('button', ask)) {
    const n = b.dataset.n as string;
    b.classList.toggle('on', n === name);
    b.setAttribute('aria-pressed', String(n === name));
    setHtml(
      $('small', b),
      cur?.name === n && cur.steps.length && moves.some((x) => x.put)
        ? '<span>問い合わせ中</span>'
        : cacheState(w, home, n),
    );
  }
}

function toggle(id: Srv | Ks): void {
  settle();
  const on = w.down.delete(id);
  if (!on) w.down.add(id);
  last = `${id === 'k0' || id === 'k1' ? `${ksName(id)} ` : srvName(id)}を${on ? '再開' : '停止'}しました。`;
  clock.paint();
}
/** 図のサーバか家を押したときの動作。どちらでもなければ false */
function act(e: Event): boolean {
  const g = (e.target as Element).closest<SVGElement>('.dn-s');
  if (!g) return false;
  if (g.dataset.s) toggle(g.dataset.s as Srv | Ks);
  else {
    home = Number(g.dataset.h) as Home;
    homes.set(String(home));
    open();
  }
  return true;
}
box.addEventListener('click', act);
box.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && act(e)) e.preventDefault();
});
ask.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  name = b.dataset.n as string;
  open();
});
const homes = new Choice($('#dn-home'), (v) => {
  home = Number(v) as Home;
  open();
});
$('#dn-time').addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  finish();
  if (b.dataset.t) {
    jump += Number(b.dataset.t);
    speed = jump / JUMP;
    last = `時間を ${b.textContent}進めました。`;
    if (RM.matches) settle();
  } else {
    w.clear();
    last = '家とキャッシュサーバのキャッシュをすべて削除しました。';
  }
  clock.paint();
});
new Choice($('#dn-ttl'), (v) => {
  w.ttl = Number(v);
  /* もしもの場面では、残っているキャッシュも新しい有効期間のものにする */
  if (scene === 'normal') hint();
  else begin();
});

/** 今の場面を初めから見せる */
function begin(): void {
  settle();
  rows.length = 0;
  drawRows(rows);
  todos.reset(scene);
  enter(w, scene);
  home = 0;
  homes.set('0');
  name = MOVER;
  last = '';
  hint();
  open();
}
const menu = new PickMenu<Scene>($('#dn-if'), (v) => {
  scene = v;
  menu.set(v, v !== 'normal');
  menu.btn.textContent = v === 'normal' ? 'もしも' : (SCENES.find((s) => s.v === v)?.name ?? '');
  begin();
});

function layout(): void {
  const next = fig.clientWidth < NARROW_W ? NARROW : WIDE;
  if (next === L) return;
  L = next;
  box.innerHTML = mapSvg(L, '#dn-svg');
  clock.paint();
}
new ResizeObserver(layout).observe(fig);
layout();
begin();
clock.set(true);
