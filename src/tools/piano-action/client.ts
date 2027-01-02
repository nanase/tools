/**
 * ピアノのアクションのページのエントリポイント。打鍵と整調から動きを計算し（Worker）、3D の図・計算結果・音へ渡す。
 * 動かし方は 2 つあり、同時には出さない。
 * - 鍵盤で弾く（play.ts）: 押した鍵に合わせて、その場で計算して動かす。計算結果は最後に弾いた打鍵のもの
 * - 段階で見る（steps.ts）: 決めた打鍵を段階ごとに再生する
 * 整調の欄は、打鍵がうまくいくかで塗る（bands.ts）
 */
import { KEY_LO } from '@lib/acoustics/piano/strings';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { FigureNotes } from '@lib/ui/figure-notes';
import { frameLoop } from '@lib/ui/frame-loop';
import { ParamGroup } from '@lib/ui/param';
import { AskRow } from './ask';
import { RegBands } from './bands';
import { Controls } from './controls';
import { Keyboard } from './keyboard';
import type { LiveTouch } from './live';
import { REG0, type Reg, rigOf } from './model';
import { NOTES } from './notes';
import { type Mode, REGS, type RegKey, toReg } from './params';
import { Play } from './play';
import { reserveResults, showResults } from './results';
import { fnAt, type Run, simulate, type TouchKind } from './sim';
import { Sound } from './sound';
import { NAME } from './stages';
import { Steps } from './steps';
import { View } from './view';
import type { SimIn } from './worker';

initToolPage();
reserveResults();

/* ---------- 入力 ---------- */
let reg: Reg;
/** 入力の部品を作り終えるまで（保存した値を戻す呼び出しの間）は計算しない */
let started = false;
const params = new ParamGroup<RegKey>(REGS, (v, k) => {
  reg = toReg(v);
  if (!started) return;
  changed();
  bands.update();
  if (k) ask.changed(k);
});
reg = toReg(params.values());
const bands = new RegBands(params, toReg);
const touch = new Choice<TouchKind>($('#p-touch'), () => started && changed()),
  keyTouch = new Choice<LiveTouch>($('#p-ktouch'), () => started && play.stop()),
  keySpeed = new Choice<string>($('#p-kspd'), () => started && stageName()),
  mode = new Choice<Mode>($('#p-mode'), () => started && setMode());
const keysOn = (): boolean => mode.value === 'keys';

/* ---------- 計算（Worker。使えなければ主スレッド） ---------- */
let worker: Worker | null = null;
try {
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
} catch {
  worker = null;
}
let seq = 0,
  timer: ReturnType<typeof setTimeout> | undefined;
/** 今の打鍵と整調の記録と、最後に弾いた打鍵の記録 */
let run: Run | null = null,
  played: Run | null = null,
  /** 弾いている間に届いた記録。弾き終えてから使う */
  queued: Run | null = null;
function request(): void {
  clearTimeout(timer);
  /* 番号は頼んだときに進める。送るのを待つ間に届いた、前の整調の記録を使わないため */
  const id = ++seq;
  timer = setTimeout(() => {
    const m: SimIn = { id, kind: touch.value, reg };
    if (worker) worker.postMessage(m);
    else
      setTimeout(() => {
        if (id === seq) setRun(simulate(m.kind, m.reg));
      }, 0);
  }, 40);
}
worker?.addEventListener('message', (e: MessageEvent<{ id: number; run: Run }>) => {
  if (e.data.id === seq) setRun(e.data.run);
});
/* 読み込めないなどで Worker が壊れたら、主スレッドで計算し直す */
for (const t of ['error', 'messageerror'] as const)
  worker?.addEventListener(t, () => {
    worker?.terminate();
    worker = null;
    request();
  });
/** 打鍵や整調を変えたら、弾いている途中でも打ち切って計算し直す */
function changed(): void {
  play.stop();
  played = queued = null;
  request();
}
function setRun(R: Run): void {
  if (play.active) {
    queued = R;
    return;
  }
  run = R;
  view.setRig(R.rig, R.q0, R.reg, rigOf(REG0, R.q0));
  steps.load(R);
  if (!keysOn()) steps.frames();
  results();
  sync();
}
/** 準備ができたら、待ちの表示を消す */
function sync(): void {
  if (run && view.ready) $('#busy').hidden = true;
}
const results = (): void => showResults(keysOn() ? played : run);

