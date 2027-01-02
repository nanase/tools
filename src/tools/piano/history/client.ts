/** 過去のピアノの音を弾くページのエントリポイント: バージョンの切り替え・鍵盤・曲の演奏・音響・MIDI */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { ROOM_OFF_NOTE, roomOf } from '@lib/audio/reverb';
import { autoPause } from '@lib/music/auto-pause';
import { barStarts } from '@lib/music/bars';
import { MidiBox, pedalOn } from '@lib/music/midi';
import { noteName } from '@lib/music/note';
import { PieceCache } from '@lib/music/piece';
import { PlayClock } from '@lib/music/play-clock';
import { outVol } from '@lib/music/play-params';
import { StartGate } from '@lib/music/start-gate';
import { evenLine, type Line, Transport, tableLine } from '@lib/music/transport';
import { nowS } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { choice } from '@lib/ui/choice';
import { handheld } from '@lib/ui/device';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { store } from '@lib/ui/store';
import { storedFinite, storedString } from '@lib/ui/stored';
import { Gliss } from '../keys';
import { DIST } from '../params';
import { eventsFrom, type Piece, type PieceData, type PlayEv, pieceOf } from '../score';
import { LINE_VERSION, playedBy, VERSIONS, type Version, VOL0 } from './versions';
import { loadBin, loadHost, type Room, Voice } from './voice';

initToolPage();

const KEY_LO = 21,
  KEY_HI = 108,
  /** 鍵盤で弾く速さ [m/s]（「ピアノ」の初期値と同じ） */
  VEL = 2.5,
  FS_HANDHELD = 32000;
const say = (s: string) => txt('#snd-msg', s);
const NO_SOUND = '音を出せませんでした。',
  NO_LOAD = 'このバージョンの音を読み込めませんでした。もう一度お試しください。';

/* ---------- 音 ---------- */
let db = VOL0;
let ac: AudioContext | null = null;
let onLost: (() => void) | null = null;
const idle = new IdleSuspend({ ac: () => ac, busy: () => false, ms: 60000 });
/** 押した操作の中で AudioContext を動かす */
async function wake(): Promise<boolean> {
  if (!ac) {
    ac = makeContext(
      handheld() ? { latencyHint: 'interactive', sampleRate: FS_HANDHELD } : { latencyHint: 'interactive' },
    );
    ac?.addEventListener('statechange', () => {
      if (ac?.state === 'running') idle.keep();
      else onLost?.();
    });
  }
  const a = ac;
  if (!a?.audioWorklet) return false;
  const p = a.resume().catch(() => undefined);
  wakeOnRelease(a);
  await p;
  idle.keep();
  return a.state === 'running';
}
const now = () => (ac?.state === 'running' ? ac.currentTime : null);

/* ---------- バージョン ---------- */
const sounds = new Map<string, Promise<Voice>>();
/** 今鳴らしているバージョン */
let cur: Voice | null = null;
/** 選んだバージョンと、切り替えの通し番号（続けて選んだら、最後のものだけにする） */
let want = VERSIONS[0].id,
  turn = 0;
