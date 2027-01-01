/** ドラムセットのページのエントリポイント: 叩いた場所・キー・ビート → 音（sound.ts）と立体図（view.ts） */

import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { autoPause } from '@lib/music/auto-pause';
import type { PlayKey } from '@lib/music/play-params';
import { StartGate } from '@lib/music/start-gate';
import { nowS } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { Toggle } from '@lib/ui/toggle';
import { BeatPlayer } from './beats';
import type { Spot } from './camera';
import { bindKeys } from './input';
import { type Box, KeyCaps } from './keys';
import { placeLabels } from './labels';
import { FORCE0, ROWS, VOL, VOL0 } from './params';
import { BEATS } from './patterns';
import { type PieceId, pieceOf } from './pieces';
import { forceName, keyOf, nameAt, PLACES } from './places';
import { drawMap, type Run } from './run';
import { type Beat, HATS } from './score';
import { KitSound, SPOTS, spotOf } from './sound';
import type { SoundId, Tune } from './syn/kit';
import { holeOf, KitView } from './view';

initToolPage();
const cv = $<HTMLCanvasElement>('#drm-gl'),
  stageEl = $('#drm-stage'),
  face = $('#drm-face'),
  low = $('#drm-low'),
  pauseBtn = $<HTMLButtonElement>('#drm-pause'),
  cards = $$<HTMLButtonElement>('#drm-cmp button'),
  marks = $$<HTMLButtonElement>('.drm-mark');
const sound = new KitSound(VOL0, () => new Worker(new URL('./syn/worker.ts', import.meta.url), { type: 'module' })),
  view = new KitView(cv),
  caps = new KeyCaps($('#drm-caps'), view.rods);

/* ---------- 状態 ---------- */
type Scene = 'play' | 'vib';
let scene: Scene = 'play',
  /** 立体図を描けるか。描けなくても音は鳴らす */
  drawn = false,
  /** 選んでいる楽器 */
  focus: PieceId = 'snare',
  force = FORCE0,
  /** 選んだハイハットの開き具合。手で叩くと、この開き具合の音になる */
  wish = 0,
  /** ビートが替えている開き具合。替えていなければ null */
  moved: number | null = null,
  /** 響き線を使うか */
  wires = true,
  /** 保存した値を戻し終えたか。戻している間は音を鳴らさない */
  settled = false,
  /** 「面の振動」で比べる 2 つの打と、大きな図に出している番号 */
  runs: Run[] = [],
  lead = 0;
/** ビートで予約したハイハットの打 */
let soon: { s: SoundId; r: number; v: number; at: number; db?: number }[] = [];
/** ハイハットのペダルを踏んでいるキーとポインタ */
const held = new Set<string>();
const say = (ok: boolean): void => setText('#snd-msg', ok ? '' : '音を出せませんでした。');

/** 楽器 id を今の設定で叩いたときの音 */
const PLAIN: Record<PieceId, SoundId> = {
  kick: 'k22',
  snare: 'sn',
  tom1: 't1',
  tom2: 't2',
  floor: 'fl',
  hat: 'hc',
  crash: 'cr',
  ride: 'rd',
};
/** 選んでいる設定での音。soundOf は、踏んでいるペダルも数える */
const chosen = (id: PieceId): SoundId => (id === 'hat' ? HATS[wish] : id === 'snare' && !wires ? 'sno' : PLAIN[id]);
const soundOf = (id: PieceId): SoundId => (id === 'hat' && held.size ? 'hc' : chosen(id));
/** 図の中の揺れが消える速さの倍率。閉じたハイハットほど速い */
const dampOf = (s: SoundId): number => (s === 'hc' || s === 'hp' ? 7 : s === 'hh' ? 2.4 : 1);
/** 叩いた向き: 奏者に近い側 */
const toward = (id: PieceId): number => (id === 'kick' ? 0 : Math.PI / 2);

