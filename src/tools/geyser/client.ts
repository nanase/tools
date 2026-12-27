/** 間欠泉のページのエントリポイント。条件の選択・モデルの進行・断面図・地図・記録をつなぐ */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedNumbers, storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import {
  CASE_IDS,
  CASES,
  type CaseId,
  clockWords,
  conditionsOf,
  gapWords,
  heatWords,
  inflowWords,
  KIND_WORDS,
  lengthWords,
  NO_SIDE,
  SCENE_WORDS,
  SPOTS,
} from './cases';
import { Checklist } from './checklist';
import { DepthPlot, type PlotBox } from './depth-plot';
import { placeLabels } from './labels';
import { type Conditions, type EruptionRecord, USUAL } from './model';
import { ONSET_S, onsetTitle, onsetWords } from './onset';
import { drawGauge, openOverlay } from './overlay';
import { Particles } from './particles';
import { HEAT, INFLOW, type Kind } from './range';
import { RegimeMap } from './regime-map';
import { SceneGL } from './scene-gl';
import { Session } from './session';
import { RANGES, type Range, View } from './view';

initToolPage();

/** 1 コマで先の計算に使う時間 [ms] と、1 コマで進める時間の上限 [s] */
const WORK_MS = 9;
const FRAME_S = 0.1;
/** 地図の点が止まってから計算し直すまでの間 [ms] */
const SETTLE_MS = 160;
/** 描く画素を減らす目安。SLOW_N コマの平均がこの時間を超えたら減らす [ms] */
const SLOW_MS = 26,
  SLOW_N = 40;
const HINT_MS = 9000;
const SPEEDS = ['0', '1', '10', '60'] as const;
type Speed = (typeof SPEEDS)[number];
const SPEED_WORDS: Readonly<Record<Speed, string>> = { '0': '自動', '1': '×1', '10': '×10', '60': '×60' };
const RANGE_WORDS: Readonly<Record<Range, string>> = { auto: '自動', under: '地下', wide: '全体' };

const stage = $('#gy-stage'),
  fig = $('#gy-fig'),
  canvas = $<HTMLCanvasElement>('#gy-cv'),
  over = $<HTMLCanvasElement>('#gy-over'),
  log = $<HTMLCanvasElement>('#gy-log'),
  chart = $<HTMLCanvasElement>('#gy-chart'),
  panel = $('#gy-map'),
  side = $('#gy-side'),
  busy = $('#gy-busy'),
  cap = $('#gy-cap'),
  narrow = widthQuery('--max-760');

/* ---------- 条件 ---------- */
/** 選んでいる「もしも」。地図の点で決めているときは null */
let picked: CaseId | null = 'usual',
  chosen: Conditions = conditionsOf('usual'),
  session: Session,
  /** 地図で比べる、ふだんの条件の噴出 */
  usual: EruptionRecord | null = null,
  settle: ReturnType<typeof setTimeout> | undefined,
  dirty = true;

const particles = new Particles(),
  plot = new DepthPlot(),
  checklist = new Checklist($('#gy-list'));

function start(id: CaseId | null, inflow = chosen.inflow, heat = chosen.heat): void {
  clearTimeout(settle);
  picked = id;
  chosen = id ? conditionsOf(id) : { ...USUAL, inflow, heat };
  session = new Session(chosen, id !== null && !!CASES[id].offMap);
  session.speed = Number(speed);
  if (id === 'usual') forget('if');
  else store('if', id ?? 'map');
  if (id) forget('spot');
  else store('spot', [inflow, heat]);
  setText(cases.btn, `もしも：${id ? CASES[id].short : '地図で選択'}`);
  cases.set(id ?? ('' as CaseId), id !== 'usual');
  busy.hidden = false;
  showSpot();
}

/** 先の計算が済んだら、図と値を新しい条件に替える */
function opened(): void {
  busy.hidden = true;
  if (picked === 'usual') usual = session.sample;
  scene?.jump();
  plot.reset();
  particles.reset(session.g);
  for (let i = 0; i < 60; i++) particles.move(session.moment, 1 / 30);
  next.disabled = !session.erupts;
  showLast();
  showDiff();
  dirty = true;
}

