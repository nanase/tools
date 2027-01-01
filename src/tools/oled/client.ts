import { type GLWatch, showGLNotice, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { mountHow } from './how';
import { load, type PicId } from './pics';
import { type Figure, mountView } from './view';

initToolPage();

const els = { view: $('#oel-fig'), msg: $('#oel-msg'), busy: $('#oel-busy') };
let fig: Figure | null = null;
/** 図が画面の中にあるか */
let seen = true;

/* 図は 2 枚の WebGL のキャンバスを重ねるので、どちらを失っても止める */
const loss: GLWatch[] = $$<HTMLCanvasElement>('canvas[data-gl]', els.view).map((cv) =>
  watchGLLoss(cv, els, {
    kept: () => false,
    stop: () => {
      fig?.run(false);
      fig = null;
    },
  }),
);
try {
  fig = mountView();
} catch (e) {
  loss[0].fail(
    e,
    isUnsupportedGL(e)
      ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。'
      : '図を準備できませんでした。ページを再読み込みしてください。',
  );
}

async function show(id: PicId): Promise<void> {
  if (!fig) return;
  els.msg.hidden = true;
  els.busy.hidden = false;
  try {
    const pic = await load(id);
    /* 読んでいる間に別の画像を選んだら、後から選んだほうを使う */
    if (pics.value !== id || !fig) return;
    els.busy.hidden = true;
    fig.set(pic);
  } catch {
    if (pics.value !== id || !fig) return;
    showGLNotice(els, '画像を読み込めませんでした。別の画像を選んでください。', false);
  }
}
const pics = new Choice<PicId>($('#oel-pic'), (id) => void show(id));
new IntersectionObserver((es) => {
  seen = es.at(-1)?.isIntersecting ?? false;
  fig?.run(seen);
}).observe(els.view);
fig?.run(seen);
void show(pics.value);
mountHow($('#oel-how'));