async function voiceOf(id: string): Promise<Voice> {
  let p = sounds.get(id);
  const old = await p;
  if (old?.broken) {
    /* 計算の Worker が壊れたら、作り直す */
    sounds.delete(id);
    old.close();
    p = undefined;
  }
  if (!p) {
    const v = VERSIONS.find((x) => x.id === id);
    if (!v || !ac) throw new Error(id);
    p = Voice.open(v, ac, db);
    sounds.set(id, p);
    p.catch(() => sounds.delete(id));
  }
  return p;
}
let readying: Promise<Voice | null> | null = null;
/** 選んでいるバージョンが鳴らせる状態なら、その音 */
const live = (): Voice | null => (cur && !readying && !cur.broken && cur.v.id === want ? cur : null);
/** 選んでいるバージョンを鳴らせるようにする */
async function ready(): Promise<Voice | null> {
  if (!(await wake())) return null;
  const v = live();
  if (v) return v;
  readying ??= change(turn).finally(() => {
    readying = null;
  });
  return readying;
}
const busy = (on: boolean) => $('#ver-wait').toggleAttribute('hidden', !on);
/** 切り替えの途中なら、新しい音が鳴り始めるまでの時間 [s] */
const waitOpen = () => (PL?.prev ? PL.prev.until + 0.05 - (now() ?? Infinity) : 0);
/** 選んだバージョンへ替える。準備ができるまでは前のバージョンのまま鳴らす */
async function change(t: number): Promise<Voice | null> {
  const id = want,
    timer = setTimeout(() => busy(true), 250);
  let v: Voice | null = null;
  try {
    v = await voiceOf(id);
    if (!(await tune(v))) throw new Error('broken');
    await v.enter();
    /* 前の切り替えで選んだ音が鳴り始めるまで待つ */
    for (let w = waitOpen(); w > 0; w = waitOpen()) await new Promise((ok) => setTimeout(ok, w * 1000));
    if (t !== turn) {
      /* 待つ間に別のバージョンを選んだ */
      if (v !== cur && want !== id) void v.leave(0, 0.01);
      return change(turn);
    }
    if (v !== cur) {
      await readSong(v);
      const old = cur;
      cur = v;
      /* 待つ間に変えた部屋と大きさに合わせる */
      tuneRoom();
      if (v.size !== size.value) void retune();
      if (PL) await handOver(PL, v, old);
      else {
        const a = now() ?? 0;
        void old?.leave(a + 0.12, 0.12);
        v.open(a + 0.03);
        v.pedal(midiPed);
        /* 押したままの鍵は、新しいバージョンでは鳴っていない */
      }
    }
    say('');
    return t === turn ? v : change(turn);
  } catch {
    if (v && v !== cur) void v.leave(0, 0.01);
    if (t !== turn) return change(turn);
    say(NO_LOAD);
    return cur;
  } finally {
    clearTimeout(timer);
    busy(false);
  }
}
const verSel = $<HTMLSelectElement>('#ver');
const verOf = (id: string): Version => VERSIONS.find((x) => x.id === id) ?? VERSIONS[0];
{
  const v = storedString('ver');
  if (v && VERSIONS.some((x) => x.id === v)) want = v;
  verSel.value = want;
}
function pickVer(id: string): void {
  if (id === want) return;
  verSel.value = id;
  want = id;
  turn++;
  showVer();
  store('ver', id);
  void loadHost(id).catch(() => undefined);
  if (ac?.state === 'running') void ready();
}
verSel.addEventListener('change', () => pickVer(verSel.value));
const stepVer = (d: number) => {
  const v = VERSIONS[verSel.selectedIndex + d];
  if (v) pickVer(v.id);
};
$('#ver-prev').addEventListener('click', () => stepVer(-1));
$('#ver-next').addEventListener('click', () => stepVer(1));
function showVer(): void {
  for (const e of $$('[data-ver]')) e.hidden = e.dataset.ver !== want;
  $<HTMLButtonElement>('#ver-prev').disabled = want === VERSIONS[0].id;
  $<HTMLButtonElement>('#ver-next').disabled = want === VERSIONS[VERSIONS.length - 1].id;
  showRev();
}