const FACTS: readonly (readonly [id: string, words: (r: EruptionRecord) => string])[] = [
  ['gap', (r) => gapWords(r.gap / 60)],
  ['length', (r) => lengthWords(r.length)],
  ['height', (r) => `${Math.round(r.height)} m`],
  ['out', (r) => `${Math.round(r.out / 960)} m³`],
];
/** 値を出している噴出 */
let told: EruptionRecord | null = null;
/** 直前に終わった噴出の値。「もしも」と地図の条件では、ふだんの値を添える */
function showLast(): void {
  const e = session.last,
    base = picked === 'usual' ? null : usual;
  told = e;
  for (const [id, words] of FACTS) {
    setText(`#gy-${id}`, e ? words(e) : '—');
    setText(`#gy-${id}-0`, base ? `ふだん ${words(base)}` : '');
  }
}

/** 地図の下の、間隔と高さの比べ */
function showDiff(): void {
  const e = session.sample;
  const was = (of: (r: EruptionRecord) => string): string => {
    if (!e) return '';
    const now = of(e),
      old = usual ? of(usual) : now;
    return old === now ? now : `${old} → ${now}`;
  };
  setText(
    '#gy-diff',
    e ? `間隔 ${was((r) => gapWords(r.gap / 60))}・高さ ${was((r) => `${Math.round(r.height)} m`)}` : '',
  );
}

/** 地図の点と、その下の文を今の条件に合わせる */
function showSpot(): void {
  const { kind } = session,
    { inflow, heat } = chosen;
  setText('#gy-kind', kind ? KIND_WORDS[kind].name : picked ? CASES[picked].name : '');
  setText('#gy-cond', `水 ${inflowWords(inflow)} kg/s・熱 ${heatWords(heat)} MW`);
  setText('#gy-kd', kind ? KIND_WORDS[kind].text : !chosen.side ? NO_SIDE : picked ? CASES[picked].note : '');
  setText(
    '#gy-note',
    kind ? '点をドラッグして条件を変更。色と時間は噴出の間隔' : 'この条件には地図の区分が当てはまりません',
  );
  chart.classList.toggle('gy-dim', !kind);
  spots.set(SPOTS.find((s) => kind && near(s.inflow, inflow) && near(s.heat, heat))?.v ?? ('' as Kind));
  map.draw();
}
const near = (a: number, b: number): boolean => Math.abs(a / b - 1) < 0.01;

/* ---------- 操作 ---------- */
let playing = !RM.matches,
  speed: Speed = storedOneOf('speed', SPEEDS) ?? '0';
const next = $<HTMLButtonElement>('#gy-next'),
  play = $<HTMLButtonElement>('#gy-play'),
  more = $<HTMLButtonElement>('#gy-more'),
  group = $('#gy-grp'),
  hint = $('#gy-hint'),
  back = $('#gy-back');

const hideHint = (): void => {
  hint.hidden = true;
};
setTimeout(hideHint, HINT_MS);

/** 狭い画面の「メニュー」を開閉する */
function openGroup(on: boolean, focus = false): void {
  group.classList.toggle('gy-open', on);
  more.setAttribute('aria-expanded', String(on));
  if (on) hideHint();
  else if (focus) more.focus({ preventScroll: true });
}
more.addEventListener('click', () => openGroup(!group.classList.contains('gy-open')));
document.addEventListener('pointerdown', (e) => {
  if (!$('#gy-bar').contains(e.target as Node)) openGroup(false);
});
/* 開いたメニューの中を選んだら閉じる。幅の広い画面では、もともと開いていない */
const picks = (): void => {
  if (group.classList.contains('gy-open')) openGroup(false, true);
};

const cases = new PickMenu<CaseId>($('#gy-if'), (id) => {
  picks();
  start(id);
});
const ranges = new PickMenu<Range>($('#gy-range'), (r) => {
  picks();
  view.choose(r);
});
const speeds = new PickMenu<Speed>($('#gy-speed'), (v) => {
  speed = v;
  session.speed = Number(v);
  if (v === '0') forget('speed');
  else store('speed', v);
  showSpeed();
});
function showSpeed(): void {
  speeds.set(speed);
  const rate = session.onset !== null ? '停止' : `×${Math.round(session.rate)}`;
  const now = speed === '0' && session.ready ? `自動 ${rate}` : SPEED_WORDS[speed];
  setText(speeds.btn, narrow.matches && now.length > 2 ? now : `速さ：${now}`);
}

