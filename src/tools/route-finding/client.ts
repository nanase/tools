/** 経路探索のページのエントリポイント。街・探し方・2 つのピン・通行止めと、確定していく様子の再生をつなぐ */
import { commaJa } from '@lib/num/format';
import { fetchJson } from '@lib/page/data';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { reserveHeight } from '@lib/ui/keep-height';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { MapView } from './map-view';
import { type Metric, nearNode, nearRoad, stepNode } from './network';
import { type Colors, readColors, routeLine, type Spread } from './paint';
import { WEIGHT } from './params';
import { carry, cut, PLACES, type Place, type PlaceId, type PlaceJson, type Town, VIEW } from './places';
import { METHODS, type Method, type Result, search } from './search';
import { Thumbs } from './thumbs';
import { describe, NO_ROUTE, sayings, showCost, showExcess } from './words';

initToolPage();

const BASE = import.meta.env.BASE_URL;
/** ダイクストラ法を最後まで見せる時間 [s] と、確定する速さの下限 [か所/s] */
const PLAY_S = 5;
const MIN_RATE = 60;
/** 確定がこの数に届かない探索は、1 か所ずつ見える速さにする */
const FEW = 60;
const FEW_RATE = 24;
/** 見つけた道を引く時間 [s] */
const ROUTE_S = 0.6;
/** 双方向探索の色の範囲。両側が中ほどで出会うので、出発点の側だけで探すときより狭い */
const BI_FAR = 0.62;
/** 道を押したとみなす距離 [px] */
const TAP_PX = 14;

const mapEl = $('#rtf-map');
const wait = $('#rtf-wait');
const narrow = widthQuery('--max-760');
const view = new MapView();
const thumbs = new Thumbs();
const methods = new Choice<Method>($('#rtf-how'), (v) => pick(v));
const metrics = new Choice<Metric>($('#rtf-metric'), () => solve(true));
const params = new ParamGroup([WEIGHT], (_, changed) => {
  if (changed) solve(false);
});

/* ---------- 今の状態 ---------- */
const PLACE_IDS = PLACES.map((p) => p.v);
/** 地図に出ている街と、最後に選んだ街（読み込みが済むまでは違う） */
let place = PLACES.find((p) => p.v === storedOneOf('place', PLACE_IDS)) ?? PLACES[0],
  wanted = place,
  town: Town | null = null,
  colors: Colors = readColors(),
  start = 0,
  goal = 0,
  results = {} as Record<Method, Result>,
  spread: Spread | null = null,
  line: number[] = [],
  /** 確定を見せた数と、見つけた道を引いた割合 */
  step = 0,
  drawn = 0;
const closed = new Set<number>();

/* ---------- 探索 ---------- */
/** 探し直す。play なら確定していく様子を初めから見せる */
function solve(play: boolean): void {
  params.setOff(WEIGHT.k, methods.value !== 'astar', 'A* 探索だけで使います');
  if (!town) return;
  const how = methods.value,
    metric = metrics.value,
    { net } = town;
  for (const [m] of METHODS)
    results[m] = search(net, m, { start, goal, metric, closed, weight: params.values()[WEIGHT.k] });
  line = routeLine(net, results[how]);
  spread = view.spread({ n: net, r: results[how], C: colors, closed, far: far(how) });
  step = 0;
  drawn = 0;
  thumbs.draw({ town, C: colors, results, far, start, goal, metric, closed });
  thumbs.select(how);
  placePins();
  if (play && !RM.matches) loop.resume();
  else {
    loop.cancel();
    step = results[how].order.length;
    drawn = 1;
    show();
  }
}

/** 最も遠い色にする長さか時間。どの探し方も同じ目盛りにする */
function far(how: Method): number {
  const { cost, reach } = results.dijkstra,
    all = Math.max(1, Number.isFinite(cost) ? cost : (reach.at(-1) ?? 1));
  return how === 'bi' ? all * BI_FAR : all;
}

const loop = frameLoop(
  (dt) => {
    const count = results[methods.value].order.length;
    if (step < count) {
      const rate = count < FEW ? FEW_RATE : Math.max(MIN_RATE, results.dijkstra.order.length / PLAY_S);
      step = Math.min(count, step + dt * rate);
    } else drawn = Math.min(1, drawn + dt / ROUTE_S);
    show();
    return drawn < 1;
  },
  { maxDt: 0.05, noNegative: true },
);

/** 今の進み具合を図と数値に出す */
function show(): void {
  if (!town || !spread) return;
  const how = methods.value,
    metric = metrics.value,
    r = results[how],
    count = Math.floor(step),
    end = drawn > 0;
  spread.to(count);
  view.over(drawn < 1 ? spread.open : [], line, r.found ? drawn : 0, closed);

  setText('#rtf-count', commaJa(count));
  setText('#rtf-share', `地図の ${Math.round((count / town.net.xs.length) * 100)} %`);
  setText('#rtf-cost-name', metric === 'dist' ? '長さ' : '所要時間');
  const excess = end ? showExcess(r, results.dijkstra) : '';
  setText('#rtf-cost', end ? showCost(r.cost, metric) : '…');
  setText('#rtf-excess', excess);
  $('#rtf-cost').classList.toggle('rtf-long', !!excess);
  setText('#rtf-say', end && !r.found ? NO_ROUTE : describe(how, metric, params.values()[WEIGHT.k]));
  $('#rtf-key-goal').classList.toggle('rtf-off', how !== 'bi');
  $('#rtf-key-open').classList.toggle('rtf-off', end);
  $('#rtf-clear').hidden = !closed.size;
}

