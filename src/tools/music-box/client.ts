/** オルゴールのページのエントリポイント: 曲とピンの編集 → 機械の動き → 音・立体図・円筒を開いた図 */
import { pickAct } from '@lib/audio/gesture';
import { bindRoom } from '@lib/audio/room-panel';
import { noteHz } from '@lib/music/note';
import type { PlayKey } from '@lib/music/play-params';
import { nowS } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { follow, forget, store, stored } from '@lib/ui/store';
import { Toggle } from '@lib/ui/toggle';
import { Camera, type Spot } from './camera';
import { Deck } from './deck';
import { FULL, frac, Machine } from './machine';
import { MidiPanel, type Range } from './midi-panel';
import { cleanName } from './mine';
import { Overview } from './overview';
import { BOX, DIST, REV, TOOTH, type ToneKey, VOL } from './params';
import { Roll } from './roll';
import { type Label, type Mark, Scene } from './scene';
import { BAR_RATIO, FAN_RATIO } from './shapes';
import { Shelf } from './shelf';
import { SONGS } from './songs';
import { Sound } from './sound';
import { type Case, kana, TONE } from './tooth';
import { COUNT, HIGH, LOW, type Packed, pack, preset, retune, samePins, snap, unpack, type Work } from './work';

initToolPage();

/* ---------- 部品 ---------- */
const stage = $('#mbx-stage'),
  face = $('#mbx-face'),
  song = $<HTMLSelectElement>('#song'),
  pp = $<HTMLButtonElement>('#mbx-pp'),
  over = $<HTMLCanvasElement>('#mbx-roll');
const deck = new Deck<Range>(preset('joy')),
  sound = new Sound(VOL.v),
  cam = new Camera();
/** 機械の動きを進めた所の時刻 [s]（nowS） */
let simT = nowS();
/** 今の 1 歩が終わる時刻。その間に起きた音の時刻を求めるのに使う */
let stepT = simT;
const m = new Machine({
  pluck: (k, late, a) => sound.pluck(k, deck.work.teeth[k], sound.at(stepT - late), a),
  damp: (k, late) => sound.damp(k, sound.at(stepT - late)),
});
sound.busy = () => m.playing;
const scene = new Scene(
  {
    view: stage,
    gl: $<HTMLCanvasElement>('#mbx-gl'),
    over: $<HTMLCanvasElement>('#mbx-over'),
    msg: $('#mbx-msg'),
    busy: $('#mbx-busy'),
  },
  cam,
  () => kick(),
);

/* ---------- 演奏 ---------- */
let editing = false;
function play(on: boolean): void {
  if (on) {
    setText($('#snd-msg'), sound.open() ? '' : '音を出せない環境のため、動きだけを表示しています。');
  }
  if (on === m.playing) return;
  m.play(on);
  showPlay();
  kick();
}
function showPlay(): void {
  pp.classList.toggle('on', m.playing);
  pp.setAttribute('aria-label', m.playing ? '一時停止' : '演奏');
}
/** 歯を 1 本はじく */
function touch(k: number): void {
  if (k < 0) return;
  sound.open();
  stepT = nowS();
  m.pluck(k, 0, 0.9);
  kick();
}
pp.addEventListener('click', () => play(!m.playing));
$('#mbx-home').addEventListener('click', () => {
  m.u = 0;
  roll.home();
  kick();
});
const wind = $('#mbx-wind'),
  release = (): void => {
    m.winding = false;
  };
wind.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  wind.setPointerCapture(e.pointerId);
  m.wind();
  kick();
});
wind.addEventListener('keydown', (e) => {
  if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
  m.wind();
  kick();
});
for (const t of ['pointerup', 'pointercancel', 'blur', 'keyup']) wind.addEventListener(t, release);

/* ---------- 曲 ---------- */
/** 編集した曲の保存: 曲の id → 曲。MIDI の曲は、次に開いたときの続きとして LAST に名前と一緒に残す */
const EDITS = 'edits',
  LAST = 'last',
  SONG = 'song';
