/** ACアダプタのページのエントリポイント: 入力 → 計算 → 立体図・波形・計算結果 */
import { type GLWatch, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, storeToggle } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { type FilmState, Flow, type Moment } from './dots';
import { Film } from './film';
import { FSW, type Opt, run, V_BREAK } from './model';
import { PARAMS, type PKey } from './params';
import { drawBig, drawTile } from './plots';
import { Turn } from './turn';
import { wavesOf } from './waves';
import { HIGH, LOW, lineOf, STAGES } from './words';

initToolPage();

/* ---------- 状態 ---------- */
const opt: Opt = { vac: 100, load: 2, cap: true, fb: true };
let result = run(opt),
  waves = wavesOf(opt, result),
  /** 選んでいる段 */
  stage = 0,
  /** 止まっている間に描き直すか */
  dirty = true;
/** 図の時点。動きを減らす設定では、ダイオードとスイッチに電流が流れる所で止める */
const at: Moment = { u: 0.18, h: 0.1 };
const flow = new Flow();
/** 図で 1 周期にかける時間 [s] */
const T_AC = 4,
  T_SWITCH = 1.6;
const state = (): FilmState => ({ ...opt, stage, run: result });

const box = $('#ac-film'),
  big = $<HTMLCanvasElement>('#ac-big'),
  tiles = $$<HTMLButtonElement>('.ac-tile'),
  canvases = tiles.map((t) => $<HTMLCanvasElement>('canvas', t));

/* ---------- 図 ---------- */
let film: Film | null = null;
const turn = new Turn(box, redraw, (x, y) => {
  const i = film?.stageAt(x, y);
  if (i !== undefined && i !== null) pick(i);
});
const frames = frameLoop(
  (dt) => {
    if (!RM.matches) {
      flow.step(dt, state(), at);
      at.u = (at.u + dt / T_AC) % 1;
      at.h = (at.h + dt / T_SWITCH) % 1;
    } else if (!dirty) return false;
    dirty = false;
    film?.draw(state(), at, flow, turn.pose);
    canvases.forEach((cv, i) => {
      drawTile(cv, i, waves[i], at.u, at.h);
    });
    drawBig(big, stage, waves, opt.vac, at.u, at.h);
    return true;
  },
  { maxDt: 0.05 },
);
/** 図か波形が画面にある間だけ動かす */
const seen = new Set<Element>();
function redraw(): void {
  dirty = true;
  if (seen.size) frames.start();
}
async function openFilm(): Promise<void> {
  const cv = $<HTMLCanvasElement>('#ac-gl'),
    els = { msg: $('#ac-msg'), view: box, busy: $('#ac-busy') };
  const watch: GLWatch = watchGLLoss(cv, els, {
    kept: () => false,
    stop: () => {
      film = null;
    },
  });
  try {
    const f = new Film(box, cv, $<HTMLCanvasElement>('#ac-over'));
    await f.init();
    if (watch.lost) return;
    film = f;
    els.busy.hidden = true;
    redraw();
  } catch (e) {
    watch.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'
        : '立体図を準備できませんでした。',
    );
  }
}

/* ---------- 説明と計算結果 ---------- */
function show(): void {
  setText('#ac-name', `${stage + 1} ${STAGES[stage].name}`);
  setText('#ac-line', lineOf(stage, opt, result));
  redraw();
}
function pick(i: number): void {
  stage = i;
  tiles.forEach((t, k) => {
    t.setAttribute('aria-pressed', String(k === i));
  });
  if (i) store('stage', i);
  else forget('stage');
  show();
}
function calc(): void {
  result = run(opt);
  waves = wavesOf(opt, result);
  tiles.forEach((t, i) => {
    setText($('.ac-v', t), waves[i].text);
  });
  const { outAvg, outMin, outMax, ton } = result,
    swing = outMax - outMin;
  setText('#o-v', outAvg.toFixed(2));
  setText(
    '#o-st',
    outMax >= V_BREAK - 0.01 ? '部品が壊れる電圧' : outMax > HIGH ? '電圧超過' : outMin < LOW ? '電圧不足' : '',
  );
  setText('#o-rip', swing < 0.05 ? '0.05 V 未満' : `${swing.toFixed(1)} V`);
  setText('#o-ton', `${(ton * 1e6).toFixed(1)} µs`);
  setText('#o-duty', `${(ton * FSW * 100).toFixed(0)} %`);
  show();
}

/* ---------- 入力 ---------- */
const kept = storedOneOf('stage', [1, 2, 3, 4, 5]) ?? 0;
new ParamGroup<PKey>(PARAMS, (v) => {
  opt.vac = v.vac;
  opt.load = v.load;
  calc();
});
/* 切り替えると、変化の見える段を選ぶ */
for (const [id, key, i] of [
  ['#ac-cap', 'cap', 2],
  ['#ac-fb', 'fb', 5],
] as const) {
  const btn = $(id);
  new Toggle(btn, {
    onChange: (on) => {
      opt[key] = on;
      pick(i);
      calc();
    },
  });
  storeToggle(btn);
}
tiles.forEach((t, i) => {
  t.addEventListener('click', () => pick(i));
});
pick(kept);
calc();

const watchSeen = new IntersectionObserver((es) => {
  for (const e of es) {
    if (e.isIntersecting) seen.add(e.target);
    else seen.delete(e.target);
  }
  if (seen.size) frames.resume();
  else frames.cancel();
});
const watchSize = new ResizeObserver(redraw);
for (const el of [box, $('#ac-tiles'), big]) {
  watchSeen.observe(el);
  watchSize.observe(el);
}
onThemeChange(redraw);
RM.addEventListener('change', redraw);
void openFilm();
