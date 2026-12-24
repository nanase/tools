/** Wi-Fi: 家の中の電波と、下の時間の図を同じ時刻で動かす */
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { StepClock } from '@lib/ui/step-player';
import { Toggle } from '@lib/ui/toggle';
import {
  begin,
  type Cond,
  clips,
  condOf,
  devAt,
  floorAt,
  labels,
  mapSvg,
  stat,
  timeSvg,
  type View,
  viewBox,
  waves,
  worldOf,
  zonesOf,
} from './figure';
import { BOX } from './house';
import type { Pos } from './radio';
import { type If, type Next, SCENES, type Scene, SLOW, type Speed, slowText } from './scenes';

initToolPage();
/** 図と文字を大きく描く幅 [px]。style.css の @container と同じ */
const NARROW_W = 642;
/** 平均をとる時間 [秒]。動かしている間は、図が遅れないように短くする */
const SEC = 20,
  SEC_DRAG = 2;
let slow: Speed = 's';

const box = $('#wi-svg'),
  tl = $('#wi-tl');
box.innerHTML = mapSvg('#wi-svg');
const svg = $<SVGSVGElement>('svg', box),
  devs = $$<SVGGElement>('.wi-d', svg);

const make = (c: Cond, nar: boolean): View => {
  const w = worldOf(c);
  return { c, w, mac: begin(w), st: stat(w, c.n, SEC), zones: zonesOf(c), nar, drag: -1 };
};
const v = make(condOf(SCENES[0]), false);

/** 端末を描く順 */
let drawn = '';
/** 手前の端末を後に描く。挿し直すとフォーカスが外れるので、順が替わったときだけ行って戻す */
function sortDevs(): void {
  const { pos } = v.c,
    order = devs.map((_, i) => i).sort((a, b) => pos[a].x + pos[a].y - pos[b].x - pos[b].y);
  if (order.join() === drawn) return;
  drawn = order.join();
  const on = devs.find((g) => g === document.activeElement),
    up = $('#wi-up');
  for (const i of order) up.before(devs[i]);
  on?.focus({ preventScroll: true });
}
/** 端末・電波の範囲・平均の値を、いまの条件に合わせる */
function show(): void {
  const { c, nar } = v;
  $('#wi-df').innerHTML = clips(v.zones);
  /* つかんでいる間に挿し直すと、ポインタが外れる */
  if (v.drag < 0) sortDevs();
  devs.forEach((g, i) => {
    g.setAttribute('transform', devAt(c.pos[i], nar));
    g.classList.toggle('wi-off', i >= c.n);
  });
  $('#wi-nb').classList.toggle('wi-off', c.next === 'no');
  setText('#wi-sum', v.st.sum.toFixed(1));
  setText('#wi-one', (v.st.sum / c.n).toFixed(1));
  setText('#wi-bad', (100 * v.st.loss).toFixed(0));
  clock.paint();
}
/** 端末の数か隣の家が替わったので、初めから動かす */
function restart(c: Cond): void {
  Object.assign(v, make(c, v.nar));
  show();
}
/** 端末の場所だけが替わった。送っている途中の電波は続ける */
function moved(sec: number): void {
  v.w = worldOf(v.c);
  v.mac.setWorld(v.w);
  v.st = stat(v.w, v.c.n, sec);
  v.zones = zonesOf(v.c);
  show();
}

let stale = false,
  late = 0;
const clock = new StepClock({
  frame: (dt) => {
    v.mac.run(v.mac.t + (dt * 1e6) / SLOW[slow]);
    clock.dirty = true;
  },
  draw: () => {
    if (stale) {
      stale = false;
      moved(SEC_DRAG);
    }
    setHtml('#wi-wv', waves(v));
    setHtml('#wi-up', labels(v));
    setHtml(tl, timeSvg(v, tl.clientWidth));
  },
  maxDt: 0.05,
});
const play = new Toggle($('#wi-play'), { onChange: (on) => clock.set(on) });

/* 端末をつかんで動かす */
const inside = (p: Pos): Pos => ({
  x: Math.min(BOX.x1, Math.max(BOX.x0, p.x)),
  y: Math.min(BOX.y1, Math.max(BOX.y0, p.y)),
});
const under = (e: PointerEvent): Pos => {
  const r = svg.getBoundingClientRect(),
    [x, y, w] = viewBox(v.nar),
    k = w / r.width;
  return floorAt(x + (e.clientX - r.left) * k, y + (e.clientY - r.top) * k);
};
const KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [0.3, -0.3],
  ArrowRight: [-0.3, 0.3],
  ArrowUp: [-0.3, -0.3],
  ArrowDown: [0.3, 0.3],
};
devs.forEach((g, i) => {
  let off: Pos = { x: 0, y: 0 };
  g.addEventListener('pointerdown', (e) => {
    if (e.button || v.drag >= 0) return;
    g.setPointerCapture(e.pointerId);
    const p = under(e);
    off = { x: v.c.pos[i].x - p.x, y: v.c.pos[i].y - p.y };
    v.drag = i;
    clearTimeout(late);
    clock.paint();
  });
  g.addEventListener('pointermove', (e) => {
    if (v.drag !== i) return;
    const p = under(e);
    v.c.pos[i] = inside({ x: p.x + off.x, y: p.y + off.y });
    stale = true;
    clock.paint();
  });
  const drop = (): void => {
    if (v.drag !== i) return;
    v.drag = -1;
    stale = false;
    moved(SEC);
  };
  g.addEventListener('pointerup', drop);
  g.addEventListener('pointercancel', drop);
  g.addEventListener('keydown', (e) => {
    const d = KEYS[e.key];
    if (!d) return;
    e.preventDefault();
    v.c.pos[i] = inside({ x: v.c.pos[i].x + d[0], y: v.c.pos[i].y + d[1] });
    stale = true;
    clock.paint();
    clearTimeout(late);
    late = window.setTimeout(moved, 300, SEC);
  });
});

const num = new Choice($('#wi-n'), (s) => byHand({ ...v.c, n: Number(s) }));
const next = new Choice<Next>($('#wi-next'), (s) => byHand({ ...v.c, next: s }));
new Choice<Speed>($('#wi-sp'), (s) => {
  slow = s;
  setText('#wi-rate', slowText(s));
});
let scene = SCENES[0];
/** 「もしも」のボタンと図の中の説明を、場面に合わせる */
function tell(s: Scene): void {
  scene = s;
  menu.set(s.v, s.v !== 'normal');
  menu.btn.textContent = s.v === 'normal' ? 'もしも' : s.name;
  setText('#wi-hint', s.say);
}
/** 端末の数か隣の家を手で替えた。場面の条件から外れたら、その場面の説明をやめる */
function byHand(c: Cond): void {
  if (c.n !== scene.n || c.next !== scene.next) tell(SCENES[0]);
  restart(c);
}
const menu = new PickMenu<If>($('#wi-if'), (k) => {
  const s = SCENES.find((x) => x.v === k) ?? SCENES[0];
  tell(s);
  num.set(String(s.n));
  next.set(s.next);
  restart(condOf(s));
});

function resize(): void {
  v.nar = tl.clientWidth < NARROW_W;
  svg.setAttribute('viewBox', viewBox(v.nar).join(' '));
  show();
}
new ResizeObserver(resize).observe(tl);
resize();
if (!RM.matches) {
  play.set(true);
  clock.set(true);
}