let edits: Record<string, Packed> = {};
function readEdits(v: unknown): void {
  edits = {};
  if (!v || typeof v !== 'object') return;
  for (const [id, w] of Object.entries(v)) {
    const work = unpack(w);
    if (work) edits[id] = pack(work);
  }
}
readEdits(stored(EDITS));
/* ほかのタブで直した曲を、このタブの保存で消さない */
follow(EDITS, (v) => {
  readEdits(v);
  markEdited();
});
follow(LAST, () => undefined);
const fromMidi = (id: string): boolean => id === 'file' || id === LAST;
function persist(): void {
  const { id, work } = deck;
  if (fromMidi(id)) {
    store(LAST, { name: id === 'file' ? midi.file.name : lastName, work: pack(work) });
    return;
  }
  if (deck.changed) edits[id] = pack(work);
  else delete edits[id];
  if (Object.keys(edits).length) store(EDITS, edits);
  else forget(EDITS);
  markEdited();
}
/** 曲の一覧で、手を加えたほかの曲にマークを付ける。曲を替えても編集が残っていることを示す */
function markEdited(): void {
  for (const o of song.options) {
    o.dataset.name ??= o.textContent ?? '';
    const text = o.dataset.name + (edits[o.value] && !o.selected ? '（編集あり）' : '');
    if (o.textContent !== text) o.textContent = text;
  }
}
/** 曲が変わった・ピンを直したあとに、鳴り方と図を合わせる。comb は歯の音も変わったとき */
function refresh(comb: boolean): void {
  const { work } = deck,
    { teeth, pins } = work;
  m.load(work, comb);
  m.rev = work.rev;
  scene.load(work, comb);
  if (comb) sound.warm(teeth);
  setText($('#mbx-pins'), `${pins.length} 本`);
  setText($('#mbx-low'), toneOf(teeth[0]));
  setText($('#mbx-high'), toneOf(teeth[COUNT - 1]));
  setText(
    $('#mbx-dead'),
    m.bad.size
      ? `赤いピン ${m.bad.size} 本は、同じ歯の直前のピンに近すぎて鳴りません。間を空けるか、同じ音の別の歯へ移してください。`
      : '',
  );
  $<HTMLButtonElement>('#mbx-undo').disabled = !deck.canUndo;
  $<HTMLButtonElement>('#mbx-clear').disabled = !pins.length;
  $<HTMLButtonElement>('#mbx-base').disabled = !deck.changed;
  markEdited();
  showTooth();
  kick();
}
const toneOf = (n: number): string => `${kana(n)}（${Math.round(noteHz(n))} Hz）`;
function showTooth(): void {
  const { teeth } = deck.work,
    n = teeth[roll.sel],
    twins = teeth.filter((t) => t === n).length;
  setText($('#mbx-tooth'), `下から ${roll.sel + 1} 番目: ${toneOf(n)}${twins > 1 ? `・同じ音 ${twins} 本` : ''}`);
  $<HTMLButtonElement>('#mbx-flat').disabled = n <= LOW;
  $<HTMLButtonElement>('#mbx-sharp').disabled = n >= HIGH;
}
function edit(fn: (w: Work) => void, comb = false, all = false): void {
  deck.edit(fn, roll.sel, deck.id === 'file' ? midi.range : null, all);
  $('#mbx-lost').hidden = true;
  refresh(comb);
  persist();
}
const roll = new Roll($<HTMLCanvasElement>('#mbx-edit-roll'), {
  work: () => deck.work,
  dead: () => m.bad,
  now: () => frac(m.u),
  playing: () => m.playing,
  lit: (k) => m.teeth[k].lit,
  edit: (fn) => edit(fn),
  touch: (k, on) => {
    showTooth();
    if (on && !m.playing) touch(k);
  },
});
const overview = new Overview(over, m, (u) => {
  m.u = Math.floor(m.u) + u;
  if (editing) roll.center(u);
  kick();
});
/** 曲を先頭から表示する */
function show(): void {
  m.u = 0;
  refresh(true);
  showDiv();
  roll.frame();
}
function showDiv(): void {
  roll.div = deck.work.div;
  for (const b of $$('#mbx-snap button')) b.setAttribute('aria-pressed', String(b.dataset.v === String(roll.div)));
}
/** 1 周の時間の行を曲に合わせる。↺ で戻る値は、編集前の曲の値にする */
function showRev(): void {
  revRow.update('rev', { v: deck.base.rev });
  revRow.set('rev', deck.work.rev, { silent: true });
  m.rev = deck.work.rev;
}
const revRow: ParamGroup<'rev'> = new ParamGroup<'rev'>(
  [REV],
  (v, k) => {
    if (!k) return;
    deck.work.rev = v.rev;
    m.rev = v.rev;
    $<HTMLButtonElement>('#mbx-base').disabled = !deck.changed;
    persist();
    kick();
  },
  null,
  { save: false },
);
const midi: MidiPanel = new MidiPanel(song, {
  put: (w, fresh) => {
    if (fresh) {
      deck.forget('file');
      deck.open('file', () => ({ work: w }));
      dropLast();
      show();
    } else {
      const lost = !samePins(deck.work, deck.base);
      deck.replace(w, roll.sel, midi.range);
      show();
      $('#mbx-lost').hidden = !lost;
    }
    showRev();
    persist();
  },
});

