/** 小型ロケットのページのエントリポイント: 条件 → 飛行の計算（calc.ts）→ 時刻ごとに映像・計器・音を出す */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { initTips } from '@lib/ui/bubble';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedBoolean, storedString } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { Calc } from './calc';
import { autoCam, type Cam, view } from './cams';
import { type Ev, events } from './events';
import { KINDS, type Kind, type Mark, type Setup, STD } from './flight';
import { Gauges } from './gauges';
import { Graph } from './graph';
import { Grip } from './grip';
import { mountHow } from './how';
import { heights, loadPics, Relief } from './land';
import { clock, drawLine, type Mode, pull, Warp } from './line';
import { DEFS, EXAMPLES, same, VOL } from './params';
import { Pins } from './pins';
import { Runs } from './runs';
import { levels, Sound, thumps } from './sound';
import { Stage } from './stage';
import { dangle, type Flight } from './track';
import { clamp } from './vec';

initToolPage();
initTips();
mountHow($('#srk-how'));
const fig = $('#srk-fig'),
  cv = $<HTMLCanvasElement>('#srk-cv'),
  line = $<HTMLCanvasElement>('#srk-line'),
  chart = $<HTMLCanvasElement>('#srk-gc'),
  msg = $('#srk-msg'),
  busy = $('#srk-busy'),
  go = $<HTMLButtonElement>('#srk-go'),
  play = $<HTMLButtonElement>('#srk-play'),
  fly = $<HTMLButtonElement>('#srk-fly'),
  again = $<HTMLButtonElement>('#srk-again'),
  end = $('#srk-end'),
  slim = widthQuery('--max-760');
/** 秒読みの長さ [s] */
const COUNT = 3;

/* ---------- 状態 ---------- */
/** 計算の済んだ飛行と、その出来事・時間の目盛り。最初の計算が済むまでは null */
let trip: { f: Flight; evs: Ev[]; warp: Warp } | null = null,
  set: Setup = { ...STD },
  calc: Calc | null = null,
  /** 計算が済んだら打ち上げる */
  queued = false,
  stage: Stage | null = null,
  relief: Relief | null = null,
  /** ready 発射台 / run 飛行中 / done 着地した後 */
  mode: 'ready' | 'run' | 'done' = 'ready',
  going = false,
  /** 飛行の時刻 [s]。負は秒読み */
  now = 0,
  /** 前のコマの時刻 [s] */
  prev = 0,
  /** 傘の揺れと波の時計 [s]。早送りでは 2 倍までにする */
  flap = 0,
  beeped = 0,
  rate = 1,
  cam: Cam | 'auto' = 'auto',
  /** いま映している視点 */
  shown: Cam | null = null,
  steady = RM.matches,
  scene: 'film' | 'graph' | 'plot' = 'film',
  dirty = true;
const redraw = (): void => {
  dirty = true;
};
const sound = new Sound(VOL.v),
  graph = new Graph(),
  gauges = new Gauges(fig, () => {
    if (trip) gauges.score(trip.f);
    redraw();
  }),
  pins = new Pins(cv),
  grip = new Grip(cv, () => shown, redraw),
  runs = new Runs(use, plot);

/* ---------- 条件 ---------- */
let asked = false,
  /** 保存した条件を戻し終えた */
  restored = false;
