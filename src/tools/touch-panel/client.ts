import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { FigureNotes, type Spot } from '@lib/ui/figure-notes';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import { drawCompare } from './compare-view';
import { C } from './draw';
import { Hold } from './hold';
import { Ink } from './ink';
import { through } from './marks';
import { type Found, Grid, type Kind, PITCH } from './model';
import { NOTES } from './notes';
import { drawPad, type Glass } from './pad-view';
import { GAP, GAP_MAX, type Scene } from './params';
import { HEAD, Section } from './section-view';
import { type Sense, sense, spoken } from './sense';

initToolPage();

const fig = $('#tpn-fig'),
  cv = $<HTMLCanvasElement>('#tpn-cv'),
  hit = $('#tpn-hit');
/** これより狭い図は描かない。印刷や、表示の切り替えの途中で幅がほとんどなくなることがある */
const MIN_W = 200;
/** 広い図の幅。図の解説（figure-notes.ts）と同じ */
const WIDE = 860;
/** 測定の順番を表示するときに、1 秒に測る送信電極の数 */
const SCAN = 5;

let scene: Scene = 'pad',
  w = 0,
  h = 0,
  grid = new Grid(1, 1),
  found: Found[] = [];
/** 測定の順番を表示しているか、次に測る送信電極、次の電極までの進み具合（0〜1） */
let slow = false,
  line = 0,
  clock = 0;
/** 図の中のガラス。断面の図にはない */
let box: Glass[] = [];
/** 方式ごとの軌跡 */
const inks = [new Ink(), new Ink(), new Ink()] as const;

const redraw = (): void => loop.start();
const hold = new Hold(redraw),
  cut = new Section(hold, (v) => group.set('gap', v)),
  notes = new FigureNotes($('#tpn-note'), redraw);
notes.set(NOTES[scene]);

const wide = (): boolean => w >= WIDE;

/* ---------- 大きさ ---------- */
function resize(): void {
  w = fig.clientWidth;
  h = fig.clientHeight;
  redraw();
  /* 初めから狭いときも、指は置いておく。ないと、ボタンや矢印キーの操作が動かない */
  if (w < MIN_W && hold.list.length) return;
  const [nx, ny] = wide() ? [15, 11] : [12, 10];
  if (nx === grid.nx) return;
  grid = new Grid(nx, ny);
  found = [];
  line = clock = 0;
  for (const i of inks) i.clear();
  hold.resize(grid.w, grid.h);
  if (!hold.list.length) hold.put(grid.w * 0.56, grid.h * 0.42);
  cut.enter();
}

/* ---------- 測定と描画 ---------- */
/** 静電容量を測る。測定の順番を表示するときは、送信電極を 1 本ずつ進める。続きがあれば true */
function measure(dt: number): boolean {
  if (!slow || scene !== 'pad') {
    grid.scan(hold.list);
    found = grid.find();
    return false;
  }
  for (clock += dt * SCAN; clock >= 1; clock--) {
    grid.row(line, hold.list);
    line = (line + 1) % grid.ny;
    if (!line) found = grid.find();
  }
  return true;
}
function draw(dt: number): boolean {
  if (w < MIN_W || !h) return false;
  const moving = [hold.step(dt, RM.matches), notes.step(dt), measure(dt)],
    s = sense(hold, grid, found);
  s.all.forEach((ps, i) => {
    moving.push(inks[i].add(ps, dt));
  });
  const g = fitContext(cv, w, h, pixelRatio(2));
  if (!g) return false;
  g.fillStyle = C.bg;
  g.fillRect(0, 0, w, h);
  const same = { area: notes.area(w, h), wide: wide(), hold, grid, found };
  let spots: Spot[] = [];
  if (scene === 'pad')
    ({ box, spots } = drawPad(g, {
      ...same,
      ink: inks[2],
      line: slow ? line : -1,
      notes: notes.on,
      now: notes.now,
    }));
  else if (scene === 'cmp') ({ box, spots } = drawCompare(g, { ...same, sense: s, inks, notes: notes.on }));
  else {
    const r = cut.draw(g, { ...same, w, h, notes, dt, still: RM.matches });
    spots = r.spots;
    moving.push(r.on);
  }
  tell(s.all);
  notes.place(spots);
  notes.paint(g);
  return moving.includes(true);
}
const loop = frameLoop(draw, { maxDt: 0.05, noNegative: true });

/* ---------- 読み上げ ---------- */
const LABELS: Readonly<Record<Scene, string>> = {
  pad: 'タッチパネル。ドラッグか矢印キーで、触れるものを動かす',
  cut: 'タッチパネルの断面。ドラッグか矢印キーで、左右の位置とパネルとの距離を変える',
  cmp: '3 つの方式のタッチパネル。ドラッグか矢印キーで、触れるものを動かす',
};
let words = '',
  wait = 0;