/* ---------- 前に開いた MIDI の曲の続き ---------- */
const lastOpt = document.createElement('option');
let lastName = '';
{
  const v = stored(LAST) as { name?: unknown; work?: unknown } | undefined,
    work = unpack(v?.work);
  if (v && work && typeof v.name === 'string') {
    lastName = v.name;
    lastOpt.value = LAST;
    lastOpt.textContent = `${v.name}（前回の続き）`;
    song.querySelector('option[value="file"]')?.before(lastOpt);
    deck.open(LAST, () => ({ work }));
  }
}
function dropLast(): void {
  lastOpt.remove();
  deck.forget(LAST);
}

/* ---------- 曲の欄と保存 ---------- */
/** 曲の欄の値の曲を開く */
function open(id: string): void {
  deck.open(id, () => {
    const base = shelf.find(id) ?? preset(id),
      work = unpack(edits[id]) ?? undefined;
    return work ? { work, base } : { work: base };
  });
}
const shelf: Shelf = new Shelf(song, {
  work: () => deck.work,
  hint: () =>
    fromMidi(deck.id) ? cleanName((deck.id === 'file' ? midi.file.name : lastName).replace(/\.\w+$/, '')) : '',
  saved: (id) => {
    const from = deck.id;
    deck.saveAs(id, fromMidi(from));
    delete edits[from];
    delete edits[id];
    persist();
    song.dispatchEvent(new Event('change'));
  },
  dropped: (id) => {
    deck.forget(id);
    delete edits[id];
    song.value = SONGS[0].id;
    song.dispatchEvent(new Event('change'));
    persist();
  },
});
song.addEventListener('change', (e) => {
  const id = song.value;
  $('#mbx-midi').hidden = id !== 'file';
  store(SONG, id === 'file' ? LAST : id);
  if (id === deck.id && id !== 'file') {
    /* 名前を付けて保存した直後。曲は同じなので、演奏を続ける */
    refresh(false);
    showRev();
    return;
  }
  const act = pickAct(e, m.playing);
  play(false);
  if (id !== 'file' || !midi.openFresh()) {
    open(id);
    show();
    showRev();
    midi.draw();
  }
  shelf.show();
  if (id === 'none' && !editing) {
    editBtn.set(true);
    setEdit(true);
  }
  if (e.isTrusted && act !== 'restart' && id !== 'file' && deck.work.pins.length) play(true);
});

/* ---------- ピンの編集 ---------- */
function setEdit(on: boolean): void {
  editing = on;
  $('#mbx-edit-box').hidden = !on;
  scene.mark = null;
  stage.classList.toggle('mbx-low', on);
  if (on) {
    $('#mbx-view [data-v="comb"]').click();
    roll.reveal(frac(m.u));
  }
  kick();
}
const editBtn = new Toggle($('#mbx-edit'), { onChange: setEdit });
new Choice($('#mbx-snap'), (v) => {
  roll.div = Number(v);
  deck.work.div = roll.div;
  kick();
});
for (const [id, f] of [
  ['#mbx-in', 1.5],
  ['#mbx-out', 1 / 1.5],
] as const)
  $(id).addEventListener('click', () => {
    roll.zoom(f);
    kick();
  });
function undo(): void {
  const s = deck.back();
  if (!s) return;
  roll.sel = s.sel;
  refresh(true);
  showRev();
  showDiv();
  if (s.more && s.more !== midi.range) midi.restore(s.more);
  $('#mbx-lost').hidden = true;
  persist();
}
$('#mbx-undo').addEventListener('click', undo);
$('#mbx-refill-undo').addEventListener('click', undo);
addEventListener('keydown', (e) => {
  if (!editing || e.key.toLowerCase() !== 'z' || !(e.metaKey || e.ctrlKey) || e.shiftKey) return;
  if ((e.target as Element).closest?.('input,select')) return;
  e.preventDefault();
  undo();
});
$('#mbx-clear').addEventListener('click', () =>
  edit((w) => {
    w.pins = [];
  }),
);
$('#mbx-base').addEventListener('click', () => {
  const { base } = deck;
  edit((w) => Object.assign(w, structuredClone(base)), true, true);
  showRev();
  showDiv();
});
for (const [id, by] of [
  ['#mbx-flat', -1],
  ['#mbx-sharp', 1],
] as const)
  $(id).addEventListener('click', () => {
    let to = roll.sel;
    edit((w) => {
      to = retune(w, roll.sel, by);
    }, true);
    roll.sel = to;
    showTooth();
    if (!m.playing) touch(to);
  });
