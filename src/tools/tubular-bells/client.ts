/** チューブラーベルのページのエントリポイント: 管を叩く・曲を弾く → 部分音（tube.ts・tone.ts）→ 音（lib/audio/struck-sound.ts）と図 */
import { bindRoom } from '@lib/audio/room-panel';
import { StruckSound } from '@lib/audio/struck-sound';
import { pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { autoPause } from '@lib/music/auto-pause';
import { MidiBox } from '@lib/music/midi';
import { noteName } from '@lib/music/note';
import { type PlayKey, TEMPO } from '@lib/music/play-params';
import { StartGate } from '@lib/music/start-gate';
import { AHEAD, StruckPlayer } from '@lib/music/struck-player';
import { Transport } from '@lib/music/transport';
import { nowS } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import { ALL, Chimes, into, kana, LO, NT, tubes } from './chimes';
import { Hands } from './hands';
import { Lab } from './lab';
import { DIST, VOL, VOL0 } from './params';
import { left, PartsPanel, type Ring } from './parts';
import { Stage, slots, spot } from './scene';
import { type Song, songOf } from './songs';
import { HAMMERS, type HamId, plain } from './tone';
import { at, pitchOf } from './tube';

initToolPage();
const grid = $('#tbl-grid'),
  stageEl = $('#tbl-stage'),
  face = $('#tbl-face'),
  cv = $<HTMLCanvasElement>('#tbl-gl'),
  mark = $('#tbl-mark'),
  tip = $('#tbl-tip'),
  piece = $<HTMLSelectElement>('#piece');
const sound = new StruckSound(VOL0),
  bells = new Chimes(sound),
  stage = new Stage(cv),
  hands = new Hands();

/* ---------- 状態 ---------- */
type Scene = 'inst' | 'lab';
let scene: Scene = 'inst',
  /** 立体図を描けるか。描けなくても音は鳴らす */
  drawn = false,
  /** 選んだ管。叩いた管に替わる */
  sel = 9,
  song: Song = songOf(piece.value),
  tempo = 1,
  /** 利用者がペダルを踏んでいるか */
  pedal = true,
  /** 曲がペダルを踏んでいるか。小節ごとに踏み替える */
  foot = true,
  /** 全体を表示しているか */
  whole = false;
const rings = new Map<number, Ring>();
/** 音の時刻に合わせて図に出すこと: 管を叩く、またはペダルを踏む・離す */
type Cue = { at: number; i: number } | { at: number; down: boolean };
const cues: Cue[] = [];
const NO_SOUND = '音を出せませんでした。';
const say = (ok: boolean): void => setText('#snd-msg', ok ? '' : NO_SOUND);

/* ---------- 叩く ---------- */
/** ペダルを離しているときに、叩いてから管を止めるまでの時間 [s] */
const SHORT = 0.12,
  /** 管が止まる速さ [s] */
  STOP = 0.09;
function select(i: number): void {
  sel = i;
  parts.show(i);
}
/** 管 i が叩かれた様子を図に出す */
function show(i: number, open: boolean): void {
  const t = nowS();
  rings.set(i, { t, ps: bells.parts(i), off: open ? Number.POSITIVE_INFINITY : t + SHORT });
  select(i);
  loop.resume();
}
/** 図か鍵で管 i を叩く。演奏中は、曲に重ねて鳴らす */
function hit(i: number, v = 1): void {
  const ok = !!sound.open();
  say(ok);
  if (ok) {
    bells.hit(i, 0, v);
    if (!pedal) sound.damp(i, sound.now + SHORT, STOP);
  }
  hands.strike(spot(i));
  show(i, pedal);
}
/** 条件を変えたら、選んだ管をもう一度鳴らして違いを聴かせる。演奏中は、曲の次の音から違いが出る */
function again(): void {
  if (sound.ac && !player.active) hit(sel);
  loop.resume();
}
/** 図の中で鳴っている管を、時刻 now から止める */
function hush(now: number): void {
  for (const r of rings.values()) r.off = Math.min(r.off, now);
}
const parts = new PartsPanel(ALL, (mask) => {
  bells.mask = mask;
  bells.warm(song.notes.map((n) => n.n));
  if (!player.active) hit(sel);
});
/** 比べるための、聞こえる高さと同じ高さの音 */
$('#tbl-ref').addEventListener('click', () => {
  const ok = !!sound.open();
  say(ok);
  if (!ok) return;
  const f = pitchOf(tubes[sel]);
  sound.play(
    NT + 1,
    sound.wave(`plain/${sel}`, () => plain(f)),
    0,
    1,
    0,
  );
});

/* ---------- 曲 ---------- */
/** 小節の先頭の音より早くペダルを離す時間と、踏み直すまでの時間 [s] */
const CHANGE = { before: 0.05, after: 0.1 };
/** ペダルを最後に踏み替えた拍 */
let changed = 0;
const gate = new StartGate();
const player = new StruckPlayer({
  now: () => sound.now,
  strike: ({ n, t, v }, when) => {
    const i = n - LO;
    /* 小節の先頭でペダルを踏み替え、前の小節の響きを止める */
    if (t > 0 && t % song.bar < 1e-6 && t !== changed) {
      const off = when - CHANGE.before;
      changed = t;
      bells.damp(off, 0.07);
      cues.push({ at: off, down: false }, { at: when + CHANGE.after, down: true });
    }
    bells.hit(i, when, v);
    if (!pedal) sound.damp(i, when + SHORT, STOP);
    hands.reach(spot(i), nowS() + when - sound.now);
    cues.push({ at: when, i });
    cues.sort((a, b) => a.at - b.at);
  },
  ended: () => transport.stopped(true),
});
sound.busy = () => player.active;
/** 図に出す予定の合図を捨てる */
function forget(): void {
  cues.length = 0;
  foot = true;
}
async function startSong(beat: number): Promise<void> {
  const ok = await gate.start(async () => !!(await sound.ready()));
  if (ok === undefined) return;
  say(ok);
  if (!ok) return;
  sound.cut(true);
  forget();
  changed = 0;
  setPedal(true);
  player.start(song, beat, tempo);
  loop.resume();
  transport.sync();
}
/** 演奏を止める。all なら鳴っている音も消す */
function halt(all: boolean): void {
  gate.cancel();
  if (!player.active) return;
  player.stop();
  sound.cut(all);
  if (all) hush(nowS());
  forget();
  hands.release();
  loop.resume();
}
const transport = new Transport({
  active: () => player.active,
  start: startSong,
  stop: () => halt(true),
  pause: () => {
    const b = player.pos;
    halt(false);
    return b;
  },
  tempo: () => tempo * 100,
});
autoPause(sound, { pause: () => transport.pause(), hidden: () => player.pump() });
function setSong(id: string): void {
  halt(true);
  song = songOf(id);
  transport.setLine(song.line);
  bells.warm(song.notes.map((n) => n.n));
}
piece.addEventListener('change', () => {
  setSong(piece.value);
  transport.playNew();
});

/* ---------- ペダルと、見る範囲 ---------- */
const pedalBtn = new Toggle($('#tbl-pedal'), { onChange: usePedal });
function usePedal(down: boolean): void {
  pedal = down;
  if (!down) {
    bells.damp(sound.now);
    /* 曲が予約した音も、鳴ってから短く止める */
    bells.damp(sound.now + AHEAD + SHORT);
    hush(nowS());
  }
  loop.resume();
}
function setPedal(down: boolean): void {
  if (pedal === down) return;
  pedalBtn.set(down);
  usePedal(down);
}
/** 文字を打つ欄にフォーカスがあるか */
const typing = (e: KeyboardEvent): boolean =>
  e.target instanceof Element && !!e.target.closest('input,select,textarea,[contenteditable]');
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyP' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || scene !== 'inst' || typing(e)) return;
  setPedal(!pedal);
});
new Toggle($('#tbl-whole'), {
  onChange: (on) => {
    whole = on;
    loop.resume();
  },
});