const kind = new Choice<Kind>($('#p-kind'), (k) => {
  /* 保存した種類を戻すときは、保存した燃焼時間を残す */
  if (restored) nums.set('burn', KINDS[k].burn);
  change();
});
const chute = new Choice<'on' | 'off'>($('#p-chute'), change);
const nums = new ParamGroup<(typeof DEFS)[number]['k']>([...DEFS], change);
const eg = $<HTMLSelectElement>('#srk-eg');
queueMicrotask(() => {
  restored = true;
});
/** 1 回の操作でいくつかの条件が変わっても、計算は 1 回にまとめる */
function change(): void {
  if (asked) return;
  asked = true;
  queueMicrotask(() => {
    asked = false;
    const next: Setup = { ...nums.values(), kind: kind.value, chute: chute.value === 'on' };
    eg.value = String(EXAMPLES.findIndex((e) => same({ ...STD, ...e.set }, next)));
    if (same(next, set)) return;
    set = next;
    calc?.run(set);
  });
}
/** すべての条件をまとめて選ぶ */
function use(s: Setup): void {
  kind.choose(s.kind);
  for (const d of DEFS) nums.set(d.k, s[d.k]);
  chute.choose(s.chute ? 'on' : 'off');
  change();
}
eg.addEventListener('change', () => {
  const e = EXAMPLES[Number(eg.value)];
  if (e) use({ ...STD, ...e.set });
});
/** 計算の結果を受け取り、発射台へ戻す */
function take(f: Flight): void {
  const evs = events(f);
  trip = { f, evs, warp: new Warp(evs, f.end) };
  stage?.load(f);
  graph.load(f, evs);
  line.setAttribute('aria-valuemax', String(Math.round(f.end)));
  stand();
  if (scene === 'plot') plot();
  if (queued) launch();
}

/* ---------- 打ち上げと再生 ---------- */
/** 映像の時刻 [s]。発射台にいる間と秒読みの間は 0 */
const time = (): number => (trip && mode !== 'ready' ? clamp(now, 0, trip.f.end) : 0);
const flying = (): boolean => mode !== 'ready' && now >= 0;
function pause(): void {
  going = false;
  sound.quiet();
  sync();
}
/** 発射台へ戻す */
function stand(): void {
  mode = 'ready';
  now = 0;
  pause();
}
/** 利用者の操作の中で呼ぶ */
function launch(): void {
  if (!stage) return;
  sound.start();
  queued = !trip || !!calc?.busy;
  if (!trip || queued) return;
  mode = 'run';
  now = prev = -COUNT;
  beeped = COUNT + 1;
  going = true;
  if (!trip.f.stuck) runs.keep(trip.f);
  const at = document.activeElement;
  sync();
  /* 押したボタンは隠れるので、一時停止のボタンへフォーカスを移す */
  if (at === go || at === again || at === fly) play.focus({ preventScroll: true });
}
function finish(): void {
  mode = 'done';
  if (trip) now = trip.f.end;
  pause();
}
/** 状態に合わせて、ボタンと結果の表示をそろえる */
function sync(): void {
  const label = going ? '一時停止' : mode === 'run' ? '再生' : '打ち上げ',
    done = mode === 'done' && !!trip;
  go.hidden = mode !== 'ready' || !stage || !trip;
  fig.dataset.mode = mode;
  play.toggleAttribute('data-on', going);
  play.setAttribute('aria-label', label);
  play.title = label;
  end.hidden = !done;
  if (done && trip) {
    end.toggleAttribute('data-stuck', trip.f.stuck);
    gauges.score(trip.f);
  }
  narrow();
  redraw();
}
/** 幅が狭いときと、グラフと並べるときは、結果を縦に詰めた形にする */
function narrow(): void {
  end.classList.toggle('srk-nar', slim.matches || scene === 'graph');
}
go.addEventListener('click', launch);
again.addEventListener('click', launch);
$('#srk-look').addEventListener('click', () => {
  const b = $<HTMLButtonElement>('#srk-scene [data-v="plot"]');
  /* 全画面の中身ごと隠れるので、先に全画面を終える */
  full.close();
  b.click();
  b.focus({ preventScroll: true });
});
$('#srk-shut').addEventListener('click', () => {
  end.hidden = true;
});
play.addEventListener('click', () => {
  if (mode !== 'run') launch();
  else if (going) pause();
  else {
    sound.start();
    going = true;
    sync();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && going) pause();
});