/* 編集の図の中の操作は、図が自分で受ける。ここでは描き直しだけを頼む */
for (const t of [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'pointerleave',
  'wheel',
  'keydown',
  'focus',
  'blur',
])
  $('#mbx-edit-roll').addEventListener(t, () => kick(), { passive: true });

/* ---------- 立体図の操作 ---------- */
/** 円筒の上で指している位置のピンか、打てる位置 */
function aim(x: number, y: number): Mark | null {
  const c = editing ? cam.drumAt(x, y, m.u) : null;
  if (!c) return null;
  let best: Mark | null = null,
    near = 14;
  for (const pin of deck.work.pins) {
    const far = Math.abs(frac(pin.u - c[1] + 0.5) - 0.5);
    if (Math.abs(pin.k - c[0]) > 1 || far > 0.04) continue;
    const [px, py] = cam.pinTip(pin.k, pin.u, m.u),
      l = Math.hypot(px - x, py - y);
    if (l < near) {
      best = { k: pin.k, u: pin.u, pin };
      near = l;
    }
  }
  return best ?? { k: c[0], u: snap(deck.work.grid, c[1], roll.div), pin: null };
}
let grab: { id: number; x: number; y: number; yaw: number; pitch: number; k: number; far: boolean } | null = null;
const at = (e: PointerEvent): [number, number] => {
  const r = face.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
const point = (mark: Mark | null, k: number): void => {
  scene.mark = mark;
  scene.held = k;
  kick();
};
face.addEventListener('pointerdown', (e) => {
  if (e.button || !e.isPrimary) return;
  grab = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    yaw: cam.yaw,
    pitch: cam.pitch,
    k: cam.toothAt(...at(e), deck.work, scene.thick),
    far: false,
  };
  face.setPointerCapture(e.pointerId);
});
face.addEventListener('pointermove', (e) => {
  if (grab && grab.id !== e.pointerId) return;
  if (!grab) {
    const mark = e.pointerType === 'mouse' ? aim(...at(e)) : null,
      k = mark ? -1 : cam.toothAt(...at(e), deck.work, scene.thick);
    point(mark, k);
    face.style.cursor = mark ? 'crosshair' : k >= 0 ? 'pointer' : '';
    return;
  }
  const dx = e.clientX - grab.x,
    /* 指の縦の動きはスクロールに使う */
    dy = e.pointerType === 'touch' ? 0 : e.clientY - grab.y;
  if (Math.hypot(dx, dy) > 4) grab.far = true;
  if (!grab.far) return;
  cam.turn(grab.yaw - dx * 0.006, grab.pitch + dy * 0.005);
  kick();
});
face.addEventListener('pointerup', (e) => {
  if (grab && grab.id !== e.pointerId) return;
  if (grab && !grab.far) {
    const mark = aim(...at(e));
    if (mark) {
      roll.toggle(mark.k, mark.u, mark.pin);
      roll.show(mark.u);
    } else touch(grab.k);
    point(null, scene.held);
  }
  grab = null;
});
face.addEventListener('pointercancel', (e) => {
  if (grab?.id === e.pointerId) grab = null;
});
face.addEventListener('pointerleave', () => point(null, -1));
face.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    cam.zoom(Math.exp(e.deltaY * 0.004));
    kick();
  },
  { passive: false },
);
face.addEventListener('keydown', (e) => {
  const v = (
    { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.07], ArrowDown: [0, -0.07] } as Partial<
      Record<string, [number, number]>
    >
  )[e.key];
  if (!v) return;
  e.preventDefault();
  cam.turn(cam.yaw + v[0], cam.pitch + v[1]);
  kick();
});
new Choice<Spot>($('#mbx-view'), (v) => {
  cam.go(v);
  kick();
});
new Choice<Label>($('#mbx-label'), (v) => {
  scene.label = v;
  kick();
});

/* ---------- 時間を進めて描く ---------- */
/** 画面が隠れている間に先まで進めておく時間 [s]。隠れたタブのタイマは 1 秒に 1 回までに間引かれる */
const AHEAD = 1.3;
/** これより遅れたら、追いつかずに続きから進める [s] */
const SKIP = 0.1;
const STEP = 1 / 30;
let shown = true,
  dirty = true,
  told = 0;