/* ---------- 叩く ---------- */
/** 楽器のボタンを、鳴る時刻 at [s] に光らせる */
const lamps = new Map(
  $$<HTMLButtonElement>('#p-kit button').map((b) => {
    const e = document.createElement('i');
    b.append(e);
    return [b.dataset.v as PieceId, e] as const;
  }),
);
function flash(id: PieceId, v: number, at = sound.now): void {
  lamps.get(id)?.animate([{ opacity: 0.5 + 0.5 * v }, { opacity: 0 }], {
    delay: Math.max(0, at - sound.now) * 1000,
    duration: 320,
    easing: 'ease-out',
  });
}
/** 今すぐ叩く */
function strike(at: Spot, v = force, id = soundOf(at.id)): void {
  if (at.id === 'hat') {
    moved = null;
    setHat();
  }
  const ok = sound.hit(id, at.r, v);
  say(ok);
  if (ok) flash(at.id, v);
  if (scene === 'vib') compare(at, v, id);
  else view.strike(at, v, nowS(), { damp: dampOf(id), foot: id === 'hp' });
  loop.resume();
}
/** ハイハットの 2 枚を、今の開き具合まで動かす。閉じると、鳴っている音が止まる */
function setHat(at = sound.now): void {
  const k = held.size ? 0 : (moved ?? wish);
  if (k === view.open) return;
  if (k === 0) sound.damp('hat', at, 0.04);
  view.open = k;
  loop.resume();
}
/** ハイハットのペダルを踏む。離すと、選んでいる開き具合に戻る */
function press(by: string): void {
  const first = !held.size;
  held.add(by);
  if (!first) return;
  setHat();
  /* ビートで予約した開いた音も、閉じた音に替える */
  const rest = soon.filter((q) => q.at > sound.now);
  soon = [];
  if (rest.length) sound.cut('hat');
  for (const q of rest) sound.hit(q.s === 'hp' ? 'hp' : 'hc', q.r, q.v, q.at, q.db);
  strike({ id: 'hat', r: 0.7, th: 0 }, force, 'hp');
}
function release(by: string): void {
  if (held.delete(by)) setHat();
}

/* ---------- 面の振動 ---------- */
/** 打の面の動きを計算する。条件が変わって計算し直した打には、古い結果を入れない */
function compute(run: Run): void {
  const { sound: id, v } = run;
  void sound.scan(id, SPOTS[id].at[spotOf(id, run.r)], v, holeOf(run.id)).then((d) => {
    if (!d || run.sound !== id || run.v !== v) return;
    run.data = d;
    loop.resume();
  });
}
function makeRun(at: Spot, v: number, id: SoundId, more: Partial<Run> = {}): Run {
  const run: Run = { ...at, v, sound: id, data: null, ...more };
  compute(run);
  return run;
}
const example = (id: PieceId, i: number): Run => {
  const { r, th, v } = PLACES[id][i];
  return makeRun({ id, r, th }, v ?? force, chosen(id), { example: true, fixed: v !== undefined });
};
/** 大きな図に i 番の打を出す。動きを減らす設定では、止めた形を見せる */
function watch(i: number): void {
  lead = i;
  view.watch(runs[i], nowS(), RM.matches);
  showRuns();
  loop.resume();
}
/** 楽器を選び、比べる 2 つの例を並べる */
function aim(id: PieceId): void {
  focus = id;
  runs = [example(id, 0), example(id, 1)];
  watch(0);
}
/** 叩いた打を 2 つ目に置く。1 つ目は前の打か、叩いた場所から遠い方の例 */
function compare(at: Spot, v: number, id: SoundId): void {
  const [a, b] = PLACES[at.id],
    had = runs[lead],
    far = at.id === 'kick' ? (v > 0.5 ? 0 : 1) : Math.abs(a.r - at.r) > Math.abs(b.r - at.r) ? 0 : 1,
    other = focus !== at.id;
  runs = [had?.id === at.id ? had : example(at.id, far), makeRun(at, v, id)];
  focus = at.id;
  watch(1);
  if (other) {
    kit.choose(at.id);
    showRows();
  }
}
/** 音の条件が変わったら、2 つの振動を計算し直す */
function refresh(id: PieceId): void {
  if (scene !== 'vib' || id !== focus) return;
  for (const q of runs) {
    if (q.sound !== 'hp') q.sound = chosen(id);
    compute(q);
  }
}
/** 2 つの小さな図の説明 */
function showRuns(): void {
  const at = runs.map((q) => nameAt(q.id, q.r)),
    v = runs.map((q) => forceName(q.v)),
    where = at[0] !== at[1],
    how = v[0] !== v[1];
  cards.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(i === lead));
    setText($('b', b), at[i]);
    setText($('span', b), `強さ: ${v[i]}`);
  });
  setText('#drm-cmp-h', where === how ? '叩く場所と強さの比較' : where ? '叩く場所の比較' : '叩く強さの比較');
  setText('#drm-name', pieceOf(focus).name);
  marks.forEach((b, i) => {
    const k = keyOf(focus, i),
      key = $('kbd', b);
    setText($('b', b), nameAt(focus, PLACES[focus][i].r));
    setText(key, k?.name ?? '');
    key.dataset.key = k?.code ?? '';
    key.hidden = !k;
  });
  showPause();
}
function showPause(): void {
  const on = !!view.slow?.paused;
  pauseBtn.setAttribute('aria-pressed', String(on));
  setText(pauseBtn, on ? '再生' : '一時停止');
}
pauseBtn.addEventListener('click', () => {
  view.pause(!view.slow?.paused, nowS());
  showPause();
  loop.resume();
});
cards.forEach((b, i) => {
  b.addEventListener('click', () => {
    const q = runs[i];
    sound.damp(q.id, sound.now, 0.02);
    say(sound.hit(q.sound, q.r, q.v));
    watch(i);
  });
});
marks.forEach((b, i) => {
  b.addEventListener('click', () => {
    const { r, th } = PLACES[focus][i];
    strike({ id: focus, r, th });
  });
});