/* ---------- 視点・速さ・音 ---------- */
const CAM: Record<Cam, string> = { ground: '地上', chase: '機体の外', down: '下向き', side: '横向き' },
  mag = $<HTMLButtonElement>('#srk-mag'),
  cams = new PickMenu<Cam | 'auto'>($('#srk-cam'), (v) => {
    cam = v;
    cams.set(v);
    /* 同じ視点でも、ボタンの名前を付け直す */
    shown = null;
    redraw();
  }),
  rates = new PickMenu($('#srk-rate'), (v) => {
    rate = Number(v);
    setText(rates.btn, rate === 1 ? '等速' : `${v} 倍`);
    rates.set(v);
    redraw();
  });
const camAt = (f: Flight, t: number): Cam => (cam === 'auto' ? autoCam(f, t, mode === 'ready') : cam);
mag.addEventListener('click', () => {
  grip.zoom = 1;
  redraw();
  cv.focus({ preventScroll: true });
});
/** 時間の目盛りの出し方 */
const tape = new Toggle($('#srk-tape'), { key: 'tape', onChange: redraw }),
  tapeMode = (): Mode => (tape.on ? 'all' : 'flow');
new Toggle($('#srk-still'), {
  onChange: (on) => {
    steady = on;
    redraw();
  },
}).set(steady);
const snd = new Toggle($('#srk-snd'), {
  onChange: (on) => {
    sound.set(on);
    if (on) forget('snd');
    else store('snd', false);
    if (on && going) sound.start();
  },
});
snd.set(storedBoolean('snd') ?? true);
sound.set(snd.on);
new ParamGroup<'vol'>([VOL], (v) => sound.vol(v.vol));
const full = initFullscreen({ root: fig, btn: $<HTMLButtonElement>('#srk-fs'), change: redraw });

/* ---------- グラフ ---------- */
/** 左右の縦軸の値と、横軸の時間の幅 [s]（0 は全体） */
const axis = [$<HTMLSelectElement>('#srk-g0'), $<HTMLSelectElement>('#srk-g1')] as const,
  span = $<HTMLSelectElement>('#srk-gw');
for (const e of [...axis, span]) {
  const v = storedString(e.id),
    first = e.value;
  if (v !== undefined && [...e.options].some((o) => o.value === v)) e.value = v;
  e.addEventListener('change', () => {
    if (e.value === first) forget(e.id);
    else store(e.id, e.value);
    pair();
  });
}
/** 左右で同じ値は選べないようにする */
function pair(): void {
  axis.forEach((a, i) => {
    for (const o of a.options) o.disabled = o.value !== '' && o.value === axis[1 - i].value;
  });
  redraw();
}
if (axis[0].value === axis[1].value) for (const [i, k] of ['h', 'v'].entries()) axis[i].value = k;
pair();

/* ---------- 時刻の移動 ---------- */
function seek(t: number): void {
  if (!trip) return;
  mode = 'run';
  now = prev = flap = clamp(t, 0, trip.f.end - 0.02);
  sound.quiet();
  sync();
}
/** つかんだ位置と、そのときの時刻 */
interface Hold {
  x: number;
  t: number;
  /** つかむ前に進んでいたか */
  going: boolean;
}
let hold: Hold | null = null;
/** 流れる表示では目盛りをつかんで動かし、全体の表示では押した位置へ移る */
const onLine = (x: number, h: Hold, { f, warp }: NonNullable<typeof trip>): number => {
    const r = line.getBoundingClientRect();
    return tape.on ? ((x - r.left - 16) / (r.width - 32)) * f.end : pull(warp, h.t, x - h.x, rate);
  },
  onChart = (x: number, h: Hold, { f }: NonNullable<typeof trip>): number => {
    const w = Number(span.value);
    return w && w < f.end ? h.t - graph.per(x - h.x) : graph.at(x - chart.getBoundingClientRect().left);
  };
