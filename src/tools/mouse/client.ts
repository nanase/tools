import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { cssVars } from '@lib/ui/theme';
import { type Kind, shapes } from './assemble';
import type { Zoom } from './labels';
import { MatchView } from './match-view';
import { Painter } from './painter';
import type { SpecKey } from './sensor';
import type { Mat, Surface } from './surface';
import { Surfaces } from './surfaces';
import { type Scene, View } from './view';

initToolPage();

const sans = cssVars()('--sans', 'sans-serif'),
  view = new View(sans),
  match = new MatchView(sans),
  surfaces = new Surfaces(() => new Worker(new URL('./surface-worker.ts', import.meta.url), { type: 'module' }));
let scene: Scene | 'how' = 'desk';
/** 今の面。最初の 1 枚ができるまでは null */
let surface: Surface | null = null;

/* ---------- 立体図の準備 ---------- */
const cv = $<HTMLCanvasElement>('#mus-gl'),
  busy = $('#mus-busy');
let ready = false;
const gl = watchGLLoss(
  cv,
  { msg: $('#mus-msg'), view: $('#mus-room'), busy },
  { kept: () => false, stop: () => view.attach(null) },
);
/** 立体図と面の両方がそろったら、待ちの表示を消す */
const settle = (): void => {
  if (ready && surface) busy.hidden = true;
};
async function start(): Promise<void> {
  try {
    const p = await Painter.make(cv, shapes());
    if (gl.lost) return;
    view.attach(p);
    ready = true;
    settle();
  } catch (e) {
    gl.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。「動きの検出」は使えます。'
        : '図を準備できませんでした。ページを再読み込みしてください。',
    );
  }
}

/* ---------- 場面と条件 ---------- */
function open(): void {
  for (const el of $$('[data-scene]')) el.hidden = !el.dataset.scene?.split(' ').includes(scene);
  view.show(scene === 'how' ? null : scene);
  if (scene !== 'how') match.close();
  else if (surface) {
    const { at, dir } = view.last;
    match.open(surface, at, dir);
  }
}
async function lay(m: Mat): Promise<void> {
  const s = await surfaces.get(m);
  /* 作っている間に別の面を選んだら、後から選んだほうを使う */
  if (pads.value !== m || surface === s) return;
  const first = !surface;
  surface = s;
  view.lay(s);
  settle();
  if (first) {
    surfaces.warm();
    if (scene === 'how') open();
  } else if (scene === 'how') match.lay(s);
}

new Choice<Scene | 'how'>($('#mus-scene'), (v) => {
  scene = v;
  open();
});
new Choice<Kind>($('#mus-kind'), (v) => view.setKind(v));
new Choice<Zoom>($('#mus-look'), (v) => view.setZoom(v));
const pads = new Choice<Mat>($('#mus-mat'), (v) => void lay(v)),
  spec = new Choice<SpecKey>($('#mus-spec'), (v) => view.setSpec(v)),
  dpi = new Choice($('#mus-cpi'), (v) => {
    view.dpi = Number(v);
  });
$('#mus-clear').addEventListener('click', () => view.clear());
$('#mus-back').addEventListener('click', () => view.home());

view.setSpec(spec.value);
view.dpi = Number(dpi.value);
open();
void lay(pads.value);
void start();
