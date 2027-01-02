import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { type GLWatch, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { FigureNotes } from '@lib/ui/figure-notes';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Toggle } from '@lib/ui/toggle';
import { mountHow } from './how';
import { type Kind, LAMPS } from './lamp';
import { mountPointer } from './pointer';
import { Prism } from './prism';
import { readout } from './readout';
import { Slider } from './slider';
import { State } from './state';
import { BulbView } from './view';
import { HELP, PRISM_NOTES, ZOOM_NOTES } from './words';
import { Zoom } from './zoom';

initToolPage();

type Scene = keyof typeof HELP;
/** 電圧のスライダーの刻み [V] */
const TICK: Record<Kind, number> = { home: 1, mini: 0.1 };

const box = $('#lb-fig');
const hit = $('#lb-hit');
const glCv = $<HTMLCanvasElement>('#lb-gl');
const over = $<HTMLCanvasElement>('#lb-ov');
const els = { view: box, msg: $('#lb-msg'), busy: $('#lb-busy') };
/** 図の下の、値を表示する所 */
const OUT = {
  '#lb-vo': 'volt',
  '#lb-t': 'temp',
  '#lb-l': 'lumen',
  '#lb-p': 'power',
  '#lb-a': 'vis',
  '#lb-b': 'ir',
} as const;

const st = new State();
let view: BulbView | null = null;
let scene: Scene = 'zoom';
/** 図のパネルが画面に入っているか。外にあるときは、大きさなどが変わっても 1 回だけ描いて止める */
let shown = true;
/** 段のボタンで選んでいる段 */
let near = '0';

const loss: GLWatch = watchGLLoss(glCv, els, {
  kept: () => false,
  stop: () => {
    view = null;
  },
});
try {
  view = new BulbView(glCv);
} catch (e) {
  loss.fail(
    e,
    isUnsupportedGL(e)
      ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。'
      : '図を準備できませんでした。ページを再読み込みしてください。',
  );
}
const notes = new FigureNotes($('#lb-note'), () => loop.start());
const zoom = new Zoom(st, () => view, $<HTMLCanvasElement>('#lb-at'));
const prism = new Prism(st, () => view, $<HTMLCanvasElement>('#lb-li'));
const css = getComputedStyle(document.body);
const font = { sans: css.fontFamily, mono: css.getPropertyValue('--mono') };

/* ---------- 描画 ---------- */
/** 図を描く。まだ動いている間は true */
function paint(dt: number, still: boolean): boolean {
  const [w, h] = [box.clientWidth, box.clientHeight];
  const dpr = pixelRatio(2);
  const g = fitContext(over, w, h, dpr);
  if (!w || !g) return false;
  const zooming = scene === 'zoom';
  notes.set(zooming ? ZOOM_NOTES[st.kind][zoom.stage] : PRISM_NOTES);
  const slide = notes.step(dt);
  const paper = { w, h, dpr, A: notes.area(w, h), over: g };
  if (zooming) zoom.draw(paper, notes, dt, still);
  else prism.draw(paper, notes, font);
  els.busy.hidden = true;
  return slide || (zooming && zoom.deep && !still);
}
/** 数値と、動いている間に変わる操作の表示 */
function report(): void {
  const r = readout(st);
  for (const [id, k] of Object.entries(OUT)) setText(id, r[k]);
  $('#lb-share').style.setProperty('--v', `${r.share}%`);
  volt.say(r.volt);
  slide.set(zoom.z);
  slide.say(stage.root.querySelector(`[data-v="${zoom.stage}"]`)?.textContent ?? '');
  if (zoom.z === zoom.goal && near !== String(zoom.stage)) {
    near = String(zoom.stage);
    stage.set(near);
  }
}
const loop = frameLoop(
  (dt) => {
    const still = RM.matches;
    const warm = st.step(dt, still);
    const moving = (scene === 'zoom' ? zoom : prism).advance(dt, still);
    report();
    const alive = view ? paint(dt, still) : false;
    return shown && (warm || moving || alive);
  },
  { maxDt: 0.05, noNegative: true },
);

/* ---------- 図の下の操作 ---------- */
const volt = new Slider($<HTMLInputElement>('#lb-v'), (v) => {
  st.set(v);
  loop.start();
});
const slide = new Slider($<HTMLInputElement>('#lb-z'), (v) => {
  zoom.put(v);
  loop.start();
});
const stage = new Choice<string>($('#lb-stage'));
/* 段の途中で止まっているときは、選択中のボタンを押してもその段へ動かす。Choice は値が変わったときしか知らせない */
stage.root.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('button')) return;
  near = stage.value;
  zoom.to(Number(near));
  loop.start();
});
const gas = new Choice<'gas' | 'vac'>($('#lb-gas'), (v) => {
  st.fill(v === 'gas');
  zoom.refill();
  loop.start();
});
new Choice<Kind>($('#lb-kind'), (v) => {
  st.pick(v);
  volt.scale(LAMPS[v].max, TICK[v]);
  volt.set(st.volt);
  gas.set(st.gas ? 'gas' : 'vac');
  zoom.refill();
  loop.start();
});
new Toggle($('#lb-ir'), {
  onChange: (on) => {
    prism.infrared(on);
    loop.start();
  },
});
function open(v: Scene): void {
  scene = v;
  for (const e of $$('[data-scene]')) e.hidden = e.dataset.scene !== v;
  box.dataset.now = v;
  hit.setAttribute('aria-label', HELP[v]);
  hit.dataset.t = '';
  loop.start();
}
new Choice<Scene>($('#lb-scene'), open);

mountPointer(box, hit, { zoom, prism, notes, zooming: () => scene === 'zoom', redraw: () => loop.start() });

/* ---------- 動かすとき・止めるとき ---------- */
new ResizeObserver(() => loop.start()).observe(box);
RM.addEventListener('change', () => loop.start());
void document.fonts.ready.then(() => loop.start());
new IntersectionObserver((es) => {
  shown = es.at(-1)?.isIntersecting ?? true;
  if (shown) loop.resume();
  else loop.cancel();
}).observe($('.lb-main'));
mountHow($('#lb-how'));