for (const [el, to] of [
  [line, onLine],
  [chart, onChart],
] as const) {
  el.addEventListener('pointerdown', (e) => {
    if (!trip || e.button) return;
    hold = { x: e.clientX, t: Math.max(0, now), going };
    going = false;
    el.setPointerCapture(e.pointerId);
    seek(to(e.clientX, hold, trip));
  });
  el.addEventListener('pointermove', (e) => {
    if (hold && trip && el.hasPointerCapture(e.pointerId)) seek(to(e.clientX, hold, trip));
  });
  for (const k of ['pointerup', 'pointercancel'] as const)
    el.addEventListener(k, () => {
      if (!hold) return;
      going = hold.going;
      hold = null;
      sync();
    });
}
line.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -5, ArrowRight: 5, PageDown: -30, PageUp: 30, Home: -1e9, End: 1e9 }[e.key];
  if (d === undefined) return;
  e.preventDefault();
  seek(time() + d);
});

/* ---------- 描く ---------- */
/** 区切りの直後に、何が起きたかを映像の上に出す */
const CAP: Record<Mark['k'], string> = {
  burn: '燃焼終了 慣性で上昇を続ける',
  top: '最高点',
  sep: '先端を分離',
  dro: 'ドローグシュートで減速',
  main: 'メインパラシュートを展開',
  land: '',
};
function caption(f: Flight, t: number): void {
  /* 早送りでも読めるように、画面の時間で 4 秒ほど出す */
  const m = mode === 'run' && now >= 0 && !f.stuck ? f.marks.findLast((q) => t >= q.t) : undefined,
    /* 推力が弱いと、最高点を過ぎてから燃え終わる */
    late = m?.k === 'burn' && m.t > f.topT,
    s = m && t <= m.t + 4.5 * rate ? (late ? '燃焼終了' : CAP[m.k]) : '',
    e = $('#srk-cap');
  e.hidden = !s;
  if (s) setText(e, s);
}
let charted = 0;
function drawGraph(t: number): void {
  const at = performance.now();
  graph.draw(chart, t, {
    keys: [axis[0].value, axis[1].value],
    span: Number(span.value),
    kmh: gauges.kmh,
    dt: going || graph.busy ? Math.min(0.1, (at - charted) / 1e3) : 0,
  });
  charted = at;
  /* 縦軸が動いている間は、止まっていても描き続ける */
  if (graph.busy) redraw();
}
function draw(): void {
  if (!stage || !trip || scene === 'plot') return;
  const { f, evs, warp } = trip,
    ratio = Math.min(2, devicePixelRatio || 1),
    w = Math.round(cv.clientWidth * ratio),
    h = Math.round(cv.clientHeight * ratio);
  if (!w || !h) return;
  stage.resize(w, h);
  const t = time(),
    still = RM.matches,
    s = still ? f.at(t) : dangle(f.at(t), flap, f),
    c = camAt(f, t),
    /* 遠くへ着くと、地球の丸みの分だけ地面が低い */
    floor = (relief?.at(s.pos[0], s.pos[2]) ?? 0) - (s.pos[0] ** 2 + s.pos[2] ** 2) / 12742e3,
    v = view(c, s, grip.orbit, w / h, still, steady, floor, grip.zoom),
    frame = stage.draw({ view: v, f, s, flap: still ? 0 : flap, launched: flying() });
  if (c !== shown) {
    shown = c;
    fig.dataset.cam = c;
    setText(cams.btn, cam === 'auto' ? `自動（${CAM[c]}）` : CAM[c]);
    cams.btn.setAttribute('aria-label', `視点: ${cams.btn.textContent}`);
  }
  mag.hidden = c !== 'ground' || grip.zoom === 1;
  if (!mag.hidden) setText(mag, `${grip.zoom.toFixed(grip.zoom < 0.95 ? 2 : 1)} 倍`);
  pins.draw({ view: v, frame, cam: c, s, flying: mode !== 'ready' && now > 0 });
  gauges.draw(f, s, flying(), mode === 'run' ? Math.max(0, -now) : 0);
  drawLine(line, f, evs, warp, mode === 'ready' ? 0 : now, tapeMode(), rate);
  line.setAttribute('aria-valuenow', String(Math.round(t)));
  line.setAttribute('aria-valuetext', `${clock(t)}、高度 ${(s.alt / 1e3).toFixed(1)} km`);
  if (scene === 'graph') drawGraph(t);
  caption(f, t);
}
/** 時刻を dt 秒ぶん進めて、音を合わせる */
function step(f: Flight, dt: number): void {
  const was = now;
  /* 着地した後は、早送りの途中でも等速で見せる */
  now += now < 0 || now >= f.land ? dt : dt * rate;
  flap += dt * Math.min(2, was >= f.land ? 1 : rate);
  if (was < f.land && now > f.land) now = f.land;
  if (was < 0 && now >= 0) now = 0;
  if (now < 0) {
    const n = Math.ceil(-now);
    if (n < beeped) {
      sound.beep(880);
      beeped = n;
    }
    return;
  }
  const t = time(),
    c = camAt(f, t),
    l = levels(f, f.at(t), c),
    /* 早送りのあいだは音も控えめにする */
    k = rate > 1.5 && t < f.land ? 0.45 : 1;
  for (const a of thumps(f, c, prev, t)) sound.thump(a);
  prev = t;
  sound.tick({ ...l, roar: l.roar * k, wind: l.wind * k, crack: l.crack * k });
  if (t >= f.end - 1e-3) finish();
}
const loop = frameLoop(
  (dt) => {
    if (going && !hold && trip) {
      step(trip.f, dt);
      redraw();
    }
    if (!dirty) return;
    dirty = false;
    draw();
  },
  { maxDt: 0.1 },
);