/* ---------- 図の操作 ---------- */
/** 指（ポインタ）ごとの、最後に叩いた管 */
const held = new Map<number, number>();
let hover: number | null = null;
const under = (e: PointerEvent): number | null => (drawn ? stage.pick(e.offsetX, e.offsetY) : null);
face.addEventListener('pointerdown', (e) => {
  const i = e.button ? null : under(e);
  if (i === null) return;
  face.setPointerCapture(e.pointerId);
  held.set(e.pointerId, i);
  hit(i);
});
face.addEventListener('pointermove', (e) => {
  const i = under(e);
  hover = e.pointerType === 'mouse' ? i : null;
  face.style.cursor = i === null ? '' : 'pointer';
  if (i !== null && held.has(e.pointerId) && held.get(e.pointerId) !== i) {
    held.set(e.pointerId, i);
    hit(i);
  }
  loop.resume();
});
for (const t of ['pointerup', 'pointercancel'] as const) face.addEventListener(t, (e) => held.delete(e.pointerId));
face.addEventListener('pointerleave', () => {
  hover = null;
  loop.resume();
});
face.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (d) hit(Math.min(NT - 1, Math.max(0, sel + d)));
  else if (e.key === ' ' || e.key === 'Enter') hit(sel);
  else return;
  e.preventDefault();
});