function showPlay(): void {
  play.classList.toggle('gy-paused', !playing);
  play.setAttribute('aria-label', playing ? '一時停止' : '再生');
}
play.addEventListener('click', () => {
  playing = !playing;
  showPlay();
});
showPlay();
next.addEventListener('click', () => {
  if (!session.ready) return;
  view.reset();
  if (view.range === 'wide') view.choose('auto');
  session.skip();
  particles.reset(session.g);
  playing = true;
  showPlay();
});

const graph = new Toggle($('#gy-graph'), {
  key: 'graph',
  onChange: () => {
    picks();
    hideHint();
    dirty = true;
  },
});
const words = new Toggle($('#gy-words'), {
  key: 'words',
  onChange: (on) => {
    picks();
    stage.classList.toggle('gy-read', on);
    dirty = true;
    if (!on || !narrow.matches) return;
    /* 狭い画面では、解説は図の下に出る */
    drawWords();
    $('.gy-under', stage).scrollIntoView({ block: 'nearest', behavior: RM.matches ? 'auto' : 'smooth' });
  },
});
stage.classList.toggle('gy-read', words.on);
new Toggle($('#gy-open'), {
  onChange: (on) => {
    picks();
    panel.hidden = !on;
    side.classList.toggle('gy-wide', on);
    map.draw();
    dirty = true;
    if (on && narrow.matches) panel.scrollIntoView({ block: 'end', behavior: RM.matches ? 'auto' : 'smooth' });
  },
});
$('#gy-close').addEventListener('click', () => {
  const b = $('#gy-open');
  b.click();
  b.focus({ preventScroll: true });
});

const map = new RegimeMap(
  chart,
  () => chosen,
  (inflow, heat) => {
    chosen = { ...USUAL, inflow, heat };
    map.draw();
    clearTimeout(settle);
    settle = setTimeout(() => start(null, inflow, heat), SETTLE_MS);
  },
);
const spots = new Choice<Kind>($('#gy-spots'), (v) => {
  const s = SPOTS.find((o) => o.v === v);
  if (v === 'geyser') start('usual');
  else if (s) start(null, s.inflow, s.heat);
});

const view = new View(
  canvas,
  (moved) => {
    back.hidden = !moved;
    if (moved) hideHint();
    setText(ranges.btn, `範囲：${RANGE_WORDS[view.range]}`);
    ranges.set(view.range);
    if (!moved) {
      if (view.range === 'auto') forget('range');
      else store('range', view.range);
    }
    dirty = true;
  },
  () => openGroup(false),
);
back.addEventListener('click', () => view.reset());

/* ---------- 図 ---------- */
let scene: SceneGL | null = null,
  shown = true,
  slowSum = 0,
  slowCount = 0;
const gl = watchGLLoss(
  canvas,
  { msg: $('#gy-msg'), view: fig, busy },
  {
    kept: () => false,
    stop: () => {
      scene = null;
    },
  },
);
async function openScene(): Promise<void> {
  const s = new SceneGL(canvas);
  await s.prepare();
  if (gl.lost) return;
  scene = s;
  dirty = true;
}
openScene().catch((e: unknown) => gl.fail(e, 'このブラウザでは WebGL2 を使えないため、断面図を表示できません。'));

const labels = $$('.gy-lb', fig),
  whys = $$('.gy-why', stage).map((el) => ({ under: el.classList.contains('gy-under'), text: $$('p', el) }));

function drawFigure(dt: number): boolean {
  const { moment: m, onset } = session,
    cover = panel.hidden || narrow.matches ? 0 : side.offsetLeft + side.offsetWidth,
    moving = view.update(
      dt,
      {
        onset: onset !== null,
        erupting: session.g.erupting,
        dry: session.kind === 'steam' && !session.erupts,
      },
      cover,
    );
  if (!scene) return moving;
  scene.draw(m, view.cam, particles, dt);
  const o = openOverlay(over, view.cam, cover, narrow.matches && panel.hidden ? side.offsetTop + side.offsetHeight : 0);
  if (!o) return moving;
  if (m.phase !== 'erupt' && (session.erupts || !chosen.side))
    drawGauge(o, m, onset !== null && session.start ? session.start.need : session.need, (onset ?? 0) > 0.6);
  const box = graph.on ? plot.draw(o, m, dt) : null;
  placeLabels(labels, o, m, box && box.x > o.at(0, 12)[0] ? box.x : Infinity);
  drawCaption(o.at, box);
  return moving;
}