/* ---------- 街 ---------- */
/** 読み込みを頼むたびに増やす。古い頼みの結果を、後から選んだ街に重ねない */
let asked = 0;

async function open(next: Place, play: boolean): Promise<void> {
  const mine = ++asked;
  wanted = next;
  busy(town ? '' : '地図を読み込み中…');
  let data: PlaceJson;
  try {
    data = await fetchJson<PlaceJson>(`${BASE}route-finding/${next.v}.json`);
  } catch {
    if (mine !== asked) return;
    busy(`${next.name}の地図を読み込めませんでした。`, () => open(next, play));
    return;
  }
  if (mine !== asked) return;
  busy('');
  const [W, H] = VIEW[narrow.matches ? 'tall' : 'wide'],
    before = town && place === next ? { ...town, start, goal } : null,
    fresh = cut(data, next, W, H),
    kept = before && !play ? carry(before, fresh, closed) : { start: fresh.start, goal: fresh.goal, closed: [] };
  place = next;
  town = fresh;
  ({ start, goal } = kept);
  closed.clear();
  for (const k of kept.closed) closed.add(k);
  syncPlace();
  loop.cancel();
  view.fit(town, colors, [start, goal]);
  solve(play);
}

/** 地図の上のメッセージ。retry があれば、もう一度読み込むボタンを出す */
let retry: (() => Promise<void>) | undefined;
function busy(text: string, again?: () => Promise<void>): void {
  retry = again;
  setText('#rtf-wait-say', text);
  $('#rtf-retry').hidden = !again;
  wait.hidden = !text;
}
$('#rtf-retry').addEventListener('click', () => void retry?.());

const menu = new PickMenu<PlaceId>($('#rtf-place'), (v) => {
  const next = PLACES.find((p) => p.v === v) ?? PLACES[0];
  if (next.v === PLACES[0].v) forget('place');
  else store('place', next.v);
  void open(next, true);
});
function syncPlace(): void {
  menu.set(place.v);
  setText(menu.btn, place.name);
}

/* ---------- 出発点と目的地 ---------- */
const PINS = [
  { el: $('#rtf-start'), get: () => start, other: () => goal, set: (v: number) => (start = v) },
  { el: $('#rtf-goal'), get: () => goal, other: () => start, set: (v: number) => (goal = v) },
];
function placePins(): void {
  for (const { el, get } of PINS) {
    const [x, y] = view.toPx(get());
    el.style.transform = `translate(${x}px,${y}px)`;
  }
}
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
for (const { el, get, other, set } of PINS) {
  /** クリックした位置とピンの先とのずれ [px] */
  let grab: { id: number; dx: number; dy: number } | null = null;
  const drop = (): void => {
    if (!grab) return;
    grab = null;
    view.names([start, goal]);
  };
  const move = (v: number): void => {
    if (v === get() || v === other()) return;
    set(v);
    solve(false);
  };
  el.addEventListener('pointerdown', (e) => {
    if (!town || grab || e.button !== 0) return;
    const at = mapEl.getBoundingClientRect(),
      [x, y] = view.toPx(get());
    grab = { id: e.pointerId, dx: x - (e.clientX - at.left), dy: y - (e.clientY - at.top) };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (town && grab?.id === e.pointerId)
      move(nearNode(town.net, ...view.toMap(e.clientX + grab.dx, e.clientY + grab.dy)));
  });
  /* 押したままほかの画面へ移ったときも、離したことにする */
  el.addEventListener('lostpointercapture', drop);
  el.addEventListener('keydown', (e) => {
    const d = ARROWS[e.key];
    if (!d || !town || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    move(stepNode(town.net, get(), d[0], d[1], other()));
    view.names([start, goal]);
  });
}

/* ---------- 操作 ---------- */
/** 道を押すと通行止めにし、もう一度押すと戻す */
mapEl.addEventListener('click', (e) => {
  if (!town || (e.target as Element).closest('button')) return;
  const { road, dist } = nearRoad(town.net, ...view.toMap(e.clientX, e.clientY));
  if (dist * view.z.k > TAP_PX) return;
  if (!closed.delete(road)) closed.add(road);
  solve(false);
});
$('#rtf-clear').addEventListener('click', () => {
  closed.clear();
  solve(false);
});
$('#rtf-play').addEventListener('click', () => solve(true));

function pick(how: Method): void {
  methods.choose(how);
  solve(true);
}
for (const [how] of METHODS)
  $(`#rtf-t-${how}`).addEventListener('click', () => {
    pick(how);
    mapEl.scrollIntoView({ block: 'nearest', behavior: RM.matches ? 'auto' : 'smooth' });
  });

/* ---------- 配色と大きさ ---------- */
function redraw(): void {
  if (!town) return;
  view.fit(town, colors, [start, goal]);
  solve(false);
}
onThemeChange(() => {
  colors = readColors();
  redraw();
});
/** 縦長と横長では切り出す範囲が違うので、街を開き直す */
narrow.addEventListener('change', () => {
  if (town) void open(wanted, wanted !== place);
});
let width = mapEl.clientWidth;
new ResizeObserver(() => {
  if (mapEl.clientWidth === width) return;
  width = mapEl.clientWidth;
  redraw();
}).observe(mapEl);
/* 地図の名前は Web フォントで書く */
void document.fonts?.ready.then(() => town && view.fit(town, colors, [start, goal]));

reserveHeight(
  $('#rtf-say'),
  sayings(
    METHODS.map(([m]) => m),
    WEIGHT.max,
  ),
);
params.setOff(WEIGHT.k, methods.value !== 'astar', 'A* 探索だけで使います');
syncPlace();
void open(place, true);