/* ---------- 場面 ---------- */
const parts = $$('[data-scene]');
new Choice<Scene>($('#drm-scene'), (v) => {
  scene = v;
  for (const e of parts) e.hidden = e.dataset.scene !== v;
  low.classList.toggle('drm-vib', v === 'vib');
  if (v === 'vib') {
    stopBeat();
    aim(focus);
  } else {
    view.leave();
    runs = [];
  }
  showRows();
  loop.resume();
});

/* ---------- ビート ---------- */
const beatKey = stored('beat'),
  select = $<HTMLSelectElement>('#drm-beat'),
  fillBtn = $('#drm-fill'),
  fillLed = $('.led', fillBtn);
let kind = BEATS.find((b) => b.k === beatKey) ?? BEATS[0],
  /** フィルだけを叩いている */
  alone = false;
select.value = kind.k;
const beat = new BeatPlayer({
    now: () => sound.now,
    strike: ({ id, r, v, open: k, hand, foot, db }, at) => {
      const s = foot ? 'hp' : k === undefined ? soundOf(id) : HATS[held.size ? 0 : k],
        turn = id === 'hat' || id === 'crash' ? 0.5 : 0;
      sound.hit(s, r, v, at, db);
      if (id === 'hat') soon = [...soon.filter((q) => q.at > sound.now), { s, r, v, at, db }];
      flash(id, v, at);
      view.strike({ id, r, th: toward(id) + turn }, v, nowS() + at - sound.now, { damp: dampOf(s), hand, foot });
      loop.resume();
    },
    /* 閉じる打の直前から消す。同じ時刻に予約した、閉じた音は消さない */
    open: (k, at) => {
      moved = k;
      setHat(at - 0.005);
    },
    fill: (s) => {
      fillBtn.setAttribute('aria-pressed', String(s !== 'off'));
      fillLed.classList.toggle('half', s === 'wait');
      fillLed.classList.toggle('on', s === 'on');
    },
    end: () => {
      alone = false;
      moved = null;
      setHat();
    },
  }),
  gate = new StartGate(),
  playBtn = new Toggle($('#drm-play'), { onChange: (on) => (on ? void startBeat() : stopBeat()) });