/* ---------- 音響 ---------- */
const tune = (v: Voice): Promise<boolean> => v.prepare(size.value, () => roomFor(v.v));
async function retune(): Promise<void> {
  if (!cur) return;
  try {
    await tune(cur);
    say('');
  } catch {
    say(NO_LOAD);
  }
}
const size = choice<string>('size', () => void retune());
const rev = choice<'def' | 'my'>('rev', (m) => {
  /* 「その他」を初めて選んだときは、今のバージョンの値から始める */
  if (m === 'my' && storedFinite('rev-dist') === undefined) {
    const v = verOf(want);
    room.choose(v.room);
    vol.set('dist', v.dist, { silent: true });
    store('rev-dist', v.dist);
  }
  showRev();
  tuneRoom();
});
const room = choice<string>('room', () => {
  showRev();
  tuneRoom();
});
const vol = new ParamGroup<'vol' | 'dist'>([{ ...outVol(VOL0), k: 'vol' }, DIST], (v, k) => {
  if (k === 'dist') {
    store('rev-dist', v.dist);
    tuneRoom();
    return;
  }
  db = v.vol;
  for (const p of sounds.values()) void p.then((x) => x.vol(db)).catch(() => undefined);
});
{
  const d = storedFinite('rev-dist', (x) => x >= DIST.min && x <= DIST.max);
  if (d !== undefined) vol.set('dist', d, { silent: true });
}
/** バージョン v を鳴らす部屋。「既定値」は当時の値、「その他」は選んだ値 */
const roomFor = (v: Version): Room =>
  rev.value === 'my' ? { v: room.value, dist: vol.get('dist') } : { v: v.room, dist: v.dist };
function tuneRoom(): void {
  if (cur) cur.setRoom(roomFor(cur.v));
}
function showRev(): void {
  const my = rev.value === 'my',
    v = verOf(want),
    r = roomOf(v.room),
    off = room.value === 'off';
  $('#rev-def').hidden = my;
  $('#rev-my').hidden = !my;
  txt('#rv-room', r.name);
  txt('#rv-dist', `${v.dist} m`);
  /* 行末の ↺ は、今のバージョンの値に戻す */
  room.setDefault(v.room);
  vol.update('dist', { v: v.dist });
  vol.setOff('dist', off, off ? ROOM_OFF_NOTE : '');
}

/* ---------- 鍵盤 ---------- */
const kb = $('#kb'),
  wrap = $('#kbw'),
  keys = new Map($$('.kk', kb).map((e) => [Number(e.dataset.n), e])),
  held = new Set<number>(),
  shown = new Map<number, number>(),
  pc = widthQuery('--pc'),
  phone = widthQuery('--max-600');
/** 見せる左端（0 は A0、1 から C1・C2 …） */
let oct = phone.matches ? 4 : 3;
const whites = () => (pc.matches ? 52 : phone.matches ? 8 : 15);
const first = () => (pc.matches ? 0 : oct === 0 ? 0 : 2 + 7 * (oct - 1));
const maxOct = () => (phone.matches ? 7 : 6);
function syncKb(): void {
  oct = Math.min(maxOct(), Math.max(0, oct));
  const a = first(),
    b = a + whites() - 1;
  wrap.style.setProperty('--w0', String(a));
  const vis = [...keys].filter(([, e]) => {
    const i = Number(e.dataset.i),
      out = i < a || i > b;
    e.classList.toggle('ph-out', out);
    return !out && e.classList.contains('w');
  });
  txt('#kb-rng', `${noteName(vis[0][0])}–${noteName(vis[vis.length - 1][0])}`);
  $<HTMLButtonElement>('#octDn').disabled = oct <= 0;
  $<HTMLButtonElement>('#octUp').disabled = oct >= maxOct();
}
pc.addEventListener('change', syncKb);
phone.addEventListener('change', syncKb);
const shift = (d: number) => {
  oct += d;
  syncKb();
};
$('#octDn').addEventListener('click', () => shift(-1));
$('#octUp').addEventListener('click', () => shift(1));
/** 押している鍵の色（手と曲の重なりを数える） */
function light(k: number, d: number): void {
  const n = Math.max(0, (shown.get(k) ?? 0) + d);
  shown.set(k, n);
  keys.get(k)?.classList.toggle('on', n > 0);
}
function dark(): void {
  shown.clear();
  for (const e of keys.values()) e.classList.remove('on');
  for (const k of held) light(k, 1);
}

