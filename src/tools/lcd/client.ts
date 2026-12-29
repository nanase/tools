import { type GLWatch, showGLNotice, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { mountFilm } from './film-view';
import { mountHow } from './how';
import { load, type PicId } from './pics';
import { type Figure, mountZoom, type Subject } from './zoom-view';

initToolPage();

type FigId = 'zoom' | 'film';
const MOUNT: Record<FigId, () => Figure> = { zoom: mountZoom, film: mountFilm };
const s: Subject = { mono: false, photo: null };
/** 初めて開いたときに用意した図 */
const figs: Partial<Record<FigId, Figure>> = {};
let now: FigId = 'zoom';
/** 開いている図が画面の中にあるか */
let seen = true;

const failed = (e: unknown): string =>
  isUnsupportedGL(e)
    ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。'
    : '図を準備できませんでした。ページを再読み込みしてください。';

const IDS = ['zoom', 'film'] as const;
const elsOf = (id: FigId) => ({ view: $(`#lcd-${id}`), msg: $(`#lcd-${id}-msg`), busy: $(`#lcd-${id}-busy`) });
/** 図ごとの、WebGL の文脈の見張り。拡大の図は 3 枚のキャンバスを重ねるので、どれを失っても止める */
const watch = (id: FigId): GLWatch[] => {
  const els = elsOf(id);
  const stop = (): void => {
    figs[id]?.run(false);
    delete figs[id];
  };
  return $$<HTMLCanvasElement>('canvas[data-gl]', els.view).map((cv) =>
    watchGLLoss(cv, els, { kept: () => false, stop }),
  );
};
const loss: Record<FigId, GLWatch[]> = { zoom: watch('zoom'), film: watch('film') };

function open(id: FigId): void {
  now = id;
  for (const k of IDS) {
    for (const el of $$(`[data-fig="${k}"]`)) el.hidden = k !== id;
    if (k !== id) figs[k]?.run(false);
  }
  /* 準備に失敗した図（メッセージを出している）は、もう一度は作らない */
  if (!figs[id] && !elsOf(id).view.classList.contains('nogl'))
    try {
      const f = MOUNT[id]();
      f.set(s);
      figs[id] = f;
    } catch (e) {
      loss[id][0].fail(e, failed(e));
    }
  figs[id]?.run(seen);
}
/** 写真の読み込みの状態 */
let photoState: 'busy' | 'done' | 'failed' = 'busy';
/** 読み込みの状態を図の上に出す。写真を使わない 2 色の間は出さない */
function mark(): void {
  for (const e of IDS.map(elsOf)) {
    if (e.view.classList.contains('nogl')) continue;
    e.busy.hidden = s.mono || photoState !== 'busy';
    e.msg.hidden = true;
    if (!s.mono && photoState === 'failed')
      showGLNotice(e, '写真を読み込めませんでした。別の写真を選んでください。', false);
  }
}
/** 液晶の種類と写真を、用意してある図のすべてに反映する */
function apply(): void {
  $('#lcd-photo').hidden = s.mono;
  mark();
  for (const f of Object.values(figs)) f.set(s);
}
async function show(id: PicId): Promise<void> {
  photoState = 'busy';
  mark();
  try {
    const photo = await load(id);
    /* 読んでいる間に別の写真を選んだら、後から選んだほうを使う */
    if (pics.value !== id) return;
    s.photo = photo;
    photoState = 'done';
    apply();
  } catch {
    if (pics.value !== id) return;
    photoState = 'failed';
    mark();
  }
}

const pics = new Choice<PicId>($('#lcd-pic'), (id) => void show(id));
new Choice<string>($('#lcd-kind'), (v) => {
  s.mono = v === 'mono';
  apply();
});
new Choice<FigId>($('#lcd-fig'), open);
new IntersectionObserver((es) => {
  seen = es.at(-1)?.isIntersecting ?? false;
  figs[now]?.run(seen);
}).observe($('#lcd-figs'));
open('zoom');
void show(pics.value);
mountHow($('#lcd-how'));
