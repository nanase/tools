/** TCP: 街の中で 1 本の細い回線を分け合う送り手と、それぞれの送れる数 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import type { Pt } from '@lib/gfx/iso';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import type { Kind } from './acts';
import { facesOf } from './colors';
import { drawFigure } from './figure';
import { drawGraph, totals } from './graph';
import { FIRST, nameOf, PARAMS, type PKey, type Who } from './params';
import { type Lay, NARROW, sceneSvg, WIDE } from './scene';
import { type Sim, warmed } from './sim';
import { Watch } from './watch';

initToolPage();
const fig = $('#tcp-fig'),
  box = $('#tcp-svg'),
  cv = $<HTMLCanvasElement>('#tcp-cv'),
  graph = $<HTMLCanvasElement>('#tcp-gr'),
  note = $('#tcp-act');
/** 図が狭い画面の形に替わる幅 [px]。style.css の @container の境目に左右の余白を足した幅 */
const NARROW_W = 670;
/** 数の表示を書き直す間隔 [画面の秒] */
const TELL = 0.5;
/** 動きを減らす設定で場面まで一気に進めるときの、1 回の刻み [画面の秒] と回数の上限 */
const JUMP = 0.05;
const JUMPS = 4000;
/** 計算を進める刻みの上限 [s] */
const FINE = 0.02;
/** 選んだ場面に着かなかったときの説明 */
const MISSED = {
  h: '場面が変わりません',
  say: '今の条件で進めてもこの場面になりませんでした。回線速度や待ち行列の長さを変えてください。',
};

const who: Who[] = [...FIRST],
  watch = new Watch();
let sim: Sim | undefined,
  L: Lay | undefined,
  dark = false,
  speed = 1 / 30,
  /** 再生していた時間 [画面の秒] */
  clock = 0,
  told = Number.NEGATIVE_INFINITY,
  shown = '';

const loop = frameLoop(
  (dt) => {
    if (play.on) advance(dt);
    draw();
    return play.on;
  },
  { maxDt: 0.05, noNegative: true },
);
const play = new Toggle($('#tcp-play'), {
  onChange: () => {
    watch.cancel();
    shown = '';
    loop.resume();
  },
});
const paint = (): void => {
  told = Number.NEGATIVE_INFINITY;
  loop.resume();
};

function advance(dt: number): void {
  if (!sim) return;
  /* 大きく早送りしても場面を通り過ぎないように、細かく分けて進める */
  const n = Math.max(1, Math.ceil((dt * speed * watch.factor) / FINE));
  for (let i = 0; i < n && play.on; i++) {
    clock += dt / n;
    sim.run(sim.now + (dt / n) * speed * watch.factor);
    if (watch.follow(sim, clock)) play.set(false);
  }
}
/** 条件を替えた後に、いまの場面を見直す */
function look(): void {
  watch.missed = false;
  if (sim && watch.follow(sim, clock)) play.set(false);
  paint();
}

function layout(): Lay {
  const next = fig.clientWidth < NARROW_W ? NARROW : WIDE;
  if (next === L) return next;
  L = next;
  box.innerHTML = sceneSvg(next, '#tcp-svg');
  for (const [i, el] of $$('.tcp-who').entries()) {
    const [x, y] = next.home[i],
      [px, py] = next.I.pt(x, y - 1.3, 0.9);
    /* 家の左上に置く。左端では図からはみ出さないように止める */
    el.style.left = next.narrow ? '' : `max(100px, ${((px + 14) / next.W) * 100}%)`;
    el.style.top = next.narrow ? '' : `${((py - 14) / next.H) * 100}%`;
  }
  return next;
}