/**
 * 噴き始める瞬間の説明を、縦穴の左に出す。地図を開いていれば、地図とグラフの間に出す。
 * 狭い画面では、解説を出していなくても短い説明を一覧の場所に出す
 */
function drawCaption(at: (x: number, depth: number) => [number, number], box: PlotBox | null): void {
  const s = session.onset,
    { start: e } = session,
    text = s === null || !e ? '' : words.on ? onsetWords(session.g, e, s) : narrow.matches ? onsetTitle(s) : '';
  cap.hidden = !text;
  stage.classList.toggle('gy-held', !!text);
  cap.style.setProperty('--gy-pass', `${(((s ?? 0) / ONSET_S) * 100).toFixed(1)}%`);
  setText(cap, text);
  if (!text || narrow.matches) {
    cap.style.transform = '';
    return;
  }
  const w = cap.offsetWidth,
    edge = side.offsetLeft + side.offsetWidth + 8,
    left = panel.hidden ? 12 : edge,
    x = Math.max(left, at(-1.1, 9)[0] - 22 - w),
    /* 一覧と左右で重なるときは、一覧の下に出す */
    low = x < edge ? side.offsetTop + side.offsetHeight + 8 : 60,
    y = Math.min(Math.max(at(0, 9.3)[1], at(0, 6.4)[1] + 80, low), fig.clientHeight - 150),
    hit = box && x + w > box.x;
  cap.style.transform = `translate(${Math.round(hit ? Math.max(12, box.x - w - 12) : x)}px,${Math.round(panel.hidden ? y : 12)}px)`;
}

function drawWords(): void {
  const { phase, kind } = session,
    scenes = session.onset !== null ? '' : SCENE_WORDS[phase],
    why = session.erupts ? scenes : kind ? KIND_WORDS[kind].text : NO_SIDE,
    plotWords = !graph.on
      ? ''
      : phase === 'erupt' && session.onset === null
        ? 'グラフ: 噴出中は縦穴の全体を同じ温度とみなして計算する'
        : 'グラフ: 水温が沸点に届いた深さで沸く。重しの水が減ると沸点の線が左へ動く';
  /* 図の下の文は、開いた地図に同じ文が出ていれば省く */
  const same = !session.erupts && !panel.hidden;
  for (const { under, text } of whys) {
    setText(text[0], under && same ? '' : why);
    setText(text[1], plotWords);
  }
}

/** 描くのが間に合わない端末では、画素を減らす */
function watchPace(dt: number): void {
  slowSum += dt * 1000;
  if (++slowCount < SLOW_N) return;
  if (scene && slowSum / slowCount > SLOW_MS && scene.scale > 0.45) scene.scale *= 0.8;
  slowSum = slowCount = 0;
}

frameLoop(
  (dt) => {
    if (!session.ready) {
      if (!session.work(WORK_MS)) return;
      opened();
    }
    const live = playing && scene !== null;
    if (live) {
      session.play(dt, session.speed === 0 && view.range !== 'wide', words.on);
      particles.move(session.moment, dt);
      if (shown) watchPace(dt);
      showSpeed();
    }
    if (!live && !dirty) return;
    dirty = false;
    if (shown && drawFigure(dt)) dirty = true;
    checklist.draw(session);
    if (session.last !== told) showLast();
    drawWords();
    session.log.draw(log, session.g);
    setText('#gy-clock', clockWords(session.g.t));
  },
  { maxDt: FRAME_S },
).start();

/* 図が画面の外にある間は描かない。モデルは進める */
new IntersectionObserver((es) => {
  shown = es[es.length - 1].isIntersecting;
  dirty = true;
}).observe(fig);
const resized = new ResizeObserver(() => {
  dirty = true;
  if (!panel.hidden) map.draw();
});
for (const el of [fig, log, chart]) resized.observe(el);
onThemeChange(() => {
  map.draw();
  dirty = true;
});

initFullscreen({ root: stage, btn: $<HTMLButtonElement>('#gy-fs') });

/* ---------- 保存した設定 ---------- */
const range = storedOneOf('range', RANGES);
if (range) view.choose(range);
const spot = storedNumbers('spot', 2),
  inside = spot && spot[0] >= INFLOW.min && spot[0] <= INFLOW.max && spot[1] >= HEAT.min && spot[1] <= HEAT.max;
if (inside) start(null, spot[0], spot[1]);
else start(storedOneOf('if', CASE_IDS) ?? 'usual');
showSpeed();