/* ---------- 表示の切り替え ---------- */
function plot(): void {
  if (trip) runs.draw(trip.f);
}
const scenes = new Choice<'film' | 'graph' | 'plot'>($('#srk-scene'), (v) => {
  scene = v;
  fig.dataset.scene = v;
  fig.hidden = v === 'plot';
  $('#srk-graph').hidden = v !== 'graph';
  $('#srk-plot').hidden = $('#srk-log').hidden = v !== 'plot';
  if (v === 'plot') {
    if (going) pause();
    plot();
  }
  narrow();
  redraw();
});
fly.addEventListener('click', () => {
  $<HTMLButtonElement>('[data-v="film"]', scenes.root).click();
  launch();
  fig.scrollIntoView({ block: 'nearest', behavior: RM.matches ? 'auto' : 'smooth' });
});
new ResizeObserver(() => {
  redraw();
  narrow();
}).observe(fig);
new ResizeObserver(() => {
  if (scene === 'plot') plot();
}).observe($('#srk-plot'));

/* ---------- 読み込み ---------- */
const guard = watchGLLoss(
  cv,
  { msg, view: fig, busy },
  {
    kept: () => false,
    stop: () => {
      stage = null;
      queued = false;
      fly.disabled = true;
      stand();
    },
  },
);
async function boot(): Promise<void> {
  let land: { heights: Float32Array[]; relief: Relief } | null = null;
  try {
    const pics = await loadPics(`${import.meta.env.BASE_URL}sounding-rocket/`),
      h = heights(pics.hgt);
    relief = new Relief(h);
    land = { heights: h, relief };
    runs.pics = pics;
    try {
      stage = await Stage.make(cv, pics);
      if (guard.lost) stage = null;
    } catch (e) {
      guard.fail(e, glFailText(e, '3D の映像'));
    }
  } catch (e) {
    guard.fail(e, '地面の画像を読み込めませんでした。ページを再読み込みしてください。');
  }
  /* 映像を出せなくても、飛び方の比較には計算の結果を使う */
  fly.disabled = !stage;
  calc = new Calc(set, land, (f) => {
    busy.hidden = true;
    take(f);
  });
  calc.run(set);
  if (stage) loop.start();
}
void boot();
