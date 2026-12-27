/** 閉そくと信号のページのエントリポイント。条件と例を計算に渡し、立体図とダイヤを同じ時刻で描く */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { clamp } from '@lib/num/clamp';
import { initToolPage } from '@lib/page/tool-page';
import { SceneGL } from '@lib/street/scene-gl';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { type Box, diaX, drawDia, lines, readColors } from './dia';
import { Labels } from './labels';
import { Model, SPAN_T, T0, T1 } from './model';
import type { SceneId } from './net';
import { DEFS, type PKey, SAME_KIND, SAME_WAY } from './params';
import { SCENES } from './scenes';
import { type Mode, type Setup, stateAt } from './sim';
import { View } from './view';

initToolPage();

/* ---------- 条件 ---------- */
/** 次のコマでまとめて計算し直す変更。つまみを引く間の計算を、1 コマに 1 回までにする */
let todo: Partial<Setup> = {},
  resec = false,
  dirty = true,
  values = {} as Record<PKey, number>;
const params = new ParamGroup<PKey>(DEFS, (v, k) => {
  const old = values;
  values = v;
  if (!k || old[k] === v[k]) return;
  if (k === 'sec') resec = true;
  else if (k === 'headway' || k === 'wide') {
    if ((k === 'wide') === !!model.scene.wide) todo.headway = v[k];
  } else todo[k] = v[k];
});
values = params.values();
const blocks = choice('blocks', (v) => {
  /* 開き直したときは、保存した値で作った後にも呼ばれる */
  if (Number(v) !== model.setup.blocks) todo.blocks = Number(v);
});
const model = new Model(
  { mode: 'fixed', headway: values.headway, dwell: values.dwell, blocks: Number(blocks.value), slack: values.slack },
  SCENES[0].v,
  values.sec,
);
const menu = new PickMenu<SceneId>($('#trs-ex'), (id) => {
  const s = SCENES.find((q) => q.v === id);
  if (!s) return;
  apply();
  menu.set(id);
  params.set(s.wide ? 'wide' : 'headway', s.headway, { silent: true });
  values = params.values();
  model.pick(id, s.headway, values.sec);
  changed();
});
new Choice<Mode>($('#trs-mode'), (mode) => {
  todo.mode = mode;
});
/** ためた変更を計算に渡す。変更がなければ false */
function apply(): boolean {
  const set = Object.keys(todo).length > 0;
  if (set) model.set(todo);
  if (resec) model.setSec(values.sec);
  const any = set || resec;
  todo = {};
  resec = false;
  return any;
}
const speed = new Choice($('#trs-rate'));
const play = new Toggle($('#trs-play'), {
  onChange: () => {
    dirty = true;
  },
});
play.set(!RM.matches);

/** 注意の文を確かめるまでの間 [ms]。もう一度計算するので、つまみを引いている間は待つ */
const WARN_AFTER = 200;
let warn = 0;
/** 計算し直した結果を、図と集計に出す */
function changed(): void {
  dirty = true;
  art = null;
  view?.setModel(model);
  const { scene, setup } = model,
    s = model.summary();
  menu.btn.textContent = `例：${scene.name}`;
  $('#trs-panel').dataset.scene = scene.v;
  $('#p-headway').hidden = !!scene.wide;
  $('#p-wide').hidden = !scene.wide;
  setText('#t-wide', scene.v === 'pass' ? SAME_KIND : SAME_WAY);
  scene.ways.forEach((name, i) => {
    setText(`#trs-way${i}`, scene.ways.length > 1 ? name : '遅れた列車');
    setText(`#trs-late${i}`, String(s.late[i]));
  });
  setText('#trs-halt', String(s.halts));
  setText('#trs-min', String(Math.ceil(model.min)));
  clearTimeout(warn);
  warn = window.setTimeout(() => {
    setText('#trs-tight', model.tight ? '発車間隔が短すぎて予定どおりに走れません。' : '');
  }, WARN_AFTER);
  blocks.setOff(setup.mode === 'moving', '固定閉そく用');
}

/* ---------- 列車を選ぶ ---------- */
const cv = $<HTMLCanvasElement>('#trs-cv'),
  hint = $('#trs-hint');
/** 次に止まる停車駅の番号（停車中ならその駅）。図の外の駅は除く */
const nextStop = (k: number): number => {
  const s = stateAt(model.run, k, model.t);
  return s ? model.run.paths[k].stops.findIndex((q) => q.station >= 0 && q.p >= s.p - 0.5) : -1;
};
const waitOf = (k: number): number => {
  const i = nextStop(k);
  return i < 0 ? 0 : model.extra(k, i);
};
/** 押した列車の発車を遅らせる。もう一度押すと取り消す */
function press(k: number): void {
  const s = nextStop(k);
  if (s < 0) return;
  hint.hidden = true;
  model.hold(k, s, model.extra(k, s) ? 0 : values.sec);
  changed();
}
let down: { x: number; y: number } | null = null;
cv.addEventListener('pointerdown', (e) => {
  down = e.isPrimary && !e.button ? { x: e.offsetX, y: e.offsetY } : null;
});
cv.addEventListener('pointerup', (e) => {
  /* 視点を動かしたときは選ばない */
  if (!down || !view || Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > 6) return;
  down = null;
  const k = view.pick(model.t, e.offsetX, e.offsetY);
  if (k >= 0) press(k);
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && !e.buttons && view)
    cv.style.cursor = view.pick(model.t, e.offsetX, e.offsetY) >= 0 ? 'pointer' : '';
});
$('#trs-clear').addEventListener('click', () => {
  model.clear();
  changed();
});