function advance(to: number): void {
  simT = Math.max(simT, nowS() - SKIP);
  while (simT < to - 1e-6) {
    const dt = Math.min(STEP, to - simT);
    stepT = simT + dt;
    const was = m.playing;
    m.advance(dt);
    simT = stepT;
    if (was !== m.playing) showPlay();
  }
}
function say(now: number): void {
  if (now - told < 120 && m.moving()) return;
  told = now;
  $('#mbx-wound').style.width = `${((m.spring / FULL) * 100).toFixed(1)}%`;
  const min = (m.spring * BAR_RATIO * m.rev) / 60,
    at = frac(m.u);
  setText($('#mbx-left'), `約 ${min < 1 ? `${Math.round(min * 60)} 秒` : `${min.toFixed(1)} 分`}`);
  setText($('#mbx-rpm'), `${Math.round(m.om * FAN_RATIO * 60)} 回/分`);
  setText($('#mbx-time'), `${Math.floor(at * m.rev)} / ${m.rev} 秒`);
  setText($('#mbx-turn'), `${Math.floor(m.u) + 1} 周目`);
  over.setAttribute('aria-valuenow', String(Math.round(at * 100)));
  over.setAttribute('aria-valuetext', `${Math.floor(at * m.rev)} 秒`);
}
const loop = frameLoop(
  (dt, now): boolean => {
    advance(nowS());
    cam.glide(dt, RM.matches);
    if (shown) {
      scene.draw(m);
      if (editing) roll.draw();
      overview.draw(deck.work, editing ? [roll.x0, roll.span()] : null);
      say(now);
    }
    const again = m.moving() || (shown && cam.moving()) || dirty;
    dirty = false;
    return again;
  },
  { maxDt: 0.1 },
);
/** 変わったので描き直す。止まっていれば動かし始める */
function kick(): void {
  dirty = true;
  if (!m.moving()) simT = Math.max(simT, nowS() - STEP);
  loop.resume();
}
new IntersectionObserver((es) => {
  shown = es.at(-1)?.isIntersecting ?? true;
  if (shown) kick();
}).observe(stage.closest('.pnl') ?? stage);
new ResizeObserver(() => kick()).observe(stage);
new ResizeObserver(() => kick()).observe(over);
/* 画面が隠れたら、スマートフォンでは止める。PC では、間引かれるタイマで先まで進めて音を続ける */
let ticker: ReturnType<typeof setInterval> | undefined;
document.addEventListener('visibilitychange', () => {
  clearInterval(ticker);
  if (asleep()) {
    play(false);
    sound.suspend();
  } else if (document.hidden) {
    if (!m.playing) return;
    const go = (): void => advance(nowS() + AHEAD);
    go();
    ticker = setInterval(go, 500);
  } else kick();
});

/* ---------- 音と初めの曲 ---------- */
let box: Case = TONE.box;
/** 音色の行を、音と図に合わせる。ドラッグしている間は、止まってから波形を作り直す */
function retone(k?: ToneKey): void {
  const { skew, ...v } = toneRows.values();
  sound.skew = skew;
  /* 調律のずれは鳴らす速さで付けるので、波形は作り直さない */
  if (k === 'skew') return;
  sound.setTone({ ...v, box });
  sound.warm(deck.work.teeth, 80);
  m.slow = v.ring / 100;
  scene.setThick(v.thick);
  kick();
}
const toneRows: ParamGroup<ToneKey> = new ParamGroup<ToneKey>([...TOOTH, ...BOX], (_, k) => {
  if (k) retone(k);
});
choice('case', (v) => {
  box = v as Case;
  for (const { k } of BOX) toneRows.setOff(k, box === 'none', box === 'none' ? '箱の響きなしでは使いません' : '');
  retone();
});
const room: ParamGroup<'dist'> = new ParamGroup<'dist'>([DIST], (_, k) => {
    if (k) hall();
  }),
  hall = bindRoom({
    dist: () => room.values().dist,
    setOff: (off, note) => room.setOff('dist', off, note),
    setRoom: (spec) => sound.setRoom(spec),
  });
hall();
new ParamGroup<PlayKey>([VOL], (v) => sound.vol(v.vol));
{
  const id = stored(SONG);
  if (typeof id === 'string' && [...song.options].some((o) => o.value === id && o.value !== 'open')) song.value = id;
  song.dispatchEvent(new Event('change'));
}
void scene.start();