/* ---------- 図 ---------- */
/** 図の中で管が揺れる回数 [回/秒] と、揺れの大きさ [mm]。低い順に 4 つの部分音を大きくゆっくり描く */
const SHAKE = [
  [1.7, 9],
  [4.1, 5.5],
  [7.3, 3.6],
  [11, 2.4],
] as const;
/** 図の中の揺れと光が消える速さ [s] と、描き終える時間 [s] */
const FADE = { shake: 2.6, glow: 1.1, end: 9 };
const FLAT = new Float32Array(17);
/** 管 i の、叩いてから age 秒後のたわみ */
function bendOf(i: number, age: number, g: number): Float32Array {
  const { modes } = tubes[i],
    size = SHAKE.map(
      ([f, a], k) =>
        (g * a * Math.cos(2 * Math.PI * f * age) * Math.exp(-age * k * 0.25)) / Math.abs(at(modes[k].w, 1)),
    );
  return Float32Array.from({ length: 17 }, (_, q) => size.reduce((s, a, k) => s + a * at(modes[k].w, q / 16), 0));
}
const bends = new Map<number, readonly [Float32Array, number]>();
function shake(now: number): void {
  bends.clear();
  for (const [i, r] of rings) {
    const age = now - r.t,
      rest = left(r, now);
    if (age > FADE.end || rest < 0.01) {
      rings.delete(i);
      continue;
    }
    const g = Math.exp(-age / FADE.shake) * rest;
    bends.set(i, [RM.matches ? FLAT : bendOf(i, age, g), 0.75 * Math.exp(-age / FADE.glow) * rest]);
  }
}
/** 管 i の上端の下に名前を出す */
function label(el: HTMLElement, i: number): void {
  const s = slots[i],
    [x, y] = stage.project([s.x, s.y - 120, s.z + 17]);
  setText(el, kana(LO + i));
  el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
}
/** 音の時刻になった合図を図に出す */
function due(now: number): void {
  while (cues.length && cues[0].at <= sound.now) {
    const q = cues.shift();
    if (!q) return;
    if ('i' in q) show(q.i, pedal);
    else {
      foot = q.down;
      if (!q.down) hush(now);
    }
  }
}
/** 立体図を描く。まだ動いていれば true */
function drawStage(now: number, dt: number): boolean {
  const to = whole ? 1 : 0,
    down = pedal && foot ? 1 : 0,
    step = RM.matches ? 1 : dt * 1.5;
  stage.full += Math.max(-step, Math.min(step, to - stage.full));
  stage.pedal += (down - stage.pedal) * (RM.matches ? 1 : 1 - Math.exp(-dt * 26));
  const moving = hands.step(now, dt, RM.matches);
  stage.aim(face.clientWidth, face.clientHeight);
  /* 全体の図では、休んでいるハンマーを描かない */
  stage.draw(pixelRatio(2), bends, stage.full > 0.4 ? hands.busy : hands.all);
  label(mark, sel);
  tip.hidden = hover === null || hover === sel;
  if (hover !== null) label(tip, hover);
  return moving || Math.abs(stage.pedal - down) > 0.004 || stage.full !== to;
}
function frame(dt: number): boolean {
  if (scene === 'lab') return lab.draw();
  const now = nowS();
  due(now);
  if (player.active) transport.setPos(player.pos);
  shake(now);
  const moving = drawn && drawStage(now, dt);
  parts.draw(sel, rings.get(sel), now);
  return player.active || rings.size > 0 || moving;
}
const loop = frameLoop(frame, { maxDt: 0.05 });

