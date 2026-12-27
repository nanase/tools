/** コンセントの電圧のページのエントリポイント（src/pages/outlet-voltage.astro）。毎フレーム時間を進め、図と波形を描き直す */
import { initToolPage } from '@lib/page/tool-page';
import { choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store, stored } from '@lib/ui/store';
import { Circuit, type Fault, type RoomIndex } from './circuit';
import { NARROW_PX } from './layout';
import { Live } from './live';
import { instant, rms } from './phasor';
import { Probes } from './probes';
import { type Scene, sceneOf } from './scene';
import type { SystemKey } from './supply';
import { Trace } from './trace';
import { drawWave } from './wave-plot';
import { amps, brief, EVENT, PLACES, situation, terminalName, volts } from './words';

initToolPage();

/** 1 周期を延ばして見せる長さ [秒] */
const CYCLE_SEC = 3;
/** 遮断器が切れるまでの一瞬の電撃を見せる長さ [ms] */
const FLASH_MS = 700;

const box = $('#ov-scene'),
  canvas = $<HTMLCanvasElement>('#ov-wave'),
  c = new Circuit(),
  trace = new Trace(4);
/** 動きを減らす設定のときの、図の位相 [rad] */
const STILL = 0.9;
/** 今の位相 [rad] */
let th = STILL,
  flash = false,
  flashTimer: ReturnType<typeof setTimeout> | undefined,
  scene: Scene,
  live: Live;

/* ---------- 図 ---------- */
const isNarrow = (): boolean => box.clientWidth < NARROW_PX;
const probes = new Probes(
  box,
  c,
  () => scene,
  () => {
    refill();
    if (stale) build();
  },
);
/** 棒を引いている間は図を作り直さず、離すまで待つ */
let stale = false;
function rebuild(): void {
  if (probes.dragging) stale = true;
  else build();
}
/** 遮断の点滅は、分電盤が画面に入ってから始める */
const sight = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) e.target.classList.add('ov-seen');
});
/** 図を作り直す。フォーカスしていたボタンや棒には、作り直した後もフォーカスを戻す */
function build(): void {
  stale = false;
  const held = box.contains(document.activeElement) ? focusKey(document.activeElement) : '';
  scene = sceneOf(c, { narrow: isNarrow(), flash, hint: !probes.moved });
  box.innerHTML = scene.svg;
  live = new Live(box, c, scene);
  probes.place();
  sight.disconnect();
  const alarm = box.querySelector('.ov-alarm');
  if (alarm) sight.observe(alarm);
  /* 遮断のラベルは、入れ直すと消える。フォーカスは中性線のボタンへ移す */
  if (held)
    (box.querySelector<SVGElement>(held) ?? box.querySelector<SVGElement>('[data-cut]'))?.focus({
      preventScroll: true,
    });
}
const FOCUS = ['data-appliance', 'data-person', 'data-wet', 'data-cut', 'data-reset', 'data-probe'];
function focusKey(el: Element | null): string {
  const a = FOCUS.find((k) => el?.hasAttribute(k));
  return a ? `[${a}="${el?.getAttribute(a)}"]` : '';
}

/** 波形を、今の電圧がずっと続いていたものとして描き直す */
function refill(): void {
  trace.fill(th, (t) => instant(c.measured, t));
}

/* ---------- 状態 ---------- */
/** 状態を変えた後に、遮断器を決め直し、波形・図・図の中の文を合わせる */
function apply(): void {
  if (c.recheck()) trace.mark(th, c.tripped ? '遮断' : '復帰');
  show();
}
function show(): void {
  rebuild();
  txt('#ov-now', situation(c));
  txt('#ov-say', brief(c));
}
function setFault(f: Fault): void {
  /* 測る所が変わるなら、前の波形をつなげず、新しい所のそれまでの電圧にする */
  if (c.aim(f)) refill();
  c.setFault(f);
  faultMenu.set(f, f !== 'none');
  /* すぐに切れる漏電では、切れるまでに外箱に出ていた電圧を見せる */
  if (c.leaking && c.leak.trip) refill();
  else trace.mark(th, EVENT[f]);
  apply();
}
function setSystem(k: SystemKey): void {
  c.system = k;
  placeMenu.set(k);
  c.tripped = '';
  c.repair();
  c.settle();
  refill();
  guard.setOff(!c.supply.toGround, '日本の分電盤の機能');
  apply();
}