sound.busy = () => beat.playing;
/** 音を準備する。できたら、前のビートを止めて true。待つ間に別の操作で取り消したら null */
async function wake(): Promise<boolean | null> {
  gate.cancel();
  const ok = await gate.start(async () => !!(await sound.ready()));
  if (ok === undefined) return null;
  say(ok);
  if (ok) cutBeat();
  return ok;
}
async function startBeat(): Promise<void> {
  playBtn.set(true);
  const ok = await wake();
  if (ok) beat.start(kind);
  else if (ok === false) playBtn.set(false);
}
function cutBeat(): void {
  alone = false;
  if (!beat.playing) return;
  beat.stop();
  sound.cut();
  view.cut(nowS());
  for (const e of lamps.values()) for (const a of e.getAnimations()) a.cancel();
  moved = null;
  soon = [];
  setHat();
}
function stopBeat(): void {
  gate.cancel();
  playBtn.set(false);
  cutBeat();
}
/** ビートの途中なら次のフィルを頼み、止まっていればフィルだけを叩く */
async function fill(): Promise<void> {
  if (beat.playing && !alone) {
    beat.fill();
    return;
  }
  if (playBtn.on || !(await wake())) return;
  alone = true;
  beat.solo(kind);
}
fillBtn.addEventListener('click', () => void fill());
/** ビートの種類を選び、鳴らし始める */
function pickBeat(b: Beat): void {
  kind = b;
  select.value = b.k;
  if (b === BEATS[0]) forget('beat');
  else store('beat', b.k);
  void startBeat();
}
select.addEventListener('change', () => pickBeat(BEATS.find((b) => b.k === select.value) ?? BEATS[0]));
for (const [id, d] of [
  ['#drm-prev', -1],
  ['#drm-next', 1],
] as const)
  $(id).addEventListener('click', () => pickBeat(BEATS[(BEATS.indexOf(kind) + d + BEATS.length) % BEATS.length]));
new Choice($('#p-auto'), (v) => {
  beat.every = Number(v);
});
autoPause(sound, { pause: stopBeat, hidden: () => beat.pump() });

/* ---------- 叩き方の行 ---------- */
new Choice($('#p-force'), (v) => {
  force = Number(v);
  if (scene !== 'vib') return;
  /* まだ叩いていない例も、同じ強さにする */
  for (const q of runs)
    if (q.example && !q.fixed) {
      q.v = force;
      compute(q);
    }
  showRuns();
});
new Choice($('#p-open'), (v) => {
  wish = Number(v);
  moved = null;
  setHat();
  refresh('hat');
});

/* ---------- 楽器ごとの設定 ---------- */
const DEFS = ROWS.flatMap((r) => r.defs),
  /** 動かし終えてから計算を始めるまでの時間 [ms] */
  WAIT = 120,
  edited = new Set<PieceId>();
let wait: ReturnType<typeof setTimeout> | undefined,
  /** すべての楽器の設定を戻しているところか */
  bulk = false;