/* ---------- 1 本の管 ---------- */
let ham: HamId = 'std';
const lab = new Lab(HAMMERS.std, { sound, say, redraw: () => loop.resume() });
const scenes = new Choice<Scene>($('#tbl-scene'), setScene);
function setScene(v: Scene): void {
  if (v === 'lab') {
    gate.cancel();
    transport.pause();
  }
  sound.cut(true);
  rings.clear();
  lab.hush();
  scene = v;
  grid.dataset.scene = v;
  loop.resume();
}
/* 選んだ管と同じ長さで、1 本の管を開く */
$('#tbl-open').addEventListener('click', () => {
  lab.setNote(LO + sel);
  scenes.set('lab');
  setScene('lab');
  $('#hd-fig').scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'nearest' });
});

/* ---------- 音 ---------- */
new Choice<HamId>($('#p-ham'), (v) => {
  ham = stage.ham = v;
  bells.ham = HAMMERS[ham];
  lab.setHammer(HAMMERS[ham]);
  bells.warm(song.notes.map((n) => n.n));
  if (scene === 'inst') again();
  else lab.hit();
});
let placed = false;
const listen = new ParamGroup<'dist'>([DIST], () => {
  if (placed) room();
});
const room = bindRoom({
  dist: () => listen.get('dist'),
  setOff: (off, note) => listen.setOff('dist', off, note),
  setRoom: (r) => sound.setRoom(r),
});
placed = true;
room();
new ParamGroup<PlayKey>([TEMPO, VOL], (v, k) => {
  sound.vol(v.vol);
  if (tempo === v.tempo / 100) return;
  tempo = v.tempo / 100;
  if (player.active) {
    /* 今の位置から、新しい速さで弾き直す */
    sound.cut();
    forget();
    player.retime(tempo);
  } else if (k) transport.refresh();
});

/* ---------- MIDI 機器 ---------- */
const midi = new MidiBox(
  {
    on: (n, vel) => {
      const m = into(n),
        v = 0.25 + 0.75 * (vel / 127) ** 1.5;
      midi.show(noteName(n), vel, m === n ? kana(m) : `${kana(m)}（${noteName(m)}）`);
      if (scene === 'inst') hit(m - LO, v);
      else lab.play(m, v);
    },
    /* 鍵を離しても管は鳴り続ける。止めるのはペダル */
    off: () => undefined,
    cc: (num, v) => {
      if (num === 64 && scene === 'inst') setPedal(v >= 64);
    },
  },
  { ready: async () => !!(await sound.ready()) },
);

/* ---------- 準備 ---------- */
const watch = watchGLLoss(
  cv,
  { msg: $('#tbl-msg'), view: stageEl, busy: $('#tbl-busy') },
  {
    kept: () => false,
    stop: () => {
      drawn = false;
      mark.hidden = tip.hidden = true;
    },
  },
);
new ResizeObserver(() => {
  hands.fit(face.clientWidth);
  loop.resume();
}).observe(stageEl);
new MutationObserver(() => loop.resume()).observe(document.documentElement, { attributes: true });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => loop.resume());
select(sel);
setSong(piece.value);
stage.init().then(
  () => {
    drawn = !watch.lost;
    mark.hidden = !drawn;
    $('#tbl-busy').hidden = true;
    loop.resume();
  },
  (e: unknown) =>
    watch.fail(
      e,
      isUnsupportedGL(e)
        ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'
        : '立体図を準備できませんでした。ページを再読み込みしてください。',
    ),
);