let midiPed = false;
async function press(k: number, vel?: number): Promise<void> {
  const midi = vel !== undefined;
  if ((PL || gate.waiting) && !midi) return;
  if (!held.has(k)) light(k, 1);
  held.add(k);
  const v = (ac?.state === 'running' && live()) || (await ready());
  if (!v) {
    say(NO_SOUND);
    return;
  }
  idle.keep();
  const p = PL,
    all = p ? new Set([...held, ...p.held.keys()]) : new Set([...held, k]);
  v.strike(k, midi ? v.host.midi(vel) : VEL, all, p ? p.pedal || midiPed : midiPed);
  if (!held.has(k)) v.release(k);
  txt('#kb-live', noteName(k));
}
function lift(k: number): void {
  if (!held.delete(k)) return;
  light(k, -1);
  cur?.release(k);
}
const keyAt = (x: number, y: number): number | null => {
  const e = document.elementFromPoint(x, y)?.closest<HTMLElement>('.kk');
  return e && kb.contains(e) ? Number(e.dataset.n) : null;
};
const gliss = new Gliss((k, down) => (down ? void press(k) : lift(k)));
kb.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  (e.target as Element).releasePointerCapture?.(e.pointerId);
  focusKey = null;
  mark();
  gliss.move(e.pointerId, keyAt(e.clientX, e.clientY));
});
addEventListener('pointermove', (e) => {
  if (gliss.has(e.pointerId)) gliss.move(e.pointerId, keyAt(e.clientX, e.clientY));
});
for (const t of ['pointerup', 'pointercancel'] as const) addEventListener(t, (e) => gliss.up(e.pointerId));
kb.addEventListener('contextmenu', (e) => e.preventDefault());
/** キーで選んでいる鍵（キーを使うまで出さない） */
let focusKey: number | null = null,
  at = 60,
  down: number | null = null;
function mark(): void {
  for (const [k, e] of keys) e.classList.toggle('cur', k === focusKey);
}
kb.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -12, ArrowUp: 12 }[e.key];
  if (d !== undefined) {
    e.preventDefault();
    at = Math.min(KEY_HI, Math.max(KEY_LO, at + d));
    focusKey = at;
    mark();
    txt('#kb-live', noteName(at));
    const i = Number(keys.get(at)?.dataset.i);
    while (i < first() && oct > 0) shift(-1);
    while (i >= first() + whites() && oct < maxOct()) shift(1);
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (e.repeat || down !== null) return;
    focusKey = at;
    mark();
    down = at;
    void press(at);
  }
});
const up = () => {
  if (down !== null) lift(down);
  down = null;
};
kb.addEventListener('keyup', (e) => {
  if (e.key === 'Enter' || e.key === ' ') up();
});
kb.addEventListener('blur', () => {
  up();
  focusKey = null;
  mark();
});
addEventListener('blur', () => {
  up();
  for (const k of [...held]) lift(k);
});

/* ---------- MIDI ---------- */
const midiBox = new MidiBox(
  {
    on: (n, vel) => {
      if (n < KEY_LO || n > KEY_HI) return;
      midiBox.show(noteName(n), vel, '');
      void press(n, vel);
    },
    off: (n) => lift(n),
    cc: (num, v) => {
      if (num !== 64) return;
      midiPed = pedalOn(v);
      cur?.pedal(midiPed);
      midiBox.pedals(midiPed, null);
    },
  },
  {
    ready: async () => !!(await ready()),
    stopped: () => {
      midiPed = false;
      cur?.pedal(false);
    },
  },
);

/* ---------- 曲 ---------- */
interface Play {
  clock: PlayClock<PlayEv>;
  tm: { tau(b: number): number; beat(t: number): number };
  last: number;
  timer: ReturnType<typeof setInterval>;
  pc: Piece;
  data: PieceData;
  held: Map<number, number>;
  pedal: boolean;
  v: Voice;
  /** 切り替える前の位置（新しいバージョンが鳴り始めるまで、位置の表示に使う） */
  prev: { beat: (an: number) => number; until: number } | null;
}
let PL: Play | null = null;
const AHEAD = 0.5,
  LEAD = 0.25;