const faultMenu = new PickMenu<Fault>($('#ov-if'), (f) => {
    if (f !== c.fault) setFault(f);
  }),
  placeMenu = new PickMenu<SystemKey>($('#ov-place'), (k) => {
    if (k === c.system) return;
    if (k === 'jp') forget('place');
    else store('place', k);
    setSystem(k);
  }),
  earth = choice<string>('earth', (v) => {
    c.earth = v === '1';
    c.touch = false;
    rewire();
  }),
  elb = choice<string>('elb', (v) => {
    c.elb = v === '1';
    rewire();
  }),
  guard = choice<string>('guard', (v) => {
    c.guard = v === '1';
    apply();
  });
c.earth = earth.value === '1';
c.elb = elb.value === '1';
c.guard = guard.value === '1';

/** アースか漏電遮断器を付け外しする。漏電を試しているときは、電気を入れ直して結果を見せる */
function rewire(): void {
  if (c.fault === 'leak') restart();
  else apply();
}
/** 切れたブレーカを入れ直す。原因が残っていれば、また切れる */
function restart(): void {
  const was = c.tripped;
  c.tripped = '';
  shock();
  if (was && !c.tripped) trace.mark(th, '復帰');
}
/** 図の中のボタンを押す */
function press(t: EventTarget | null): void {
  const el = t instanceof Element ? t : null,
    room = el?.closest<SVGElement>('[data-appliance]');
  if (room) {
    c.toggle(Number(room.dataset.appliance) as RoomIndex);
    apply();
  } else if (el?.closest('[data-cut]')) {
    setFault(c.fault === 'cut' ? 'none' : 'cut');
  } else if (el?.closest('[data-reset]')) restart();
  else if (el?.closest('[data-wet]')) {
    c.wet = !c.wet;
    shock();
  } else if (el?.closest('[data-person]')) {
    c.touch = !c.touch;
    shock();
  }
}
/** 人の触れ方か床を変えた後に、体を通る電流を決め直す */
function shock(): void {
  /* 人を通った電流で漏電遮断器が切れるときは、切れるまでの一瞬だけ電撃を見せる */
  flash = c.leaking && c.touch && !c.earth && c.leak.trip === 'elb';
  apply();
  clearTimeout(flashTimer);
  if (flash)
    flashTimer = setTimeout(() => {
      flash = false;
      rebuild();
    }, FLASH_MS);
}
box.addEventListener('click', (e) => press(e.target));
box.addEventListener('keydown', (e) => {
  if ((e.key !== 'Enter' && e.key !== ' ') || !(e.target as Element).matches('[role=button]')) return;
  e.preventDefault();
  if (!e.repeat) press(e.target);
});

const kept = stored('place');
setSystem(PLACES.find((p) => p.v === kept)?.v ?? 'jp');

/* ---------- 毎フレーム ---------- */
function values(): void {
  const v = rms(c.measured),
    where = `${terminalName(c, c.probe.red)} ↔ ${terminalName(c, c.probe.black)}`,
    { leak } = c;
  for (const id of ['#ov-volts', '#ov-meter']) txt(id, `${v.toFixed(1)} V`);
  for (const id of ['#ov-where', '#ov-meter-at']) txt(id, where);
  txt('#ov-peak', volts(v * Math.SQRT2));
  txt('#ov-hz', `${c.supply.hz} Hz`);
  txt('#ov-neutral', volts(rms(c.neutralToGround)));
  txt(
    '#ov-body',
    c.fault !== 'leak' || !c.touch ? '—' : c.tripped ? (c.earth ? '0 mA' : '0.1 秒以内で遮断') : amps(leak.body),
  );
}
/** 画面の外にある図。描かずに時間だけ進める */
const away = new Set<Element>(),
  watch = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (e.isIntersecting) away.delete(e.target);
        else away.add(e.target);
      }
    },
    { rootMargin: '200px' },
  );
for (const el of [box, canvas]) watch.observe(el);
function frame(): void {
  /* 動きを減らす設定では、電流の点と家電を動かさず、波形だけを進める */
  if (!away.has(box)) live.update(RM.matches ? STILL : th);
  if (!away.has(canvas)) drawWave(canvas, c.supply, trace, th);
  values();
}

frameLoop(
  (dt) => {
    th += (dt / CYCLE_SEC) * 2 * Math.PI;
    const happened = c.step(dt);
    if (happened) {
      trace.mark(th, happened === 'trip' ? '遮断' : '故障');
      show();
    }
    trace.push(th, instant(c.measured, th));
    frame();
  },
  { maxDt: 0.05 },
).start();
new ResizeObserver(() => {
  if (scene.narrow !== isNarrow()) rebuild();
}).observe(box);