/** 検出した結果を、0.5 秒変わらなければ読み上げる。利用者が動かすまでは読み上げない */
function tell(all: Sense['all']): void {
  const now = spoken(all, scene === 'cmp');
  if (!hold.touched || now === words) return;
  words = now;
  clearTimeout(wait);
  wait = window.setTimeout(() => setText('#tpn-say', words), 500);
}

/* ---------- 図の操作 ---------- */
/** 画面の座標。PointerEvent と Touch のどちらも渡せる */
interface At {
  clientX: number;
  clientY: number;
}
/** ポインタごとの、触れているガラス */
const on = new Map<number, number>();
function local(e: At): [number, number] {
  const r = fig.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
/** ガラス b の上の位置 [mm] */
function mm(e: At, b: number): [number, number] {
  const [x, y] = local(e),
    q = box[b];
  return [((x - q.x) * PITCH) / q.p, ((y - q.y) * PITCH) / q.p];
}
/** ポインタの下のガラス。なければ −1 */
const over = (e: At): number =>
  box.findIndex((_, i) => {
    const [x, y] = mm(e, i);
    return x > -2 && y > -2 && x < grid.w + 2 && y < grid.h + 2;
  });
/** 断面の図で指を動かせる範囲。左右の端と、狭い画面の上の段はスクロールに使う */
function inner(e: At): boolean {
  const [x, y] = local(e);
  return x > 24 && x < w - 24 && y > (wide() ? 0 : HEAD);
}
/** その位置から、触れるものを動かせるか */
const can = (e: At): boolean => (scene === 'cut' ? inner(e) : over(e) >= 0);

hit.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  if (scene === 'cut') {
    if (e.pointerType !== 'mouse' && !inner(e)) return;
    cut.down(e.pointerId, ...local(e));
  } else {
    const b = over(e);
    if (b < 0) return;
    on.set(e.pointerId, b);
    hold.down(e.pointerId, ...mm(e, b));
    two.set(hold.list.length > 1);
  }
  hit.setPointerCapture(e.pointerId);
  redraw();
});
hit.addEventListener('pointermove', (e) => {
  if (scene === 'cut') {
    if (cut.move(e.pointerId, ...local(e))) redraw();
    return;
  }
  const b = on.get(e.pointerId);
  if (b !== undefined) hold.move(e.pointerId, ...mm(e, b));
  if (e.pointerType === 'mouse') hit.style.cursor = b !== undefined || over(e) >= 0 ? 'crosshair' : 'default';
});
for (const n of ['pointerup', 'pointercancel'] as const)
  hit.addEventListener(n, (e) => {
    cut.up(e.pointerId);
    on.delete(e.pointerId);
    hold.up(e.pointerId);
  });
/* 触れるものを動かせる位置で始めたタッチだけ、ページのスクロールを止める */
hit.addEventListener(
  'touchstart',
  (e) => {
    if ([...e.changedTouches].some(can)) e.preventDefault();
  },
  { passive: false },
);
hit.addEventListener('contextmenu', (e) => e.preventDefault());
through(fig, hit, (clientX, clientY) => can({ clientX, clientY }));

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
hit.addEventListener('keydown', (e) => {
  const d = ARROWS[e.key];
  if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  const [x, y] = d;
  if (scene !== 'cut') hold.nudge(x, y);
  else if (x) hold.nudge(0, -x);
  else if (hold.kind !== 'water')
    group.set('gap', Math.round(Math.max(0, Math.min(GAP_MAX, hold.gap - y * 0.2)) * 10) / 10);
});

/* ---------- 図の下の操作 ---------- */
const group = new ParamGroup<'gap'>([GAP], (v) => hold.setGap(v.gap), null, { save: false }),
  two = new Toggle($('#tpn-two'), { onChange: (v) => hold.pair(v) });
new Choice<Kind>($('#p-kind'), (v) => {
  hold.setKind(v);
  group.setOff('gap', v === 'water', '水滴は表面の上');
});
new Toggle($('#tpn-slow'), {
  onChange: (v) => {
    slow = v;
    line = clock = 0;
    redraw();
  },
});
new Toggle($('#tpn-keep'), {
  onChange: (v) => {
    for (const i of inks) {
      i.keep = v;
      if (!v) i.clear();
    }
    redraw();
  },
});
new Choice<Scene>($('#tpn-scene'), (v) => {
  scene = v;
  box = [];
  on.clear();
  hit.style.cursor = v === 'cut' ? 'grab' : 'default';
  fig.dataset.view = v;
  hit.ariaLabel = LABELS[v];
  notes.set(NOTES[v]);
  for (const el of $$('[data-scene]')) el.hidden = !el.dataset.scene?.split(' ').includes(v);
  resize();
  if (v === 'cut') cut.enter();
});

new ResizeObserver(() => {
  if (fig.clientWidth !== w || fig.clientHeight !== h) resize();
}).observe(fig);
resize();
/* 図の文字の書体が後から届いたら描き直す */
document.fonts.ready.then(redraw);