const kit = new Choice<PieceId>($('#p-kit'), (id) => {
  focus = id;
  if (scene === 'vib') aim(id);
  showRows();
});
/** 選んだ楽器の行だけを出す。「面の振動」では、その楽器に関わる行だけにする */
function showRows(): void {
  for (const r of $$('.drm-rows')) r.hidden = r.dataset.kit !== focus;
  $('#drm-open').hidden = scene === 'vib' && focus !== 'hat';
}
const tuneOf = (v: Record<string, number>, id: PieceId): Tune => ({
  ten: 2 ** ((v[`ten-${id}`] ?? 0) / 12),
  dur: v[`dur-${id}`] ?? 1,
  wire: v[`wire-${id}`] ?? 1,
});
/** 設定を変えた音で 1 回鳴らして知らせる場所 */
const TRY: Partial<Record<PieceId, number>> = { crash: 0.93, hat: 0.88, ride: 0.62 };
/** 楽器の設定を変え、ring ならできた音を 1 回鳴らす */
async function retune(id: PieceId, t: Tune, ring: boolean): Promise<void> {
  const run = scene === 'vib' && focus === id ? runs[lead] : null,
    r = run?.r ?? TRY[id] ?? 0.1,
    v = run?.v ?? force,
    made = sound.retune(id, t, soundOf(id), r, v);
  refresh(id);
  if ((await made) && ring) ringOnce(id, r, v);
}
/** 設定を変えた楽器を 1 回鳴らす。ビートを流している間は鳴らさない */
function ringOnce(id: PieceId, r = TRY[id] ?? 0.1, v = force): void {
  if (beat.playing) return;
  if (scene === 'vib') sound.hit(soundOf(id), r, v);
  else strike({ id, r, th: toward(id) }, v);
}
/** 初めの値から変えた楽器に印を付ける */
function showMods(v: Record<string, number>): void {
  let any = false;
  for (const { id, defs } of ROWS) {
    const mod = defs.some((d) => v[d.k] !== d.v) || (id === 'snare' && !wires);
    $(`#p-kit [data-v="${id}"]`).classList.toggle('drm-mod', mod);
    any ||= mod;
  }
  $('#drm-all').hidden = !any;
}
const tunes = new ParamGroup(DEFS, (v, k) => {
  showMods(v);
  if (!settled) for (const { id } of ROWS) sound.restore(id, tuneOf(v, id));
  if (!k || !settled) return;
  later(k.slice(k.indexOf('-') + 1) as PieceId);
});
/** 続けて変えた設定をまとめ、少し待ってから計算する */
function later(id: PieceId): void {
  edited.add(id);
  clearTimeout(wait);
  wait = setTimeout(() => {
    /* まとめて戻したときは、選んでいる楽器だけを鳴らす */
    for (const q of edited) void retune(q, tuneOf(tunes.values(), q), !bulk || q === focus);
    edited.clear();
    bulk = false;
  }, WAIT);
}
const wireRow = new Choice($('#p-wire'), (v) => {
  wires = v === '1';
  tunes.setOff('wire-snare', !wires, '響き線はオフです');
  showMods(tunes.values());
  if (!settled) return;
  refresh('snare');
  later('snare');
});
$('#drm-all').addEventListener('click', () => {
  bulk = true;
  wireRow.reset();
  for (const d of DEFS) if (tunes.get(d.k) !== d.v) tunes.set(d.k, d.v);
});
new ParamGroup<PlayKey>([VOL], (v) => sound.vol(v.vol));

/* ---------- 映像とキーの操作 ---------- */
face.addEventListener('pointerdown', (e) => {
  if (e.button || !drawn) return;
  const at = view.pick(e.offsetX, e.offsetY);
  if (!at) {
    if (scene !== 'play' || !view.onPedal(e.offsetX, e.offsetY)) return;
    e.preventDefault();
    face.setPointerCapture(e.pointerId);
    press(`p${e.pointerId}`);
    return;
  }
  e.preventDefault();
  strike(at, e.pointerType === 'pen' && e.pressure ? e.pressure : force);
});
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  face.addEventListener(k, (e) => release(`p${e.pointerId}`));
/* ペダルを踏んでいる指が少し動いても、ページを動かさない */
face.addEventListener(
  'touchstart',
  (e) => {
    const o = face.getBoundingClientRect(),
      onPedal = [...e.changedTouches].some(({ clientX, clientY }) => {
        const [x, y] = [clientX - o.left, clientY - o.top];
        return !view.pick(x, y) && view.onPedal(x, y);
      });
    if (drawn && scene === 'play' && (held.size || onPedal)) e.preventDefault();
  },
  { passive: false },
);

bindKeys(
  window,
  {
    hit: (q) => {
      const id = q.id as PieceId,
        /* 「面の振動」では、目印と同じ場所を叩く */
        p = scene === 'vib' ? PLACES[id].find((_, i) => keyOf(id, i) === q) : undefined;
      strike({ id, r: p?.r ?? q.r, th: p?.th ?? toward(id) });
    },
    press,
    release,
    fill: () => void fill(),
    fills: () => scene === 'play',
    show: (code, down) => {
      for (const c of $$('.drm-key')) if (!code || c.dataset.key === code) c.classList.toggle('drm-down', down);
    },
  },
  (t) => t === document.body || t === face,
  (t) => t === select,
);
/* 指やマウスで踏んでいるペダルも離す。キーの分は bindKeys が離す */
addEventListener('blur', () => {
  for (const k of [...held]) release(k);
});

