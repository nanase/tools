/** フィルムの現像のページのエントリポイント。条件 → 計算結果と、工程ごとのフィルムの図 */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { fixed } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { at20, densityAt, gradient, standard, T_STD } from './curve';
import { FilmGL } from './film-gl';
import { PARAMS, type PKey } from './params';
import { Player } from './player';
import { type Course, filmAt, type Setup } from './process';
import { Stage } from './stage';
import { caption, DARK, LIGHT, minutes, verdict } from './words';

initToolPage();

const setup: Setup = { ev: 0, c: 20, min: T_STD, course: 'none' };
let stage: Stage | null = null;

/* ---------- 工程 ---------- */
const player = new Player((i, f) => {
  const { title, text, note } = caption(i, f, setup);
  setText('#fi-title', title);
  setText('#fi-text', text);
  setText('#fi-note', note);
  stage?.show(filmAt(setup, i, f));
});

/* ---------- 条件と計算結果 ---------- */
/** ネガの濃度と、通す光の割合 */
function showDensity(id: string, stops: number, t: number, known: boolean): void {
  const d = densityAt(stops + setup.ev, t),
    pass = 100 * 10 ** -d;
  setText(`#o-${id}`, known ? fixed(d, 2) : '—');
  setText(`#o-${id}s`, known ? `光の ${pass < 0.1 ? '0.1 % 未満' : `${fixed(pass, pass < 1 ? 1 : 0)} % `}を通す` : '');
}
function showResult(): void {
  const { course } = setup,
    t = course === 'fixfirst' ? 0 : at20(setup.min, setup.c),
    [name, why] = verdict(setup),
    /* 濁ったネガと光の入ったネガは、写真の明るさだけでは濃度が決まらない */
    known = course === 'none' || course === 'fixfirst';
  setText('#o-v', name);
  setText('#o-why', why);
  showDensity('light', LIGHT, t, known);
  showDensity('dark', DARK, t, known);
  setText('#o-g', course === 'none' ? fixed(gradient(t), 2) : '—');
  setText('#o-gs', course === 'none' ? `標準は ${fixed(gradient(T_STD), 2)}` : '');
  setText('#o-t', minutes(standard(setup.c)));
  player.paint();
}
new ParamGroup<PKey>(PARAMS, (v) => {
  Object.assign(setup, v);
  showResult();
});
choice<Course>('course', (v) => {
  setup.course = v;
  showResult();
});

/* ---------- 図 ---------- */
const canvas = $<HTMLCanvasElement>('#fi-cv'),
  busy = $('#fi-busy'),
  watch = watchGLLoss(
    canvas,
    { msg: $('#fi-msg'), view: $('#fi-stage'), busy },
    {
      kept: () => false,
      stop: () => {
        stage?.stop();
        player.stop();
      },
    },
  );
async function open(): Promise<void> {
  const gl = new FilmGL(canvas);
  await gl.prepare(`${import.meta.env.BASE_URL}film-development/canal.webp`);
  if (watch.lost) return;
  busy.hidden = true;
  stage = new Stage(gl);
  player.start();
}
open().catch((e: unknown) =>
  watch.fail(
    e,
    isUnsupportedGL(e)
      ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。'
      : '図を準備できませんでした。ページを再読み込みしてください。',
  ),
);