function draw(): void {
  if (!sim) return;
  const l = layout(),
    w = cv.clientWidth,
    h = (w * l.H) / l.W,
    g = fitContext(cv, w, h, pixelRatio(2));
  if (!g || !w) return;
  for (const el of $$<SVGGElement>('.tcp-hm', box)) el.classList.toggle('tcp-off', !sim.slots[Number(el.dataset.n)]);
  say();
  g.clearRect(0, 0, w, h);
  g.scale(w / l.W, w / l.W);
  drawFigure(g, l, sim, watch, { dark, speed, clock, note: notePos(l) });
  const W = graph.clientWidth,
    H = graph.clientHeight,
    q = fitContext(graph, W, H, pixelRatio(2));
  if (q && W) {
    q.clearRect(0, 0, W, H);
    drawGraph(q, W, H, sim, dark, facesOf(dark));
  }
  if (Math.abs(clock - told) >= TELL) numbers(sim);
}
/** 図に重なっているときの、説明の箱の左端と下端（図の座標） */
function notePos(l: Lay): Pt | null {
  if (getComputedStyle(note).position !== 'absolute') return null;
  const k = l.W / cv.clientWidth;
  return [note.offsetLeft * k, (note.offsetTop + note.offsetHeight) * k];
}
/** いまの場面の説明 */
function say(): void {
  const { act } = watch.acts,
    { h, say } = watch.missed ? MISSED : act,
    key = h + say;
  if (key === shown) return;
  shown = key;
  setText('#tcp-h', h);
  setText('#tcp-say', say);
  if (act.k !== 'none') steps.set(act.k);
  note.classList.toggle('tcp-hot', !watch.missed && (act.k === 'drop' || act.k === 'cut'));
}
/** 送り手 1 人の行。v は速度 [Mbps] で、いなければ null */
function row(v: number | null, i: number, mbps: number): string {
  if (v === null) return '';
  const width = Math.min(100, (v / mbps) * 100).toFixed(1);
  return (
    `<div class="tcp-rw" style="--c:var(--tcp-f${i})"><i class="tcp-c"></i><span>${i + 1} ${nameOf(who[i])}</span>` +
    `<div class="tcp-bar"><i style="width:${width}%"></i></div><b>${v.toFixed(2)}</b></div>`
  );
}
function numbers(s: Sim): void {
  told = clock;
  const t = totals(s);
  setHtml('#tcp-rows', t.rates.map((v, i) => row(v, i, s.c.mbps)).join(''));
  setText('#tcp-use', `${Math.round(t.use * 100)} %`);
  setText('#tcp-rtt', `${Math.round(t.rtt * 1000)} ms`);
  setText('#tcp-lost', `${t.lost} 個`);
}

const steps = new Choice<Kind>($('#tcp-step'), go);
/** 場面 k（空なら次の場面）まで進めて止める */
function go(k: Kind | ''): void {
  watch.go(k);
  play.set(true);
  /* 動きを減らす設定では、着いた後の図だけを見せる */
  for (let i = 0; RM.matches && play.on && i < JUMPS; i++) advance(JUMP);
  if (RM.matches) play.set(false);
  paint();
}
$('#tcp-next').addEventListener('click', () => go(''));
new Choice($('#tcp-speed'), (v) => {
  speed = watch.speed = Number(v);
});
new ParamGroup<PKey>(
  PARAMS,
  ({ mbps, cap }) => {
    if (sim) Object.assign(sim.c, { mbps, cap });
    else sim = warmed({ mbps, cap }, who);
    look();
  },
  null,
  { save: false },
);
for (const [i, el] of $$('.tcp-who').entries()) {
  const label = (): void => {
    m.btn.innerHTML = `<i class="tcp-c" style="--c:var(--tcp-f${i})"></i>${i + 1}<span>${nameOf(who[i])}</span>`;
    m.btn.classList.toggle('tcp-no', who[i] === 'off');
  };
  const m = new PickMenu<Who>(el, (v) => {
    m.set(v);
    if (who[i] === v || !sim) return;
    who[i] = v;
    sim.set(i, v === 'off' ? null : v);
    label();
    look();
  });
  m.set(who[i]);
  label();
}
const theme = (): void => {
  dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
  paint();
};
onThemeChange(theme);
new ResizeObserver(paint).observe(fig);
if (RM.matches) play.set(false);
theme();