/* ---------- ダイヤ ---------- */
const dia = $<HTMLCanvasElement>('#trs-dia');
let colors = readColors(),
  /** 時刻によって変わらない線の絵 */
  art: HTMLCanvasElement | null = null;
const NARROW = 560;
const boxOf = (w: number, h: number): Box =>
  w < NARROW ? { x: 42, y: 10, w: w - 50, h: h - 34 } : { x: 52, y: 10, w: w - 66, h: h - 34 };
const clock = (t: number): string => {
  const s = Math.floor(t - T0);
  return `${Math.floor(s / 60)} 分 ${String(s % 60).padStart(2, '0')} 秒`;
};
function seek(t: number): void {
  model.t = clamp(t, T0, T1);
  dirty = true;
}
const scrub = (e: PointerEvent): void => {
  const b = boxOf(dia.clientWidth, dia.clientHeight);
  seek(T0 + ((e.offsetX - diaX(b, T0)) / b.w) * SPAN_T);
};
dia.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  dia.setPointerCapture(e.pointerId);
  scrub(e);
});
dia.addEventListener('pointermove', (e) => {
  if (dia.hasPointerCapture(e.pointerId)) scrub(e);
});
dia.addEventListener('keydown', (e) => {
  const step: Readonly<Record<string, number>> = {
    ArrowLeft: -5,
    ArrowDown: -5,
    ArrowRight: 5,
    ArrowUp: 5,
    PageDown: -60,
    PageUp: 60,
    Home: -SPAN_T,
    End: SPAN_T,
  };
  if (!(e.key in step) || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  seek(model.t + step[e.key]);
});
function showDia(): void {
  const w = dia.clientWidth,
    h = dia.clientHeight,
    d = pixelRatio(2),
    g = w && h ? fitContext(dia, w, h, d) : null;
  if (!g) return;
  g.clearRect(0, 0, w, h);
  const b = boxOf(w, h);
  if (!art || art.width !== Math.round(b.w * d)) art = lines(model, b, colors, d);
  drawDia(g, b, model, colors, art, d, w < NARROW ? 10 : 5);
}

/* ---------- 進行 ---------- */
let view: View | null = null,
  labels: Labels | null = null,
  /** 立体図が画面に出ているか */
  shown = true;
const fig = $('#trs-fig');
const controls = (): HTMLElement[] =>
  $$('.trs-top .seg,.trs-top .pk-b,.pk-l:not([hidden]),.trs-view,.trs-hint:not([hidden])', fig);
frameLoop(
  (dt) => {
    if (apply()) changed();
    if (play.on) {
      model.t += dt * Number(speed.value);
      if (model.t > T1) model.t = T0;
    } else if (!dirty) return;
    const s = Math.floor(model.t - T0);
    setText('#trs-time', clock(model.t));
    /* 再生中は読み上げが続くので、止めているか操作したときだけ知らせる */
    if (dirty) {
      dia.setAttribute('aria-valuenow', String(s));
      dia.setAttribute('aria-valuetext', clock(model.t));
    }
    dirty = false;
    showDia();
    if (!view || !shown) return;
    view.draw(model.t, model.picked);
    labels?.update(model, controls(), waitOf);
  },
  { maxDt: 0.1 },
).start();

/* ---------- 立体図 ---------- */
const busy = $('#trs-busy'),
  gl = watchGLLoss(
    cv,
    { msg: $('#trs-msg'), view: fig, busy },
    {
      kept: () => false,
      stop: () => {
        view = null;
      },
    },
  );
async function openView(): Promise<void> {
  const scene = new SceneGL(cv);
  await scene.prepare();
  if (gl.lost) return;
  const v = new View(cv, scene, () => {
    dirty = true;
  });
  v.setModel(model);
  view = v;
  labels = new Labels(v, fig);
  busy.hidden = true;
  const act: Readonly<Record<string, () => void>> = {
    in: () => v.zoom(0.85),
    out: () => v.zoom(1 / 0.85),
    home: () => v.home(),
    top: () => v.top(),
  };
  for (const b of $$('#trs-view button')) b.addEventListener('click', act[b.dataset.v ?? '']);
  dirty = true;
}
openView().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'));
changed();

new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
  dirty = true;
}).observe(fig);
onThemeChange(() => {
  colors = readColors();
  art = null;
  view?.recolor();
  dirty = true;
});
new ResizeObserver(() => {
  dirty = true;
}).observe(dia);