/* ---------- 図・弾く・段階 ---------- */
const loop = frameLoop(tick, { maxDt: 0.05, noNegative: true });
/** 描き直しを頼む。描いている途中の頼みは、次のコマにする */
let dirty = false;
function wake(): void {
  dirty = true;
  loop.resume();
}
const notes = new FigureNotes($('#notes'), wake);
notes.set(NOTES);
const sound = new Sound();
const view = new View({ gl: $('#gl'), top: $('#top'), view: $('#fig'), msg: $('#pa-msg'), busy: $('#busy') }, notes, {
  request: wake,
  key: (n, on, mouse) => {
    if (!keysOn()) return;
    if (on) pressKey(n + KEY_LO, mouse);
    else play.lift(n);
  },
  /* 部品を押すと解説を出す。同じ部品か、部品のない所を押すと閉じる */
  tap: (h) => {
    if (h && notes.now !== h.id) {
      ask.clear();
      notes.show(h.id);
    } else if (notes.on) notes.shut();
  },
  move: (x, y) => controls.showTip(x, y),
  camera: () => controls.syncView(),
  ready: () => {
    if (!keysOn()) steps.frames();
    sync();
  },
});
const controls = new Controls(view, notes, () => {
  if (!keysOn()) steps.frames();
  wake();
});
const play = new Play(view, sound, {
  base: () => run,
  touch: () => keyTouch.value,
  request: wake,
  keys: () => board.light((n) => play.pressing(n - KEY_LO)),
  ended: (n, r) => {
    if (n !== view.cam.n) return;
    played = r;
    results();
  },
});
const board = new Keyboard({ down: pressKey, up: (n) => play.lift(n - KEY_LO) });
const steps = new Steps(view, {
  request: wake,
  /* 再生を押した操作の中で、止まっている AudioContext を動かしておく */
  start: () => sound.wake(),
  strike: (s) => play.strike(s, view.cam.n),
  damped: () => {
    sound.release(board.note);
    view.hush(view.cam.n);
  },
});
const ask = new AskRow($('.pa-rgx .ptab'), (k) => {
  view.reg = k;
  $('#fig').classList.toggle('pa-ask', !!k);
  wake();
});
/** 鍵 note を押す。図と音の鍵を替えるのは、ここだけ */
function pressKey(note: number, mouse: boolean): void {
  if (!run || !keysOn()) return;
  const n = note - KEY_LO;
  board.select(note);
  view.follow(n);
  play.press(n);
  /* 指で触れた時点では、まだ AudioContext を動かせないことがあるので、打弦の音は切らない */
  sound.wake(mouse);
}

/* ---------- 動かし方 ---------- */
function setMode(): void {
  steps.play(false);
  play.stop();
  play.hushAll();
  play.setIdle(!keysOn());
  if (!keysOn()) ask.clear();
  syncMode();
  if (!keysOn()) steps.frames();
  results();
}
/** @param now 視点の移動の途中を見せない */
function syncMode(now = false): void {
  const keys = keysOn(),
    { preset } = view.cam;
  $('#m-steps').hidden = keys;
  $('#m-keys').hidden = !keys;
  if (!keys) steps.reserve();
  $('#hk').hidden = !keys;
  controls.setMode(mode.value);
  stageName();
  if (!keys && preset !== 'side' && preset !== 'near') view.go('side', now);
}
/** 遅い動きで弾いている間の、段階の名前 */
function stageName(): void {
  const el = $('#now'),
    id = keysOn() && Number(keySpeed.value) >= 3 ? play.stageOf(view.cam.n) : null;
  el.hidden = !id;
  if (id) setText('#now', NAME[id]);
}

/* ---------- 1 コマ ---------- */
function tick(dt: number, now: number): boolean {
  dirty = false;
  const { state } = view,
    { n } = view.cam;
  let busy = play.stepPedals(dt);
  state.move.clear();
  state.force = null;
  view.stage = null;
  if (keysOn()) {
    if (play.step(dt / Number(keySpeed.value), n)) busy = true;
    if (queued && !play.active) {
      const q = queued;
      queued = null;
      setRun(q);
    }
    const R = run;
    if (R) state.force ??= { q: R.q0, fn: (c) => fnAt(R, 0, c), push: 0 };
    stageName();
  } else {
    steps.advance(dt);
    const s = steps.show(n);
    if (s) {
      state.move.set(n, s.q);
      state.force = s.force;
      view.stage = s.stage;
    }
    if (steps.playing) busy = true;
  }
  if (view.draw(dt, now)) busy = true;
  return busy || dirty;
}

view.cam.n = board.note - KEY_LO;
syncMode(true);
started = true;
void view.start();
request();
/* 最初の打鍵で止まらないように、開いて少ししてから音のモデルを作っておく */
setTimeout(() => sound.prepare(), 500);
/*
 * AudioContext を作ると画面が 0.1 秒ほど止まるので、弾く前（マウスが乗ったときとフォーカスが入ったとき）に済ませる。
 * 音が出始めるのは、鍵を押して動かし直してから。指では乗ったときと押したときが同じなので、pressKey に任せる
 */
const early = new AbortController();
for (const el of [$('#kb'), $('#top')])
  for (const t of ['pointerenter', 'focusin'] as const)
    el.addEventListener(
      t,
      (e) => {
        if (e instanceof PointerEvent && e.pointerType === 'touch') return;
        early.abort();
        sound.wake(false);
      },
      { signal: early.signal },
    );