const sel = $<HTMLSelectElement>('#piece');
{
  const v = storedString('piece');
  if (v && [...sel.options].some((o) => o.value === v)) sel.value = v;
}
const cache = new PieceCache<Piece, PieceData>((p) => p.load());
const gate = new StartGate();
const endOf = (d: PieceData) => Math.max(...d.notes.map((x) => x.t + x.d));
/** 当時の弾き方での曲のイベントと、テンポの変化 */
async function songOf(v: Voice, p: Piece, d: PieceData) {
  const by = playedBy(v.v.id, p.v),
    s = by && (by === v.v.id ? v.host : await loadHost(by)).song(p.v, d);
  if (!s) throw new Error(p.v);
  return { ev: s.ev, tm: new v.host.TempoMap(s.tempo) };
}
/** 演奏中の曲の弾き方を読んでおく。読めないまま替えると、曲が途中で止まる */
async function readSong(v: Voice): Promise<void> {
  for (let done: PieceData | null = null; PL && PL.data !== done; ) {
    done = PL.data;
    await songOf(v, PL.pc, done);
  }
}
let lineRev = 0;
async function showLine(): Promise<void> {
  const r = ++lineRev,
    p = pieceOf(sel.value);
  transport.setLine(null);
  const d = await cache.get(p);
  if (r !== lineRev) return;
  if (!d) {
    say('曲を読み込めませんでした。');
    return;
  }
  const h = await loadHost(LINE_VERSION),
    s = h.song(p.v, d);
  if (r !== lineRev || !s) return;
  const tm = new h.TempoMap(s.tempo),
    end = endOf(d),
    sec = (b: number) => (tm.tau(b) * 60) / p.bpm,
    line: Line = d.meter
      ? tableLine({ starts: barStarts(d.meter, p.pickup, end), end, sec })
      : evenLine({ bar: p.bar, pickup: p.pickup, end, sec });
  transport.setLine(line);
}
sel.addEventListener('change', () => {
  gate.cancel();
  store('piece', sel.value);
  if (PL) stopSong();
  void showLine();
  transport.playNew();
});
/** 拍 b0 を時刻 t0 に弾き始める */
async function makePlay(v: Voice, p: Piece, data: PieceData, b0: number, t0: number, an: number) {
  const { ev, tm } = await songOf(v, p, data),
    from = eventsFrom(ev, b0);
  return {
    clock: new PlayClock<PlayEv>({
      ev: from.ev,
      tauOf: (b) => tm.tau(b),
      tau0: tm.tau(b0),
      now: an,
      lead: t0 - an,
      ahead: AHEAD,
      spb: 60 / p.bpm,
      jit: (e) => (e.type === 'on' ? e.jit : 0),
    }),
    tm,
    pedal: from.pedal,
  };
}
async function startSong(): Promise<void> {
  const got = await gate.start(async (live) => {
    const v = await ready();
    if (!live()) return null;
    if (!v) {
      say(NO_SOUND);
      return null;
    }
    const p = pieceOf(sel.value),
      d = await cache.get(p);
    if (!live()) return null;
    if (!d) {
      say('曲を読み込めませんでした。');
      return null;
    }
    try {
      await songOf(v, p, d);
    } catch {
      say(NO_LOAD);
      return null;
    }
    return { p, d };
  });
  if (!got || PL || !cur) return;
  for (const k of [...held]) lift(k);
  const an = now() ?? 0,
    v = cur,
    m = await makePlay(v, got.p, got.d, transport.at, an + LEAD, an);
  if (PL || v !== cur) return;
  PL = {
    ...m,
    v,
    pc: got.p,
    data: got.d,
    last: endOf(got.d),
    held: new Map(),
    prev: null,
    timer: setInterval(tick, 40),
  };
  v.pedal(m.pedal, an);
  transport.sync();
  tick();
}
/**
 * 演奏中に、同じ位置から新しいバージョン v へ渡す。次の打鍵がすぐ来るならその時刻に、来なければ LEAD の後に替える。
 * 前のバージョンは、その直前に小さくして止める
 */