/* ---------- 図 ---------- */
/** キーの表示を置いたときの視点 */
let placed = '';
function placeKeys(): void {
  const { w, h, vp } = view.cam,
    key = [w, h, ...vp].join();
  if (key === placed) return;
  placed = key;
  caps.layout(view.cam);
}
const walls = $$('.drm-top p,#drm-pause,#drm-cmp p,#drm-cmp button', stageEl);
/** 名前の置き場所を決めたときの楽器と目印の位置 */
let named = '';
/** 叩く場所の目印を面の上へ動かし、名前を重ならない所に置く */
function placeMarks(): void {
  const { w, h } = view.cam,
    /* バスドラムの 2 つの例は同じ場所なので、目印は 1 つにする */
    at = PLACES[focus]
      .filter((_, i) => focus !== 'kick' || i === 0)
      .map(({ r, th }) => view.cam.project(view.point(focus, r, th))),
    on = view.zoom === 1,
    key = on ? [focus, w, h, ...at.flat().map((v) => v.toFixed(1))].join() : '';
  marks.forEach((b, i) => {
    b.hidden = !on || i >= at.length;
  });
  if (key === named) return;
  named = key;
  if (!on) return;
  const o = stageEl.getBoundingClientRect(),
    boxOf = (e: Element): Box => {
      const b = e.getBoundingClientRect();
      return { x: b.left - o.left + b.width / 2, y: b.top - o.top + b.height / 2, w: b.width, h: b.height };
    },
    tags = at.map((_, i) => $('span', marks[i]));
  placeLabels(at, tags.map(boxOf), { w, h }, walls.map(boxOf)).forEach((b, i) => {
    const [x, y] = at[i];
    marks[i].style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    tags[i].style.translate = `${(b.x - b.w / 2 - x).toFixed(1)}px ${(b.y - b.h / 2 - y).toFixed(1)}px`;
  });
}
/** 図が画面の中にあるか */
let seen = true;
function frame(dt: number): boolean {
  if (!seen) return false;
  /* 立体図を描けなくても、2 つの小さな図は動かす */
  const { busy, st } = drawn
      ? view.draw(nowS(), dt, RM.matches)
      : { busy: !!view.slow && !view.slow.paused, st: view.time(nowS()) },
    far = drawn && scene === 'play' && view.zoom === 0;
  stageEl.classList.toggle('drm-far', far);
  if (far) placeKeys();
  if (scene === 'vib') {
    setText('#drm-ms', `${(st * 1000).toFixed(1)} ミリ秒`);
    if (drawn) placeMarks();
    runs.forEach((q, i) => {
      drawMap($('canvas', cards[i]), q, st);
    });
  }
  return busy;
}
const loop = frameLoop(frame, { maxDt: 0.05 });
/* マウスをつないでキーの表示が出たときなど、名前の大きさが変わったら置き直す */
const resized = new ResizeObserver(() => {
  named = '';
  loop.resume();
});
for (const b of marks) resized.observe($('span', b));
new IntersectionObserver((es) => {
  seen = !!es.at(-1)?.isIntersecting;
  if (seen) loop.resume();
}).observe(stageEl);

/* ---------- 準備 ---------- */
const watchGL = watchGLLoss(
  cv,
  { msg: $('#drm-msg'), view: stageEl, busy: $('#drm-busy') },
  {
    kept: () => false,
    stop: () => {
      drawn = false;
      stageEl.classList.remove('drm-far');
      for (const b of marks) b.hidden = true;
    },
  },
);
new ResizeObserver(() => {
  view.cam.w = Math.max(1, face.clientWidth);
  view.cam.h = Math.max(1, face.clientHeight);
  loop.resume();
}).observe(face);
showRows();
/* 保存した値は、部品を作った直後のマイクロタスクで戻る。そのあとで計算を始める */
queueMicrotask(() => {
  settled = true;
  sound.start();
});
const ready = view.init().then(
  () => {
    drawn = !watchGL.lost;
    $('#drm-busy').hidden = true;
    loop.resume();
  },
  (e: unknown) =>
    watchGL.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'
        : '立体図を準備できませんでした。ページを再読み込みしてください。',
    ),
);
void ready.then(() => {
  /* Safari には requestIdleCallback がない */
  const idle = globalThis.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
  idle(() => sound.prepare());
});