function handOver(p: Play, v: Voice, old: Voice | null): Promise<void> {
  const an = now() ?? 0,
    min = Math.max(an + LEAD, p.clock.at0),
    next = p.clock.ev.find((e) => e.type === 'on' && p.clock.at(e.b) >= min),
    t0 = next && p.clock.at(next.b) < min + 0.5 ? p.clock.at(next.b) : min,
    { tm, clock } = p,
    b0 = tm.beat(clock.tau(t0)),
    beat = (a: number) => tm.beat(clock.tau(a));
  clearInterval(p.timer);
  return makePlay(v, p.pc, p.data, b0, t0, an).then((m) => {
    if (PL !== p || cur !== v) {
      /* 待つ間に曲を止めた。音だけを替える */
      if (cur === v) v.open((now() ?? 0) + 0.03);
      void old?.leave(now() ?? 0);
      return;
    }
    PL = { ...p, ...m, v, held: new Map(), prev: { beat, until: t0 }, timer: setInterval(tick, 40) };
    void old?.leave(t0 - 0.01);
    v.open(t0);
    v.pedal(m.pedal || midiPed, t0 - 0.02);
    setTimeout(() => PL && cur === v && dark(), (t0 - an) * 1000 - 20);
    tick();
  });
}
const later = (v: Voice, t: number, fn: () => void) =>
  setTimeout(() => PL?.v === v && fn(), Math.max(0, (t - nowS()) * 1000));
function endSong(): void {
  if (!PL) return;
  clearInterval(PL.timer);
  PL = null;
  dark();
  cur?.pedal(midiPed);
}
function stopSong(): void {
  const v = PL?.v;
  endSong();
  v?.stop(0.08);
  transport.sync();
}
function pauseSong(): number {
  const p = PL;
  if (!p) return 0;
  const b = Math.min(p.last, beatNow(p, now() ?? p.clock.at0));
  endSong();
  p.v.pause();
  transport.sync();
  return b;
}
const beatNow = (p: Play, an: number) => (p.prev && an < p.prev.until ? p.prev.beat(an) : p.tm.beat(p.clock.tau(an)));
function tick(): void {
  const p = PL,
    an = now();
  if (!p || an === null) return;
  idle.keep();
  const { v } = p;
  if (v.broken) {
    stopSong();
    say(NO_SOUND);
    return;
  }
  p.clock.tick(an, 60 / p.pc.bpm, (e, at, toPerf) => {
    const tp = toPerf(at);
    if (e.type === 'pedal') {
      p.pedal = e.on;
      v.pedal(e.on, at);
    } else if (e.type === 'off') {
      const n = (p.held.get(e.key) ?? 1) - 1;
      if (n > 0) p.held.set(e.key, n);
      else {
        p.held.delete(e.key);
        v.release(e.key, at);
      }
      later(v, tp, () => light(e.key, -1));
    } else {
      p.held.set(e.key, (p.held.get(e.key) ?? 0) + 1);
      v.strike(e.key, e.v, p.held.keys(), p.pedal, at);
      later(v, tp, () => light(e.key, 1));
    }
  });
  const b = beatNow(p, an);
  transport.setPos(Math.min(b, p.last));
  if (p.clock.done && b > p.last + 3) {
    endSong();
    transport.stopped(true);
  }
}
const transport = new Transport({
  active: () => !!PL,
  start: startSong,
  stop: stopSong,
  pause: pauseSong,
  tempo: () => 100,
});
const link = {
  onLost: null as (() => void) | null,
  suspend: () => {
    idle.stop();
    void ac?.suspend();
  },
};
autoPause(link, { pause: () => transport.pause(), hidden: tick });
onLost = () => link.onLost?.();

/* ---------- 起動 ---------- */
showVer();
syncKb();
void showLine();
/* 初めの打鍵を待たせないよう、選んでいるバージョンのファイルを先に読む */
void loadHost(want).catch(() => undefined);
if (VERSIONS.find((v) => v.id === want)?.bin) void loadBin(size.value).catch(() => undefined);
